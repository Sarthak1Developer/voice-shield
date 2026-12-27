import { useState } from 'react';
import { X, RefreshCw, Download, ExternalLink, Smartphone, Globe, Save } from 'lucide-react';
import {
  CUSTOM_EMULATOR_STORAGE_KEY,
  GITHUB_RELEASES_URL,
  getEffectiveApkUrl,
  getEffectiveEmulatorUrl,
} from '../../config/appConfig';

export default function ApkEmulatorModal({ open, onClose }) {
  const [embedUrl, setEmbedUrl] = useState(() => getEffectiveEmulatorUrl());
  const [draftUrl, setDraftUrl] = useState(() => getEffectiveEmulatorUrl());
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(false);

  if (!open) return null;

  const apkUrl = getEffectiveApkUrl();
  const hasEmbed = Boolean(embedUrl && embedUrl.trim().startsWith('http'));

  const handleSave = () => {
    const cleaned = draftUrl.trim();
    try {
      if (cleaned) {
        localStorage.setItem(CUSTOM_EMULATOR_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(CUSTOM_EMULATOR_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
    setEmbedUrl(cleaned);
    setEditing(false);
    setReloadKey((k) => k + 1);
  };

  return (
    <div className="vs-emu-overlay" onClick={onClose}>
      <div className="vs-emu-shell" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="vs-emu-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'rgba(76, 215, 246, 0.16)',
                color: 'var(--vs-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Smartphone size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--vs-on-surface)', lineHeight: 1.2 }}>
                Live Android APK Emulator
              </div>
              <div className="vs-mono" style={{ fontSize: 10.5, color: 'var(--vs-on-surface-variant)' }}>
                {hasEmbed ? 'Cloud Android stream connected' : 'Configure Appetize.io embed URL'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {hasEmbed && (
              <button
                className="vs-icon-btn"
                onClick={() => setReloadKey((k) => k + 1)}
                title="Reload emulator"
              >
                <RefreshCw size={16} />
              </button>
            )}
            <button
              className="vs-icon-btn"
              onClick={() => {
                setDraftUrl(embedUrl);
                setEditing((v) => !v);
              }}
              title="Configure emulator URL"
            >
              <Globe size={16} />
            </button>
            <button className="vs-icon-btn" onClick={onClose} aria-label="Close emulator">
              <X size={19} />
            </button>
          </div>
        </div>

        {/* Optional inline URL editor */}
        {editing && (
          <div
            style={{
              padding: 12,
              background: 'var(--vs-surface-container-high)',
              borderBottom: '1px solid var(--vs-outline-variant)',
              display: 'flex',
              gap: 8,
            }}
          >
            <input
              type="url"
              className="vs-input"
              style={{ padding: '8px 12px', fontSize: 12.5 }}
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="https://appetize.io/embed/YOUR_PUBLIC_KEY?device=pixel8&osVersion=14.0"
            />
            <button className="vs-btn vs-btn-primary" style={{ padding: '8px 12px', fontSize: 12.5 }} onClick={handleSave}>
              <Save size={14} /> Save
            </button>
          </div>
        )}

        {/* Body */}
        <div className="vs-emu-body">
          {hasEmbed ? (
            <iframe
              key={reloadKey}
              src={embedUrl}
              title="VoiceShield Android APK Emulator"
              className="vs-emu-iframe"
              allow="microphone; camera; autoplay; clipboard-read; clipboard-write"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
            />
          ) : (
            <div style={{ padding: 24, maxWidth: 400, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
              <img
                src="/app_logo.png"
                alt="VoiceShield"
                style={{ width: 68, height: 68, borderRadius: 20, border: '1px solid rgba(76,215,246,0.4)' }}
              />
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--vs-on-surface)', marginBottom: 6 }}>
                  Connect Your Live APK Stream
                </h3>
                <p style={{ fontSize: 13, color: 'var(--vs-on-surface-variant)', lineHeight: 1.5 }}>
                  Browsers cannot execute raw Android <code className="vs-mono">.apk</code> bytecode locally. To stream the exact compiled binary in this tab, embed an Appetize.io URL — or continue using the full Android-faithful VoiceShield web app!
                </p>
              </div>

              <div
                className="vs-card"
                style={{ width: '100%', textAlign: 'left', fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <div className="vs-section-label">Quick Setup (2 Steps)</div>
                <p style={{ color: 'var(--vs-on-surface-variant)' }}>
                  <strong style={{ color: 'var(--vs-on-surface)' }}>1.</strong> Upload <code className="vs-mono">VoiceShield.apk</code> to{' '}
                  <a href="https://appetize.io/upload" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--vs-primary)', textDecoration: 'underline' }}>
                    appetize.io/upload
                  </a>.
                </p>
                <p style={{ color: 'var(--vs-on-surface-variant)' }}>
                  <strong style={{ color: 'var(--vs-on-surface)' }}>2.</strong> Paste the embed URL below (or set <code className="vs-mono">VITE_APPETIZE_URL</code> in Vercel).
                </p>
                <input
                  type="url"
                  className="vs-input"
                  style={{ fontSize: 12, padding: '9px 12px', marginTop: 4 }}
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  placeholder="https://appetize.io/embed/..."
                />
                <button
                  className="vs-btn vs-btn-primary"
                  style={{ width: '100%', padding: '9px 12px', fontSize: 13 }}
                  onClick={handleSave}
                  disabled={!draftUrl.trim().startsWith('http')}
                >
                  Load Live APK Emulator
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                <button className="vs-btn vs-btn-tonal" style={{ flex: 1, fontSize: 12.5 }} onClick={onClose}>
                  Use Web App
                </button>
                <a
                  href={apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download="VoiceShield.apk"
                  className="vs-btn vs-btn-secondary"
                  style={{ flex: 1, fontSize: 12.5, textDecoration: 'none' }}
                >
                  <Download size={14} /> Install APK
                </a>
              </div>
              <a
                href={GITHUB_RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: 11.5, color: 'var(--vs-outline)', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <ExternalLink size={12} /> View APK releases on GitHub
              </a>
            </div>
          )}
        </div>

        {/* Footer install strip */}
        <div
          style={{
            padding: '9px 14px',
            background: 'var(--vs-surface-container)',
            borderTop: '1px solid var(--vs-outline-variant)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            fontSize: 11.5,
          }}
        >
          <span style={{ color: 'var(--vs-on-surface-variant)' }}>Want full call interception on your phone?</span>
          <a
            href={apkUrl}
            target="_blank"
            rel="noopener noreferrer"
            download="VoiceShield.apk"
            className="vs-apk-popup-cta"
          >
            <Download size={12} /> Install APK
          </a>
        </div>
      </div>
    </div>
  );
}
