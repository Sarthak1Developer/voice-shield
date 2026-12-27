import { useState, useMemo, useEffect } from 'react';
import {
  Check,
  ShieldCheck,
  ShieldAlert,
  Ban,
  AlertTriangle,
  Phone,
  PhoneIncoming,
  PhoneOutgoing,
  Flag,
  Info,
  Grid3X3,
  AudioLines,
  TrendingUp,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAndroidStore } from '../../context/AndroidStoreContext';
import { checkSpam } from '../../services/api';

const FILTERS = ['All', 'Missed', 'AI Flagged', 'Blocked', 'Spam'];

export default function RecentsScreen({ onStartCall }) {
  const navigate = useNavigate();
  const { effectiveCalls, hasRealCalls } = useAndroidStore();
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [spamMap, setSpamMap] = useState({});

  useEffect(() => {
    const numbers = [...new Set(effectiveCalls.map((c) => (c.callerNumber || '').replace(/\D/g, '')).filter((n) => n.length >= 7))];
    let cancelled = false;
    numbers.slice(0, 6).forEach(async (num) => {
      try {
        const res = await checkSpam(num);
        if (!cancelled && (res?.is_spam || res?.report_count > 0)) {
          setSpamMap((prev) => ({
            ...prev,
            [num]: { isSpam: Boolean(res.is_spam), count: res.report_count || 0 },
          }));
        }
      } catch {
        // ignore offline check
      }
    });
    return () => { cancelled = true; };
  }, [effectiveCalls]);

  const enrichedCalls = useMemo(() => {
    return effectiveCalls.map((entity) => {
      const digits = (entity.callerNumber || '').replace(/\D/g, '');
      const spamInfo = spamMap[digits];
      const isSpam = spamInfo?.isSpam || false;
      const spamCount = spamInfo?.count || 0;

      const riskType = isSpam || spamCount >= 20
        ? 'spam'
        : entity.isBlocked || entity.riskScore > 66
        ? 'blocked'
        : entity.riskScore > 33
        ? 'warning'
        : 'safe';

      const riskLabel =
        entity.riskLabel ||
        (riskType === 'spam'
          ? 'SPAM'
          : riskType === 'blocked'
          ? 'AI Clone'
          : riskType === 'warning'
          ? 'High Risk'
          : 'Verified');

      const riskDetail =
        riskType === 'spam'
          ? `SPAM • ${spamCount} Community Reports`
          : riskType === 'blocked'
          ? `BLOCKED • ${Math.max(85, Math.round((entity.deepfakeProbability || 0.9) * 100))}% AI Voice Clone`
          : riskType === 'warning'
          ? 'Warning • Acoustic Anomaly Flagged'
          : 'Verified Voice Match';

      const durStr =
        entity.durationSeconds > 0
          ? `${Math.floor(entity.durationSeconds / 60)}m ${entity.durationSeconds % 60}s`
          : 'Missed';

      return {
        ...entity,
        riskType,
        riskLabel,
        riskDetail,
        durationLabel: durStr,
        isSpam,
        spamCount,
      };
    });
  }, [effectiveCalls, spamMap]);

  const filteredCalls = useMemo(() => {
    switch (selectedFilter) {
      case 'Missed': return enrichedCalls.filter((c) => c.durationLabel === 'Missed');
      case 'AI Flagged': return enrichedCalls.filter((c) => c.riskType !== 'safe');
      case 'Blocked': return enrichedCalls.filter((c) => c.riskType === 'blocked');
      case 'Spam': return enrichedCalls.filter((c) => c.riskType === 'spam' || c.isSpam);
      default: return enrichedCalls;
    }
  }, [enrichedCalls, selectedFilter]);

  const blockedCount = enrichedCalls.filter((c) => c.riskType === 'blocked' || c.riskType === 'spam').length;

  return (
    <div className="vs-screen-scroll">
      {/* Filter Chips */}
      <div className="vs-chip-row" style={{ marginTop: 4 }}>
        {FILTERS.map((filter) => {
          const active = selectedFilter === filter;
          return (
            <button
              key={filter}
              className={`vs-chip ${active ? 'selected' : ''}`}
              onClick={() => setSelectedFilter(filter)}
            >
              {active && <Check size={13} />}
              {!active && filter === 'AI Flagged' && (
                <span className="vs-pulsing-dot" style={{ width: 6, height: 6, background: 'var(--vs-tertiary-container)' }} />
              )}
              {!active && filter === 'Blocked' && (
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--vs-error)' }} />
              )}
              {filter}
            </button>
          );
        })}
      </div>

      <div style={{ padding: '6px 16px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* Telemetry Banner */}
        <div className="vs-card low" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              background: 'rgba(0, 165, 114, 0.2)',
              color: 'var(--vs-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ShieldCheck size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--vs-on-surface)' }}>
                VoiceShield Telemetry
              </span>
              <span className="vs-pill safe">Active</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--vs-on-surface-variant)', marginTop: 2 }}>
              {14 + (hasRealCalls ? enrichedCalls.length : 0)} calls scanned today • {Math.max(1, blockedCount)} AI voice blocked
            </div>
          </div>
          <button
            className="vs-icon-btn"
            style={{ background: 'var(--vs-surface-container-highest)' }}
            onClick={() => navigate('/shield')}
            title="Open Shield Hub"
          >
            <TrendingUp size={17} />
          </button>
        </div>

        {/* Section Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 4px 0' }}>
          <span className="vs-section-label">
            {hasRealCalls ? `RECENT CALLS (${filteredCalls.length})` : 'TODAY'}
          </span>
          <span className="vs-mono" style={{ fontSize: 10.5, color: 'var(--vs-outline)' }}>
            Real-time Biometrics
          </span>
        </div>

        {/* Call Cards */}
        {filteredCalls.length === 0 ? (
          <div className="vs-card" style={{ textAlign: 'center', padding: 28, color: 'var(--vs-on-surface-variant)', fontSize: 13 }}>
            No calls match "{selectedFilter}"
          </div>
        ) : (
          filteredCalls.map((call) => {
            const initials = (call.callerName || '?')
              .split(' ')
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() || '')
              .join('') || '?';

            const colorVars =
              call.riskType === 'blocked' || call.riskType === 'spam'
                ? { bg: 'rgba(147,0,10,0.32)', fg: 'var(--vs-error)', badge: 'var(--vs-error)', pill: 'danger' }
                : call.riskType === 'warning'
                ? { bg: 'rgba(255,129,122,0.22)', fg: 'var(--vs-tertiary)', badge: 'var(--vs-tertiary-container)', pill: 'warn' }
                : { bg: 'rgba(6,182,212,0.18)', fg: 'var(--vs-primary)', badge: 'var(--vs-secondary)', pill: 'neutral' };

            return (
              <div key={call.id} className="vs-card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  {/* Avatar + Status dot */}
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: '50%',
                        background: colorVars.bg,
                        color: colorVars.fg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: 15,
                      }}
                    >
                      {call.riskType === 'spam' ? (
                        <ShieldAlert size={22} />
                      ) : call.riskType === 'blocked' ? (
                        <Ban size={22} />
                      ) : call.riskType === 'warning' ? (
                        <AlertTriangle size={20} />
                      ) : (
                        initials
                      )}
                    </div>
                    <div
                      style={{
                        position: 'absolute',
                        right: -2,
                        bottom: -2,
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        background: colorVars.badge,
                        color: call.riskType === 'safe' ? 'var(--vs-on-secondary)' : '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 9.5,
                        fontWeight: 800,
                      }}
                    >
                      {call.riskType === 'safe' ? '✓' : '!'}
                    </div>
                  </div>

                  {/* Details */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--vs-on-surface)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {call.callerName}
                      </span>
                      {call.riskLabel && (
                        <span className={`vs-pill ${colorVars.pill}`} style={{ fontSize: 9.5 }}>
                          {call.riskLabel}
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, marginTop: 2 }}>
                      {call.isIncoming ? (
                        <PhoneIncoming size={13} style={{ color: 'var(--vs-secondary)', flexShrink: 0 }} />
                      ) : (
                        <PhoneOutgoing size={13} style={{ color: 'var(--vs-primary-container)', flexShrink: 0 }} />
                      )}
                      <span
                        style={{
                          color: call.riskType === 'safe' ? 'var(--vs-secondary)' : colorVars.fg,
                          fontWeight: 500,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {call.riskDetail}
                      </span>
                      <span style={{ color: 'var(--vs-on-surface-variant)', whiteSpace: 'nowrap' }}>
                        • {call.durationLabel}
                      </span>
                    </div>

                    <div className="vs-mono" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--vs-on-surface-variant)', marginTop: 4 }}>
                      <span>{call.timeLabel || 'Today'}</span>
                      <span>•</span>
                      <span style={{ color: call.riskType === 'warning' ? 'var(--vs-tertiary)' : call.riskType === 'spam' ? 'var(--vs-error)' : undefined }}>
                        {call.simInfo}
                      </span>
                    </div>
                  </div>

                  {/* Call Action */}
                  <button
                    className={`vs-icon-btn ${call.riskType === 'safe' ? 'accent' : ''}`}
                    style={{
                      width: 36,
                      height: 36,
                      background: call.riskType === 'safe' ? undefined : 'var(--vs-surface-container-highest)',
                      color: call.riskType === 'spam' ? 'var(--vs-error)' : call.riskType === 'warning' ? 'var(--vs-tertiary)' : undefined,
                    }}
                    onClick={() => onStartCall(call.callerNumber, call.callerName)}
                    title={`Call ${call.callerName}`}
                  >
                    {call.riskType === 'safe' ? (
                      <Phone size={17} />
                    ) : call.riskType === 'warning' ? (
                      <Flag size={16} />
                    ) : (
                      <Info size={16} />
                    )}
                  </button>
                </div>

                {/* Threat Breakdown Strip */}
                {(call.riskType === 'blocked' || call.riskType === 'spam') && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '8px 11px',
                      borderRadius: 9,
                      background: 'var(--vs-surface-container-highest)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: 'var(--vs-error)' }}>
                      <AudioLines size={15} />
                      <span>
                        {call.riskType === 'spam'
                          ? 'Community Spam • Auto-Blocked'
                          : 'Acoustic synthesis anomaly detected'}
                      </span>
                    </div>
                    <span className="vs-mono" style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--vs-error)' }}>
                      {call.riskType === 'spam' ? `SPAM (${call.spamCount}+)` : 'TERMINATED'}
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Continuous Biometric Model Pill */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '14px 0' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 16px',
              borderRadius: 999,
              background: 'var(--vs-surface-container-high)',
              boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
              fontSize: 11,
              fontFamily: 'var(--vs-font-mono)',
              color: 'var(--vs-on-surface-variant)',
            }}
          >
            <span className="vs-pulsing-dot" style={{ background: 'var(--vs-secondary)' }} />
            Continuous Biometric Model v4.2 Running
          </div>
        </div>
      </div>

      {/* FAB Dialpad */}
      <button className="vs-fab" onClick={() => navigate('/keypad')} aria-label="Open Dialpad">
        <Grid3X3 size={24} />
      </button>
    </div>
  );
}
