import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  EMPTY_REACTION_COUNTS,
  REACTION_MAP,
  REACTIONS,
} from '../utils/reactions';

// eslint-disable-next-line react-refresh/only-export-components
export function useRoomReactions(roomId, socket, username) {
  const [floating, setFloating] = useState([]);
  const [reactionCounts, setReactionCounts] = useState(EMPTY_REACTION_COUNTS);
  const [activeReactionId, setActiveReactionId] = useState(null);
  const activeTimerRef = useRef(null);

  const spawnReaction = useCallback((reactionId, senderName) => {
    if (!REACTION_MAP[reactionId]) return;
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const left = Math.round(12 + Math.random() * 74);
    setFloating((prev) => [...prev.slice(-16), { id, reactionId, left, sender: senderName }]);

    setTimeout(() => {
      setFloating((prev) => prev.filter((item) => item.id !== id));
    }, 2000);
  }, []);

  const hydrateReactionCounts = useCallback((counts) => {
    if (counts && typeof counts === 'object') {
      setReactionCounts({ ...EMPTY_REACTION_COUNTS, ...counts });
    }
  }, []);

  useEffect(() => {
    return () => {
      if (activeTimerRef.current) clearTimeout(activeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const handleReceive = (data) => {
      spawnReaction(data?.reactionId, data?.username);
      if (data?.reactionCounts) {
        setReactionCounts({ ...EMPTY_REACTION_COUNTS, ...data.reactionCounts });
      }
    };
    const handleCountsUpdated = (data) => {
      if (data?.reactionCounts) {
        setReactionCounts({ ...EMPTY_REACTION_COUNTS, ...data.reactionCounts });
      }
    };
    socket.on('receive_reaction', handleReceive);
    socket.on('reaction_counts_updated', handleCountsUpdated);
    return () => {
      socket.off('receive_reaction', handleReceive);
      socket.off('reaction_counts_updated', handleCountsUpdated);
    };
  }, [socket, spawnReaction]);

  const sendReaction = useCallback(
    (reactionId) => {
      if (!REACTION_MAP[reactionId]) return;
      spawnReaction(reactionId, username);
      setActiveReactionId(reactionId);
      if (activeTimerRef.current) clearTimeout(activeTimerRef.current);
      activeTimerRef.current = setTimeout(() => setActiveReactionId(null), 1600);

      setReactionCounts((prev) => ({
        ...prev,
        [reactionId]: (prev[reactionId] || 0) + 1,
      }));
      if (socket && roomId) {
        socket.emit('send_reaction', { roomId, reactionId, username });
      }
    },
    [roomId, socket, spawnReaction, username]
  );

  return { floating, reactionCounts, activeReactionId, hydrateReactionCounts, sendReaction };
}

export function ReactionsOverlay({ floating }) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 18,
      }}
    >
      {floating.map((item) => {
        const meta = REACTION_MAP[item.reactionId];
        if (!meta) return null;
        const ReactionIcon = meta.Icon;
        return (
          <div
            key={item.id}
            style={{
              position: 'absolute',
              bottom: '28px',
              left: `${item.left}%`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 10px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(18, 18, 22, 0.9)',
              border: `1px solid ${meta.color}77`,
              boxShadow: `0 6px 20px ${meta.color}40`,
              animation: 'floatReaction 2s cubic-bezier(0.22, 1, 0.36, 1) forwards',
            }}
          >
            <ReactionIcon
              size={15}
              strokeWidth={2}
              color={meta.color}
              fill={item.reactionId === 'heart' ? meta.color : 'none'}
            />
            {item.sender && (
              <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#fff' }}>
                {item.sender}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ReactionsBar({ onReact, counts = EMPTY_REACTION_COUNTS, activeReactionId = null }) {
  const [hoveredId, setHoveredId] = useState(null);

  return (
    <div
      aria-label="Song reactions"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '4px 6px',
        borderRadius: '9999px',
        backgroundColor: 'rgba(255, 255, 255, 0.04)',
        border: '1px solid rgba(255, 255, 255, 0.09)',
        flexShrink: 0,
      }}
    >
      {REACTIONS.map((reaction) => {
        const { id, label, Icon: ReactionIcon, color } = reaction;
        const isHovered = hoveredId === id;
        const isActive = activeReactionId === id;
        const count = Number(counts?.[id]) || 0;

        return (
          <button
            key={id}
            type="button"
            title={`React: ${label} (${count})`}
            aria-label={`React with ${label}`}
            onClick={() => onReact(id)}
            onMouseEnter={() => setHoveredId(id)}
            onMouseLeave={() => setHoveredId(null)}
            style={{
              height: '28px',
              padding: count > 0 ? '0 8px' : '0 7px',
              borderRadius: '9999px',
              backgroundColor:
                isActive || isHovered ? `${color}28` : 'rgba(255, 255, 255, 0.05)',
              border:
                isActive || isHovered
                  ? `1px solid ${color}88`
                  : '1px solid rgba(255, 255, 255, 0.08)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              transform: isHovered ? 'scale(1.06) translateY(-1px)' : 'scale(1)',
            }}
          >
            <ReactionIcon
              size={14}
              strokeWidth={2}
              color={isActive || isHovered ? color : '#b8b8c2'}
              fill={isActive && id === 'heart' ? color : 'none'}
            />
            {count > 0 && (
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: '#e5e5e5',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
