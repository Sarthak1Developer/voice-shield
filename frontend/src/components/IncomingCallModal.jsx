import { Phone, PhoneOff } from 'lucide-react';
import { useCall } from '../context/CallContext';

function IncomingCallModal() {
  const {
    isIncomingCall,
    incomingCallData,
    getContactNameByPhone,
    answerCall,
    declineCall,
  } = useCall();

  if (!isIncomingCall || !incomingCallData) {
    return null;
  }

  const callerPhone = incomingCallData.from_phone;
  const callerName = incomingCallData.from_name || getContactNameByPhone(callerPhone);
  const initials = callerName
    ? callerName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .substring(0, 2)
        .toUpperCase()
    : 'IN';

  return (
    <div className="vs-modal-backdrop" style={{ zIndex: 110 }}>
      <div
        className="vs-dialog"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 10,
          border: '1.5px solid var(--vs-secondary)',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12.5,
            fontWeight: 700,
            color: 'var(--vs-on-surface)',
            alignSelf: 'flex-start',
          }}
        >
          <span className="vs-pulsing-dot" style={{ background: 'var(--vs-secondary)' }} />
          Incoming VOIP Call
        </div>

        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: 'rgba(0, 165, 114, 0.28)',
            color: 'var(--vs-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 24,
            fontWeight: 700,
            marginTop: 6,
            boxShadow: '0 0 0 8px rgba(78, 222, 163, 0.1)',
          }}
        >
          {initials}
        </div>

        <h2 style={{ fontSize: 22, fontWeight: 700, color: 'var(--vs-on-surface)', marginTop: 4 }}>
          {callerName}
        </h2>
        <p className="vs-mono" style={{ fontSize: 13.5, color: 'var(--vs-on-surface-variant)' }}>
          {callerPhone}
        </p>

        <span className="vs-pill safe" style={{ padding: '5px 12px', marginTop: 2 }}>
          AI Biometric Shield Active
        </span>

        <div style={{ display: 'flex', width: '100%', gap: 10, marginTop: 12 }}>
          <button
            className="vs-btn vs-btn-danger"
            style={{ flex: 1, height: 46 }}
            onClick={declineCall}
          >
            <PhoneOff size={18} />
            <span>Decline</span>
          </button>
          <button
            className="vs-btn vs-btn-secondary"
            style={{ flex: 1, height: 46 }}
            onClick={answerCall}
          >
            <Phone size={18} />
            <span>Accept</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default IncomingCallModal;
