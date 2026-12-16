import React, { useCallback, useEffect, useState } from 'react';
import {
  CircleCheck,
  Clock,
  Disc3,
  ExternalLink,
  Flame,
  Info,
  ListPlus,
  Music2,
  Play,
  Radio,
  Search,
  Sparkles,
  TrendingUp,
  TriangleAlert,
  Video,
  X,
} from 'lucide-react';
import { API_BASE, formatTime } from '../utils/config';

const SHORTCUTS = [
  { id: 'trending', label: 'Trending Music', Icon: TrendingUp },
  { id: 'popular', label: 'Popular Songs', Icon: Flame },
  { id: 'recommended', label: 'Recommended for You', Icon: Sparkles },
  { id: 'music_videos', label: 'Music Videos', Icon: Video },
  { id: 'recent', label: 'Recently Released', Icon: Clock },
  { id: 'search', label: 'Search YouTube', Icon: Search },
  { id: 'open_yt', label: 'Open Current Song on YouTube', Icon: ExternalLink },
  { id: 'related', label: 'Related Videos', Icon: Radio },
];

export function YouTubeShortcutsBar({
  activeShortcut,
  searchQuery,
  setSearchQuery,
  onSearchSubmit,
  onSelectShortcut,
  hasCurrentYouTube,
  currentYouTubeId,
  discoveryOpen,
  onToggleDiscovery,
  searchInputRef,
}) {
  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    onSearchSubmit(searchQuery.trim());
  };

  return (
    <div
      style={{
        flexShrink: 0,
        padding: '8px 12px',
        backgroundColor: '#121217',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        display: 'flex',
        flexDirection: 'column',
        gap: '7px',
      }}
    >
      {/* Search + Discovery Panel Toggle */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <form
          onSubmit={handleFormSubmit}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: '#1d1d24',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '9999px',
            padding: '4px 6px 4px 12px',
            minWidth: 0,
          }}
        >
          <Search size={14} color="#848491" style={{ flexShrink: 0 }} />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search songs, artists, albums, or press / ..."
            aria-label="Search YouTube songs"
            style={{
              flex: 1,
              minWidth: 0,
              background: 'transparent',
              border: 'none',
              color: '#fff',
              fontSize: '0.78rem',
              outline: 'none',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              title="Clear search"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
              style={{
                background: 'transparent',
                color: '#848491',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '2px',
              }}
            >
              <X size={13} />
            </button>
          )}
          <button
            type="submit"
            style={{
              backgroundColor: '#E50914',
              color: '#fff',
              padding: '5px 12px',
              borderRadius: '9999px',
              fontSize: '0.72rem',
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            Search
          </button>
        </form>

        <button
          type="button"
          onClick={onToggleDiscovery}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '6px 11px',
            borderRadius: '9999px',
            backgroundColor: discoveryOpen ? 'rgba(229, 9, 20, 0.16)' : 'rgba(255, 255, 255, 0.07)',
            border: discoveryOpen
              ? '1px solid rgba(229, 9, 20, 0.4)'
              : '1px solid rgba(255, 255, 255, 0.12)',
            color: discoveryOpen ? '#ff6b6b' : '#e4e4e7',
            fontSize: '0.72rem',
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          <Music2 size={13} />
          <span>{discoveryOpen ? 'Hide Discover' : 'Discover'}</span>
        </button>
      </div>

      {/* Horizontal Quick Shortcuts */}
      <div
        role="toolbar"
        aria-label="YouTube quick discovery shortcuts"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          overflowX: 'auto',
          paddingBottom: '2px',
        }}
      >
        {SHORTCUTS.map((sc) => {
          const ScIcon = sc.Icon;
          const isOpenLink = sc.id === 'open_yt';
          const isSelected = activeShortcut === sc.id;

          if (isOpenLink) {
            return hasCurrentYouTube ? (
              <a
                key={sc.id}
                href={`https://www.youtube.com/watch?v=${encodeURIComponent(currentYouTubeId)}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 10px',
                  borderRadius: '9999px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  textDecoration: 'none',
                  backgroundColor: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#d4d4d8',
                  flexShrink: 0,
                }}
              >
                <ScIcon size={11} />
                <span>{sc.label}</span>
              </a>
            ) : (
              <button
                key={sc.id}
                type="button"
                disabled
                title="Load a YouTube song to open it on YouTube"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 10px',
                  borderRadius: '9999px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                  color: '#5a5a66',
                  flexShrink: 0,
                }}
              >
                <ScIcon size={11} />
                <span>{sc.label}</span>
              </button>
            );
          }

          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => onSelectShortcut(sc.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: '9999px',
                fontSize: '0.7rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                backgroundColor: isSelected ? '#E50914' : 'rgba(255, 255, 255, 0.06)',
                border: isSelected
                  ? '1px solid #E50914'
                  : '1px solid rgba(255, 255, 255, 0.09)',
                color: isSelected ? '#ffffff' : '#c4c4ce',
                flexShrink: 0,
              }}
            >
              <ScIcon size={11} />
              <span>{sc.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DiscoverySkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px 12px' }}>
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '8px',
            borderRadius: '8px',
            backgroundColor: 'rgba(255,255,255,0.03)',
          }}
        >
          <div className="mt-skeleton" style={{ width: '64px', height: '42px', borderRadius: '6px' }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div className="mt-skeleton" style={{ height: '11px', width: '82%', borderRadius: '4px' }} />
            <div className="mt-skeleton" style={{ height: '9px', width: '48%', borderRadius: '4px' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function YouTubeDiscoveryPanel({
  activeShortcut,
  searchQuery,
  youtubeSearchEnabled,
  currentTrack,
  isOwner,
  queue = [],
  trackEndedPulse = 0,
  onPlayNow,
  onAddToQueue,
  onSuggestTrack,
  onClose,
}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [previewTrack, setPreviewTrack] = useState(null);
  const [heading, setHeading] = useState('Trending Music');

  const queuedIds = new Set(queue.map((q) => q.mediaId));

  const seedKey =
    activeShortcut === 'related' || activeShortcut === 'recommended'
      ? `${currentTrack?.mediaId || ''}|${currentTrack?.mediaTitle || ''}|${currentTrack?.artistOrChannel || ''}`
      : '';

  const seedTitleRef = React.useRef('');
  const seedChannelRef = React.useRef('');
  const seedVideoIdRef = React.useRef('');
  seedTitleRef.current = currentTrack?.mediaTitle || '';
  seedChannelRef.current = currentTrack?.artistOrChannel || '';
  seedVideoIdRef.current = currentTrack?.mediaType === 'youtube' ? currentTrack?.mediaId || '' : '';

  const fetchDiscovery = useCallback(
    async (mode, queryText = '') => {
      if (!youtubeSearchEnabled) {
        setItems([]);
        setErrorCode('YOUTUBE_API_KEY_MISSING');
        setErrorMsg('');
        return;
      }

      setLoading(true);
      setErrorMsg('');
      setErrorCode('');

      try {
        let url = '';
        if (mode === 'search') {
          if (!queryText.trim()) {
            setItems([]);
            setLoading(false);
            return;
          }
          setHeading(`Results for "${queryText.trim()}"`);
          url = `${API_BASE}/api/youtube/search?q=${encodeURIComponent(queryText.trim())}&maxResults=12`;
        } else if (mode === 'related') {
          setHeading(
            seedTitleRef.current
              ? `Related to ${seedTitleRef.current}`
              : 'Related Music Videos'
          );
          const params = new URLSearchParams({
            videoId: seedVideoIdRef.current || '',
            title: seedTitleRef.current || 'top music hits',
            channelTitle: seedChannelRef.current || '',
            maxResults: '10',
          });
          url = `${API_BASE}/api/youtube/related?${params.toString()}`;
        } else {
          const labels = {
            trending: 'Trending Music',
            popular: 'Popular Songs',
            recommended: 'Recommended for You',
            music_videos: 'Music Videos',
            recent: 'Recently Released',
          };
          setHeading(labels[mode] || 'Discover Music');
          const params = new URLSearchParams({
            section: mode,
            seedTitle: seedTitleRef.current || '',
            seedChannel: seedChannelRef.current || '',
            maxResults: '12',
          });
          url = `${API_BASE}/api/youtube/browse?${params.toString()}`;
        }

        const res = await fetch(url);
        const data = await res.json();
        if (!res.ok) {
          setErrorCode(data?.code || 'API_ERROR');
          setErrorMsg(data?.error || 'Could not load YouTube tracks.');
          setItems([]);
        } else {
          setItems(Array.isArray(data.items) ? data.items : []);
        }
      } catch {
        setErrorCode('NETWORK_ERROR');
        setErrorMsg('Failed to reach MusicTogether discovery service.');
        setItems([]);
      } finally {
        setLoading(false);
      }
    },
    [youtubeSearchEnabled]
  );

  useEffect(() => {
    if (activeShortcut === 'search') {
      if (searchQuery.trim()) {
        fetchDiscovery('search', searchQuery);
      }
      return;
    }
    fetchDiscovery(activeShortcut);
  }, [activeShortcut, searchQuery, seedKey, fetchDiscovery]);

  const lastHandledPulseRef = React.useRef(trackEndedPulse);

  // Refresh next-song recommendations only when a trackNewly finishes while mounted
  useEffect(() => {
    if (trackEndedPulse > lastHandledPulseRef.current && youtubeSearchEnabled) {
      lastHandledPulseRef.current = trackEndedPulse;
      fetchDiscovery('related');
    } else {
      lastHandledPulseRef.current = trackEndedPulse;
    }
  }, [trackEndedPulse, youtubeSearchEnabled, fetchDiscovery]);

  const toTrackPayload = (item) => ({
    mediaType: 'youtube',
    mediaId: item.videoId,
    mediaTitle: item.title,
    artistOrChannel: item.channelTitle,
    thumbnailUrl: item.thumbnailUrl,
    durationSec: item.durationSec || 0,
  });

  return (
    <aside className="mt-discovery-pane" aria-label="YouTube music discovery">
      {/* Panel Header */}
      <div
        style={{
          flexShrink: 0,
          padding: '10px 12px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: '0.82rem',
              fontWeight: 800,
              color: '#fff',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {heading}
          </div>
          <div style={{ fontSize: '0.67rem', color: '#848491' }}>
            {isOwner
              ? 'Click Play or Queue without interrupting current track'
              : 'Preview songs or Suggest additions for the Host'}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Close discovery panel"
          aria-label="Close discovery panel"
          style={{
            width: '26px',
            height: '26px',
            borderRadius: '50%',
            backgroundColor: 'rgba(255, 255, 255, 0.07)',
            color: '#b8b8c2',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <X size={13} />
        </button>
      </div>

      {/* Inline Track Info Preview Drawer (stays inside panel, no page navigation) */}
      {previewTrack && (
        <div
          style={{
            flexShrink: 0,
            padding: '10px 12px',
            backgroundColor: '#1b1b22',
            borderBottom: '1px solid rgba(229, 9, 20, 0.3)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            animation: 'fadeIn 0.16s ease',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>
              {previewTrack.title}
            </div>
            <button
              type="button"
              onClick={() => setPreviewTrack(null)}
              title="Close track preview"
              aria-label="Close track preview"
              style={{
                background: 'transparent',
                color: '#848491',
                flexShrink: 0,
                height: '20px',
              }}
            >
              <X size={13} />
            </button>
          </div>
          <div style={{ fontSize: '0.68rem', color: '#b8b8c2' }}>
            Channel: <strong style={{ color: '#fff' }}>{previewTrack.channelTitle}</strong>
            {previewTrack.durationSec > 0 ? ` • ${formatTime(previewTrack.durationSec)}` : ''}
            {previewTrack.viewCount
              ? ` • ${Intl.NumberFormat('en', { notation: 'compact' }).format(previewTrack.viewCount)} views`
              : ''}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
            {isOwner ? (
              <>
                <button
                  type="button"
                  onClick={() => onPlayNow?.(toTrackPayload(previewTrack))}
                  style={{
                    backgroundColor: '#E50914',
                    color: '#fff',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Play size={11} fill="currentColor" /> Play Now
                </button>
                <button
                  type="button"
                  onClick={() => onAddToQueue?.(toTrackPayload(previewTrack))}
                  style={{
                    backgroundColor: 'rgba(255,255,255,0.1)',
                    color: '#fff',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}
                >
                  + Add to Queue
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onSuggestTrack?.(toTrackPayload(previewTrack))}
                style={{
                  backgroundColor: '#E50914',
                  color: '#fff',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                }}
              >
                Suggest Song
              </button>
            )}
            <a
              href={`https://www.youtube.com/watch?v=${encodeURIComponent(previewTrack.videoId)}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                marginLeft: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '0.68rem',
                fontWeight: 600,
                color: '#38bdf8',
                textDecoration: 'none',
              }}
            >
              YouTube <ExternalLink size={11} />
            </a>
          </div>
        </div>
      )}

      {/* Results Body */}
      {loading ? (
        <DiscoverySkeleton />
      ) : errorCode === 'YOUTUBE_API_KEY_MISSING' ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px 18px',
            textAlign: 'center',
            gap: '8px',
          }}
        >
          <Disc3 size={28} color="#E50914" />
          <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#fff' }}>
            YouTube Search API Key Needed
          </div>
          <p style={{ fontSize: '0.74rem', color: '#9ca3af', lineHeight: 1.5, maxWidth: '280px' }}>
            Add <code style={{ color: '#f4f4f6' }}>YOUTUBE_API_KEY</code> to{' '}
            <code style={{ color: '#f4f4f6' }}>server/.env</code> to enable live YouTube search, charts, and related suggestions without page scraping.
          </p>
          <p style={{ fontSize: '0.7rem', color: '#71717a', lineHeight: 1.4, maxWidth: '270px' }}>
            Direct YouTube &amp; YouTube Music link loading and audio uploads work anytime via the player source controls.
          </p>
        </div>
      ) : errorMsg ? (
        <div
          style={{
            padding: '20px 16px',
            textAlign: 'center',
            color: '#ff8585',
            fontSize: '0.76rem',
            lineHeight: 1.5,
          }}
        >
          {errorMsg}
        </div>
      ) : items.length === 0 ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            textAlign: 'center',
            color: '#848491',
            fontSize: '0.76rem',
            gap: '6px',
          }}
        >
          <Search size={22} color="#5a5a66" />
          <span>
            {activeShortcut === 'search'
              ? 'Enter a song name, artist, or genre above to search YouTube.'
              : 'No embeddable tracks returned for this category yet.'}
          </span>
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '10px 10px 12px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '7px',
          }}
        >
          {items.map((item) => {
            const payload = toTrackPayload(item);
            const inQueue = queuedIds.has(item.videoId);
            const isNowPlaying =
              currentTrack?.mediaType === 'youtube' && currentTrack?.mediaId === item.videoId;

            return (
              <div
                key={item.videoId}
                className="mt-card-hover"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '9px',
                  padding: '7px 8px',
                  borderRadius: '9px',
                  backgroundColor: isNowPlaying
                    ? 'rgba(229, 9, 20, 0.14)'
                    : 'rgba(255, 255, 255, 0.035)',
                  border: isNowPlaying
                    ? '1px solid rgba(229, 9, 20, 0.42)'
                    : '1px solid rgba(255, 255, 255, 0.07)',
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: '68px',
                    height: '44px',
                    borderRadius: '6px',
                    overflow: 'hidden',
                    backgroundColor: '#1a1a22',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  {item.durationSec > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        right: '3px',
                        bottom: '3px',
                        backgroundColor: 'rgba(0, 0, 0, 0.82)',
                        color: '#fff',
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        padding: '1px 4px',
                        borderRadius: '4px',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatTime(item.durationSec)}
                    </span>
                  )}
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    title={item.title}
                    style={{
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      color: '#fff',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.title}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontSize: '0.66rem',
                      color: '#848491',
                      marginTop: '1px',
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.channelTitle}
                    </span>
                    {item.verified && !item.regionRestricted && (
                      <span
                        title="Verified embeddable playback candidate"
                        style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}
                      >
                        <CircleCheck size={11} color="#46d369" />
                      </span>
                    )}
                    {item.regionRestricted && (
                      <span
                        title="Regional restrictions may apply in some countries"
                        style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}
                      >
                        <TriangleAlert size={11} color="#f5c518" />
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                  <button
                    type="button"
                    title="Preview song info"
                    aria-label={`Preview ${item.title}`}
                    onClick={() => setPreviewTrack(item)}
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(255, 255, 255, 0.06)',
                      color: '#b8b8c2',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Info size={12} />
                  </button>

                  {isOwner ? (
                    <>
                      <button
                        type="button"
                        title="Play now"
                        aria-label={`Play ${item.title}`}
                        onClick={() => onPlayNow?.(payload)}
                        style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '6px',
                          backgroundColor: '#E50914',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Play size={12} fill="currentColor" />
                      </button>
                      <button
                        type="button"
                        title={inQueue ? 'Add again to queue' : 'Add to queue'}
                        aria-label={`Add ${item.title} to queue`}
                        onClick={() => onAddToQueue?.(payload)}
                        style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '6px',
                          backgroundColor: inQueue
                            ? 'rgba(70, 211, 105, 0.16)'
                            : 'rgba(255, 255, 255, 0.09)',
                          color: inQueue ? '#46d369' : '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <ListPlus size={12} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      title="Suggest to Host"
                      aria-label={`Suggest ${item.title}`}
                      onClick={() => onSuggestTrack?.(payload)}
                      style={{
                        padding: '5px 8px',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(255, 255, 255, 0.09)',
                        color: '#fff',
                        fontSize: '0.67rem',
                        fontWeight: 700,
                      }}
                    >
                      Suggest
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}

export default YouTubeDiscoveryPanel;
