import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getContacts, addContact as apiAddContact, deleteContact as apiDeleteContact } from '../services/api';

const AndroidStoreContext = createContext(null);

const KEYS = {
  contacts: 'vs_android_contacts',
  callHistory: 'vs_android_call_history',
  themeMode: 'vs_android_theme_mode',
  speakerProtection: 'vs_android_speaker_protection',
  voiceIdentity: 'vs_android_voice_identity',
  prefs: 'vs_android_settings_prefs',
};

const SAMPLE_CALLS = [
  {
    id: 'sample_1',
    callerName: 'Rahul Kumar',
    callerNumber: '+91 98765 43210',
    timestamp: Date.now() - 1000 * 60 * 35,
    timeLabel: '12:40 PM',
    simInfo: 'Airtel SIM 2',
    riskScore: 14,
    deepfakeProbability: 0.08,
    durationSeconds: 252,
    isBlocked: false,
    isIncoming: true,
    riskLabel: 'Son',
  },
  {
    id: 'sample_2',
    callerName: 'Electricity Bill Dept',
    callerNumber: '+91 80000 22221',
    timestamp: Date.now() - 1000 * 60 * 140,
    timeLabel: '10:15 AM',
    simInfo: 'Spam Risk 78%',
    riskScore: 54,
    deepfakeProbability: 0.62,
    durationSeconds: 0,
    isBlocked: false,
    isIncoming: true,
    riskLabel: '',
  },
  {
    id: 'sample_3',
    callerName: 'Unknown Caller',
    callerNumber: '+91 70112 88990',
    timestamp: Date.now() - 1000 * 60 * 320,
    timeLabel: '07:20 AM',
    simInfo: 'VoiceShield Secure',
    riskScore: 88,
    deepfakeProbability: 0.91,
    durationSeconds: 28,
    isBlocked: true,
    isIncoming: true,
    riskLabel: 'AI Clone',
  },
  {
    id: 'sample_4',
    callerName: 'Dr. Mehta',
    callerNumber: '+91 98111 22233',
    timestamp: Date.now() - 1000 * 60 * 60 * 20,
    timeLabel: '17:30',
    simInfo: '+91 98111 22233',
    riskScore: 11,
    deepfakeProbability: 0.05,
    durationSeconds: 185,
    isBlocked: false,
    isIncoming: false,
    riskLabel: '',
  },
];

const DEFAULT_PREFS = {
  twoFactorAuth: true,
  biometricLock: true,
  sensitivityLevel: 'Balanced (65%)',
  vocoderDetection: true,
  contextAnalysis: true,
  alertOnHighRisk: true,
  soundVibrate: true,
  dailySummary: false,
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function AndroidStoreProvider({ children, currentUser }) {
  const [contacts, setContacts] = useState(() => loadJson(KEYS.contacts, []));
  const [callHistory, setCallHistory] = useState(() => loadJson(KEYS.callHistory, []));
  const [themeMode, setThemeModeState] = useState(() => {
    try {
      return localStorage.getItem(KEYS.themeMode) || 'DARK';
    } catch {
      return 'DARK';
    }
  });
  const [speakerProtectionEnabled, setSpeakerProtectionState] = useState(() => {
    try {
      const val = localStorage.getItem(KEYS.speakerProtection);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  });
  const [voiceIdentity, setVoiceIdentityState] = useState(() =>
    loadJson(KEYS.voiceIdentity, {
      enrolled: false,
      voiceHash: null,
      txHash: null,
      version: 1,
      network: 'evm-simulated',
    })
  );
  const [prefs, setPrefsState] = useState(() => ({
    ...DEFAULT_PREFS,
    ...loadJson(KEYS.prefs, {}),
  }));

  // Apply resolved theme to documentElement
  useEffect(() => {
    const resolveDark = () => {
      if (themeMode === 'DARK') return true;
      if (themeMode === 'LIGHT') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
    };
    const apply = () => {
      const dark = resolveDark();
      document.documentElement.setAttribute('data-vs-theme', dark ? 'dark' : 'light');
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute('content', dark ? '#10131A' : '#F8FAFC');
    };
    apply();
    if (themeMode === 'SYSTEM' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener?.('change', apply);
      return () => mq.removeEventListener?.('change', apply);
    }
  }, [themeMode]);

  // Persist changes
  useEffect(() => {
    try { localStorage.setItem(KEYS.contacts, JSON.stringify(contacts)); } catch { /* ignore */ }
  }, [contacts]);

  useEffect(() => {
    try { localStorage.setItem(KEYS.callHistory, JSON.stringify(callHistory)); } catch { /* ignore */ }
  }, [callHistory]);

  useEffect(() => {
    try { localStorage.setItem(KEYS.voiceIdentity, JSON.stringify(voiceIdentity)); } catch { /* ignore */ }
  }, [voiceIdentity]);

  useEffect(() => {
    try { localStorage.setItem(KEYS.prefs, JSON.stringify(prefs)); } catch { /* ignore */ }
  }, [prefs]);

  const currentUserId = currentUser?.id || '';

  // Sync contacts from backend when authenticated with UUID
  const syncContactsFromBackend = useCallback(async () => {
    if (!currentUserId) return 0;
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!UUID_REGEX.test(currentUserId)) return 0;
    try {
      const remote = await getContacts(currentUserId);
      if (Array.isArray(remote) && remote.length > 0) {
        setContacts((prev) => {
          const existingPhones = new Set(prev.map((c) => (c.phone || '').replace(/\D/g, '')));
          const merged = [...prev];
          let added = 0;
          remote.forEach((rc) => {
            const digits = (rc.phone || '').replace(/\D/g, '');
            if (digits && !existingPhones.has(digits)) {
              existingPhones.add(digits);
              merged.push({
                id: rc.id || crypto.randomUUID?.() || `c_${Date.now()}_${added}`,
                name: rc.name || rc.phone,
                phone: rc.phone,
                relation: rc.relation || 'Trusted',
                voiceEnrolled: false,
                trustLevel: 'HIGH',
                isFavorite: false,
                source: 'GOOGLE',
              });
              added++;
            }
          });
          return added > 0 ? merged : prev;
        });
        return remote.length;
      }
      return 0;
    } catch {
      return 0;
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;
    const id = setTimeout(() => {
      syncContactsFromBackend();
    }, 0);
    return () => clearTimeout(id);
  }, [currentUserId, syncContactsFromBackend]);

  const setThemeMode = useCallback((mode) => {
    setThemeModeState(mode);
    try { localStorage.setItem(KEYS.themeMode, mode); } catch { /* ignore */ }
  }, []);

  const setSpeakerProtection = useCallback((enabled) => {
    setSpeakerProtectionState(enabled);
    try { localStorage.setItem(KEYS.speakerProtection, String(enabled)); } catch { /* ignore */ }
  }, []);

  const updatePref = useCallback((key, value) => {
    setPrefsState((prev) => ({ ...prev, [key]: value }));
  }, []);

  const addContact = useCallback(async ({ name, phone, relation = 'Family', voiceEnrolled = false, trustLevel = 'HIGH', isFavorite = false, source = 'LOCAL' }) => {
    const newContact = {
      id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `c_${Date.now()}`,
      name: name.trim(),
      phone: phone.trim(),
      relation: relation.trim() || 'Contact',
      voiceEnrolled,
      trustLevel,
      isFavorite,
      source,
      lastVerified: 'Just now',
    };
    setContacts((prev) => [newContact, ...prev]);

    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (currentUserId && UUID_REGEX.test(currentUserId)) {
      try {
        await apiAddContact(currentUserId, newContact.name, newContact.phone, newContact.relation);
      } catch {
        // local copy retained
      }
    }
    return newContact;
  }, [currentUserId]);

  const toggleFavorite = useCallback((id) => {
    setContacts((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isFavorite: !c.isFavorite } : c))
    );
  }, []);

  const deleteContact = useCallback(async (id) => {
    setContacts((prev) => prev.filter((c) => c.id !== id));
    try {
      await apiDeleteContact(id);
    } catch {
      // ignore if local-only contact
    }
  }, []);

  const importDeviceContacts = useCallback(async () => {
    // Support real Contact Picker API on Android Chrome
    if (typeof navigator !== 'undefined' && 'contacts' in navigator && 'ContactsManager' in window) {
      try {
        const picked = await navigator.contacts.select(['name', 'tel'], { multiple: true });
        if (picked && picked.length > 0) {
          let added = 0;
          setContacts((prev) => {
            const existing = new Set(prev.map((c) => (c.phone || '').replace(/\D/g, '')));
            const next = [...prev];
            picked.forEach((p, idx) => {
              const tel = p.tel?.[0];
              if (!tel) return;
              const digits = tel.replace(/\D/g, '');
              if (digits && !existing.has(digits)) {
                existing.add(digits);
                next.push({
                  id: `g_${Date.now()}_${idx}`,
                  name: p.name?.[0] || tel,
                  phone: tel,
                  relation: 'Google Contact',
                  voiceEnrolled: false,
                  trustLevel: 'HIGH',
                  isFavorite: false,
                  source: 'GOOGLE',
                });
                added++;
              }
            });
            return next;
          });
          return { count: added, method: 'picker' };
        }
        return { count: 0, method: 'picker' };
      } catch {
        // fallback to backend sync
      }
    }
    const count = await syncContactsFromBackend();
    return { count, method: 'backend' };
  }, [syncContactsFromBackend]);

  const logCall = useCallback((entry) => {
    const record = {
      id: `call_${Date.now()}`,
      callerName: entry.name || entry.phone || 'Unknown',
      callerNumber: entry.phone || 'Unknown',
      timestamp: Date.now(),
      timeLabel: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      simInfo: entry.simInfo || 'VoiceShield Secure',
      riskScore: Math.round(entry.riskScore ?? 16),
      deepfakeProbability: entry.deepfakeProbability ?? (entry.riskScore > 66 ? 0.88 : entry.riskScore > 33 ? 0.52 : 0.08),
      durationSeconds: entry.durationSeconds ?? 0,
      isBlocked: (entry.riskScore ?? 0) > 66,
      isIncoming: entry.isIncoming ?? false,
      riskLabel: entry.riskLabel || '',
    };
    setCallHistory((prev) => [record, ...prev].slice(0, 100));
    return record;
  }, []);

  const setVoiceIdentity = useCallback((data) => {
    setVoiceIdentityState((prev) => ({ ...prev, ...data }));
  }, []);

  const effectiveCalls = callHistory.length > 0 ? callHistory : SAMPLE_CALLS;

  return (
    <AndroidStoreContext.Provider
      value={{
        contacts,
        callHistory,
        effectiveCalls,
        hasRealCalls: callHistory.length > 0,
        themeMode,
        setThemeMode,
        speakerProtectionEnabled,
        setSpeakerProtection,
        voiceIdentity,
        setVoiceIdentity,
        prefs,
        updatePref,
        addContact,
        toggleFavorite,
        deleteContact,
        importDeviceContacts,
        logCall,
      }}
    >
      {children}
    </AndroidStoreContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAndroidStore() {
  const ctx = useContext(AndroidStoreContext);
  if (!ctx) throw new Error('useAndroidStore must be used inside AndroidStoreProvider');
  return ctx;
}
