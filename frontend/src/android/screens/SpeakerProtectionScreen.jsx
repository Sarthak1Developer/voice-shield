import { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Volume2,
  Mic,
  PauseCircle,
  Phone,
  Brain,
  Shield,
  CheckCircle2,
  XCircle,
  Info,
  AlertTriangle,
  Download,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAndroidStore } from '../../context/AndroidStoreContext';

export default function SpeakerProtectionScreen({ onOpenInstallModal }) {
  const navigate = useNavigate();
  const { speakerProtectionEnabled, setSpeakerProtection } = useAndroidStore();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [micGranted, setMicGranted] = useState(false);
  const [notifGranted, setNotifGranted] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  useEffect(() => {
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' })
        .then((res) => setMicGranted(res.state === 'granted'))
        .catch(() => {});
    }
  }, []);

  const requestMic = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicGranted(true);
      setSpeakerProtection(true);
    } catch {
      setMicGranted(false);
    }
  };

  const requestNotif = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifGranted(perm === 'granted');
  };

  const handleToggle = () => {
    if (!speakerProtectionEnabled) {
      setSpeakerProtection(true);
      if (!micGranted) requestMic();
    } else {
      setSpeakerProtection(false);
      setIsAnalyzing(false);
    }
  };

  const steps = [
    { Icon: Phone, text: 'Receive a call on any app (WhatsApp, Telegram, etc.)' },
    { Icon: Volume2, text: 'Enable speakerphone on the calling app' },
    { Icon: Mic, text: 'VoiceShield captures audio through microphone' },
    { Icon: Brain, text: 'AI analyzes voice for deepfake signals' },
    { Icon: Shield, text: 'Real-time risk score displayed as overlay' },
  ];

  return (
    <div className="vs-screen-scroll no-nav">
      <div style={{ padding: '12px 16px 32px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="vs-icon-btn" onClick={() => navigate(-1)}>
            <ArrowLeft size={21} />
          </button>
          <h2 style={{ fontSize: 21, fontWeight: 700 }}>Speaker Protection</h2>
        </div>

        {/* Hero Toggle Card */}
        <div className="vs-card low" style={{ padding: 22, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
          <div
            style={{
              width: 80,
              height: 80,
              borderRadius: '50%',
              background: speakerProtectionEnabled
                ? 'radial-gradient(circle, rgba(78,222,163,0.32), transparent 72%)'
                : 'radial-gradient(circle, var(--vs-surface-container-high), transparent 72%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: speakerProtectionEnabled ? 'var(--vs-secondary)' : 'var(--vs-on-surface-variant)',
            }}
          >
            <Volume2 size={38} />
          </div>

          <h3 style={{ fontSize: 22, fontWeight: 700, color: speakerProtectionEnabled ? 'var(--vs-secondary)' : 'var(--vs-on-surface-variant)', marginTop: 12 }}>
            {speakerProtectionEnabled ? 'Protection Active' : 'Protection Disabled'}
          </h3>
          <p style={{ fontSize: 13, color: 'var(--vs-on-surface-variant)', marginTop: 2 }}>
            Acoustic Call Analysis Mode
          </p>

          <button
            className={`vs-switch ${speakerProtectionEnabled ? 'on' : ''}`}
            onClick={handleToggle}
            style={{ marginTop: 18 }}
            aria-label="Toggle Speaker Protection"
          >
            <span className="vs-switch-thumb" />
          </button>

          {speakerProtectionEnabled && (
            <>
              <div
                style={{
                  marginTop: 14,
                  padding: '6px 12px',
                  borderRadius: 10,
                  border: `1px solid ${isAnalyzing ? 'var(--vs-error)' : 'var(--vs-secondary)'}`,
                  background: isAnalyzing ? 'rgba(147,0,10,0.28)' : 'rgba(0,165,114,0.2)',
                  color: isAnalyzing ? 'var(--vs-error)' : 'var(--vs-secondary)',
                  fontSize: 11.5,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {isAnalyzing ? <Mic size={14} /> : <PauseCircle size={14} />}
                {isAnalyzing ? 'Actively Analyzing Call' : 'Standby (Auto-detects calls)'}
              </div>

              <button
                className="vs-btn vs-btn-outline"
                style={{
                  width: '100%',
                  marginTop: 12,
                  borderColor: isAnalyzing ? 'var(--vs-error)' : 'var(--vs-secondary)',
                  color: isAnalyzing ? 'var(--vs-error)' : 'var(--vs-secondary)',
                }}
                onClick={() => setIsAnalyzing((v) => !v)}
              >
                {isAnalyzing ? 'Return to Standby' : 'Force Test / Start Analysis'}
              </button>
            </>
          )}
        </div>

        {/* Native Overlay Notice (links straight to APK install!) */}
        <div
          className="vs-card high"
          style={{ border: '1px solid rgba(78,222,163,0.45)', display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--vs-secondary)', fontWeight: 700, fontSize: 13.5 }}>
            <AlertTriangle size={18} /> Android Floating Overlay Permission
          </div>
          <p style={{ fontSize: 12, color: 'var(--vs-on-surface-variant)', lineHeight: 1.45 }}>
            System-wide WhatsApp, Telegram & cellular call auto-detection with a floating overlay requires the original Android APK installed on your device.
          </p>
          <button className="vs-btn vs-btn-secondary" style={{ width: '100%', padding: '9px 14px', fontSize: 13 }} onClick={onOpenInstallModal}>
            <Download size={15} /> Install Original VoiceShield APK
          </button>
        </div>

        {/* How It Works */}
        <div className="vs-card">
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 10 }}>How It Works</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {steps.map(({ Icon, text }, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: 'rgba(6,182,212,0.2)',
                    color: 'var(--vs-primary)',
                    fontSize: 11.5,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </div>
                <Icon size={17} style={{ color: 'var(--vs-primary)', flexShrink: 0 }} />
                <span style={{ fontSize: 12.5, color: 'var(--vs-on-surface-variant)' }}>{text}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Permissions */}
        <div className="vs-card">
          <div className="vs-section-label" style={{ marginBottom: 10 }}>REQUIRED PERMISSIONS</div>
          <PermRow name="Microphone Access" granted={micGranted} onClick={requestMic} />
          <div className="vs-divider" />
          <PermRow name="Display Over Apps (APK Only)" granted={false} onClick={onOpenInstallModal} actionLabel="Install APK" />
          <div className="vs-divider" />
          <PermRow name="Notifications" granted={notifGranted} onClick={requestNotif} />
        </div>

        {/* Important notice */}
        <div className="vs-card" style={{ background: 'rgba(255,129,122,0.08)', display: 'flex', gap: 10 }}>
          <Info size={19} style={{ color: 'var(--vs-tertiary)', flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--vs-tertiary)' }}>Important</div>
            <p style={{ fontSize: 12, color: 'var(--vs-on-surface-variant)', marginTop: 2, lineHeight: 1.45 }}>
              VoiceShield does not access any app's private audio stream. It analyzes sound captured acoustically through the device microphone when speakerphone is enabled.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PermRow({ name, granted, onClick, actionLabel }) {
  return (
    <button
      onClick={granted ? undefined : onClick}
      style={{
        width: '100%',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '10px 0',
        textAlign: 'left',
      }}
    >
      <span style={{ fontSize: 13.5, color: 'var(--vs-on-surface)' }}>{name}</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: granted ? 'var(--vs-secondary)' : 'var(--vs-error)' }}>
        {granted ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
        {granted ? 'Granted' : actionLabel || 'Required'}
      </span>
    </button>
  );
}
