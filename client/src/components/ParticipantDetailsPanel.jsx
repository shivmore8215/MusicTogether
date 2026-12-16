import React, { useEffect, useState } from 'react';
import { Clock, Crown, Headphones, Volume2, VolumeX, X } from 'lucide-react';
import { REACTION_MAP } from '../utils/reactions';

function formatDurationMs(ms) {
  const totalSecs = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m ${secs}s`;
  }
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

function ParticipantDetailsPanel({ participant, loading = false, onClose }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!participant?.online) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [participant?.online, participant?.userId]);

  if (!participant && !loading) return null;

  const totalMs = participant
    ? (participant.totalTimeMs || 0) +
      (participant.online && participant.lastSessionStart
        ? Math.max(0, nowMs - participant.lastSessionStart)
        : 0)
    : 0;

  const reactionId = participant?.currentReaction?.id || null;
  const reactionMeta = reactionId ? REACTION_MAP[reactionId] : null;
  const ReactionIcon = reactionMeta?.Icon || null;

  const joinedLabel = participant?.joinedAt
    ? new Date(participant.joinedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Unavailable';

  return (
    <div
      style={{
        backgroundColor: '#1b1b1b',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        borderRadius: '10px',
        padding: '14px',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.65)',
        animation: 'fadeIn 0.18s ease',
      }}
    >
      {loading || !participant ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', color: '#8c8c8c' }}>Loading participant details...</span>
          <button
            type="button"
            onClick={onClose}
            title="Close participant details"
            aria-label="Close participant details"
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '50%',
              backgroundColor: 'rgba(255,255,255,0.06)',
              color: '#b3b3b3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <>
          {/* Header: Avatar + Name + Close */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              marginBottom: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              {participant.avatar ? (
                <img
                  src={participant.avatar}
                  alt={participant.username}
                  referrerPolicy="no-referrer"
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: '1px solid rgba(255,255,255,0.2)',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    backgroundColor: participant.isOwner ? '#E50914' : '#333',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '1rem',
                    flexShrink: 0,
                  }}
                >
                  {participant.username.charAt(0).toUpperCase()}
                </div>
              )}

              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 700,
                    color: '#fff',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {participant.username}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 7px',
                      borderRadius: '9999px',
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      backgroundColor: participant.isOwner
                        ? 'rgba(229, 9, 20, 0.16)'
                        : 'rgba(255,255,255,0.08)',
                      color: participant.isOwner ? '#ff6b6b' : '#d4d4d4',
                    }}
                  >
                    {participant.isOwner ? <Crown size={10} /> : <Headphones size={10} />}
                    {participant.isOwner ? 'Host' : 'Listener'}
                  </span>

                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      color: participant.online ? '#46d369' : '#808080',
                    }}
                  >
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        backgroundColor: participant.online ? '#46d369' : '#666',
                      }}
                    />
                    {participant.online ? 'Online' : 'Offline'}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Close participant details"
              aria-label="Close participant details"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                color: '#b3b3b3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <X size={14} />
            </button>
          </div>

          {/* Metrics Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '8px',
              fontSize: '0.74rem',
            }}
          >
            <div
              style={{
                backgroundColor: '#141414',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: '6px',
                padding: '8px 10px',
              }}
            >
              <div style={{ color: '#808080', fontSize: '0.66rem', marginBottom: '2px' }}>
                Joined Room
              </div>
              <div style={{ color: '#fff', fontWeight: 600 }}>{joinedLabel}</div>
            </div>

            <div
              style={{
                backgroundColor: '#141414',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: '6px',
                padding: '8px 10px',
              }}
            >
              <div
                style={{
                  color: '#808080',
                  fontSize: '0.66rem',
                  marginBottom: '2px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Clock size={10} />
                Time in Room
              </div>
              <div style={{ color: '#fff', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                {formatDurationMs(totalMs)}
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#141414',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: '6px',
                padding: '8px 10px',
              }}
            >
              <div style={{ color: '#808080', fontSize: '0.66rem', marginBottom: '2px' }}>
                Song Reaction
              </div>
              {ReactionIcon && reactionMeta ? (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    color: reactionMeta.color,
                    fontWeight: 600,
                  }}
                >
                  <ReactionIcon size={12} />
                  <span>{reactionMeta.label}</span>
                </div>
              ) : (
                <span style={{ color: '#6b6b6b' }}>No reaction yet</span>
              )}
            </div>

            <div
              style={{
                backgroundColor: '#141414',
                border: '1px solid rgba(255, 255, 255, 0.06)',
                borderRadius: '6px',
                padding: '8px 10px',
              }}
            >
              <div style={{ color: '#808080', fontSize: '0.66rem', marginBottom: '2px' }}>
                Audio Status
              </div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  color: participant.isMuted ? '#f5c518' : '#46d369',
                  fontWeight: 600,
                }}
              >
                {participant.isMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                <span>{participant.isMuted ? 'Muted' : 'Listening'}</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default ParticipantDetailsPanel;
