import { useState, useMemo } from 'react';
import { Star, Search, X, Phone, Trash2, Mic, Grid3X3, Users, SearchX } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAndroidStore } from '../../context/AndroidStoreContext';

export default function FavoritesScreen({ onStartCall }) {
  const navigate = useNavigate();
  const { contacts, deleteContact } = useAndroidStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [toDelete, setToDelete] = useState(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contacts.filter((c) => c.isFavorite);
    return contacts.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [contacts, searchQuery]);

  const enrolledCount = filtered.filter((c) => c.voiceEnrolled).length;

  return (
    <div className="vs-screen-scroll">
      <div style={{ padding: '12px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Header Card */}
        <div className="vs-card low" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              background: 'rgba(6, 182, 212, 0.2)',
              color: 'var(--vs-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Star size={22} fill="currentColor" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 700, color: 'var(--vs-on-surface)' }}>
              Trusted Favorites
            </div>
            <div style={{ fontSize: 12, color: 'var(--vs-on-surface-variant)' }}>
              {enrolledCount} voice profiles enrolled • {filtered.length} contacts
            </div>
          </div>
          <button
            className="vs-icon-btn primary"
            style={{ width: 40, height: 40 }}
            onClick={() => navigate('/keypad')}
            title="Open Dialpad"
          >
            <Grid3X3 size={19} />
          </button>
        </div>

        {/* Search Bar */}
        <div className="vs-input-group">
          <Search size={18} style={{ color: 'var(--vs-on-surface-variant)' }} />
          <input
            placeholder="Search name or phone number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button className="vs-icon-btn" onClick={() => setSearchQuery('')} style={{ width: 28, height: 28 }}>
              <X size={16} />
            </button>
          )}
        </div>

        <div className="vs-section-label" style={{ padding: '4px 4px 0' }}>
          {searchQuery.trim() ? `SEARCH RESULTS (${filtered.length})` : 'PINNED CONTACTS'}
        </div>

        {/* Empty State */}
        {filtered.length === 0 ? (
          <div style={{ padding: '38px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            {searchQuery.trim() ? (
              <SearchX size={46} style={{ color: 'var(--vs-on-surface-variant)', opacity: 0.5 }} />
            ) : (
              <Users size={46} style={{ color: 'var(--vs-on-surface-variant)', opacity: 0.5 }} />
            )}
            <p style={{ fontSize: 13.5, color: 'var(--vs-on-surface-variant)', maxWidth: 260, lineHeight: 1.5 }}>
              {searchQuery.trim()
                ? `No favorite contacts match '${searchQuery}'`
                : 'No favorite contacts yet\nStar contacts in the Contacts tab to see them here'}
            </p>
            <button className="vs-btn vs-btn-primary" onClick={() => navigate('/contacts')}>
              <Users size={16} /> Open Contacts Tab
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtered.map((contact) => {
              const initials = contact.name
                .split(' ')
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() || '')
                .join('') || '?';
              const trustColor =
                contact.trustLevel === 'HIGH'
                  ? 'var(--vs-secondary)'
                  : contact.trustLevel === 'MEDIUM'
                  ? 'var(--vs-primary)'
                  : 'var(--vs-outline)';
              const filledBars = contact.trustLevel === 'HIGH' ? 3 : contact.trustLevel === 'MEDIUM' ? 2 : 1;

              return (
                <div
                  key={contact.id}
                  className="vs-card"
                  style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14 }}
                >
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: '50%',
                        background: contact.voiceEnrolled
                          ? 'rgba(0, 165, 114, 0.25)'
                          : 'var(--vs-surface-container-high)',
                        color: contact.voiceEnrolled ? 'var(--vs-secondary)' : 'var(--vs-on-surface-variant)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: 16,
                      }}
                    >
                      {initials}
                    </div>
                    {contact.voiceEnrolled && (
                      <div
                        style={{
                          position: 'absolute',
                          right: -2,
                          bottom: -2,
                          width: 17,
                          height: 17,
                          borderRadius: '50%',
                          background: 'var(--vs-secondary)',
                          color: 'var(--vs-on-secondary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Mic size={10} />
                      </div>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--vs-on-surface)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {contact.name}
                      </span>
                      {contact.relation && (
                        <span className="vs-pill neutral" style={{ fontSize: 9.5 }}>{contact.relation}</span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--vs-on-surface-variant)', marginTop: 2 }}>{contact.phone}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 5 }}>
                      {[0, 1, 2].map((idx) => (
                        <div
                          key={idx}
                          style={{
                            width: 18,
                            height: 3,
                            borderRadius: 2,
                            background: idx < filledBars ? trustColor : 'var(--vs-surface-container-highest)',
                          }}
                        />
                      ))}
                      <span className="vs-mono" style={{ fontSize: 10, color: trustColor, marginLeft: 4 }}>
                        Trust: {contact.trustLevel}
                      </span>
                    </div>
                  </div>

                  <button
                    className="vs-icon-btn"
                    onClick={() => setToDelete(contact)}
                    title="Delete"
                  >
                    <Trash2 size={17} />
                  </button>

                  <button
                    className="vs-icon-btn accent"
                    style={{ width: 40, height: 40 }}
                    onClick={() => onStartCall(contact.phone, contact.name)}
                    title={`Call ${contact.name}`}
                  >
                    <Phone size={18} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* FAB Dialpad */}
      <button className="vs-fab" onClick={() => navigate('/keypad')} aria-label="Open Dialpad">
        <Grid3X3 size={24} />
      </button>

      {/* Delete Confirmation Dialog */}
      {toDelete && (
        <div className="vs-modal-backdrop" onClick={() => setToDelete(null)}>
          <div className="vs-dialog" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Delete Contact</h3>
            <p style={{ fontSize: 13.5, color: 'var(--vs-on-surface-variant)', marginBottom: 18 }}>
              Are you sure you want to remove <strong>{toDelete.name}</strong> ({toDelete.phone}) from your trusted contacts?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="vs-btn vs-btn-tonal" onClick={() => setToDelete(null)}>Cancel</button>
              <button
                className="vs-btn vs-btn-danger-solid"
                onClick={() => {
                  deleteContact(toDelete.id);
                  setToDelete(null);
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
