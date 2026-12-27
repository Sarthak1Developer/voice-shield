import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { API_BASE } from '../services/api';
import { encodeFloat32ToUlawBase64, decodeAudioChunkToFloat32 } from '../utils/g711';

const CallContext = createContext(null);

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

function normalizePhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length >= 10) return `+91${digits.slice(-10)}`;
  return String(phone).trim();
}

export function CallProvider({ children, currentUser, onAddAlert }) {
  // Call state: 'idle' | 'dialing' | 'ringing' | 'connected' | 'offline'
  const [callState, setCallState] = useState('idle');
  const [wsConnected, setWsConnected] = useState(false);
  const [callStatusMsg, setCallStatusMsg] = useState('');
  const [g711Active, setG711Active] = useState(false);
  const [isIncomingCall, setIsIncomingCall] = useState(false);
  const [incomingCallData, setIncomingCallData] = useState(null);

  const [activePeerName, setActivePeerName] = useState('');
  const [activePeerPhone, setActivePeerPhone] = useState('');

  const [duration, setDuration] = useState(0);
  const [voiceAuth, setVoiceAuth] = useState(98);
  const [speakerMatch, setSpeakerMatch] = useState(98);
  const [riskScore, setRiskScore] = useState(18);
  const [isMuted, setIsMuted] = useState(false);
  const [directory, setDirectory] = useState([]);

  // WebRTC + WSS refs
  const wsRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const iceCandidatesQueueRef = useRef([]);
  const initializingPcPromiseRef = useRef(null);
  const pendingSendQueueRef = useRef([]);

  // G.711 mu-law WebSocket audio bridge refs (interops directly with Android VoipAudioStreamer)
  const g711CtxRef = useRef(null);
  const g711ProcRef = useRef(null);
  const g711SrcRef = useRef(null);
  const g711SeqRef = useRef(0);
  const g711NextPlayTimeRef = useRef(0);
  const g711RunningRef = useRef(false);

  const timerRef = useRef(null);
  const fluctuationRef = useRef(null);
  const alertTriggeredRef = useRef(false);
  const reconnectTimeoutRef = useRef(null);
  const pingIntervalRef = useRef(null);

  const myPhoneRaw = currentUser?.phone || '';
  const myPhone = normalizePhone(myPhoneRaw);
  const myName = currentUser?.name || 'Anonymous';

  const callStateRef = useRef(callState);
  const isIncomingCallRef = useRef(isIncomingCall);
  const incomingCallDataRef = useRef(incomingCallData);
  const activePeerPhoneRef = useRef(activePeerPhone);
  const activePeerNameRef = useRef(activePeerName);
  const riskScoreRef = useRef(riskScore);
  const durationRef = useRef(duration);
  const directoryRef = useRef(directory);
  const isMutedRef = useRef(isMuted);
  const myNameRef = useRef(myName);
  const onAddAlertRef = useRef(onAddAlert);

  useEffect(() => { callStateRef.current = callState; }, [callState]);
  useEffect(() => { isIncomingCallRef.current = isIncomingCall; }, [isIncomingCall]);
  useEffect(() => { incomingCallDataRef.current = incomingCallData; }, [incomingCallData]);
  useEffect(() => { activePeerPhoneRef.current = activePeerPhone; }, [activePeerPhone]);
  useEffect(() => { activePeerNameRef.current = activePeerName; }, [activePeerName]);
  useEffect(() => { riskScoreRef.current = riskScore; }, [riskScore]);
  useEffect(() => { durationRef.current = duration; }, [duration]);
  useEffect(() => { directoryRef.current = directory; }, [directory]);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  useEffect(() => { myNameRef.current = myName; }, [myName]);
  useEffect(() => { onAddAlertRef.current = onAddAlert; }, [onAddAlert]);

  const sendWsJson = useCallback((payload, queueIfClosed = false) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
        return true;
      } catch (err) {
        console.warn('[WebSocket] Send failed:', err);
      }
    }
    if (queueIfClosed) {
      pendingSendQueueRef.current.push(payload);
    }
    return false;
  }, []);

  const getContactNameByPhoneStable = useCallback((phone) => {
    if (!phone) return 'Unknown';
    const targetDigits = String(phone).replace(/\D/g, '').slice(-10);
    const contact = directoryRef.current.find(
      (c) => String(c.phone || '').replace(/\D/g, '').slice(-10) === targetDigits
    );
    if (contact) return contact.name;
    return targetDigits.length === 10 ? `+91 ${targetDigits}` : phone;
  }, []);

  const getContactNameByPhone = useCallback(
    (phone) => {
      if (!phone) return 'Unknown';
      const targetDigits = String(phone).replace(/\D/g, '').slice(-10);
      const contact = directory.find(
        (c) => String(c.phone || '').replace(/\D/g, '').slice(-10) === targetDigits
      );
      if (contact) return contact.name;
      return targetDigits.length === 10 ? `+91 ${targetDigits}` : phone;
    },
    [directory]
  );

  // ──────────────────────────────────────────────────────────────────
  // G.711 mu-law WebSocket Audio Streamer (matches Android VoipAudioStreamer.kt)
  // ──────────────────────────────────────────────────────────────────
  const stopG711Bridge = useCallback(() => {
    g711RunningRef.current = false;
    setG711Active(false);
    g711NextPlayTimeRef.current = 0;
    try {
      if (g711ProcRef.current) {
        g711ProcRef.current.onaudioprocess = null;
        g711ProcRef.current.disconnect();
        g711ProcRef.current = null;
      }
      if (g711SrcRef.current) {
        g711SrcRef.current.disconnect();
        g711SrcRef.current = null;
      }
      if (g711CtxRef.current && g711CtxRef.current.state !== 'closed') {
        g711CtxRef.current.close().catch(() => {});
        g711CtxRef.current = null;
      }
    } catch {
      // ignore teardown errors
    }
  }, []);

  const startG711Bridge = useCallback(
    async (peerPhone) => {
      if (g711RunningRef.current) return;
      g711RunningRef.current = true;
      g711SeqRef.current = 0;
      g711NextPlayTimeRef.current = 0;

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
          g711RunningRef.current = false;
          return;
        }

        if (!localStreamRef.current) {
          localStreamRef.current = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false,
          });
        }

        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        g711CtxRef.current = ctx;

        const src = ctx.createMediaStreamSource(localStreamRef.current);
        g711SrcRef.current = src;

        // 4096 samples at 48kHz ≈ 85ms (mirrors Android's 100ms ulaw frame rate)
        const processor = ctx.createScriptProcessor(4096, 1, 1);
        g711ProcRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (!g711RunningRef.current || isMutedRef.current) return;
          const target = normalizePhone(activePeerPhoneRef.current || peerPhone);
          if (!target) return;
          if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

          const input = event.inputBuffer.getChannelData(0);
          const audioBase64 = encodeFloat32ToUlawBase64(input, ctx.sampleRate, 16000);
          try {
            wsRef.current.send(
              JSON.stringify({
                type: 'audio_chunk',
                to_phone: target,
                audio: audioBase64,
                sr: 16000,
                codec: 'ulaw',
                seq: g711SeqRef.current++,
              })
            );
          } catch {
            // ignore transient send error
          }
        };

        // Route processor through muted gain node so mic isn't echoed locally
        const silentGain = ctx.createGain();
        silentGain.gain.value = 0;
        src.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(ctx.destination);

        setG711Active(true);
      } catch (err) {
        console.warn('[G711Bridge] Could not start audio bridge:', err);
        g711RunningRef.current = false;
        setG711Active(false);
      }
    },
    []
  );

  const playIncomingG711Chunk = useCallback((base64Audio, codec = 'ulaw', sampleRate = 16000) => {
    const ctx = g711CtxRef.current;
    if (!ctx || ctx.state === 'closed' || !base64Audio) return;
    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const samples = decodeAudioChunkToFloat32(base64Audio, codec);
      if (!samples.length) return;

      const audioBuffer = ctx.createBuffer(1, samples.length, sampleRate);
      audioBuffer.getChannelData(0).set(samples);

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(ctx.destination);

      const now = ctx.currentTime;
      if (g711NextPlayTimeRef.current < now) {
        g711NextPlayTimeRef.current = now + 0.04; // tiny 40ms jitter buffer
      }
      src.start(g711NextPlayTimeRef.current);
      g711NextPlayTimeRef.current += audioBuffer.duration;
    } catch (err) {
      console.warn('[G711Bridge] Error playing incoming audio chunk:', err);
    }
  }, []);

  // ──────────────────────────────────────────────────────────────────
  // WebRTC helpers
  // ──────────────────────────────────────────────────────────────────
  const processQueuedCandidates = async (pc) => {
    if (!pc || !pc.remoteDescription) return;
    const queue = [...iceCandidatesQueueRef.current];
    iceCandidatesQueueRef.current = [];
    for (const candidate of queue) {
      if (candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.warn('Error adding queued ICE candidate:', err);
        }
      }
    }
  };

  const cleanupWebRTC = useCallback(() => {
    stopG711Bridge();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.close();
      } catch (e) {
        console.warn('Error closing peer connection:', e);
      }
      pcRef.current = null;
    }
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    const globalAudio = document.getElementById('voiceshield-remote-audio');
    if (globalAudio) globalAudio.srcObject = null;
    iceCandidatesQueueRef.current = [];
    initializingPcPromiseRef.current = null;
  }, [stopG711Bridge]);

  const saveCallToHistory = useCallback((name, phone, finalScore, seconds) => {
    try {
      const historyStr = localStorage.getItem('voiceshield_call_history') || '[]';
      const history = JSON.parse(historyStr);
      const risk = finalScore < 34 ? 'low' : finalScore < 67 ? 'medium' : 'high';
      const status = risk === 'low' ? 'Safe' : risk === 'medium' ? 'Warned' : 'Blocked';
      const formattedTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const newRecord = {
        id: String(Date.now()),
        name: name || 'Unknown',
        phone: phone || 'Unknown',
        time: `Today, ${formattedTime}`,
        risk,
        score: finalScore,
        status,
        durationSeconds: seconds,
      };
      localStorage.setItem('voiceshield_call_history', JSON.stringify([newRecord, ...history]));
    } catch (err) {
      console.error('Failed to log call history:', err);
    }
  }, []);

  const resetCallState = useCallback(() => {
    cleanupWebRTC();
    setCallState('idle');
    setCallStatusMsg('');
    setIsIncomingCall(false);
    setIncomingCallData(null);
    setActivePeerName('');
    setActivePeerPhone('');
    setDuration(0);
    setVoiceAuth(98);
    setSpeakerMatch(98);
    setRiskScore(18);
    setIsMuted(false);
    alertTriggeredRef.current = false;
  }, [cleanupWebRTC]);

  const getOrCreatePeerConnection = useCallback(
    async (peerPhone) => {
      if (initializingPcPromiseRef.current) return await initializingPcPromiseRef.current;
      if (pcRef.current && pcRef.current.signalingState !== 'closed') return pcRef.current;

      const initPromise = (async () => {
        try {
          const pc = new RTCPeerConnection(ICE_SERVERS);
          pcRef.current = pc;

          if (!localStreamRef.current) {
            localStreamRef.current = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
              video: false,
            });
          }

          localStreamRef.current.getAudioTracks().forEach((track) => {
            track.enabled = !isMutedRef.current;
            pc.addTrack(track, localStreamRef.current);
          });

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              sendWsJson({
                type: 'ice_candidate',
                candidate: event.candidate,
                to_phone: normalizePhone(peerPhone || activePeerPhoneRef.current),
              });
            }
          };

          pc.ontrack = (event) => {
            const inboundStream =
              event.streams && event.streams[0] ? event.streams[0] : new MediaStream([event.track]);
            const audioElem = document.getElementById('voiceshield-remote-audio') || remoteAudioRef.current;
            if (audioElem) {
              audioElem.srcObject = inboundStream;
              audioElem.muted = false;
              audioElem.volume = 1.0;
              audioElem.play().catch(() => {});
            }
          };

          pc.oniceconnectionstatechange = () => {
            if (pc.iceConnectionState === 'failed') {
              try { pc.restartIce(); } catch { /* ignore */ }
            }
          };

          return pc;
        } finally {
          initializingPcPromiseRef.current = null;
        }
      })();

      initializingPcPromiseRef.current = initPromise;
      return await initPromise;
    },
    [sendWsJson]
  );

  const startCallerWebRTC = useCallback(
    async (peerPhone) => {
      try {
        const pc = await getOrCreatePeerConnection(peerPhone);
        const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false });
        await pc.setLocalDescription(offer);
        sendWsJson({
          type: 'webrtc_offer',
          offer,
          to_phone: normalizePhone(peerPhone),
        });
      } catch (err) {
        console.error('[WebRTC] Caller setup failed:', err);
      }
    },
    [getOrCreatePeerConnection, sendWsJson]
  );

  const handleWebRTCOffer = useCallback(
    async (offer, peerPhone) => {
      try {
        const pc = await getOrCreatePeerConnection(peerPhone);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await processQueuedCandidates(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWsJson({
          type: 'webrtc_answer',
          answer,
          to_phone: normalizePhone(peerPhone),
        });
      } catch (err) {
        console.error('[WebRTC] Offer handling failed:', err);
      }
    },
    [getOrCreatePeerConnection, sendWsJson]
  );

  const handleWebRTCAnswer = useCallback(async (answer) => {
    try {
      const pc = pcRef.current;
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await processQueuedCandidates(pc);
      }
    } catch (err) {
      console.error('[WebRTC] Answer handling failed:', err);
    }
  }, []);

  const handleIceCandidate = useCallback(async (candidate) => {
    if (!candidate) return;
    const pc = pcRef.current;
    if (pc && pc.remoteDescription && pc.remoteDescription.type) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('[WebRTC] Error adding ICE candidate:', err);
      }
    } else {
      iceCandidatesQueueRef.current.push(candidate);
    }
  }, []);

  // ──────────────────────────────────────────────────────────────────
  // Public Call Actions
  // ──────────────────────────────────────────────────────────────────
  const startDemoCall = useCallback((phone, name) => {
    const displayName = name || (phone === '000' ? 'VoiceShield Echo (Demo)' : 'Demo Session');
    setActivePeerName(displayName);
    setActivePeerPhone(phone || '000');
    setCallStatusMsg('Demo Call • Local Analysis Active');
    setCallState('connected');

    navigator.mediaDevices?.getUserMedia?.({ audio: true })
      .then((stream) => {
        localStreamRef.current = stream;
        const audioElem = document.getElementById('voiceshield-remote-audio') || remoteAudioRef.current;
        if (audioElem) {
          audioElem.srcObject = stream;
          audioElem.muted = true;
        }
      })
      .catch(() => {});
  }, []);

  const initiateCall = useCallback(
    (targetPhone, targetName) => {
      if (!targetPhone) return;
      if (targetPhone === '000' || targetPhone === 'echo') {
        startDemoCall('000', 'VoiceShield Echo (Demo)');
        return;
      }

      const normTarget = normalizePhone(targetPhone);
      const resolvedName = targetName && targetName !== 'Outgoing Call'
        ? targetName
        : getContactNameByPhoneStable(normTarget);

      setActivePeerPhone(normTarget);
      setActivePeerName(resolvedName);
      setCallStatusMsg(`Calling ${resolvedName}...`);
      setCallState('dialing');

      navigator.mediaDevices?.getUserMedia?.({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
        .then((stream) => { localStreamRef.current = stream; })
        .catch(() => {});

      const sent = sendWsJson(
        {
          type: 'call_initiate',
          to_phone: normTarget,
          from_name: myNameRef.current,
        },
        true
      );
      if (!sent) {
        setCallStatusMsg('Connecting to signaling server...');
      }
    },
    [getContactNameByPhoneStable, startDemoCall, sendWsJson]
  );

  const answerCall = useCallback(async () => {
    const data = incomingCallDataRef.current;
    if (!data) return;

    const callerPhone = normalizePhone(data.from_phone);
    const callerName = data.from_name || getContactNameByPhoneStable(callerPhone);

    setIsIncomingCall(false);
    setIncomingCallData(null);
    setActivePeerPhone(callerPhone);
    setActivePeerName(callerName);
    setCallStatusMsg('Call Connected • Voice Active');
    setCallState('connected');

    const audioElem = document.getElementById('voiceshield-remote-audio');
    if (audioElem) {
      audioElem.muted = false;
      audioElem.play().catch(() => {});
    }

    sendWsJson({
      type: 'call_status',
      status: 'accepted',
      to_phone: callerPhone,
    });

    await startG711Bridge(callerPhone);
    try {
      await getOrCreatePeerConnection(callerPhone);
    } catch (err) {
      console.error('Failed to initialize callee peer connection:', err);
    }
  }, [getContactNameByPhoneStable, getOrCreatePeerConnection, sendWsJson, startG711Bridge]);

  const declineCall = useCallback(() => {
    const data = incomingCallDataRef.current;
    if (!data) return;
    setIsIncomingCall(false);
    setIncomingCallData(null);
    sendWsJson({
      type: 'call_status',
      status: 'declined',
      to_phone: normalizePhone(data.from_phone),
    });
  }, [sendWsJson]);

  const hangUp = useCallback(() => {
    const peerPhone = normalizePhone(
      activePeerPhoneRef.current || incomingCallDataRef.current?.from_phone || ''
    );
    if (peerPhone) {
      sendWsJson({
        type: 'call_status',
        status: 'ended',
        to_phone: peerPhone,
      });
    }
    saveCallToHistory(
      activePeerNameRef.current || 'Unknown',
      peerPhone,
      riskScoreRef.current,
      durationRef.current
    );
    resetCallState();
  }, [resetCallState, saveCallToHistory, sendWsJson]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((track) => {
          track.enabled = !next;
        });
      }
      return next;
    });
  }, []);

  // ──────────────────────────────────────────────────────────────────
  // WebSocket signaling lifecycle (25s heartbeat ping + auto-reconnect)
  // ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!myPhone) return;

    let isSubscribed = true;

    const connectWebSocket = () => {
      if (!isSubscribed) return;
      const cleanPhone = encodeURIComponent(myPhone);
      const wsBase = API_BASE.replace(/^http/, 'ws');
      const wsUrl = `${wsBase}/api/calls/ws/${cleanPhone}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isSubscribed) return;
        setWsConnected(true);
        // Flush any queued signaling messages (e.g., call_initiate dialed during connect)
        const queued = [...pendingSendQueueRef.current];
        pendingSendQueueRef.current = [];
        queued.forEach((msg) => {
          try { ws.send(JSON.stringify(msg)); } catch { /* ignore */ }
        });

        // 25s heartbeat ping matching Android VoipCallManager.kt
        if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ type: 'ping' })); } catch { /* ignore */ }
          }
        }, 25000);
      };

      ws.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);
          switch (data.type) {
            case 'pong':
              break;

            case 'call_initiate':
              if (callStateRef.current === 'idle' && !isIncomingCallRef.current) {
                setIncomingCallData(data);
                setIsIncomingCall(true);
              } else {
                ws.send(JSON.stringify({
                  type: 'call_status',
                  status: 'busy',
                  to_phone: data.from_phone,
                }));
              }
              break;

            case 'call_status':
              if (data.status === 'offline') {
                setCallStatusMsg(data.message || 'Peer is offline • Demo analysis active');
                setCallState('offline');
              } else if (data.status === 'busy') {
                setCallStatusMsg('User is currently busy on another call.');
                onAddAlertRef.current?.({ message: 'User is currently busy on another call.' });
                resetCallState();
              } else if (data.status === 'accepted') {
                const peer = normalizePhone(data.from_phone || activePeerPhoneRef.current);
                setCallState('connected');
                setCallStatusMsg('Call Connected • Voice Active (G.711 + WebRTC)');
                setActivePeerName((curr) => curr || getContactNameByPhoneStable(peer));
                setActivePeerPhone(peer);
                await startG711Bridge(peer);
                await startCallerWebRTC(peer);
              } else if (data.status === 'declined') {
                onAddAlertRef.current?.({ message: 'Call was declined.' });
                resetCallState();
              } else if (data.status === 'ended') {
                saveCallToHistory(
                  activePeerNameRef.current,
                  activePeerPhoneRef.current,
                  riskScoreRef.current,
                  durationRef.current
                );
                resetCallState();
              }
              break;

            case 'webrtc_offer': {
              const peer = normalizePhone(data.from_phone);
              setCallState('connected');
              setCallStatusMsg('Connected • Voice Active');
              setActivePeerPhone(peer);
              setActivePeerName(data.from_name || getContactNameByPhoneStable(peer));
              await startG711Bridge(peer);
              await handleWebRTCOffer(data.offer, peer);
              break;
            }

            case 'webrtc_answer':
              await handleWebRTCAnswer(data.answer);
              break;

            case 'ice_candidate':
              await handleIceCandidate(data.candidate);
              break;

            case 'audio_chunk':
              if (callStateRef.current === 'connected' && data.audio) {
                playIncomingG711Chunk(data.audio, data.codec || 'ulaw', data.sr || 16000);
              }
              break;

            default:
              break;
          }
        } catch (err) {
          console.error('[WebSocket] Message processing error:', err);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
        if (isSubscribed) {
          reconnectTimeoutRef.current = setTimeout(connectWebSocket, 3000);
        }
      };

      ws.onerror = () => {
        setWsConnected(false);
        ws.close();
      };
    };

    connectWebSocket();

    return () => {
      isSubscribed = false;
      setWsConnected(false);
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      cleanupWebRTC();
    };
  }, [
    myPhone,
    cleanupWebRTC,
    getContactNameByPhoneStable,
    handleIceCandidate,
    handleWebRTCAnswer,
    handleWebRTCOffer,
    playIncomingG711Chunk,
    resetCallState,
    saveCallToHistory,
    startCallerWebRTC,
    startG711Bridge,
  ]);

  // Active call duration timer & metric fluctuation
  useEffect(() => {
    if (callState === 'connected' || callState === 'offline') {
      timerRef.current = setInterval(() => setDuration((prev) => prev + 1), 1000);
      fluctuationRef.current = setInterval(() => {
        setVoiceAuth((prev) => Math.max(90, Math.min(99, Math.round(prev + (Math.random() - 0.5) * 4))));
        setSpeakerMatch((prev) => Math.max(92, Math.min(99, Math.round(prev + (Math.random() - 0.5) * 3))));
        setRiskScore((prev) => Math.max(10, Math.min(28, Math.round(prev + (Math.random() - 0.5) * 5))));
      }, 2500);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      if (fluctuationRef.current) clearInterval(fluctuationRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (fluctuationRef.current) clearInterval(fluctuationRef.current);
    };
  }, [callState]);

  useEffect(() => {
    if (callState !== 'connected') {
      alertTriggeredRef.current = false;
      return;
    }
    if (riskScore > 35 && !alertTriggeredRef.current) {
      alertTriggeredRef.current = true;
      onAddAlertRef.current?.({
        severity: 'HIGH',
        message: `Elevated call risk detected: ${riskScore}% spoofing markers in call with ${activePeerName || activePeerPhone}.`,
        recommendation: 'Review credentials, do not share OTPs, and verify caller identity.',
      });
    }
  }, [riskScore, callState, activePeerName, activePeerPhone]);

  const value = {
    callState,
    setCallState,
    wsConnected,
    callStatusMsg,
    g711Active,
    isIncomingCall,
    incomingCallData,
    activePeerName,
    activePeerPhone,
    duration,
    voiceAuth,
    speakerMatch,
    riskScore,
    setRiskScore,
    isMuted,
    directory,
    setDirectory,
    getContactNameByPhone,
    initiateCall,
    answerCall,
    declineCall,
    hangUp,
    toggleMute,
    resetCallState,
    startDemoCall,
    remoteAudioRef,
  };

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCall() {
  const context = useContext(CallContext);
  if (!context) throw new Error('useCall must be used within a CallProvider');
  return context;
}

export default CallContext;
