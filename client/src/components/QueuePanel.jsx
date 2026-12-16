import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Disc3,
  History,
  ListMusic,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatTime } from '../utils/config';

function TrackThumb({ src, title, active = false }) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      style={{
        width: '38px',
        height: '38px',
        borderRadius: '6px',
        overflow: 'hidden',
        backgroundColor: '#1a1a20',
        border: active ? '1px solid rgba(229, 9, 20, 0.65)' : '1px solid rgba(255,255,255,0.08)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={title}
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <Disc3 size={18} color={active ? '#E50914' : '#71717a'} />
      )}
    </div>
  );
}

function QueuePanel({
  currentTrack,
  queue = [],
  suggestions = [],
  history = [],
  playbackMode = { repeat: 'off', shuffle: false },
  isOwner = false,
  onPlayQueueItem,
  onReorderQueue,
  onRemoveQueueItem,
  onApproveSuggestion,
  onDismissSuggestion,
  onPlayTrackNow,
  onSetPlaybackMode,
}) {
  const [showHistory, setShowHistory] = useState(false);

  const nextRepeatMode = () => {
    const order = ['off', 'queue', 'track'];
    const next = order[(order.indexOf(playbackMode.repeat) + 1) % order.length];
    onSetPlaybackMode?.({ repeat: next, shuffle: Boolean(playbackMode.shuffle) });
  };

  const RepeatIcon = playbackMode.repeat === 'track' ? Repeat1 : Repeat;

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        padding: '10px 12px',
        gap: '10px',
        overflowY: 'auto',
      }}
    >
      {/* Upcoming Queue (Top of Queue Tab so next video is immediately visible) */}
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '6px',
          }}
        >
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 800,
              letterSpacing: '0.6px',
              textTransform: 'uppercase',
              color: '#848491',
            }}
          >
            Up Next ({queue.length})
          </span>
        </div>

        {queue.length === 0 ? (
          <div
            style={{
              padding: '14px 12px',
              borderRadius: '9px',
              backgroundColor: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              textAlign: 'center',
              color: '#848491',
              fontSize: '0.76rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <ListMusic size={18} color="#5a5a66" />
            <span>Queue is empty. Add or suggest songs from Discovery.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {queue.map((item, idx) => {
              const isNextUp = idx === 0;
              return (
                <div
                  key={item.queueId}
                  className="mt-card-hover"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '7px 8px',
                    borderRadius: '8px',
                    backgroundColor: isNextUp
                      ? 'rgba(229, 9, 20, 0.1)'
                      : 'rgba(255, 255, 255, 0.04)',
                    border: isNextUp
                      ? '1px solid rgba(229, 9, 20, 0.36)'
                      : '1px solid rgba(255, 255, 255, 0.07)',
                  }}
                >
                  <TrackThumb src={item.thumbnailUrl} title={item.mediaTitle} active={isNextUp} />

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: isNextUp ? 700 : 600,
                          color: '#fff',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.mediaTitle}
                      </div>
                      {isNextUp && (
                        <span
                          style={{
                            fontSize: '0.58rem',
                            fontWeight: 800,
                            letterSpacing: '0.4px',
                            padding: '1px 6px',
                            borderRadius: '9999px',
                            backgroundColor: 'rgba(229, 9, 20, 0.2)',
                            border: '1px solid rgba(229, 9, 20, 0.42)',
                            color: '#ff6b6b',
                            flexShrink: 0,
                          }}
                        >
                          NEXT UP
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: '0.66rem',
                        color: '#848491',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      Added by {item.addedByName}
                      {item.durationSec > 0 ? ` • ${formatTime(item.durationSec)}` : ''}
                    </div>
                  </div>

                  {isOwner && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '3px', flexShrink: 0 }}>
                      <button
                        type="button"
                        title="Play this track now"
                        aria-label={`Play ${item.mediaTitle}`}
                        onClick={() => onPlayQueueItem?.(item.queueId)}
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '5px',
                          backgroundColor: 'rgba(229, 9, 20, 0.16)',
                          color: '#ff6b6b',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Play size={11} fill="currentColor" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        title="Move up"
                        aria-label={`Move ${item.mediaTitle} up`}
                        onClick={() => onReorderQueue?.(idx, idx - 1)}
                        style={{
                          width: '22px',
                          height: '24px',
                          borderRadius: '5px',
                          backgroundColor: 'rgba(255,255,255,0.06)',
                          color: idx === 0 ? '#4b5563' : '#d4d4d8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queue.length - 1}
                        title="Move down"
                        aria-label={`Move ${item.mediaTitle} down`}
                        onClick={() => onReorderQueue?.(idx, idx + 1)}
                        style={{
                          width: '22px',
                          height: '24px',
                          borderRadius: '5px',
                          backgroundColor: 'rgba(255,255,255,0.06)',
                          color: idx === queue.length - 1 ? '#4b5563' : '#d4d4d8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        type="button"
                        title="Remove from queue"
                        aria-label={`Remove ${item.mediaTitle}`}
                        onClick={() => onRemoveQueueItem?.(item.queueId)}
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '5px',
                          backgroundColor: 'rgba(255,255,255,0.06)',
                          color: '#9ca3af',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Now Playing */}
      <div>
        <div
          style={{
            fontSize: '0.68rem',
            fontWeight: 800,
            letterSpacing: '0.6px',
            textTransform: 'uppercase',
            color: '#848491',
            marginBottom: '6px',
          }}
        >
          Now Playing
        </div>

        {currentTrack?.mediaId ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '8px 10px',
              borderRadius: '9px',
              background:
                'linear-gradient(135deg, rgba(229, 9, 20, 0.16) 0%, rgba(255, 255, 255, 0.04) 100%)',
              border: '1px solid rgba(229, 9, 20, 0.38)',
            }}
          >
            <TrackThumb src={currentTrack.thumbnailUrl} title={currentTrack.mediaTitle} active />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#fff',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {currentTrack.mediaTitle || 'Untitled Track'}
              </div>
              <div
                style={{
                  fontSize: '0.68rem',
                  color: '#b8b8c2',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {currentTrack.artistOrChannel || (currentTrack.mediaType === 'audio' ? 'Uploaded Audio' : 'YouTube')}
                {currentTrack.durationSec > 0 ? ` • ${formatTime(currentTrack.durationSec)}` : ''}
              </div>
            </div>
            <span
              style={{
                fontSize: '0.62rem',
                fontWeight: 800,
                padding: '2px 7px',
                borderRadius: '9999px',
                backgroundColor: currentTrack.isPlaying ? 'rgba(70, 211, 105, 0.18)' : 'rgba(255,255,255,0.08)',
                color: currentTrack.isPlaying ? '#46d369' : '#b8b8c2',
                flexShrink: 0,
              }}
            >
              {currentTrack.isPlaying ? 'LIVE' : 'PAUSED'}
            </span>
          </div>
        ) : (
          <div
            style={{
              padding: '10px',
              borderRadius: '8px',
              backgroundColor: 'rgba(255,255,255,0.03)',
              border: '1px dashed rgba(255,255,255,0.1)',
              fontSize: '0.76rem',
              color: '#848491',
              textAlign: 'center',
            }}
          >
            Nothing playing right now
          </div>
        )}
      </div>

      {/* Mode Bar: Repeat & Shuffle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '6px 10px',
          borderRadius: '8px',
          backgroundColor: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.07)',
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#a1a1aa' }}>
          Queue Controls
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            disabled={!isOwner}
            onClick={() =>
              onSetPlaybackMode?.({
                repeat: playbackMode.repeat,
                shuffle: !playbackMode.shuffle,
              })
            }
            title={isOwner ? 'Toggle Shuffle' : 'Shuffle (Host only)'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 8px',
              borderRadius: '6px',
              fontSize: '0.68rem',
              fontWeight: 700,
              backgroundColor: playbackMode.shuffle
                ? 'rgba(229, 9, 20, 0.16)'
                : 'rgba(255, 255, 255, 0.05)',
              color: playbackMode.shuffle ? '#ff6b6b' : '#a1a1aa',
              border: playbackMode.shuffle
                ? '1px solid rgba(229, 9, 20, 0.4)'
                : '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <Shuffle size={11} />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            disabled={!isOwner}
            onClick={nextRepeatMode}
            title={isOwner ? `Repeat: ${playbackMode.repeat}` : `Repeat: ${playbackMode.repeat}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 8px',
              borderRadius: '6px',
              fontSize: '0.68rem',
              fontWeight: 700,
              backgroundColor:
                playbackMode.repeat !== 'off'
                  ? 'rgba(70, 211, 105, 0.14)'
                  : 'rgba(255, 255, 255, 0.05)',
              color: playbackMode.repeat !== 'off' ? '#46d369' : '#a1a1aa',
              border:
                playbackMode.repeat !== 'off'
                  ? '1px solid rgba(70, 211, 105, 0.36)'
                  : '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <RepeatIcon size={11} />
            <span>
              {playbackMode.repeat === 'track'
                ? 'One'
                : playbackMode.repeat === 'queue'
                  ? 'All'
                  : 'Repeat'}
            </span>
          </button>
        </div>
      </div>

      {/* Pending Listener Suggestions */}
      {suggestions.length > 0 && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '0.68rem',
              fontWeight: 800,
              letterSpacing: '0.6px',
              textTransform: 'uppercase',
              color: '#f5c518',
              marginBottom: '6px',
            }}
          >
            <Sparkles size={11} />
            <span>Listener Suggestions ({suggestions.length})</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {suggestions.map((sug) => (
              <div
                key={sug.suggestionId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '7px 8px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(245, 197, 24, 0.07)',
                  border: '1px solid rgba(245, 197, 24, 0.24)',
                }}
              >
                <TrackThumb src={sug.thumbnailUrl} title={sug.mediaTitle} />

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '0.77rem',
                      fontWeight: 600,
                      color: '#fff',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {sug.mediaTitle}
                  </div>
                  <div style={{ fontSize: '0.66rem', color: '#d4d4d8' }}>
                    Suggested by {sug.suggestedByName}
                    {sug.durationSec > 0 ? ` • ${formatTime(sug.durationSec)}` : ''}
                  </div>
                </div>

                {isOwner ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                    <button
                      type="button"
                      title="Approve to queue"
                      aria-label={`Approve ${sug.mediaTitle}`}
                      onClick={() => onApproveSuggestion?.(sug.suggestionId)}
                      style={{
                        width: '26px',
                        height: '26px',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(70, 211, 105, 0.2)',
                        color: '#46d369',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      title="Dismiss suggestion"
                      aria-label={`Dismiss ${sug.mediaTitle}`}
                      onClick={() => onDismissSuggestion?.(sug.suggestionId)}
                      style={{
                        width: '26px',
                        height: '26px',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(255,255,255,0.07)',
                        color: '#9ca3af',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <span
                    style={{
                      fontSize: '0.64rem',
                      fontWeight: 700,
                      color: '#f5c518',
                      flexShrink: 0,
                    }}
                  >
                    Pending
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Previously Played */}
      {history.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 8px',
              borderRadius: '7px',
              backgroundColor: 'rgba(255,255,255,0.03)',
              color: '#a1a1aa',
              fontSize: '0.72rem',
              fontWeight: 700,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <History size={12} />
              Previously Played ({history.length})
            </span>
            {showHistory ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {showHistory && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '6px' }}>
              {[...history].reverse().map((item, index) => (
                <div
                  key={`${item.mediaId}_${item.playedAt}_${index}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '6px 8px',
                    borderRadius: '7px',
                    backgroundColor: 'rgba(255,255,255,0.025)',
                    border: '1px solid rgba(255,255,255,0.05)',
                  }}
                >
                  <TrackThumb src={item.thumbnailUrl} title={item.mediaTitle} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: '#d4d4d8',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.mediaTitle}
                    </div>
                    <div style={{ fontSize: '0.64rem', color: '#71717a' }}>
                      {item.artistOrChannel || (item.mediaType === 'audio' ? 'Uploaded Audio' : 'YouTube')}
                    </div>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      title="Play again"
                      aria-label={`Replay ${item.mediaTitle}`}
                      onClick={() => onPlayTrackNow?.(item)}
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '5px',
                        backgroundColor: 'rgba(255,255,255,0.08)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Play size={11} fill="currentColor" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default QueuePanel;
