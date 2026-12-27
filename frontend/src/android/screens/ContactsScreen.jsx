import { useState, useMemo } from 'react';
import {
  Users,
  RefreshCw,
  Search,
  X,
  Star,
  Phone,
  Trash2,
  UserPlus,
  SearchX,
} from 'lucide-react';
import { useAndroidStore } from '../../context/AndroidStoreContext';

export default function ContactsScreen({ onStartCall, onToast }) {
  const {
    contacts,
    addContact,
    toggleFavorite,
    deleteContact,
    importDeviceContacts,
  } = useAndroidStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [relationInput, setRelationInput] = useState('Friend');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [contacts, searchQuery]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const { count } = await importDeviceContacts();
      onToast?.(
        count > 0
          ? `Synced ${count} contacts from Google / Phone`
          : 'All contacts are already up to date'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!nameInput.trim() || !phoneInput.trim()) return;
    await addContact({
      name: nameInput.trim(),
      phone: phoneInput.trim(),
      relation: relationInput.trim() || 'Friend',
    });
    setNameInput('');
    setPhoneInput('');
    setRelationInput('Friend');
    setShowAddDialog(false);
    onToast?.('Contact saved');
  };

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
              background: 'rgba(6, 182, 212, 0.22)',
              color: 'var(--vs-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Users size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 700, color: 'var(--vs-on-surface)' }}>
              All Contacts
            </div>
            <div style={{ fontSize: 12, color: 'var(--vs-on-surface-variant)' }}>
              {contacts.length} contacts • {contacts.filter((c) => c.source === 'GOOGLE').length} from Google
            </div>
          </div>
          <button
            className="vs-btn vs-btn-tonal"
            style={{ padding: '7px 12px', borderRadius: 999, fontSize: 12 }}
            onClick={handleSync}
            disabled={syncing}
          >
            <RefreshCw size={14} className={syncing ? 'spin' : ''} />
            <span>Sync</span>
          </button>
        </div>

        {/* Search */}
        <div className="vs-input-group">
          <Search size={18} style={{ color: 'var(--vs-on-surface-variant)' }} />
          <input
            placeholder="Search by name or number..."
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
          {searchQuery.trim() ? `SEARCH RESULTS (${filtered.length})` : `ALL CONTACTS (${contacts.length})`}
        </div>

        {filtered.length === 0 ? (
          <div style={{ padding: '38px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <SearchX size={46} style={{ color: 'var(--vs-on-surface-variant)', opacity: 0.5 }} />
            <p style={{ fontSize: 13.5, color: 'var(--vs-on-surface-variant)' }}>
              {searchQuery.trim() ? `No contacts match '${searchQuery}'` : 'No contacts found yet'}
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="vs-btn vs-btn-primary" onClick={handleSync}>
                <RefreshCw size={15} /> Sync Contacts
              </button>
              <button className="vs-btn vs-btn-tonal" onClick={() => setShowAddDialog(true)}>
                <UserPlus size={15} /> Add
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtered.map((contact) => {
              const initials = contact.name
                .split(' ')
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() || '')
                .join('') || '?';

              return (
                <div
                  key={contact.id}
                  className="vs-card"
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 13 }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: contact.isFavorite
                        ? 'rgba(6, 182, 212, 0.25)'
                        : 'var(--vs-surface-container-high)',
                      color: contact.isFavorite ? 'var(--vs-primary)' : 'var(--vs-on-surface-variant)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {initials}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--vs-on-surface)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {contact.name}
                      </span>
                      {contact.relation && (
                        <span className={`vs-pill ${contact.source === 'GOOGLE' ? 'safe' : 'neutral'}`} style={{ fontSize: 9.5 }}>
                          {contact.relation === 'Google Contact' ? 'Google' : contact.relation}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--vs-on-surface-variant)', marginTop: 2 }}>
                      {contact.phone}
                    </div>
                  </div>

                  <button
                    className="vs-icon-btn"
                    onClick={() => toggleFavorite(contact.id)}
                    title={contact.isFavorite ? 'Remove favorite' : 'Add to favorites'}
                  >
                    <Star
                      size={19}
                      color={contact.isFavorite ? '#FFB300' : 'var(--vs-on-surface-variant)'}
                      fill={contact.isFavorite ? '#FFB300' : 'none'}
                    />
                  </button>

                  <button
                    className="vs-icon-btn accent"
                    style={{ width: 38, height: 38 }}
                    onClick={() => onStartCall(contact.phone, contact.name)}
                    title={`Call ${contact.name}`}
                  >
                    <Phone size={17} />
                  </button>

                  <button
                    className="vs-icon-btn"
                    onClick={() => setToDelete(contact)}
                    title="Delete"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Contact FAB */}
      <button className="vs-fab" onClick={() => setShowAddDialog(true)} aria-label="Add Contact">
        <UserPlus size={24} />
      </button>

      {/* Add Dialog */}
      {showAddDialog && (
        <div className="vs-modal-backdrop" onClick={() => setShowAddDialog(false)}>
          <form className="vs-dialog" onSubmit={handleAdd} onClick={(e) => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ fontSize: 18, fontWeight: 700 }}>Add New Contact</h3>
            <input
              className="vs-input"
              placeholder="Contact Name *"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              required
              autoFocus
            />
            <input
              className="vs-input"
              placeholder="Phone Number *"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              required
            />
            <input
              className="vs-input"
              placeholder="Tag / Relationship (e.g. Family, Work)"
              value={relationInput}
              onChange={(e) => setRelationInput(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button type="button" className="vs-btn vs-btn-tonal" onClick={() => setShowAddDialog(false)}>Cancel</button>
              <button type="submit" className="vs-btn vs-btn-primary">Save Contact</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirm */}
      {toDelete && (
        <div className="vs-modal-backdrop" onClick={() => setToDelete(null)}>
          <div className="vs-dialog" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Delete Contact</h3>
            <p style={{ fontSize: 13.5, color: 'var(--vs-on-surface-variant)', marginBottom: 18 }}>
              Are you sure you want to delete <strong>{toDelete.name}</strong> ({toDelete.phone})?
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
