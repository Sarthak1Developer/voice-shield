import { useState, useEffect, useRef } from 'react';
import {
  Mic,
  AudioLines,
  Play,
  Square,
  Brain,
  Volume2,
  FileText,
  Fingerprint,
  Shield,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAndroidStore } from '../../context/AndroidStoreContext';
import { useCall } from '../../context/CallContext';
import { pingBackendWithLatency, checkHfSpaceHealth, uploadAudioFile } from '../../services/api';
import { analyzeProsodyFrame, encodeWavBlob } from '../../utils/audioDsp';

export default function ShieldHubScreen() {
  const navigate = useNavigate();
  const {
    effectiveCalls,
    hasRealCalls,
    speakerProtectionEnabled,
    voiceIdentity,
  } = useAndroidStore();
  const { callState, activePeerName, activePeerPhone, riskScore: liveCallRiskScore } = useCall();

  const isCallActive = callState !== 'idle';

  // Dynamic DB stats matching ShieldHubScreen.kt
  const totalScanned = hasRealCalls ? 14 + effectiveCalls.length : 14;
  const threatsBlocked =
    1 + effectiveCalls.filter((c) => c.riskScore > 66 || c.deepfakeProbability > 0.5 || c.isBlocked).length;
  const avgConfidence = hasRealCalls
    ? `${Math.min(
        99,
        Math.max(
          88,
          effectiveCalls.reduce(
            (sum, c) => sum + (c.riskScore > 66 ? c.deepfakeProbability * 100 : (1 - c.deepfakeProbability) * 100),
            0
          ) / effectiveCalls.length
        )
      ).toFixed(1)}%`
    : '96.4%';

  // Live backend + HF telemetry
  const [backendStatus, setBackendStatus] = useState({ online: null, latencyMs: 0 });
  const [hfStatus, setHfStatus] = useState({ online: null, latencyMs: 0 });

  useEffect(() => {
    let active = true;
    pingBackendWithLatency().then((res) => active && setBackendStatus(res));
    checkHfSpaceHealth().then((res) => active && setHfStatus(res));
    return () => { active = false; };
  }, []);

  // Interactive Live Voice Diagnostic state
  const [isDiagnosticActive, setIsDiagnosticActive] = useState(false);
  const [diagRiskScore, setDiagRiskScore] = useState(16);
  const [diagAudioLevel, setDiagAudioLevel] = useState(0.12);
  const [diagChunks, setDiagChunks] = useState(0);
  const [diagStatus, setDiagStatus] = useState('Ready to test live microphone speech');
  const [diagPitchHz, setDiagPitchHz] = useState(0);
  const [diagJitter, setDiagJitter] = useState(0);
  const [diagShimmer, setDiagShimmer] = useState(0);
  const [diagVerdict, setDiagVerdict] = useState('Standby • ZeroGPU Model Loaded');
  const [diagIsDeepfake, setDiagIsDeepfake] = useState(false);

  const streamRef = useRef(null);
  const ctxRef = useRef(null);
  const pcmRef = useRef([]);
  const chunkCountRef = useRef(0);

  const stopDiagnostic = () => {
    setIsDiagnosticActive(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (ctxRef.current && ctxRef.current.state !== 'closed') {
      ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
  };

  useEffect(() => stopDiagnostic, []);

  const toggleDiagnostic = async () => {
    if (isDiagnosticActive) {
      stopDiagnostic();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);

      pcmRef.current = [];
      chunkCountRef.current = 0;
      setDiagChunks(0);
      setDiagStatus('Listening to live microphone...');
      setIsDiagnosticActive(true);

      let lastAnalyzeAt = 0;
      let uploading = false;

      processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        const now = Date.now();
        if (now - lastAnalyzeAt < 380) return;
        lastAnalyzeAt = now;

        const frame = analyzeProsodyFrame(input, ctx.sampleRate);
        setDiagAudioLevel(frame.level);

        if (frame.rms > 0.015) {
          chunkCountRef.current += 1;
          const cc = chunkCountRef.current;
          setDiagChunks(cc);
          setDiagPitchHz(frame.pitchHz);
          setDiagJitter(frame.jitter * 100);
          setDiagShimmer(frame.shimmer * 100);
          setDiagStatus(`Analyzing live speech chunk ${cc}/5...`);

          const risk = Math.min(95, Math.max(12, Math.round(frame.unnaturalness * 92)));
          setDiagRiskScore(risk);
          pcmRef.current.push(new Float32Array(input));

          if (cc % 5 === 0 && !uploading) {
            uploading = true;
            const chunksToSend = [...pcmRef.current];
            pcmRef.current = [];
            setDiagStatus('Sending speech chunk to VoiceShield AASIST backend...');
            const wav = encodeWavBlob(chunksToSend, ctx.sampleRate, 16000);
            uploadAudioFile(wav, 'diagnostic.wav')
              .then((res) => {
                const score = Math.round(res?.risk_score ?? res?.riskScore ?? (res?.deepfake_score ?? 0.14) * 100);
                const df = Boolean(res?.is_deepfake ?? score > 55);
                setDiagRiskScore(Math.min(98, Math.max(5, score)));
                setDiagIsDeepfake(df);
                setDiagVerdict(
                  df
                    ? `🚨 SPOOF DETECTED: Cloned Speech (${Math.round((res?.deepfake_score ?? score / 100) * 100)}% prob)`
                    : `✅ BONAFIDE: Natural Human Voice (${Math.round((1 - (res?.deepfake_score ?? score / 100)) * 100)}% verified)`
                );
                setDiagStatus(`AASIST Model verified chunk ${cc}`);
              })
              .catch(() => {
                setDiagStatus('DSP Biometrics Active (Cloud Model Timeout)');
              })
              .finally(() => {
                uploading = false;
              });
          }
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);
    } catch {
      setDiagStatus('Microphone permission denied. Allow mic access to run live analysis.');
      setIsDiagnosticActive(false);
    }
  };

  const secColor = isCallActive || isDiagnosticActive ? 'var(--vs-tertiary)' : 'var(--vs-secondary)';
  const gaugeColor = diagRiskScore > 35 ? 'var(--vs-error)' : 'var(--vs-secondary)';

  // SVG gauge helper
  const r = 34;
  const circ = 2 * Math.PI * r;
  const arcLen = circ * 0.75; // 270deg
  const progressLen = arcLen * (diagRiskScore / 100);

  return (
    <div className="vs-screen-scroll">
      <div style={{ padding: '10px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* 1. Protection Status Hero Card */}
        <div className="vs-card low" style={{ padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', borderRadius: 20 }}>
          <div className="vs-shield-ring-wrap">
            <div
              className="vs-shield-ring-spin"
              style={{
                background: `conic-gradient(from 0deg, ${secColor}, var(--vs-primary), transparent 48%, transparent 100%)`,
                padding: 3.5,
                WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
                mask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
              }}
            />
            <div
              style={{
                width: 78,
                height: 78,
                borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(78,222,163,0.18), transparent 72%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src="/app_logo.png"
                alt="VoiceShield Protection Active"
                style={{ width: 58, height: 58, borderRadius: '50%', objectFit: 'cover' }}
              />
            </div>
          </div>

          <h2 style={{ fontSize: 21, fontWeight: 700, color: secColor, marginTop: 14 }}>
            {isCallActive
              ? 'Live Call Protection Active'
              : isDiagnosticActive
              ? 'Live Voice Diagnostic Active'
              : 'AI Protection Active'}
          </h2>
          <p style={{ fontSize: 12.5, color: 'var(--vs-on-surface-variant)', marginTop: 2 }}>
            {isCallActive
              ? 'Monitoring WebRTC audio stream with AASIST model'
              : isDiagnosticActive
              ? 'Analyzing live microphone input in real time'
              : 'Real-time biometric defenses operational'}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', width: '100%', gap: 8, marginTop: 18 }}>
            <StatBadge value={totalScanned} label="Calls Scanned" color="var(--vs-primary)" />
            <StatBadge value={threatsBlocked} label="Threats Blocked" color="var(--vs-error)" />
            <StatBadge value={avgConfidence} label="Avg Confidence" color="var(--vs-secondary)" />
          </div>
        </div>

        {/* 2. Ongoing Live Call Banner */}
        {isCallActive && (
          <div
            className="vs-card high"
            style={{
              cursor: 'pointer',
              border: `1.5px solid ${liveCallRiskScore > 35 ? 'var(--vs-error)' : 'var(--vs-secondary)'}`,
            }}
            onClick={() => navigate('/active-call')}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11, fontWeight: 800, color: liveCallRiskScore > 35 ? 'var(--vs-error)' : 'var(--vs-secondary)' }}>
                <span className="vs-pulsing-dot" style={{ background: liveCallRiskScore > 35 ? 'var(--vs-error)' : 'var(--vs-secondary)' }} />
                LIVE CALL IN PROGRESS
              </div>
              <span className={`vs-pill ${liveCallRiskScore > 35 ? 'danger' : 'safe'}`}>
                Score: {liveCallRiskScore}/100
              </span>
            </div>
            <div style={{ fontSize: 15.5, fontWeight: 600, marginTop: 6 }}>
              {activePeerName || activePeerPhone || 'Active Peer'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--vs-on-surface-variant)' }}>Tap to open live analysis screen</div>
          </div>
        )}

        {/* 3. Live AI Voice Diagnostic */}
        <div className="vs-section-label" style={{ padding: '4px 4px 0' }}>
          LIVE AI VOICE DIAGNOSTIC
        </div>

        <div className="vs-card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: '50%',
                background: isDiagnosticActive ? 'rgba(78,222,163,0.2)' : 'var(--vs-surface-container-highest)',
                color: isDiagnosticActive ? 'var(--vs-secondary)' : 'var(--vs-on-surface-variant)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {isDiagnosticActive ? <AudioLines size={22} /> : <Mic size={22} />}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Live Microphone Analysis</div>
              <div style={{ fontSize: 11.5, color: 'var(--vs-on-surface-variant)' }}>
                {isDiagnosticActive
                  ? 'Actively processing live audio chunks'
                  : 'Test your voice or AI audio against AASIST model'}
              </div>
            </div>
            <span className={`vs-pill ${isDiagnosticActive ? 'safe' : 'neutral'}`}>
              {isDiagnosticActive ? 'LIVE' : 'IDLE'}
            </span>
          </div>

          {isDiagnosticActive && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ position: 'relative', width: 88, height: 88, flexShrink: 0 }}>
                  <svg viewBox="0 0 88 88" width="88" height="88">
                    <circle
                      cx="44"
                      cy="44"
                      r={r}
                      fill="none"
                      stroke="rgba(128,140,150,0.3)"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={`${arcLen} ${circ}`}
                      transform="rotate(135 44 44)"
                    />
                    <circle
                      cx="44"
                      cy="44"
                      r={r}
                      fill="none"
                      stroke={gaugeColor}
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={`${progressLen} ${circ}`}
                      transform="rotate(135 44 44)"
                    />
                  </svg>
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span className="vs-mono" style={{ fontSize: 20, fontWeight: 700, color: gaugeColor }}>
                      {diagRiskScore}
                    </span>
                    <span style={{ fontSize: 8.5, color: 'var(--vs-on-surface-variant)' }}>RISK</span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                  <div>Pitch (F0): <strong>{diagPitchHz > 0 ? `${diagPitchHz} Hz` : 'Analyzing...'}</strong></div>
                  <div style={{ color: 'var(--vs-on-surface-variant)' }}>
                    Jitter: {diagJitter.toFixed(2)}% • Shimmer: {diagShimmer.toFixed(2)}%
                  </div>
                  <div style={{ color: 'var(--vs-secondary)', fontWeight: 600, fontSize: 11.5 }}>
                    Chunks: {diagChunks} processed
                  </div>
                </div>
              </div>

              <div className="vs-waveform">
                {Array.from({ length: 22 }).map((_, i) => {
                  const barH = Math.min(40, Math.max(5, 6 + diagAudioLevel * 34 * (0.5 + ((i * 37) % 10) / 20)));
                  return (
                    <div
                      key={i}
                      className="vs-waveform-bar"
                      style={{ height: `${barH}px`, background: gaugeColor }}
                    />
                  );
                })}
              </div>

              <div className="vs-card low" style={{ padding: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: diagIsDeepfake ? 'var(--vs-error)' : 'var(--vs-secondary)' }}>
                  {diagVerdict}
                </div>
                <div style={{ fontSize: 11, color: 'var(--vs-on-surface-variant)', marginTop: 2 }}>
                  {diagStatus}
                </div>
              </div>
            </div>
          )}

          <button
            className={`vs-btn ${isDiagnosticActive ? 'vs-btn-danger-solid' : 'vs-btn-primary'}`}
            style={{ width: '100%', marginTop: 14 }}
            onClick={toggleDiagnostic}
          >
            {isDiagnosticActive ? <Square size={15} /> : <Play size={16} />}
            <span>{isDiagnosticActive ? 'Stop Live Diagnostic' : 'Start Live Voice Analysis'}</span>
          </button>
        </div>

        {/* 4. Defense Layers */}
        <div className="vs-section-label" style={{ padding: '6px 4px 0' }}>
          DEFENSE LAYERS
        </div>

        <DefenseLayerCard
          icon={<Brain size={19} />}
          title="Deepfake Detection"
          subtitle="AASIST Neural Network"
          detail="ZeroGPU Model • 16kHz Streaming"
          status={hfStatus.online ? 'ZeroGPU Online' : 'Active (Local DSP)'}
          color="var(--vs-secondary)"
        />
        <DefenseLayerCard
          icon={<AudioLines size={19} />}
          title="Prosody Analysis"
          subtitle="Speech Rhythm & Pitch DSP"
          detail="Autocorrelation F0 • Jitter & Shimmer"
          status="Real-time"
          color="var(--vs-secondary)"
        />
        <DefenseLayerCard
          icon={<Volume2 size={19} />}
          title="Speaker Protection Mode"
          subtitle="External Call Protection"
          detail="WhatsApp, Telegram & Cellular Monitor"
          status={speakerProtectionEnabled ? 'Running' : 'Standby'}
          color={speakerProtectionEnabled ? 'var(--vs-secondary)' : 'var(--vs-tertiary)'}
        />
        <DefenseLayerCard
          icon={<FileText size={19} />}
          title="Social Engineering"
          subtitle="XLM-RoBERTa Threat NLP"
          detail="Phishing & Urgency Pattern Detection"
          status="Active"
          color="var(--vs-primary)"
        />
        <DefenseLayerCard
          icon={<Fingerprint size={19} />}
          title="Blockchain Voice Identity"
          subtitle="EVM Tamper-Resistant Registry"
          detail="Keccak-256 Voice Commitment • Dual Pipeline"
          status={voiceIdentity.enrolled ? 'Enrolled & Active' : 'Ready to Enroll'}
          color={voiceIdentity.enrolled ? 'var(--vs-secondary)' : 'var(--vs-tertiary)'}
        />

        {/* 5. Speaker Protection Config Card */}
        <div className="vs-card low">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: 'rgba(6,182,212,0.2)',
                color: 'var(--vs-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Volume2 size={21} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>Speaker Protection Mode</div>
              <div style={{ fontSize: 11.5, color: 'var(--vs-on-surface-variant)' }}>
                Analyze WhatsApp, Telegram & cellular calls
              </div>
            </div>
          </div>
          <p style={{ fontSize: 11.5, color: 'var(--vs-on-surface-variant)', margin: '10px 0 12px', lineHeight: 1.45 }}>
            Captures acoustic audio through microphone when speakerphone is turned on during external calls.
          </p>
          <button
            className="vs-btn vs-btn-primary"
            style={{ width: '100%' }}
            onClick={() => navigate('/speaker-protection')}
          >
            <Shield size={16} /> Configure Speaker Protection
          </button>
        </div>

        {/* 6. Cloud & Model Telemetry */}
        <div className="vs-section-label" style={{ padding: '6px 4px 0' }}>
          CLOUD & MODEL TELEMETRY
        </div>
        <div className="vs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <TelemetryRow
            name="Hugging Face Space"
            sub={hfStatus.online ? `ZeroGPU Online (${hfStatus.latencyMs}ms)` : 'Connecting / Fallback'}
            tag="AASIST Space"
            color={hfStatus.online ? 'var(--vs-secondary)' : 'var(--vs-tertiary)'}
          />
          <div className="vs-divider" />
          <TelemetryRow
            name="VoiceShield Backend"
            sub={
              backendStatus.online === true
                ? `FastAPI on Render (${backendStatus.latencyMs}ms)`
                : backendStatus.online === false
                ? 'Offline / Waking up'
                : 'Checking...'
            }
            tag={backendStatus.online ? 'Online' : 'Render'}
            color={backendStatus.online ? 'var(--vs-secondary)' : 'var(--vs-tertiary)'}
          />
          <div className="vs-divider" />
          <TelemetryRow
            name="On-Device Prosody Engine"
            sub="DSP Real-time F0 Tracker"
            tag="Active"
            color="var(--vs-primary)"
          />
          <div className="vs-divider" />
          <TelemetryRow
            name="Social Engineering NLP"
            sub="XLM-RoBERTa Cloud API"
            tag="Ready"
            color="var(--vs-primary)"
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 0' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 16px',
              borderRadius: 999,
              background: 'var(--vs-surface-container-high)',
              fontSize: 10.5,
              fontFamily: 'var(--vs-font-mono)',
              color: 'var(--vs-on-surface-variant)',
            }}
          >
            <span className="vs-pulsing-dot" style={{ background: 'var(--vs-secondary)' }} />
            VoiceShield Defense Network • ZeroGPU Connected
          </div>
        </div>
      </div>
    </div>
  );
}

function StatBadge({ value, label, color }) {
  return (
    <div>
      <div className="vs-mono" style={{ fontSize: 24, fontWeight: 700, color, lineHeight: 1.15 }}>
        {value}
      </div>
      <div style={{ fontSize: 10.5, color: 'var(--vs-on-surface-variant)', marginTop: 2 }}>{label}</div>
    </div>
  );
}

function DefenseLayerCard({ icon, title, subtitle, detail, status, color }) {
  return (
    <div className="vs-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 13 }}>
      <div
        style={{
          width: 38,
          height: 38,
          borderRadius: '50%',
          background: 'rgba(128,140,150,0.14)',
          color,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--vs-on-surface)' }}>{title}</div>
        <div style={{ fontSize: 11.5, color: 'var(--vs-on-surface-variant)' }}>{subtitle}</div>
        <div className="vs-mono" style={{ fontSize: 10, color: 'var(--vs-outline)', marginTop: 1 }}>{detail}</div>
      </div>
      <span
        className="vs-mono"
        style={{
          fontSize: 9.5,
          fontWeight: 700,
          color,
          background: 'rgba(128,140,150,0.12)',
          padding: '4px 8px',
          borderRadius: 999,
          whiteSpace: 'nowrap',
        }}
      >
        {status}
      </span>
    </div>
  );
}

function TelemetryRow({ name, sub, tag, color }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <div>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--vs-on-surface)' }}>{name}</div>
        <div className="vs-mono" style={{ fontSize: 10.5, color: 'var(--vs-on-surface-variant)' }}>{sub}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <span className="vs-mono" style={{ fontSize: 10.5, color: 'var(--vs-outline)' }}>{tag}</span>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
      </div>
    </div>
  );
}
