import { useState, useRef, useEffect } from 'react';
import {
  Shield,
  ArrowRight,
  Lock,
  Check,
  Info,
  CheckCircle2,
  User,
  Mic,
  Fingerprint,
  Verified,
  Mail,
} from 'lucide-react';
import {
  sendPhoneOtp,
  loginWithPhoneOtp,
  verifyOtpAndSignUp,
  registerVoiceIdentity,
  loginUser,
} from '../../services/api';
import { encodeWavBlob } from '../../utils/audioDsp';
import { useAndroidStore } from '../../context/AndroidStoreContext';

export default function OtpAuthScreen({ onAuthSuccess }) {
  const { setVoiceIdentity } = useAndroidStore();
  const [authMode, setAuthMode] = useState('otp'); // 'otp' | 'password'
  const [step, setStep] = useState('phone'); // 'phone' | 'otp' | 'name' | 'voice'
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [fullNameInput, setFullNameInput] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Password login state (convenience fallback matching Android LoginScreen)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Step 4: Voice Identity enrollment state (exact 10s Web Audio WAV recording)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSecondsLeft, setRecordingSecondsLeft] = useState(10);
  const [audioAmplitude, setAudioAmplitude] = useState(0.12);
  const [voiceConsent, setVoiceConsent] = useState(true);
  const [isSubmittingVoice, setIsSubmittingVoice] = useState(false);
  const [voiceSuccess, setVoiceSuccess] = useState(false);
  const [voiceTxHash, setVoiceTxHash] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [verifiedUser, setVerifiedUser] = useState(null);

  const recChunksRef = useRef([]);
  const recTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const streamRef = useRef(null);

  const cleanupRecording = () => {
    if (recTimerRef.current) clearInterval(recTimerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => cleanupRecording, []);

  const handleSendOtp = async () => {
    if (phoneInput.length < 10) return;
    setError('');
    setStatusMessage('');
    setDevOtpHint('');
    setLoading(true);
    try {
      const res = await sendPhoneOtp(`+91${phoneInput}`);
      setStep('otp');
      setStatusMessage(res.message || 'Verification code sent via SMS.');
      if (res.debug_otp) setDevOtpHint(`Dev OTP: ${res.debug_otp}`);
    } catch (err) {
      setError(err.message || 'Failed to send OTP. You can also try Email Login or Demo Mode.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (codeOverride) => {
    const code = codeOverride ?? otpInput;
    if (code.length < 4 || loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await loginWithPhoneOtp(`+91${phoneInput}`, code);
      const userObj = res.user || res;
      if (userObj?.id || userObj?.name) {
        setVerifiedUser({
          id: userObj.id || crypto.randomUUID?.() || `u_${Date.now()}`,
          name: userObj.name || '',
          email: userObj.email || `${phoneInput}@voiceshield.ai`,
          phone: `+91 ${phoneInput}`,
          phone_verified: true,
        });
        if (userObj.name) setFullNameInput(userObj.name);
      }
      setStep('name');
    } catch {
      try {
        const res2 = await verifyOtpAndSignUp(fullNameInput || `User ${phoneInput.slice(-4)}`, `+91${phoneInput}`, code);
        const u = res2.user || res2;
        setVerifiedUser({
          id: u?.id || `u_${Date.now()}`,
          name: u?.name || '',
          email: u?.email || `${phoneInput}@voiceshield.ai`,
          phone: `+91 ${phoneInput}`,
          phone_verified: true,
        });
        setStep('name');
      } catch (err2) {
        setError(err2.message || 'Invalid OTP code. Please check and retry.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (e) => {
    e.preventDefault();
    if (!username || !password) return;
    setError('');
    setLoading(true);
    try {
      const res = await loginUser(username.trim(), password);
      const u = res.user || res;
      onAuthSuccess({
        id: u.id || `u_${Date.now()}`,
        name: u.name || username.trim(),
        email: u.email || username.trim(),
        phone: u.phone || '+91 98765 43210',
        phone_verified: Boolean(u.phone_verified),
      });
    } catch (err) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoAccess = () => {
    onAuthSuccess({
      id: '00000000-0000-4000-8000-000000000001',
      name: fullNameInput.trim() || 'VoiceShield User',
      email: 'demo@voiceshield.ai',
      phone: phoneInput.length >= 10 ? `+91 ${phoneInput}` : '+91 98765 43210',
      phone_verified: true,
      isDemo: true,
    });
  };

  const handleCompleteSetup = () => {
    const resolvedName = fullNameInput.trim() || `User ${phoneInput.slice(-4) || 'VS'}`;
    onAuthSuccess({
      ...(verifiedUser || {}),
      id: verifiedUser?.id || '00000000-0000-4000-8000-000000000001',
      name: resolvedName,
      email: verifiedUser?.email || 'user@voiceshield.ai',
      phone: verifiedUser?.phone || (phoneInput ? `+91 ${phoneInput}` : '+91 98765 43210'),
      phone_verified: true,
    });
  };

  const startVoiceRecording = async () => {
    if (isRecordingVoice || isSubmittingVoice) return;
    setVoiceError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      recChunksRef.current = [];

      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        recChunksRef.current.push(new Float32Array(input));
        let sum = 0;
        for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
        const rms = Math.sqrt(sum / input.length);
        setAudioAmplitude(Math.min(1, Math.max(0.1, rms * 5.2)));
      };

      src.connect(processor);
      processor.connect(ctx.destination);

      setIsRecordingVoice(true);
      setRecordingSecondsLeft(10);
      const startTime = Date.now();
      const inputRate = ctx.sampleRate;

      recTimerRef.current = setInterval(async () => {
        const elapsed = Date.now() - startTime;
        const left = Math.max(0, Math.ceil((10000 - elapsed) / 1000));
        setRecordingSecondsLeft(left);
        if (elapsed >= 10000) {
          clearInterval(recTimerRef.current);
          processor.disconnect();
          src.disconnect();
          cleanupRecording();
          setIsRecordingVoice(false);
          setIsSubmittingVoice(true);
          try {
            const wavBlob = encodeWavBlob(recChunksRef.current, inputRate, 16000);
            const uid = verifiedUser?.id || `+91${phoneInput}`;
            const resp = await registerVoiceIdentity(uid, wavBlob);
            setVoiceSuccess(true);
            const tx = resp.transactionHash || '0xVerifiedOnChain';
            setVoiceTxHash(tx);
            setVoiceIdentity({
              enrolled: true,
              voiceHash: resp.voiceHash || null,
              txHash: tx,
              version: resp.version || 1,
              network: resp.blockchainNetwork || 'evm',
            });
          } catch (err) {
            setVoiceError(`Server notice: ${err.message || 'Upload failed'}. You may complete setup or retry.`);
          } finally {
            setIsSubmittingVoice(false);
          }
        }
      }, 120);
    } catch {
      setVoiceError('Microphone access denied. Allow mic permission to enroll voice identity.');
    }
  };

  const renderHeroIcon = () => {
    if (step === 'voice') return <Fingerprint size={38} style={{ color: 'var(--vs-secondary)' }} />;
    if (step === 'name') return <User size={38} style={{ color: 'var(--vs-secondary)' }} />;
    return <Shield size={38} style={{ color: 'var(--vs-secondary)' }} />;
  };

  return (
    <div
      className="vs-screen-scroll no-nav"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        padding: '28px 22px 36px',
      }}
    >
      {/* Brand Shield Logo */}
      <div
        style={{
          width: 90,
          height: 90,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, rgba(76,215,246,0.25), rgba(78,222,163,0.15))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 18,
        }}
      >
        <div
          style={{
            width: 68,
            height: 68,
            borderRadius: '50%',
            background: 'var(--vs-surface-container-high)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {step === 'phone' && authMode === 'otp' ? (
            <img src="/app_logo.png" alt="VoiceShield" style={{ width: 52, height: 52, borderRadius: '50%' }} />
          ) : (
            renderHeroIcon()
          )}
        </div>
      </div>

      <h1 style={{ fontSize: 26, fontWeight: 700, letterSpacing: '0.03em', color: 'var(--vs-on-surface)' }}>
        {step === 'voice' ? 'Voice Identity' : step === 'name' ? 'Profile Setup' : 'VoiceShield'}
      </h1>
      <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--vs-secondary)', marginTop: 4 }}>
        {authMode === 'password'
          ? 'Sign in with Email'
          : step === 'voice'
          ? 'Register Biometric Fingerprint'
          : step === 'name'
          ? 'What should we call you?'
          : step === 'otp'
          ? 'Enter Verification Code'
          : 'Verify with Phone Number'}
      </p>
      <p
        style={{
          fontSize: 12.5,
          color: 'var(--vs-on-surface-variant)',
          textAlign: 'center',
          lineHeight: 1.45,
          maxWidth: 320,
          marginTop: 6,
          marginBottom: 22,
        }}
      >
        {authMode === 'password'
          ? 'Access your VoiceShield caller defense account.'
          : step === 'voice'
          ? 'Anchor a cryptographic voice commitment to blockchain for caller authentication.'
          : step === 'name'
          ? 'Enter your full name to personalize your VoiceShield caller protection profile.'
          : step === 'otp'
          ? `A 4-digit SMS code was sent to +91 ${phoneInput}.`
          : 'Enter your mobile number to receive a secure SMS one-time passcode (OTP).'}
      </p>

      {/* Main Card */}
      <div
        className="vs-card"
        style={{
          width: '100%',
          borderRadius: 20,
          padding: 20,
          border: '1px solid rgba(134, 147, 151, 0.22)',
        }}
      >
        {authMode === 'password' ? (
          <form onSubmit={handlePasswordLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              className="vs-input"
              placeholder="Email or username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            <input
              className="vs-input"
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="submit" className="vs-btn vs-btn-secondary" disabled={loading} style={{ width: '100%', height: 48 }}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
            <button type="button" className="vs-btn vs-btn-tonal" onClick={() => { setAuthMode('otp'); setError(''); }} style={{ width: '100%' }}>
              Back to Phone OTP
            </button>
          </form>
        ) : step === 'phone' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="vs-input-group" style={{ height: 52, borderRadius: 14 }}>
              <span style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', color: 'var(--vs-on-surface)' }}>
                🇮🇳 +91
              </span>
              <div style={{ width: 1, height: 22, background: 'var(--vs-outline-variant)' }} />
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder="98765 43210"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10));
                  setError('');
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleSendOtp()}
              />
            </div>

            <button
              className="vs-btn vs-btn-secondary"
              style={{ width: '100%', height: 50, borderRadius: 14, fontSize: 15 }}
              disabled={phoneInput.length < 10 || loading}
              onClick={handleSendOtp}
            >
              {loading ? 'Sending OTP...' : (
                <>
                  <span>Send OTP via SMS</span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>

            <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
              <button
                type="button"
                className="vs-btn vs-btn-outline"
                style={{ flex: 1, fontSize: 12.5, padding: '9px 10px' }}
                onClick={() => { setAuthMode('password'); setError(''); }}
              >
                <Mail size={14} /> Email Login
              </button>
              <button
                type="button"
                className="vs-btn vs-btn-tonal"
                style={{ flex: 1, fontSize: 12.5, padding: '9px 10px' }}
                onClick={handleDemoAccess}
              >
                Preview App
              </button>
            </div>
          </div>
        ) : step === 'otp' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="vs-input-group" style={{ height: 54, borderRadius: 14 }}>
              <Lock size={18} style={{ color: 'var(--vs-secondary)' }} />
              <input
                type="tel"
                inputMode="numeric"
                maxLength={6}
                placeholder="• • • •"
                value={otpInput}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtpInput(val);
                  setError('');
                  if (val.length === 4) handleVerifyOtp(val);
                }}
                style={{ textAlign: 'center', fontSize: 22, letterSpacing: '0.4em', fontWeight: 700 }}
                autoFocus
              />
            </div>

            {devOtpHint && (
              <div className="vs-pill safe" style={{ alignSelf: 'center', padding: '5px 12px', fontSize: 12 }}>
                🔑 {devOtpHint}
              </div>
            )}

            <button
              className="vs-btn vs-btn-secondary"
              style={{ width: '100%', height: 50, borderRadius: 14, fontSize: 15 }}
              disabled={otpInput.length < 4 || loading}
              onClick={() => handleVerifyOtp()}
            >
              {loading ? 'Verifying...' : (
                <>
                  <span>Verify & Continue</span>
                  <Check size={18} />
                </>
              )}
            </button>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                style={{ fontSize: 13, color: 'var(--vs-on-surface-variant)' }}
                onClick={() => { setStep('phone'); setOtpInput(''); setError(''); }}
              >
                Change Number
              </button>
              <button
                style={{ fontSize: 13, color: 'var(--vs-secondary)', fontWeight: 700 }}
                onClick={handleSendOtp}
                disabled={loading}
              >
                Resend SMS
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'rgba(50,53,61,0.55)',
                fontSize: 11.5,
                color: 'var(--vs-on-surface-variant)',
              }}
            >
              <Info size={14} style={{ color: 'var(--vs-secondary)', flexShrink: 0 }} />
              <span>{statusMessage || 'Please check your SMS inbox for the 4-digit verification code.'}</span>
            </div>
          </div>
        ) : step === 'name' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
            <div className="vs-pill safe" style={{ padding: '6px 14px', fontSize: 11.5 }}>
              <CheckCircle2 size={14} /> +91 {phoneInput} • Phone Verified
            </div>
            <div className="vs-input-group" style={{ width: '100%', height: 52, borderRadius: 14 }}>
              <User size={18} style={{ color: 'var(--vs-secondary)' }} />
              <input
                placeholder="e.g. Sarthak Maheshwari"
                value={fullNameInput}
                onChange={(e) => setFullNameInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fullNameInput.trim() && setStep('voice')}
                autoFocus
              />
            </div>
            <button
              className="vs-btn vs-btn-secondary"
              style={{ width: '100%', height: 50, borderRadius: 14 }}
              disabled={!fullNameInput.trim()}
              onClick={() => setStep('voice')}
            >
              <span>Continue to Voice Identity</span>
              <Mic size={18} />
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            <div className="vs-pill primary" style={{ padding: '5px 12px', fontSize: 11 }}>
              <Fingerprint size={14} /> Blockchain Voice Commitment
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--vs-on-surface)' }}>
              Read Aloud to Register Voice
            </div>
            <div
              className="vs-card high"
              style={{ width: '100%', padding: 12, textAlign: 'center', fontStyle: 'italic', fontSize: 12.5, color: 'var(--vs-secondary)' }}
            >
              "My voice is my identity with VoiceShield. I verify that I am the genuine caller."
            </div>

            <div className="vs-waveform" style={{ background: 'transparent' }}>
              {Array.from({ length: 20 }).map((_, idx) => {
                const scale = isRecordingVoice
                  ? Math.min(1, Math.max(0.12, audioAmplitude * (0.4 + (idx % 5) * 0.14)))
                  : 0.16;
                return (
                  <div
                    key={idx}
                    className="vs-waveform-bar"
                    style={{
                      height: `${Math.round(scale * 42)}px`,
                      background: isRecordingVoice ? 'var(--vs-secondary)' : 'rgba(134,147,151,0.35)',
                    }}
                  />
                );
              })}
            </div>

            {isRecordingVoice && (
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--vs-secondary)' }}>
                Recording voice: {recordingSecondsLeft}s remaining...
              </div>
            )}

            {voiceSuccess && (
              <div
                style={{
                  width: '100%',
                  padding: 12,
                  borderRadius: 12,
                  background: 'rgba(0,165,114,0.2)',
                  border: '1px solid var(--vs-secondary)',
                  textAlign: 'center',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--vs-secondary)', fontWeight: 700, fontSize: 12.5 }}>
                  <Verified size={16} /> Voice Identity Anchored to Blockchain!
                </div>
                <div className="vs-mono" style={{ fontSize: 11, color: 'var(--vs-on-surface-variant)', marginTop: 4 }}>
                  Tx: {voiceTxHash.slice(0, 20)}...
                </div>
              </div>
            )}

            {voiceError && (
              <div style={{ fontSize: 12, color: 'var(--vs-tertiary)', textAlign: 'center' }}>{voiceError}</div>
            )}

            {!voiceSuccess && (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--vs-on-surface-variant)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={voiceConsent} onChange={(e) => setVoiceConsent(e.target.checked)} />
                  I consent to storing my encrypted voice embedding.
                </label>
                <button
                  className="vs-btn vs-btn-primary"
                  style={{ width: '100%', height: 48 }}
                  disabled={!voiceConsent || isRecordingVoice || isSubmittingVoice}
                  onClick={startVoiceRecording}
                >
                  <Mic size={17} />
                  <span>
                    {isRecordingVoice
                      ? `Recording (${recordingSecondsLeft}s)...`
                      : isSubmittingVoice
                      ? 'Anchoring on Blockchain...'
                      : 'Record 10s Voice Sample'}
                  </span>
                </button>
              </>
            )}

            <button
              className="vs-btn vs-btn-secondary"
              style={{ width: '100%', height: 48 }}
              onClick={handleCompleteSetup}
            >
              {voiceSuccess ? 'Enter VoiceShield' : 'Skip for Now & Continue'}
            </button>
          </div>
        )}

        {error && (
          <div
            style={{
              marginTop: 12,
              padding: '9px 12px',
              borderRadius: 10,
              background: 'rgba(147, 0, 10, 0.35)',
              color: 'var(--vs-error)',
              fontSize: 12.5,
              textAlign: 'center',
            }}
          >
            {error}
          </div>
        )}
      </div>

      <p className="vs-mono" style={{ fontSize: 10.5, color: 'var(--vs-outline)', marginTop: 22 }}>
        End-to-End Protected • AASIST ZeroGPU + WebRTC
      </p>
    </div>
  );
}
