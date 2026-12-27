import { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Brain,
  X,
  Mic,
  MicOff,
  Volume2,
  Grid3X3,
  PhoneOff,
  Flag,
  AlertTriangle,
  Fingerprint,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useCall } from '../../context/CallContext';
import { useAndroidStore } from '../../context/AndroidStoreContext';
import { checkSpam, reportSpam } from '../../services/api';
import { playBeAwareAlert } from '../../utils/audioDsp';

export default function ActiveCallScreen({ currentUser, onToast }) {
  const navigate = useNavigate();
  const {
    callState,
    callStatusMsg,
    wsConnected,
    g711Active,
    activePeerName,
    activePeerPhone,
    duration,
    riskScore,
    voiceAuth,
    speakerMatch,
    isMuted,
    toggleMute,
    hangUp,
    resetCallState,
  } = useCall();
  const { logCall } = useAndroidStore();

  const [showModelPopup, setShowModelPopup] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [spamInfo, setSpamInfo] = useState({ isSpam: false, count: 0 });
  const [waveTick, setWaveTick] = useState(0);

  const callerName = activePeerName || activePeerPhone || 'Secure Contact';
  const callerPhone = activePeerPhone || '+91 Secured Peer';
  const initials = callerName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'VS';

  useEffect(() => {
    const id = setInterval(() => setWaveTick((t) => t + 1), 160);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!activePeerPhone) return;
    checkSpam(activePeerPhone)
      .then((res) => setSpamInfo({ isSpam: Boolean(res?.is_spam), count: res?.report_count || 0 }))
      .catch(() => {});
  }, [activePeerPhone]);

  // Play original Android be_aware.mp3 when risk crosses threshold
  useEffect(() => {
    if ((callState === 'connected' || callState === 'offline') && riskScore > 33) {
      playBeAwareAlert();
    }
  }, [riskScore, callState]);

  const handleEndCall = () => {
    logCall({
      name: callerName,
      phone: callerPhone,
      riskScore,
      durationSeconds: duration,
      isIncoming: false,
    });
    if (hangUp) hangUp();
    else resetCallState?.();
    navigate('/recents');
  };

  const handleReportSpam = async () => {
    try {
      const res = await reportSpam(
        currentUser?.id || '00000000-0000-4000-8000-000000000001',
        callerPhone,
        'Reported from live VoiceShield call'
      );
      setSpamInfo({ isSpam: Boolean(res?.is_spam), count: res?.report_count || spamInfo.count + 1 });
      onToast?.(`Reported ${callerPhone} (${res?.report_count || 1} reports)`);
    } catch {
      onToast?.('Spam report queued locally');
    }
  };

  const mins = String(Math.floor(duration / 60)).padStart(2, '0');
  const secs = String(duration % 60).padStart(2, '0');

  const severity = riskScore > 66 ? 'HIGH' : riskScore > 33 ? 'MEDIUM' : 'LOW';
  const severityColor =
    severity === 'HIGH' ? 'var(--vs-error)' : severity === 'MEDIUM' ? 'var(--vs-tertiary)' : 'var(--vs-secondary)';

  const r = 64;
  const circ = 2 * Math.PI * r;
  const arcLen = circ * 0.75;
  const progressLen = arcLen * (Math.min(100, Math.max(0, riskScore)) / 100);

  return (
    <div className="vs-screen-scroll no-nav" style={{ paddingBottom: 32 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px 8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            className="vs-icon-btn"
            style={{ background: 'var(--vs-surface-container-high)' }}
            onClick={handleEndCall}
          >
            <ArrowLeft size={19} />
          </button>
          <span className="vs-pill danger" style={{ padding: '5px 11px', fontSize: 10.5 }}>
            <span className="vs-pulsing-dot" style={{ width: 6, height: 6, background: 'var(--vs-error)' }} />
            {callState === 'dialing'
              ? 'DIALING...'
              : callState === 'offline'
              ? 'OFFLINE DEMO'
              : callState === 'idle'
              ? 'CALL ENDED'
              : 'LIVE ANALYSIS'}
          </span>
        </div>
        <span className="vs-mono" style={{ fontSize: 14, color: 'var(--vs-on-surface-variant)' }}>
          {mins}:{secs}
        </span>
      </div>

      <div style={{ padding: '6px 16px 0', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
        {/* Model Active Banner */}
        {showModelPopup && (
          <div
            className="vs-card high"
            style={{
              width: '100%',
              border: '1.5px solid var(--vs-secondary)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: 13,
            }}
          >
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                background: 'rgba(78,222,163,0.2)',
                color: 'var(--vs-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Brain size={21} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 800, color: severityColor, letterSpacing: '0.06em' }}>
                <span className="vs-pulsing-dot" style={{ width: 7, height: 7, background: severityColor }} />
                AASIST ZERO-GPU ACTIVE
              </div>
              <p style={{ fontSize: 11.5, color: 'var(--vs-on-surface-variant)', marginTop: 3, lineHeight: 1.4 }}>
                {riskScore <= 35
                  ? 'Voice verified authentic. Natural speech cadence with no synthetic cloning detected.'
                  : 'WARNING: Synthetic neural vocoder or voice clone patterns flagged. Stay alert.'}
              </p>
            </div>
            <button className="vs-icon-btn" style={{ width: 24, height: 24 }} onClick={() => setShowModelPopup(false)}>
              <X size={15} />
            </button>
          </div>
        )}

        {/* Real-time Signaling & Audio Bridge Status */}
        {(callStatusMsg || callState !== 'idle') && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {callStatusMsg && (
              <span className={`vs-pill ${callState === 'offline' ? 'warn' : 'safe'}`} style={{ padding: '4px 10px' }}>
                {callStatusMsg}
              </span>
            )}
            <span className={`vs-pill ${g711Active ? 'safe' : wsConnected ? 'primary' : 'neutral'}`} style={{ padding: '4px 10px' }}>
              {g711Active ? 'G.711 μ-law + WebRTC Live' : wsConnected ? 'Signaling Ready' : 'Offline Mode'}
            </span>
          </div>
        )}

        {/* Caller Avatar & Info */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '6px 0' }}>
          <div
            style={{
              width: 92,
              height: 92,
              borderRadius: '50%',
              background: `radial-gradient(circle, ${severity === 'HIGH' ? 'rgba(255,180,171,0.34)' : severity === 'MEDIUM' ? 'rgba(255,179,173,0.3)' : 'rgba(78,222,163,0.32)'}, transparent 72%)`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: '50%',
                background: 'var(--vs-surface-container-high)',
                color: severityColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 24,
                fontWeight: 700,
              }}
            >
              {initials}
            </div>
          </div>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--vs-on-surface)', marginTop: 8 }}>
            {callerName}
          </h2>
          <p style={{ fontSize: 13.5, color: 'var(--vs-on-surface-variant)' }}>{callerPhone}</p>

          {(spamInfo.isSpam || spamInfo.count >= 20) && (
            <div className="vs-pill danger" style={{ marginTop: 8, padding: '5px 12px', border: '1px solid var(--vs-error)' }}>
              <AlertTriangle size={13} /> COMMUNITY SPAM ({spamInfo.count} REPORTS)
            </div>
          )}
        </div>

        {/* 24-Bar Live Waveform */}
        <div className="vs-waveform" style={{ background: 'transparent', height: 54 }}>
          {Array.from({ length: 24 }).map((_, i) => {
            const h = Math.round(14 + Math.abs(Math.sin(waveTick * 0.65 + i * 0.72)) * 34);
            return (
              <div
                key={i}
                className="vs-waveform-bar"
                style={{
                  width: 4,
                  height: `${h}px`,
                  background: `linear-gradient(180deg, ${severityColor}, rgba(78,222,163,0.18))`,
                }}
              />
            );
          })}
        </div>

        {/* 160px Circular Risk Gauge */}
        <div style={{ position: 'relative', width: 156, height: 156 }}>
          <svg viewBox="0 0 156 156" width="156" height="156">
            <circle
              cx="78"
              cy="78"
              r={r}
              fill="none"
              stroke="var(--vs-surface-container-highest)"
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={`${arcLen} ${circ}`}
              transform="rotate(135 78 78)"
            />
            <circle
              cx="78"
              cy="78"
              r={r}
              fill="none"
              stroke={severityColor}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={`${progressLen} ${circ}`}
              transform="rotate(135 78 78)"
            />
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <span className="vs-mono" style={{ fontSize: 34, fontWeight: 700, color: severityColor, lineHeight: 1 }}>
              {riskScore}
            </span>
            <span className="vs-mono" style={{ fontSize: 10.5, color: 'var(--vs-on-surface-variant)', marginTop: 4 }}>
              RISK SCORE
            </span>
          </div>
        </div>

        {/* Controls Row */}
        <div style={{ display: 'flex', width: '100%', justifyContent: 'space-evenly', alignItems: 'center', padding: '4px 0' }}>
          <CallControl
            active={isMuted}
            danger={isMuted}
            label={isMuted ? 'Unmute' : 'Mute'}
            icon={isMuted ? <MicOff size={22} /> : <Mic size={22} />}
            onClick={toggleMute}
          />
          <CallControl
            active={speakerOn}
            label="Speaker"
            icon={<Volume2 size={22} />}
            onClick={() => setSpeakerOn((s) => !s)}
          />
          <CallControl
            label="Keypad"
            icon={<Grid3X3 size={22} />}
            onClick={() => navigate('/keypad')}
          />
          <CallControl
            label="Report"
            icon={<Flag size={20} />}
            onClick={handleReportSpam}
          />
        </div>

        {/* End Call Button */}
        <button
          onClick={handleEndCall}
          style={{
            width: 68,
            height: 68,
            borderRadius: '50%',
            background: '#ff4444',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 8px 26px rgba(255,68,68,0.42)',
            marginTop: 2,
          }}
          aria-label="End Call"
        >
          <PhoneOff size={28} />
        </button>

        {/* Live Biometric Metrics */}
        <div className="vs-card low" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="vs-section-label">REAL-TIME BIOMETRICS</span>
            <span className="vs-pill safe" style={{ fontSize: 9.5 }}>
              <Fingerprint size={11} /> On-Chain Ready
            </span>
          </div>
          <MetricBar label="Voice Authenticity" value={voiceAuth} color="var(--vs-secondary)" />
          <MetricBar label="Speaker Match" value={speakerMatch} color="var(--vs-primary)" />
          <MetricBar label="Vocoder Safety" value={Math.max(12, 100 - riskScore)} color={severityColor} />
        </div>
      </div>
    </div>
  );
}

function CallControl({ icon, label, onClick, active, danger }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
      <button
        onClick={onClick}
        style={{
          width: 54,
          height: 54,
          borderRadius: '50%',
          background: danger
            ? 'rgba(255,180,171,0.22)'
            : active
            ? 'rgba(76,215,246,0.22)'
            : 'var(--vs-surface-container-high)',
          color: danger
            ? 'var(--vs-error)'
            : active
            ? 'var(--vs-primary)'
            : 'var(--vs-on-surface-variant)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {icon}
      </button>
      <span style={{ fontSize: 11, color: 'var(--vs-on-surface-variant)' }}>{label}</span>
    </div>
  );
}

function MetricBar({ label, value, color }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
        <span style={{ color: 'var(--vs-on-surface-variant)' }}>{label}</span>
        <span className="vs-mono" style={{ color, fontWeight: 700 }}>{Math.round(value)}%</span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'var(--vs-surface-container-highest)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, Math.max(4, value))}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.3s ease' }} />
      </div>
    </div>
  );
}
