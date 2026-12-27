import { useState } from 'react';
import { ArrowLeft, Phone, Delete } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const KEYS = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
];

export default function KeypadScreen({ onStartCall }) {
  const navigate = useNavigate();
  const [phoneNumber, setPhoneNumber] = useState('');

  return (
    <div
      className="vs-screen-scroll no-nav"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '10px 24px 36px',
        height: '100%',
      }}
    >
      {/* Top Back Bar */}
      <div style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8 }}>
        <button className="vs-icon-btn" onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeft size={21} />
        </button>
        <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--vs-on-surface)' }}>Dialpad</span>
      </div>

      {/* Number Display */}
      <div style={{ minHeight: 54, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px 0' }}>
        {phoneNumber ? (
          <div
            style={{
              fontSize: phoneNumber.length > 12 ? 24 : 32,
              fontWeight: 600,
              letterSpacing: '0.08em',
              color: 'var(--vs-on-surface)',
              textAlign: 'center',
              wordBreak: 'break-all',
            }}
          >
            {phoneNumber}
          </div>
        ) : (
          <div style={{ fontSize: 27, color: 'var(--vs-on-surface-variant)', opacity: 0.48 }}>
            Enter number
          </div>
        )}
      </div>

      {/* Dial Grid */}
      <div className="vs-dial-grid">
        {KEYS.map(([digit, letters]) => (
          <button
            key={digit}
            className="vs-dial-key"
            onClick={() => setPhoneNumber((p) => p + digit)}
            onContextMenu={(e) => {
              if (digit === '0') {
                e.preventDefault();
                setPhoneNumber((p) => p + '+');
              }
            }}
          >
            <span className="vs-dial-digit">{digit}</span>
            {letters && <span className="vs-dial-letters">{letters}</span>}
          </button>
        ))}
      </div>

      {/* Call & Backspace Row */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, marginTop: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
          <div style={{ width: 52 }} />
          <button
            onClick={() => phoneNumber.trim() && onStartCall(phoneNumber.trim(), 'Outgoing Call')}
            disabled={!phoneNumber.trim()}
            style={{
              width: 66,
              height: 66,
              borderRadius: '50%',
              background: 'var(--vs-secondary)',
              color: 'var(--vs-on-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: phoneNumber.trim() ? 1 : 0.32,
              boxShadow: phoneNumber.trim() ? '0 8px 24px rgba(78, 222, 163, 0.35)' : 'none',
            }}
            aria-label="Place Call"
          >
            <Phone size={28} />
          </button>
          <button
            className="vs-icon-btn"
            style={{ width: 52, height: 52, opacity: phoneNumber ? 1 : 0.3 }}
            disabled={!phoneNumber}
            onClick={() => setPhoneNumber((p) => p.slice(0, -1))}
            aria-label="Backspace"
          >
            <Delete size={24} />
          </button>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: 'var(--vs-on-surface-variant)' }}>
          <span className="vs-pulsing-dot" style={{ width: 6, height: 6, background: 'var(--vs-secondary)' }} />
          AI Protection will scan this call
        </div>
      </div>
    </div>
  );
}
