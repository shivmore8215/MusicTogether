import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Disc3,
  ExternalLink,
  FileMusic,
  Gauge,
  Link2,
  Loader2,
  Lock,
  MonitorPlay,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  TriangleAlert,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  API_BASE,
  formatTime,
  getYouTubeThumbnail,
  parseYouTubeInput,
} from '../utils/config';

let ytApiPromise = null;

function ensureYouTubeApi() {
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };

    const existingTag = document.querySelector('script[data-yt-api="true"]');
    if (!existingTag) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.dataset.ytApi = 'true';
      tag.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame Player API.'));
      };
      document.body.appendChild(tag);
    }
  });

  return ytApiPromise;
}

function isIpLiteralHostname(hostname = '') {
  const clean = String(hostname || '').replace(/^\[|\]$/g, '').trim();
  if (!clean) return false;
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(clean) || clean.includes(':');
}

function getYouTubeErrorDetails(code, hostname = '') {
  const isIpHost = isIpLiteralHostname(hostname);
  switch (code) {
    case 2:
      return {
        code: 2,
        heading: 'Invalid YouTube video ID',
        message: 'This YouTube link or video ID is invalid. Try selecting an alternative or pasting another link.',
      };
    case 5:
      return {
        code: 5,
        heading: 'YouTube player initialization failed',
        message: 'The YouTube HTML5 player encountered a playback error. Click Retry or try an alternative version.',
      };
    case 100:
      return {
        code: 100,
        heading: 'Video unavailable or removed',
        message: 'This YouTube video has been removed, set to private, or deleted.',
      };
    case 101:
    case 150:
      if (isIpHost) {
        return {
          code,
          isIpHostError: true,
          heading: `YouTube blocked raw IP origin (${hostname})`,
          message: `YouTube restricts embedded music playback on raw IP addresses (${hostname}). Open via localhost or a domain name instead of an IP address.`,
        };
      }
      return {
        code,
        heading: 'Embedding restricted or blocked',
        message:
          'YouTube refused embedded playback (Code ' +
          code +
          '). Either the rights holder restricted embedding/region, or a browser ad/privacy blocker stripped YouTube embed headers. Try an alternative version or allow youtube.com embeds.',
      };
    case 153:
      return {
        code: 153,
        heading: 'Embed referrer blocked (Error 153)',
        message:
          'YouTube blocked playback because HTTP Referer / client identification was stripped (often caused by strict privacy shields or extensions). Try an alternative version or allow referrers for this site.',
      };
    default:
      return {
        code: code ?? 'UNKNOWN',
        heading: 'Unable to play this video',
        message: 'YouTube cannot play this video in the embedded player.',
      };
  }
}

const VIDEO_MODES = [
  { id: 'hd', label: 'Full Stage', hint: 'Original full-stage responsive YouTube player' },
  { id: 'balanced', label: 'Standard 16:9', hint: 'Framed compliant 16:9 YouTube player (>= 356x200px)' },
];

function getYtStageContainerStyle(activeMediaType, videoMode) {
  const hiddenBase = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    visibility: 'hidden',
    opacity: 0,
    pointerEvents: 'none',
  };

  if (activeMediaType !== 'youtube') return hiddenBase;

  if (videoMode === 'balanced') {
    return {
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: 'min(94%, 560px)',
      minWidth: 'min(100%, 356px)',
      minHeight: '200px',
      aspectRatio: '16 / 9',
      maxHeight: '90%',
      borderRadius: '12px',
      overflow: 'hidden',
      zIndex: 4,
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow: '0 20px 50px rgba(0, 0, 0, 0.75)',
      backgroundColor: '#000',
      visibility: 'visible',
      opacity: 1,
      pointerEvents: 'none',
      transition: 'all 220ms cubic-bezier(0.4, 0, 0.2, 1)',
    };
  }

  return {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    minHeight: '200px',
    zIndex: 3,
    visibility: 'visible',
    opacity: 1,
    pointerEvents: 'none',
    transition: 'all 220ms cubic-bezier(0.4, 0, 0.2, 1)',
  };
}

function MusicPlayer({
  roomId,
  socket,
  isOwner,
  ownerName,
  userId,
  clockOffsetMs = 0,
  playbackMode = { repeat: 'off', shuffle: false },
  canNext = false,
  canPrev = false,
  shortcutsSlot = null,
  discoverySlot = null,
  reactionsOverlay = null,
  reactionsSlot = null,
  skipRequests = { count: 0, requesters: [] },
  hasRequestedSkip = false,
  onToggleSkipRequest = null,
  onPlayNext = null,
  onPlayPrev = null,
  onSetPlaybackMode = null,
  onTrackChange = null,
  onTrackEnded = null,
  onSelectAlternative = null,
  onSearchAgain = null,
  modalsOpen = false,
}) {
  const [sourceTab, setSourceTab] = useState('youtube');
  const [activeMediaType, setActiveMediaType] = useState(null);
  const [activeMediaId, setActiveMediaId] = useState(null);
  const [mediaTitle, setMediaTitle] = useState('');
  const [artistOrChannel, setArtistOrChannel] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [ytUrlInput, setYtUrlInput] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [playbackError, setPlaybackError] = useState(null); // { videoId, title, artist, code, heading, message }
  const [alternatives, setAlternatives] = useState([]);
  const [loadingAlternatives, setLoadingAlternatives] = useState(false);
  const [alternativesError, setAlternativesError] = useState('');
  const [directInputOpen, setDirectInputOpen] = useState(false);

  // Per-user Video Mode (defaults to Full Stage like original player; migrates deprecated <200x200 saver mode)
  const [videoMode, setVideoMode] = useState(() => {
    const saved = localStorage.getItem('mt_video_mode');
    if (saved === 'saver') {
      localStorage.setItem('mt_video_mode', 'hd');
      return 'hd';
    }
    return saved === 'balanced' ? 'balanced' : 'hd';
  });

  // Personal mute & volume state
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(85);
  const [autoplayMutedNotice, setAutoplayMutedNotice] = useState(false);

  const audioRef = useRef(null);
  const fileInputRef = useRef(null);
  const ytContainerRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const ytReadyRef = useRef(false);
  const ytPollRef = useRef(null);
  const autoplayCheckTimerRef = useRef(null);

  const mediaTypeRef = useRef(null);
  const mediaIdRef = useRef(null);
  const mediaTitleRef = useRef('');
  const artistRef = useRef('');
  const thumbnailRef = useRef(null);
  const loadedYtVideoIdRef = useRef(null);
  const pendingYtSyncRef = useRef(null);
  const pendingHostPlayRef = useRef(false);
  const lastSeqRef = useRef(0);
  const remoteGuardUntilRef = useRef(0);
  const clockOffsetRef = useRef(clockOffsetMs);
  const userMutedRef = useRef(false);
  const volumeRef = useRef(85);
  const latestSyncRef = useRef(null);
  const endedEmittedRef = useRef(false);
  const isOwnerRef = useRef(isOwner);
  const onTrackEndedRef = useRef(onTrackEnded);
  const failedVideoIdsRef = useRef(new Set());
  const bufferingWatchdogRef = useRef(null);
  const playbackErrorRef = useRef(null);

  const updatePlaybackError = useCallback((nextError) => {
    playbackErrorRef.current = nextError;
    setPlaybackError(nextError);
  }, []);

  useEffect(() => {
    clockOffsetRef.current = clockOffsetMs;
  }, [clockOffsetMs]);

  useEffect(() => {
    isOwnerRef.current = isOwner;
  }, [isOwner]);

  useEffect(() => {
    onTrackEndedRef.current = onTrackEnded;
  }, [onTrackEnded]);

  useEffect(() => {
    onTrackChange?.({
      mediaType: activeMediaType,
      mediaId: activeMediaId,
      mediaTitle,
      artistOrChannel,
      thumbnailUrl,
      durationSec: duration,
      isPlaying,
    });
  }, [
    activeMediaType,
    activeMediaId,
    mediaTitle,
    artistOrChannel,
    thumbnailUrl,
    duration,
    isPlaying,
    onTrackChange,
  ]);

  const handleChangeVideoMode = (mode) => {
    setVideoMode(mode);
    localStorage.setItem('mt_video_mode', mode);
  };

  const computeTargetTime = useCallback((timestamp, serverTime, playing) => {
    const base = Number(timestamp) || 0;
    if (!playing || !serverTime) return base;
    const estServerNow = Date.now() + (clockOffsetRef.current || 0);
    const delaySec = Math.max(0, Math.min(12, (estServerNow - serverTime) / 1000));
    return base + delaySec;
  }, []);

  const stopYtPolling = useCallback(() => {
    if (ytPollRef.current) {
      clearInterval(ytPollRef.current);
      ytPollRef.current = null;
    }
  }, []);

  const clearBufferingWatchdog = useCallback(() => {
    if (bufferingWatchdogRef.current) {
      clearTimeout(bufferingWatchdogRef.current);
      bufferingWatchdogRef.current = null;
    }
  }, []);

  const fetchAlternativesForTrack = useCallback(async (videoId, title, artist) => {
    if (!title && !artist) return;
    setLoadingAlternatives(true);
    setAlternativesError('');
    setAlternatives([]);

    try {
      const excludeList = Array.from(
        new Set([...failedVideoIdsRef.current, videoId].filter(Boolean))
      );
      const params = new URLSearchParams({
        videoId: videoId || '',
        title: title || '',
        channelTitle: artist || '',
        excludeIds: excludeList.join(','),
        maxResults: '4',
      });
      const res = await fetch(`${API_BASE}/api/youtube/alternatives?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setAlternativesError(data?.error || 'Could not search for alternative versions.');
      } else {
        setAlternatives(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      setAlternativesError('Network error while checking alternative versions.');
    } finally {
      setLoadingAlternatives(false);
    }
  }, []);

  const applyIframeReferrerPolicy = useCallback(() => {
    const iframe = ytContainerRef.current?.querySelector('iframe');
    if (iframe) {
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    }
  }, []);

  const clearAutoplayTimer = useCallback(() => {
    if (autoplayCheckTimerRef.current) {
      clearTimeout(autoplayCheckTimerRef.current);
      autoplayCheckTimerRef.current = null;
    }
  }, []);

  const applyVolumeToPlayers = useCallback((muted, vol) => {
    const clampedVol = Math.max(0, Math.min(100, Number(vol) || 0));
    if (audioRef.current) {
      audioRef.current.muted = muted;
      audioRef.current.volume = clampedVol / 100;
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.setVolume?.(clampedVol);
        if (muted) ytPlayerRef.current.mute?.();
        else ytPlayerRef.current.unMute?.();
      } catch {
        // Ignore YouTube readiness race
      }
    }
  }, []);

  const startYtPolling = useCallback(() => {
    stopYtPolling();
    ytPollRef.current = setInterval(() => {
      const player = ytPlayerRef.current;
      if (player && ytReadyRef.current && typeof player.getCurrentTime === 'function') {
        const t = player.getCurrentTime();
        const d = player.getDuration?.();
        if (Number.isFinite(t)) setCurrentTime(t);
        if (Number.isFinite(d) && d > 0) setDuration(d);
      }
    }, 500);
  }, [stopYtPolling]);

  const destroyYouTubePlayer = useCallback(() => {
    stopYtPolling();
    clearAutoplayTimer();
    clearBufferingWatchdog();
    ytReadyRef.current = false;
    loadedYtVideoIdRef.current = null;
    pendingYtSyncRef.current = null;
    pendingHostPlayRef.current = false;
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.destroy();
      } catch {
        // Ignore cleanup error
      }
      ytPlayerRef.current = null;
    }
    if (ytContainerRef.current) {
      ytContainerRef.current.innerHTML = '';
    }
  }, [clearAutoplayTimer, clearBufferingWatchdog, stopYtPolling]);

  const stopAllPlayback = useCallback(() => {
    destroyYouTubePlayer();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    mediaTypeRef.current = null;
    mediaIdRef.current = null;
    setActiveMediaType(null);
    setActiveMediaId(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setDuration(0);
  }, [destroyYouTubePlayer]);

  const notifyMuteState = useCallback(
    (muted) => {
      if (socket && roomId) {
        socket.emit('participant_mute_state', { roomId, isMuted: Boolean(muted) });
      }
    },
    [socket, roomId]
  );

  const verifyYouTubeAutoplay = useCallback(
    (player, YT) => {
      clearAutoplayTimer();
      if (userMutedRef.current) return;

      autoplayCheckTimerRef.current = setTimeout(() => {
        if (!ytPlayerRef.current || ytPlayerRef.current !== player || !ytReadyRef.current) return;
        const state = player.getPlayerState?.();
        if (state !== YT.PlayerState.PLAYING && state !== YT.PlayerState.BUFFERING) {
          try {
            player.mute?.();
            player.playVideo?.();
            setIsMuted(true);
            setAutoplayMutedNotice(true);
            notifyMuteState(true);
          } catch {
            // Ignore
          }
        }
      }, 850);
    },
    [clearAutoplayTimer, notifyMuteState]
  );

  const emitHostTrackEnded = useCallback(() => {
    if (!isOwnerRef.current || endedEmittedRef.current) return;
    endedEmittedRef.current = true;
    onTrackEndedRef.current?.();
    if (socket && roomId) {
      socket.emit('track_ended', { roomId });
    }
  }, [roomId, socket]);

  const mountYouTubePlayer = useCallback(
    async (
      videoId,
      {
        timestamp = 0,
        autoplay = false,
        title = 'YouTube Stream',
        artist = '',
        thumb = null,
        durationSec = 0,
      } = {}
    ) => {
      if (audioRef.current) {
        audioRef.current.pause();
      }

      endedEmittedRef.current = false;
      const resolvedThumb = thumb || getYouTubeThumbnail(videoId);
      setSourceTab('youtube');
      setActiveMediaType('youtube');
      setActiveMediaId(videoId);
      mediaTypeRef.current = 'youtube';
      mediaIdRef.current = videoId;
      mediaTitleRef.current = title || 'YouTube Stream';
      artistRef.current = artist || '';
      thumbnailRef.current = resolvedThumb;
      setMediaTitle(mediaTitleRef.current);
      setArtistOrChannel(artistRef.current);
      setThumbnailUrl(resolvedThumb);
      setThumbFailed(false);
      setStatusError('');
      updatePlaybackError(null);
      setAlternatives([]);
      setAlternativesError('');
      setCurrentTime(timestamp);
      if (durationSec > 0) setDuration(durationSec);
      setIsBuffering(autoplay);

      pendingYtSyncRef.current = { videoId, timestamp, autoplay };
      remoteGuardUntilRef.current = Date.now() + 1000;

      if (ytPlayerRef.current && ytReadyRef.current) {
        applyIframeReferrerPolicy();
        const YT = window.YT;
        try {
          applyVolumeToPlayers(userMutedRef.current, volumeRef.current);
          if (loadedYtVideoIdRef.current !== videoId) {
            loadedYtVideoIdRef.current = videoId;
            if (autoplay) {
              ytPlayerRef.current.loadVideoById({ videoId, startSeconds: timestamp });
              setIsPlaying(true);
              startYtPolling();
              if (YT) verifyYouTubeAutoplay(ytPlayerRef.current, YT);
            } else {
              ytPlayerRef.current.cueVideoById({ videoId, startSeconds: timestamp });
              setIsPlaying(false);
              setIsBuffering(false);
              stopYtPolling();
            }
          } else {
            ytPlayerRef.current.seekTo(timestamp, true);
            if (autoplay) {
              ytPlayerRef.current.playVideo();
              setIsPlaying(true);
              startYtPolling();
              if (YT) verifyYouTubeAutoplay(ytPlayerRef.current, YT);
            } else {
              ytPlayerRef.current.pauseVideo();
              setIsPlaying(false);
              setIsBuffering(false);
              stopYtPolling();
            }
          }
          return;
        } catch {
          // Recreate cleanly on error
        }
      }

      let YT = null;
      try {
        YT = await ensureYouTubeApi();
      } catch (err) {
        setIsBuffering(false);
        setIsPlaying(false);
        const msg = err?.message || 'Unable to load the official YouTube player script.';
        setStatusError(msg);
        updatePlaybackError({
          videoId,
          title: mediaTitleRef.current,
          artist: artistRef.current,
          code: 'API_LOAD_ERROR',
          heading: 'Player initialization failed',
          message: `${msg} Check your internet connection or ad-blocker settings and click Retry.`,
        });
        return;
      }
      if (!ytContainerRef.current) return;

      destroyYouTubePlayer();
      pendingYtSyncRef.current = { videoId, timestamp, autoplay };
      loadedYtVideoIdRef.current = videoId;

      const mountEl = document.createElement('div');
      mountEl.style.width = '100%';
      mountEl.style.height = '100%';
      ytContainerRef.current.appendChild(mountEl);

      ytPlayerRef.current = new YT.Player(mountEl, {
        width: '100%',
        height: '100%',
        videoId,
        playerVars: {
          autoplay: autoplay ? 1 : 0,
          start: Math.floor(timestamp),
          controls: 0,
          disablekb: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            ytReadyRef.current = true;
            applyIframeReferrerPolicy();
            const p = ev.target;
            applyVolumeToPlayers(userMutedRef.current, volumeRef.current);

            const d = p.getDuration?.() || 0;
            if (d > 0) setDuration(d);

            const vData = p.getVideoData?.() || {};
            if (vData.title && mediaTitleRef.current.startsWith('YouTube')) {
              mediaTitleRef.current = vData.title;
              setMediaTitle(vData.title);
            }
            if (vData.author && !artistRef.current) {
              artistRef.current = vData.author;
              setArtistOrChannel(vData.author);
            }

            if (isOwner && pendingHostPlayRef.current) {
              pendingHostPlayRef.current = false;
              pendingYtSyncRef.current = { videoId, timestamp: 0, autoplay: true };
              p.seekTo(0, true);
              p.playVideo();
              setIsPlaying(true);
              startYtPolling();
              socket?.emit('music_play', {
                roomId,
                mediaType: 'youtube',
                mediaId: videoId,
                mediaTitle: mediaTitleRef.current,
                artistOrChannel: artistRef.current || null,
                thumbnailUrl: thumbnailRef.current,
                durationSec: d || 0,
                timestamp: 0,
              });
              return;
            }

            const target = pendingYtSyncRef.current;
            if (target && target.videoId === videoId) {
              if (target.timestamp > 0) {
                p.seekTo(target.timestamp, true);
              }
              if (target.autoplay) {
                remoteGuardUntilRef.current = Date.now() + 900;
                p.playVideo();
                setIsPlaying(true);
                startYtPolling();
                verifyYouTubeAutoplay(p, YT);
              } else {
                setIsPlaying(false);
                setIsBuffering(false);
              }
            }
          },
          onStateChange: (ev) => {
            const d = ev.target.getDuration?.();
            if (Number.isFinite(d) && d > 0) setDuration(d);

            const vData = ev.target.getVideoData?.() || {};
            if (vData.title && mediaTitleRef.current.startsWith('YouTube')) {
              mediaTitleRef.current = vData.title;
              setMediaTitle(vData.title);
            }
            if (vData.author && !artistRef.current) {
              artistRef.current = vData.author;
              setArtistOrChannel(vData.author);
            }

            if (ev.data === YT.PlayerState.BUFFERING) {
              setIsBuffering(true);
            } else if (ev.data === YT.PlayerState.PLAYING) {
              endedEmittedRef.current = false;
              clearBufferingWatchdog();
              updatePlaybackError(null);
              setStatusError('');
              setIsBuffering(false);
              setIsPlaying(true);
              if (!userMutedRef.current && !ev.target.isMuted?.()) {
                setAutoplayMutedNotice(false);
              }
              startYtPolling();
            } else if (ev.data === YT.PlayerState.PAUSED) {
              clearBufferingWatchdog();
              setIsBuffering(false);
              if (Date.now() > remoteGuardUntilRef.current) {
                setIsPlaying(false);
                stopYtPolling();
              }
            } else if (ev.data === YT.PlayerState.ENDED) {
              clearBufferingWatchdog();
              setIsBuffering(false);
              setIsPlaying(false);
              setCurrentTime(0);
              stopYtPolling();
              emitHostTrackEnded();
            }
          },
          onError: (ev) => {
            clearBufferingWatchdog();
            setIsBuffering(false);
            setIsPlaying(false);
            stopYtPolling();

            const errInfo = getYouTubeErrorDetails(ev.data, window.location.hostname);
            const failedId = mediaIdRef.current || videoId;
            if (failedId) failedVideoIdsRef.current.add(failedId);

            setStatusError(errInfo.message);
            updatePlaybackError({
              videoId: failedId,
              title: mediaTitleRef.current,
              artist: artistRef.current,
              code: errInfo.code,
              isIpHostError: Boolean(errInfo.isIpHostError),
              heading: errInfo.heading,
              message: errInfo.message,
            });

            if (isOwnerRef.current) {
              fetchAlternativesForTrack(failedId, mediaTitleRef.current, artistRef.current);
            } else if (socket && roomId) {
              socket.emit('playback_issue_report', {
                roomId,
                videoId: failedId,
                errorCode: errInfo.code,
                errorMessage: errInfo.message,
              });
            }
          },
        },
      });
      applyIframeReferrerPolicy();
    },
    [
      applyIframeReferrerPolicy,
      applyVolumeToPlayers,
      clearBufferingWatchdog,
      destroyYouTubePlayer,
      emitHostTrackEnded,
      fetchAlternativesForTrack,
      isOwner,
      roomId,
      socket,
      startYtPolling,
      stopYtPolling,
      updatePlaybackError,
      verifyYouTubeAutoplay,
    ]
  );

  const loadAudioTrack = useCallback(
    async (
      trackUrl,
      {
        timestamp = 0,
        autoplay = false,
        title = 'Audio Track',
        artist = 'Uploaded Audio',
        thumb = null,
      } = {}
    ) => {
      destroyYouTubePlayer();
      endedEmittedRef.current = false;
      setSourceTab('audio');
      setActiveMediaType('audio');
      setActiveMediaId(trackUrl);
      mediaTypeRef.current = 'audio';
      mediaIdRef.current = trackUrl;
      mediaTitleRef.current = title || 'Audio Track';
      artistRef.current = artist || 'Uploaded Audio';
      thumbnailRef.current = thumb;
      setMediaTitle(mediaTitleRef.current);
      setArtistOrChannel(artistRef.current);
      setThumbnailUrl(thumb);
      setThumbFailed(false);
      setStatusError('');
      updatePlaybackError(null);
      setAlternatives([]);
      setIsBuffering(autoplay);

      const audio = audioRef.current;
      if (!audio) return;

      applyVolumeToPlayers(userMutedRef.current, volumeRef.current);

      const resolvedUrl = trackUrl.startsWith('http') ? trackUrl : `${API_BASE}${trackUrl}`;
      if (audio.src !== resolvedUrl) {
        audio.src = resolvedUrl;
      }

      const applySeekAndPlay = () => {
        audio.currentTime = Number(timestamp) || 0;
        setCurrentTime(Number(timestamp) || 0);
        if (autoplay) {
          audio
            .play()
            .then(() => {
              setIsPlaying(true);
              setIsBuffering(false);
              if (!userMutedRef.current) setAutoplayMutedNotice(false);
            })
            .catch(() => {
              audio.muted = true;
              audio
                .play()
                .then(() => {
                  setIsPlaying(true);
                  setIsBuffering(false);
                  setIsMuted(true);
                  setAutoplayMutedNotice(true);
                  notifyMuteState(true);
                })
                .catch(() => {
                  setIsPlaying(false);
                  setIsBuffering(false);
                  setAutoplayMutedNotice(true);
                });
            });
        } else {
          audio.pause();
          setIsPlaying(false);
          setIsBuffering(false);
        }
      };

      if (audio.readyState >= 1) {
        applySeekAndPlay();
      } else {
        const onLoaded = () => {
          audio.removeEventListener('loadedmetadata', onLoaded);
          setDuration(audio.duration || 0);
          applySeekAndPlay();
        };
        audio.addEventListener('loadedmetadata', onLoaded);
        audio.load();
      }
    },
    [applyVolumeToPlayers, destroyYouTubePlayer, notifyMuteState, updatePlaybackError]
  );

  // Audio native event bindings
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      if (mediaTypeRef.current === 'audio') setCurrentTime(audio.currentTime);
    };
    const onLoadedMetadata = () => {
      if (mediaTypeRef.current === 'audio') setDuration(audio.duration || 0);
    };
    const onWaiting = () => {
      if (mediaTypeRef.current === 'audio') setIsBuffering(true);
    };
    const onPlaying = () => {
      if (mediaTypeRef.current === 'audio') {
        endedEmittedRef.current = false;
        setIsBuffering(false);
      }
    };
    const onEnded = () => {
      if (mediaTypeRef.current === 'audio') {
        setIsPlaying(false);
        setIsBuffering(false);
        setCurrentTime(0);
        emitHostTrackEnded();
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('ended', onEnded);
    };
  }, [emitHostTrackEnded]);

  // Unmount cleanup
  useEffect(() => {
    return () => {
      stopAllPlayback();
    };
  }, [stopAllPlayback]);

  // Buffering / connection stall watchdog for YouTube streams
  useEffect(() => {
    clearBufferingWatchdog();
    if (activeMediaType !== 'youtube' || !isBuffering || playbackError) return undefined;

    bufferingWatchdogRef.current = setTimeout(() => {
      const player = ytPlayerRef.current;
      const state = player?.getPlayerState?.();
      if (state === window.YT?.PlayerState?.PLAYING) {
        setIsBuffering(false);
        return;
      }
      setIsBuffering(false);
      const failedId = mediaIdRef.current || activeMediaId;
      const msg =
        'YouTube stream stalled or lost connection while buffering. Click Retry or try another version.';
      setStatusError(msg);
      updatePlaybackError({
        videoId: failedId,
        title: mediaTitleRef.current,
        artist: artistRef.current,
        code: 'BUFFER_TIMEOUT',
        heading: 'Playback stalled while buffering',
        message: msg,
      });
      if (!isOwnerRef.current && socket && roomId) {
        socket.emit('playback_issue_report', {
          roomId,
          videoId: failedId,
          errorCode: 'BUFFER_TIMEOUT',
          errorMessage: msg,
        });
      }
    }, 12000);

    return () => clearBufferingWatchdog();
  }, [activeMediaId, activeMediaType, clearBufferingWatchdog, isBuffering, playbackError, roomId, socket, updatePlaybackError]);

  // Host periodic drift heartbeat (every 4s while playing)
  useEffect(() => {
    if (!isOwner || !isPlaying || !socket || !roomId) return undefined;

    const timer = setInterval(() => {
      const id = mediaIdRef.current;
      const type = mediaTypeRef.current;
      if (!id || !type) return;

      let ts = 0;
      if (type === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ts = ytPlayerRef.current.getCurrentTime?.() || 0;
      } else if (type === 'audio' && audioRef.current) {
        ts = audioRef.current.currentTime || 0;
      }

      socket.emit('music_sync_heartbeat', {
        roomId,
        mediaType: type,
        mediaId: id,
        timestamp: ts,
        isPlaying: true,
      });
    }, 4000);

    return () => clearInterval(timer);
  }, [isOwner, isPlaying, socket, roomId]);

  // Socket sync listeners
  useEffect(() => {
    if (!socket) return undefined;

    const shouldIgnoreSeq = (seq) => {
      if (typeof seq !== 'number' || seq <= 0) return false;
      if (seq <= lastSeqRef.current) return true;
      lastSeqRef.current = seq;
      return false;
    };

    const handleSyncState = (state) => {
      if (!state?.mediaId) return;
      if (typeof state.seq === 'number') {
        lastSeqRef.current = state.seq;
      }
      const targetTs = computeTargetTime(state.timestamp, state.serverTime, state.isPlaying);
      latestSyncRef.current = { ...state, timestamp: targetTs, receivedAt: Date.now() };

      if (state.mediaType === 'youtube') {
        mountYouTubePlayer(state.mediaId, {
          timestamp: targetTs,
          autoplay: Boolean(state.isPlaying),
          title: state.mediaTitle || 'YouTube Stream',
          artist: state.artistOrChannel || '',
          thumb: state.thumbnailUrl || getYouTubeThumbnail(state.mediaId),
          durationSec: state.durationSec || 0,
        });
      } else if (state.mediaType === 'audio') {
        loadAudioTrack(state.mediaId, {
          timestamp: targetTs,
          autoplay: Boolean(state.isPlaying),
          title: state.mediaTitle || 'Audio Stream',
          artist: state.artistOrChannel || 'Uploaded Audio',
          thumb: state.thumbnailUrl || null,
        });
      }
    };

    const handleSyncLoad = (data) => {
      if (!data?.mediaId || shouldIgnoreSeq(data.seq)) return;
      latestSyncRef.current = { ...data, isPlaying: false, timestamp: 0, receivedAt: Date.now() };

      if (data.mediaType === 'youtube') {
        mountYouTubePlayer(data.mediaId, {
          timestamp: 0,
          autoplay: false,
          title: data.mediaTitle || 'YouTube Stream',
          artist: data.artistOrChannel || '',
          thumb: data.thumbnailUrl || getYouTubeThumbnail(data.mediaId),
          durationSec: data.durationSec || 0,
        });
      } else if (data.mediaType === 'audio') {
        loadAudioTrack(data.mediaId, {
          timestamp: 0,
          autoplay: false,
          title: data.mediaTitle || 'Audio Stream',
          artist: data.artistOrChannel || 'Uploaded Audio',
          thumb: data.thumbnailUrl || null,
        });
      }
    };

    const handleSyncPlay = (data) => {
      if (!data || shouldIgnoreSeq(data.seq)) return;
      const targetTs = computeTargetTime(data.timestamp, data.serverTime, true);
      const type = data.mediaType || mediaTypeRef.current;
      const id = data.mediaId || mediaIdRef.current;

      latestSyncRef.current = {
        mediaType: type,
        mediaId: id,
        mediaTitle: data.mediaTitle || mediaTitleRef.current,
        artistOrChannel: data.artistOrChannel || artistRef.current,
        thumbnailUrl: data.thumbnailUrl || thumbnailRef.current,
        durationSec: data.durationSec || 0,
        isPlaying: true,
        timestamp: targetTs,
        receivedAt: Date.now(),
      };

      if (type === 'youtube' && id) {
        mountYouTubePlayer(id, {
          timestamp: targetTs,
          autoplay: true,
          title: data.mediaTitle || mediaTitleRef.current || 'YouTube Stream',
          artist: data.artistOrChannel || artistRef.current || '',
          thumb: data.thumbnailUrl || thumbnailRef.current || getYouTubeThumbnail(id),
          durationSec: data.durationSec || 0,
        });
      } else if (type === 'audio' && id) {
        loadAudioTrack(id, {
          timestamp: targetTs,
          autoplay: true,
          title: data.mediaTitle || mediaTitleRef.current || 'Audio Stream',
          artist: data.artistOrChannel || artistRef.current || 'Uploaded Audio',
          thumb: data.thumbnailUrl || thumbnailRef.current || null,
        });
      }
    };

    const handleSyncPause = (data) => {
      if (shouldIgnoreSeq(data?.seq)) return;
      const ts = Number(data?.timestamp) || 0;
      const type = data?.mediaType || mediaTypeRef.current;

      latestSyncRef.current = {
        ...(latestSyncRef.current || {}),
        isPlaying: false,
        timestamp: ts,
        receivedAt: Date.now(),
      };
      remoteGuardUntilRef.current = Date.now() + 900;
      setAutoplayMutedNotice(false);

      if (type === 'youtube') {
        pendingYtSyncRef.current = {
          videoId: mediaIdRef.current,
          timestamp: ts,
          autoplay: false,
        };
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.seekTo(ts, true);
          ytPlayerRef.current.pauseVideo();
        }
        stopYtPolling();
      } else if (audioRef.current) {
        audioRef.current.currentTime = ts;
        audioRef.current.pause();
      }
      setCurrentTime(ts);
      setIsPlaying(false);
      setIsBuffering(false);
    };

    const handleSyncSeek = (data) => {
      if (shouldIgnoreSeq(data?.seq)) return;
      const targetTs = computeTargetTime(data?.timestamp, data?.serverTime, Boolean(data?.isPlaying));
      const type = data?.mediaType || mediaTypeRef.current;

      if (latestSyncRef.current) {
        latestSyncRef.current = {
          ...latestSyncRef.current,
          timestamp: targetTs,
          receivedAt: Date.now(),
        };
      }
      remoteGuardUntilRef.current = Date.now() + 900;

      if (type === 'youtube') {
        if (pendingYtSyncRef.current) {
          pendingYtSyncRef.current.timestamp = targetTs;
        }
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.seekTo(targetTs, true);
        }
      } else if (audioRef.current) {
        audioRef.current.currentTime = targetTs;
      }
      setCurrentTime(targetTs);
    };

    const handleSyncHeartbeat = (data) => {
      if (!data?.mediaId) return;
      if (typeof data.seq === 'number' && data.seq < lastSeqRef.current) return;
      if (typeof data.seq === 'number') lastSeqRef.current = data.seq;

      const targetTs = computeTargetTime(data.timestamp, data.serverTime, data.isPlaying);
      latestSyncRef.current = {
        ...data,
        timestamp: targetTs,
        receivedAt: Date.now(),
      };

      if (mediaIdRef.current !== data.mediaId || mediaTypeRef.current !== data.mediaType) {
        handleSyncState(data);
        return;
      }

      if (playbackErrorRef.current?.videoId === data.mediaId) {
        return;
      }

      if (data.mediaType === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        const localTime = ytPlayerRef.current.getCurrentTime?.() || 0;
        if (Math.abs(localTime - targetTs) > 1.5) {
          remoteGuardUntilRef.current = Date.now() + 900;
          ytPlayerRef.current.seekTo(targetTs, true);
          setCurrentTime(targetTs);
        }
        const ytState = ytPlayerRef.current.getPlayerState?.();
        if (
          data.isPlaying &&
          ytState !== window.YT?.PlayerState?.PLAYING &&
          ytState !== window.YT?.PlayerState?.BUFFERING
        ) {
          ytPlayerRef.current.playVideo();
          setIsPlaying(true);
          startYtPolling();
        }
      } else if (data.mediaType === 'audio' && audioRef.current) {
        const localTime = audioRef.current.currentTime || 0;
        if (Math.abs(localTime - targetTs) > 1.5) {
          audioRef.current.currentTime = targetTs;
          setCurrentTime(targetTs);
        }
        if (data.isPlaying && audioRef.current.paused) {
          audioRef.current.play().catch(() => {});
        }
      }
    };

    const handleRoomClosed = () => {
      stopAllPlayback();
    };

    socket.on('sync_state', handleSyncState);
    socket.on('sync_load', handleSyncLoad);
    socket.on('sync_play', handleSyncPlay);
    socket.on('sync_pause', handleSyncPause);
    socket.on('sync_seek', handleSyncSeek);
    socket.on('sync_heartbeat', handleSyncHeartbeat);
    socket.on('room_closed', handleRoomClosed);

    return () => {
      socket.off('sync_state', handleSyncState);
      socket.off('sync_load', handleSyncLoad);
      socket.off('sync_play', handleSyncPlay);
      socket.off('sync_pause', handleSyncPause);
      socket.off('sync_seek', handleSyncSeek);
      socket.off('sync_heartbeat', handleSyncHeartbeat);
      socket.off('room_closed', handleRoomClosed);
    };
  }, [
    computeTargetTime,
    loadAudioTrack,
    mountYouTubePlayer,
    socket,
    startYtPolling,
    stopAllPlayback,
    stopYtPolling,
  ]);

  // ─── Host Direct URL / Upload Actions ───
  const handleLoadYouTube = async (e) => {
    e.preventDefault();
    if (!isOwner) return;

    const { videoId, error } = parseYouTubeInput(ytUrlInput);
    if (!videoId) {
      setStatusError(error);
      return;
    }

    setStatusError('');
    updatePlaybackError(null);
    setLoadingMeta(true);

    let title = `YouTube Track (${videoId})`;
    let artist = 'YouTube';
    let thumb = getYouTubeThumbnail(videoId);
    let durationSec = 0;

    try {
      const res = await fetch(`${API_BASE}/api/youtube/meta?videoId=${encodeURIComponent(videoId)}`);
      const meta = await res.json();
      if (res.status === 403 || res.status === 404 || meta.embeddable === false) {
        failedVideoIdsRef.current.add(videoId);
        const msg = meta.error || 'This YouTube track cannot be embedded.';
        const blockedTitle = meta.title || ytUrlInput.trim();
        const blockedArtist = meta.author || '';
        setStatusError(msg);
        updatePlaybackError({
          videoId,
          title: blockedTitle,
          artist: blockedArtist,
          code: meta.code || res.status,
          heading: 'Unable to play this video',
          message: msg,
        });
        setLoadingMeta(false);
        if (meta.title || meta.author) {
          fetchAlternativesForTrack(videoId, blockedTitle, blockedArtist);
        }
        return;
      }
      if (meta.title) title = meta.title;
      if (meta.author) artist = meta.author;
      if (meta.thumbnailUrl) thumb = meta.thumbnailUrl;
      if (meta.durationSec) durationSec = Number(meta.durationSec) || 0;
    } catch {
      // Fallback gracefully if metadata fetch fails
    } finally {
      setLoadingMeta(false);
    }

    pendingHostPlayRef.current = false;
    setDirectInputOpen(false);
    await mountYouTubePlayer(videoId, {
      timestamp: 0,
      autoplay: false,
      title,
      artist,
      thumb,
      durationSec,
    });
    socket?.emit('music_load', {
      roomId,
      mediaType: 'youtube',
      mediaId: videoId,
      mediaTitle: title,
      artistOrChannel: artist,
      thumbnailUrl: thumb,
      durationSec,
    });
  };

  const handleAudioUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !isOwner) return;

    try {
      setStatusError('');
      setUploading(true);
      const formData = new FormData();
      formData.append('audio', file);

      const res = await fetch(`${API_BASE}/api/rooms/${encodeURIComponent(roomId)}/upload`, {
        method: 'POST',
        headers: { 'x-user-id': userId },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Audio upload failed.');
      }

      setDirectInputOpen(false);
      await loadAudioTrack(data.trackUrl, {
        timestamp: 0,
        autoplay: false,
        title: data.title || file.name,
        artist: 'Uploaded Audio',
        thumb: null,
      });

      socket?.emit('music_load', {
        roomId,
        mediaType: 'audio',
        mediaId: data.trackUrl,
        mediaTitle: data.title || file.name,
        artistOrChannel: 'Uploaded Audio',
        thumbnailUrl: null,
      });
    } catch (err) {
      setStatusError(err.message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRetryPlayback = useCallback(async () => {
    const retryId = playbackError?.videoId || mediaIdRef.current || activeMediaId;
    if (!retryId) return;

    const resumeTs = currentTime || 0;
    const shouldPlay = isOwner ? true : Boolean(latestSyncRef.current?.isPlaying);
    updatePlaybackError(null);
    setStatusError('');
    destroyYouTubePlayer();

    await mountYouTubePlayer(retryId, {
      timestamp: resumeTs,
      autoplay: shouldPlay,
      title: mediaTitleRef.current || playbackError?.title || 'YouTube Stream',
      artist: artistRef.current || playbackError?.artist || '',
      thumb: thumbnailRef.current || getYouTubeThumbnail(retryId),
      durationSec: duration || 0,
    });

    if (isOwner && mediaIdRef.current === retryId) {
      socket?.emit('music_play', {
        roomId,
        mediaType: 'youtube',
        mediaId: retryId,
        mediaTitle: mediaTitleRef.current,
        artistOrChannel: artistRef.current || null,
        thumbnailUrl: thumbnailRef.current,
        durationSec: duration || 0,
        timestamp: resumeTs,
      });
    }
  }, [
    activeMediaId,
    currentTime,
    destroyYouTubePlayer,
    duration,
    isOwner,
    mountYouTubePlayer,
    playbackError,
    roomId,
    socket,
    updatePlaybackError,
  ]);

  const handlePlay = useCallback(() => {
    if (!isOwner || !mediaIdRef.current) return;
    updatePlaybackError(null);
    setStatusError('');

    if (mediaTypeRef.current === 'youtube') {
      if (!ytPlayerRef.current || !ytReadyRef.current) {
        pendingHostPlayRef.current = true;
        if (pendingYtSyncRef.current) {
          pendingYtSyncRef.current.autoplay = true;
        }
        setIsBuffering(true);
        return;
      }
      const t = ytPlayerRef.current.getCurrentTime?.() || currentTime;
      ytPlayerRef.current.playVideo();
      setIsPlaying(true);
      startYtPolling();
      socket?.emit('music_play', {
        roomId,
        mediaType: 'youtube',
        mediaId: mediaIdRef.current,
        mediaTitle: mediaTitleRef.current,
        artistOrChannel: artistRef.current || null,
        thumbnailUrl: thumbnailRef.current,
        durationSec: duration || 0,
        timestamp: t,
      });
    } else if (mediaTypeRef.current === 'audio' && audioRef.current) {
      const t = audioRef.current.currentTime || 0;
      audioRef.current
        .play()
        .then(() => {
          setIsPlaying(true);
          socket?.emit('music_play', {
            roomId,
            mediaType: 'audio',
            mediaId: mediaIdRef.current,
            mediaTitle: mediaTitleRef.current,
            artistOrChannel: artistRef.current || 'Uploaded Audio',
            thumbnailUrl: thumbnailRef.current,
            durationSec: duration || 0,
            timestamp: t,
          });
        })
        .catch(() => setStatusError('Unable to start audio playback.'));
    }
  }, [currentTime, duration, isOwner, roomId, socket, startYtPolling, updatePlaybackError]);

  const handlePause = useCallback(() => {
    if (!isOwner || !mediaIdRef.current) return;
    pendingHostPlayRef.current = false;

    if (mediaTypeRef.current === 'youtube') {
      if (!ytPlayerRef.current || !ytReadyRef.current) return;
      const t = ytPlayerRef.current.getCurrentTime?.() || currentTime;
      ytPlayerRef.current.pauseVideo();
      setIsPlaying(false);
      stopYtPolling();
      socket?.emit('music_pause', {
        roomId,
        mediaType: 'youtube',
        timestamp: t,
      });
    } else if (mediaTypeRef.current === 'audio' && audioRef.current) {
      const t = audioRef.current.currentTime || 0;
      audioRef.current.pause();
      setIsPlaying(false);
      socket?.emit('music_pause', {
        roomId,
        mediaType: 'audio',
        timestamp: t,
      });
    }
  }, [currentTime, isOwner, roomId, socket, stopYtPolling]);

  const applySeek = useCallback(
    (nextTime) => {
      if (!isOwner || !mediaIdRef.current) return;
      const maxD = duration > 0 ? duration : nextTime;
      const clamped = Math.max(0, Math.min(maxD, Number(nextTime) || 0));
      setCurrentTime(clamped);

      if (mediaTypeRef.current === 'youtube') {
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.seekTo(clamped, true);
        }
        socket?.emit('music_seek', {
          roomId,
          mediaType: 'youtube',
          timestamp: clamped,
          isPlaying,
        });
      } else if (mediaTypeRef.current === 'audio' && audioRef.current) {
        audioRef.current.currentTime = clamped;
        socket?.emit('music_seek', {
          roomId,
          mediaType: 'audio',
          timestamp: clamped,
          isPlaying,
        });
      }
    },
    [duration, isOwner, isPlaying, roomId, socket]
  );

  const handleSeek = (e) => applySeek(e.target.value);
  const handleSkip = useCallback((deltaSec) => applySeek(currentTime + deltaSec), [applySeek, currentTime]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    userMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    setAutoplayMutedNotice(false);
    applyVolumeToPlayers(nextMuted, volumeRef.current);
    notifyMuteState(nextMuted);

    if (!nextMuted && latestSyncRef.current?.isPlaying) {
      const sync = latestSyncRef.current;
      const elapsed = sync.receivedAt ? (Date.now() - sync.receivedAt) / 1000 : 0;
      const liveTs = (Number(sync.timestamp) || 0) + elapsed;
      if (mediaTypeRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.seekTo(liveTs, true);
        ytPlayerRef.current.playVideo();
      } else if (mediaTypeRef.current === 'audio' && audioRef.current) {
        audioRef.current.currentTime = liveTs;
        audioRef.current.play().catch(() => {});
      }
    }
  }, [applyVolumeToPlayers, isMuted, notifyMuteState]);

  const handleVolumeChange = (e) => {
    const nextVol = Number(e.target.value);
    volumeRef.current = nextVol;
    setVolume(nextVol);
    const shouldMute = nextVol === 0;
    if (shouldMute !== isMuted) {
      notifyMuteState(shouldMute);
    }
    userMutedRef.current = shouldMute;
    setIsMuted(shouldMute);
    if (!shouldMute) setAutoplayMutedNotice(false);
    applyVolumeToPlayers(shouldMute, nextVol);
  };

  const handleUnmuteFromAutoplay = () => {
    userMutedRef.current = false;
    setIsMuted(false);
    setAutoplayMutedNotice(false);
    notifyMuteState(false);
    const vol = volumeRef.current > 0 ? volumeRef.current : 85;
    volumeRef.current = vol;
    setVolume(vol);
    applyVolumeToPlayers(false, vol);

    const sync = latestSyncRef.current;
    if (sync?.isPlaying) {
      const elapsed = sync.receivedAt ? (Date.now() - sync.receivedAt) / 1000 : 0;
      const liveTs = (Number(sync.timestamp) || 0) + elapsed;
      if (mediaTypeRef.current === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.seekTo(liveTs, true);
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
        startYtPolling();
      } else if (audioRef.current) {
        audioRef.current.currentTime = liveTs;
        audioRef.current.play().catch(() => {});
      }
    }
  };

  // Safe Keyboard Shortcuts (Play/Pause, Mute, Seek, Prev/Next)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (modalsOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        e.target?.isContentEditable
      ) {
        return;
      }

      if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.code === 'Space' && isOwner && mediaIdRef.current) {
        e.preventDefault();
        if (isPlaying) handlePause();
        else handlePlay();
      } else if (e.code === 'ArrowRight' && e.shiftKey && isOwner && canNext) {
        e.preventDefault();
        onPlayNext?.();
      } else if (e.code === 'ArrowLeft' && e.shiftKey && isOwner && canPrev) {
        e.preventDefault();
        onPlayPrev?.();
      } else if (e.code === 'ArrowRight' && isOwner && mediaIdRef.current) {
        e.preventDefault();
        handleSkip(10);
      } else if (e.code === 'ArrowLeft' && isOwner && mediaIdRef.current) {
        e.preventDefault();
        handleSkip(-10);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canNext,
    canPrev,
    handlePause,
    handlePlay,
    handleSkip,
    handleToggleMute,
    isOwner,
    isPlaying,
    modalsOpen,
    onPlayNext,
    onPlayPrev,
  ]);

  const hasMedia = Boolean(activeMediaType);
  const nextRepeatValue = () => {
    const order = ['off', 'queue', 'track'];
    return order[(order.indexOf(playbackMode.repeat) + 1) % order.length];
  };
  const RepeatIcon = playbackMode.repeat === 'track' ? Repeat1 : Repeat;

  return (
    <div
      style={{
        position: 'relative',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#0c0c10',
      }}
    >
      <audio ref={audioRef} preload="auto" />

      {/* Top Stage Shortcuts + Search */}
      {shortcutsSlot}

      {/* Middle Split Workspace: Player Visual Pane + Non-Blocking Discovery Panel */}
      <div className="mt-stage-workspace">
        <div className="mt-player-pane">
          {reactionsOverlay}

          {/* Ambient Blurred Artwork Backdrop in Balanced / Data Saver / Idle */}
          {thumbnailUrl && (activeMediaType !== 'youtube' || videoMode !== 'hd') && (
            <div
              style={{
                position: 'absolute',
                inset: '-20px',
                backgroundImage: `url(${thumbnailUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                filter: 'blur(36px) saturate(1.25) brightness(0.28)',
                transform: 'scale(1.1)',
                zIndex: 1,
              }}
            />
          )}

          {/* Top-Right Per-User Video Quality / Data Mode Selector */}
          {activeMediaType === 'youtube' && (
            <div
              role="group"
              aria-label="Video bandwidth and quality mode"
              style={{
                position: 'absolute',
                top: '12px',
                right: '12px',
                zIndex: 20,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
                padding: '3px',
                borderRadius: '9999px',
                backgroundColor: 'rgba(12, 12, 16, 0.84)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                backdropFilter: 'blur(10px)',
              }}
            >
              <Gauge size={12} color="#b8b8c2" style={{ marginLeft: '6px', marginRight: '2px' }} />
              {VIDEO_MODES.map((m) => {
                const active = videoMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    title={m.hint}
                    onClick={() => handleChangeVideoMode(m.id)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '9999px',
                      fontSize: '0.67rem',
                      fontWeight: 700,
                      backgroundColor: active ? '#E50914' : 'transparent',
                      color: active ? '#ffffff' : '#b8b8c2',
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Persistent YouTube Player Container (strictly >= 200px compliant size) */}
          <div ref={ytContainerRef} style={getYtStageContainerStyle(activeMediaType, videoMode)} />

          {/* Click Shield prevents independent iframe pause/seek; Host clicks toggle play/pause */}
          {activeMediaType === 'youtube' && !playbackError && (
            <div
              onClick={isOwner ? (isPlaying ? handlePause : handlePlay) : undefined}
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 9,
                cursor: isOwner ? 'pointer' : 'default',
              }}
            />
          )}

          {/* Smart Error & Alternative Recovery Card (replaces dead/broken YouTube embed cleanly) */}
          {playbackError && (
            <div
              role="alert"
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 22,
                backgroundColor: 'rgba(11, 11, 15, 0.92)',
                backdropFilter: 'blur(12px)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px 20px',
                overflowY: 'auto',
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: '470px',
                  backgroundColor: '#16161d',
                  border: '1px solid rgba(229, 9, 20, 0.42)',
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 20px 48px rgba(0, 0, 0, 0.78)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '9px',
                      backgroundColor: 'rgba(229, 9, 20, 0.16)',
                      border: '1px solid rgba(229, 9, 20, 0.4)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <TriangleAlert size={18} color="#E50914" />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#fff' }}>
                        {playbackError.heading || 'Unable to play this video'}
                      </span>
                      {playbackError.code && (
                        <span
                          style={{
                            fontSize: '0.64rem',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '9999px',
                            backgroundColor: 'rgba(229, 9, 20, 0.18)',
                            color: '#ff8585',
                          }}
                        >
                          Code {playbackError.code}
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '0.76rem', color: '#b8b8c2', marginTop: '3px', lineHeight: 1.45 }}>
                      {playbackError.message}
                    </p>
                  </div>
                </div>

                {/* Recovery Action Buttons */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                  {playbackError.isIpHostError &&
                    ['127.0.0.1', '::1', '[::1]'].includes(window.location.hostname) && (
                      <a
                        href={`${window.location.protocol}//localhost${
                          window.location.port ? `:${window.location.port}` : ''
                        }${window.location.pathname}${window.location.search}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '6px 11px',
                          borderRadius: '7px',
                          backgroundColor: '#46d369',
                          color: '#0b0b0e',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          textDecoration: 'none',
                        }}
                      >
                        <ExternalLink size={12} />
                        <span>Open on localhost</span>
                      </a>
                    )}

                  <button
                    type="button"
                    onClick={handleRetryPlayback}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '6px 11px',
                      borderRadius: '7px',
                      backgroundColor: '#E50914',
                      color: '#fff',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                    }}
                  >
                    <RotateCcw size={12} />
                    <span>Retry</span>
                  </button>

                  {isOwner && (
                    <button
                      type="button"
                      disabled={loadingAlternatives}
                      onClick={() =>
                        fetchAlternativesForTrack(
                          playbackError.videoId,
                          playbackError.title || mediaTitle,
                          playbackError.artist || artistOrChannel
                        )
                      }
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '6px 11px',
                        borderRadius: '7px',
                        backgroundColor: 'rgba(255, 255, 255, 0.1)',
                        color: '#fff',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                      }}
                    >
                      {loadingAlternatives ? (
                        <Loader2 size={12} style={{ animation: 'spinSlow 1s linear infinite' }} />
                      ) : (
                        <RefreshCw size={12} />
                      )}
                      <span>{loadingAlternatives ? 'Searching...' : 'Find Alternative'}</span>
                    </button>
                  )}

                  {typeof onSearchAgain === 'function' && (
                    <button
                      type="button"
                      onClick={() => onSearchAgain(playbackError.title || mediaTitle)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '6px 11px',
                        borderRadius: '7px',
                        backgroundColor: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        color: '#d4d4d8',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                      }}
                    >
                      <Search size={12} />
                      <span>Search Again</span>
                    </button>
                  )}

                  {playbackError.videoId && (
                    <a
                      href={`https://www.youtube.com/watch?v=${encodeURIComponent(playbackError.videoId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        marginLeft: 'auto',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: '#38bdf8',
                        textDecoration: 'none',
                      }}
                    >
                      <span>Open on YouTube</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>

                {/* Validated Same-Song Alternatives (Host Approval) */}
                {isOwner && loadingAlternatives && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(255, 255, 255, 0.04)',
                      color: '#b8b8c2',
                      fontSize: '0.74rem',
                    }}
                  >
                    <Loader2 size={13} style={{ animation: 'spinSlow 1s linear infinite' }} />
                    <span>Searching YouTube for Official Audio, Video &amp; Lyrics versions...</span>
                  </div>
                )}

                {isOwner && !loadingAlternatives && alternativesError && (
                  <div style={{ fontSize: '0.72rem', color: '#f5c518' }}>{alternativesError}</div>
                )}

                {isOwner && !loadingAlternatives && alternatives.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '2px' }}>
                    <div
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        letterSpacing: '0.5px',
                        textTransform: 'uppercase',
                        color: '#46d369',
                      }}
                    >
                      Verified Same-Song Alternatives (Click to Play for Room)
                    </div>
                    {alternatives.map((alt) => (
                      <div
                        key={alt.videoId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '6px 8px',
                          borderRadius: '8px',
                          backgroundColor: 'rgba(255, 255, 255, 0.045)',
                          border: '1px solid rgba(255, 255, 255, 0.09)',
                        }}
                      >
                        <img
                          src={alt.thumbnailUrl}
                          alt={alt.title}
                          style={{
                            width: '50px',
                            height: '34px',
                            borderRadius: '5px',
                            objectFit: 'cover',
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: '0.74rem',
                              fontWeight: 600,
                              color: '#fff',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {alt.title}
                          </div>
                          <div style={{ fontSize: '0.65rem', color: '#848491' }}>
                            {alt.matchLabel} • {alt.channelTitle}
                            {alt.durationSec > 0 ? ` • ${formatTime(alt.durationSec)}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            updatePlaybackError(null);
                            setStatusError('');
                            onSelectAlternative?.({
                              mediaType: 'youtube',
                              mediaId: alt.videoId,
                              mediaTitle: alt.title,
                              artistOrChannel: alt.channelTitle,
                              thumbnailUrl: alt.thumbnailUrl,
                              durationSec: alt.durationSec || 0,
                            });
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '5px 10px',
                            borderRadius: '6px',
                            backgroundColor: '#E50914',
                            color: '#fff',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          <Play size={10} fill="currentColor" />
                          <span>Use for Room</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {!isOwner && (
                  <div style={{ fontSize: '0.7rem', color: '#848491' }}>
                    Reported to {ownerName}. You stay synchronized with the room if the Host switches versions.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Spotify-Inspired Hero Artwork View (when idle or playing uploaded Audio) */}
          {activeMediaType !== 'youtube' && !playbackError && (
            <div
              key={activeMediaId || 'idle'}
              style={{
                position: 'relative',
                zIndex: 6,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
                padding: '18px 24px',
                textAlign: 'center',
                maxWidth: '420px',
                animation: 'trackEnter 0.25s ease',
              }}
            >
              {thumbnailUrl && !thumbFailed ? (
                <div
                  style={{
                    width: '148px',
                    height: '148px',
                    borderRadius: '14px',
                    overflow: 'hidden',
                    border: isPlaying
                      ? '2px solid rgba(229, 9, 20, 0.78)'
                      : '1px solid rgba(255, 255, 255, 0.16)',
                    boxShadow: isPlaying
                      ? '0 14px 44px rgba(229, 9, 20, 0.34)'
                      : '0 14px 36px rgba(0, 0, 0, 0.72)',
                  }}
                >
                  <img
                    src={thumbnailUrl}
                    alt={mediaTitle || 'Album artwork'}
                    onError={() => setThumbFailed(true)}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
              ) : (
                <div
                  style={{
                    width: '112px',
                    height: '112px',
                    borderRadius: '50%',
                    background: 'radial-gradient(circle, #2a2a34 0%, #15151a 52%, #0c0c10 100%)',
                    border: isPlaying
                      ? '3px solid rgba(229, 9, 20, 0.85)'
                      : '2px solid rgba(255, 255, 255, 0.14)',
                    boxShadow: isPlaying
                      ? '0 0 36px rgba(229, 9, 20, 0.35)'
                      : '0 10px 28px rgba(0, 0, 0, 0.65)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    animation: isPlaying ? 'spinSlow 8s linear infinite' : 'none',
                  }}
                >
                  <Disc3 size={48} color={isPlaying ? '#E50914' : '#6c6c78'} />
                </div>
              )}

              <div>
                <div
                  style={{
                    fontSize: '1.04rem',
                    fontWeight: 800,
                    color: '#fff',
                    marginBottom: '4px',
                    lineHeight: 1.25,
                  }}
                >
                  {mediaTitle ||
                    (isOwner
                      ? 'Search YouTube above or load a track below'
                      : `Waiting for ${ownerName} to start music`)}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#b8b8c2' }}>
                  {activeMediaType === 'audio'
                    ? isPlaying
                      ? isMuted
                        ? 'Audio synced (muted locally)'
                        : 'Streaming synchronized audio'
                      : 'Uploaded audio track ready'
                    : isOwner
                      ? 'Use Discovery Search, Shortcuts, or Paste URL / Audio below'
                      : 'Playback syncs automatically when the Host hits play'}
                </div>
              </div>
            </div>
          )}

          {/* Autoplay-Blocked Unmute Pill (shown for listeners or host after browser refresh) */}
          {autoplayMutedNotice && (
            <div
              style={{
                position: 'absolute',
                bottom: '16px',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 25,
              }}
            >
              <button
                type="button"
                onClick={handleUnmuteFromAutoplay}
                style={{
                  backgroundColor: '#E50914',
                  color: '#fff',
                  padding: '9px 16px',
                  borderRadius: '9999px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: '0 10px 28px rgba(229, 9, 20, 0.55)',
                }}
              >
                <Volume2 size={15} />
                Browser Muted Autoplay — Click to Unmute
              </button>
            </div>
          )}
        </div>

        {/* Non-Blocking Side / Docked Discovery Panel */}
        {discoverySlot}
      </div>

      {/* ─── Bottom Spotify-Style Player Controls Dock ─── */}
      <div
        style={{
          position: 'relative',
          zIndex: 20,
          flexShrink: 0,
          padding: '10px 16px 12px 16px',
          backgroundColor: '#111116',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        {statusError && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              padding: '7px 11px',
              borderRadius: '7px',
              backgroundColor: 'rgba(229, 9, 20, 0.14)',
              border: '1px solid rgba(229, 9, 20, 0.36)',
              color: '#ff9090',
              fontSize: '0.76rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <TriangleAlert size={14} style={{ flexShrink: 0 }} />
              <span>{statusError}</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {activeMediaType === 'youtube' && activeMediaId && (
                <a
                  href={`https://www.youtube.com/watch?v=${encodeURIComponent(activeMediaId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: '#38bdf8',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    textDecoration: 'none',
                  }}
                >
                  Open on YouTube <ExternalLink size={11} />
                </a>
              )}
              {isOwner && canNext && (
                <button
                  type="button"
                  onClick={onPlayNext}
                  style={{
                    backgroundColor: '#E50914',
                    color: '#fff',
                    padding: '4px 9px',
                    borderRadius: '5px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}
                >
                  Skip to Next
                </button>
              )}
            </div>
          </div>
        )}

        {/* Collapsible Host Direct Link / Upload Audio Tray */}
        {isOwner && directInputOpen && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: '8px',
              backgroundColor: '#191920',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              animation: 'fadeIn 0.14s ease',
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                backgroundColor: '#23232c',
                borderRadius: '6px',
                padding: '2px',
              }}
            >
              <button
                type="button"
                onClick={() => setSourceTab('youtube')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 9px',
                  borderRadius: '4px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  backgroundColor: sourceTab === 'youtube' ? '#E50914' : 'transparent',
                  color: sourceTab === 'youtube' ? '#fff' : '#b8b8c2',
                }}
              >
                <MonitorPlay size={12} />
                YouTube URL
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('audio')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 9px',
                  borderRadius: '4px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  backgroundColor: sourceTab === 'audio' ? '#E50914' : 'transparent',
                  color: sourceTab === 'audio' ? '#fff' : '#b8b8c2',
                }}
              >
                <FileMusic size={12} />
                Audio File
              </button>
            </div>

            {sourceTab === 'youtube' ? (
              <form onSubmit={handleLoadYouTube} style={{ display: 'flex', gap: '6px', flex: 1, minWidth: '210px' }}>
                <input
                  type="text"
                  placeholder="Paste YouTube or YouTube Music link..."
                  value={ytUrlInput}
                  onChange={(e) => setYtUrlInput(e.target.value)}
                  style={{
                    flex: 1,
                    backgroundColor: '#25252e',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    borderRadius: '6px',
                    padding: '6px 10px',
                    color: '#fff',
                    fontSize: '0.76rem',
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  disabled={loadingMeta}
                  style={{
                    backgroundColor: '#E50914',
                    color: '#fff',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                  }}
                >
                  {loadingMeta ? 'Loading...' : 'Load Track'}
                </button>
              </form>
            ) : (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".mp3,.wav,.ogg,.m4a,audio/*"
                  onChange={handleAudioUpload}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    backgroundColor: '#E50914',
                    color: '#fff',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                  }}
                >
                  {uploading ? (
                    <Loader2 size={13} style={{ animation: 'spinSlow 1s linear infinite' }} />
                  ) : (
                    <Upload size={13} />
                  )}
                  {uploading ? 'Uploading...' : 'Select .mp3 / .wav / .ogg'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Row 1: Track Artwork + Title/Artist + Source Badge + Reactions Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: '210px', flex: '1 1 210px' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '7px',
                overflow: 'hidden',
                flexShrink: 0,
                backgroundColor: '#1e1e26',
                border: isPlaying
                  ? '1px solid rgba(229, 9, 20, 0.65)'
                  : '1px solid rgba(255, 255, 255, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {thumbnailUrl && !thumbFailed ? (
                <img
                  src={thumbnailUrl}
                  alt={mediaTitle || 'Track artwork'}
                  onError={() => setThumbFailed(true)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <Disc3 size={22} color={isPlaying ? '#E50914' : '#71717a'} />
              )}
            </div>

            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    color: '#fff',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {mediaTitle || 'No track loaded'}
                </span>
                {activeMediaType && (
                  <span
                    style={{
                      fontSize: '0.6rem',
                      fontWeight: 800,
                      padding: '1px 6px',
                      borderRadius: '4px',
                      backgroundColor:
                        activeMediaType === 'youtube'
                          ? 'rgba(229, 9, 20, 0.18)'
                          : 'rgba(56, 189, 248, 0.18)',
                      color: activeMediaType === 'youtube' ? '#ff6b6b' : '#38bdf8',
                      flexShrink: 0,
                    }}
                  >
                    {activeMediaType === 'youtube' ? 'YOUTUBE' : 'AUDIO'}
                  </span>
                )}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.7rem',
                  color: '#848491',
                  marginTop: '1px',
                }}
              >
                <span
                  style={{
                    color: isBuffering ? '#f5c518' : isPlaying ? '#46d369' : '#848491',
                    fontWeight: 700,
                  }}
                >
                  {isBuffering ? 'Buffering...' : isPlaying ? 'Playing' : hasMedia ? 'Paused' : 'Idle'}
                </span>
                {artistOrChannel && (
                  <>
                    <span>•</span>
                    <span
                      style={{
                        color: '#b8b8c2',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        maxWidth: '170px',
                      }}
                    >
                      {artistOrChannel}
                    </span>
                  </>
                )}
                <span>•</span>
                <span>{isOwner ? 'Host' : `Host: ${ownerName}`}</span>
              </div>
            </div>
          </div>

          {reactionsSlot}
        </div>

        {/* Row 2: Seek Progress Bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span
            style={{
              fontSize: '0.7rem',
              color: '#b8b8c2',
              fontVariantNumeric: 'tabular-nums',
              minWidth: '34px',
            }}
          >
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            className="mt-slider"
            min="0"
            max={duration > 0 ? duration : 100}
            step="0.5"
            value={Math.min(currentTime, duration > 0 ? duration : 100)}
            onChange={handleSeek}
            disabled={!isOwner || !hasMedia}
            aria-label="Playback progress"
          />
          <span
            style={{
              fontSize: '0.7rem',
              color: '#b8b8c2',
              fontVariantNumeric: 'tabular-nums',
              minWidth: '34px',
              textAlign: 'right',
            }}
          >
            {formatTime(duration)}
          </span>
        </div>

        {/* Row 3: Source Drawer Trigger / Transport Controls / Mute & Volume */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          {/* Left: Direct URL/Upload Trigger (Host) or Listener Lock Status */}
          {isOwner ? (
            <button
              type="button"
              onClick={() => setDirectInputOpen((o) => !o)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 11px',
                borderRadius: '7px',
                backgroundColor: directInputOpen
                  ? 'rgba(229, 9, 20, 0.16)'
                  : 'rgba(255, 255, 255, 0.06)',
                border: directInputOpen
                  ? '1px solid rgba(229, 9, 20, 0.42)'
                  : '1px solid rgba(255, 255, 255, 0.1)',
                color: directInputOpen ? '#ff6b6b' : '#e4e4e7',
                fontSize: '0.74rem',
                fontWeight: 700,
              }}
            >
              <Link2 size={13} />
              <span>{directInputOpen ? 'Close URL / Upload' : 'Paste URL / Upload'}</span>
            </button>
          ) : (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 10px',
                borderRadius: '7px',
                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                color: '#b8b8c2',
                fontSize: '0.72rem',
              }}
            >
              <Lock size={12} color="#46d369" />
              <span>Synced with {ownerName}</span>
            </div>
          )}

          {/* Center/Right: Skip indicator + Host Transport + Mute & Volume */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: 'auto', flexWrap: 'wrap' }}>
            {skipRequests.count > 0 && (
              <div
                title={
                  skipRequests.requesters?.map((r) => r.username).join(', ') ||
                  'Skip requested by listeners'
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 9px',
                  borderRadius: '9999px',
                  backgroundColor: 'rgba(245, 197, 24, 0.14)',
                  border: '1px solid rgba(245, 197, 24, 0.4)',
                  color: '#f5c518',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                }}
              >
                <SkipForward size={11} />
                <span>
                  {skipRequests.count} skip {skipRequests.count === 1 ? 'request' : 'requests'}
                </span>
              </div>
            )}

            {!isOwner && hasMedia && typeof onToggleSkipRequest === 'function' && (
              <button
                type="button"
                onClick={onToggleSkipRequest}
                title={hasRequestedSkip ? 'Cancel skip request' : 'Request host to skip track'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '5px 10px',
                  borderRadius: '9999px',
                  backgroundColor: hasRequestedSkip
                    ? 'rgba(245, 197, 24, 0.2)'
                    : 'rgba(255, 255, 255, 0.06)',
                  border: hasRequestedSkip
                    ? '1px solid rgba(245, 197, 24, 0.5)'
                    : '1px solid rgba(255, 255, 255, 0.12)',
                  color: hasRequestedSkip ? '#f5c518' : '#e4e4e7',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                }}
              >
                <SkipForward size={12} />
                <span>{hasRequestedSkip ? 'Skip Requested' : 'Request Skip'}</span>
              </button>
            )}

            {isOwner && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <button
                  type="button"
                  onClick={() =>
                    onSetPlaybackMode?.({
                      repeat: playbackMode.repeat,
                      shuffle: !playbackMode.shuffle,
                    })
                  }
                  title="Shuffle queue"
                  aria-label="Shuffle queue"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    backgroundColor: playbackMode.shuffle
                      ? 'rgba(229, 9, 20, 0.18)'
                      : 'transparent',
                    color: playbackMode.shuffle ? '#ff6b6b' : '#848491',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Shuffle size={13} />
                </button>

                <button
                  type="button"
                  disabled={!canPrev}
                  onClick={onPlayPrev}
                  title="Previous track (Shift + Left)"
                  aria-label="Previous track"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    color: canPrev ? '#fff' : '#4b5563',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <SkipBack size={13} fill="currentColor" />
                </button>

                <button
                  type="button"
                  disabled={!hasMedia}
                  onClick={() => handleSkip(-10)}
                  title="Rewind 10s"
                  aria-label="Rewind 10 seconds"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    color: hasMedia ? '#d4d4d8' : '#4b5563',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <RotateCcw size={13} />
                </button>

                <button
                  type="button"
                  disabled={!hasMedia}
                  onClick={isPlaying ? handlePause : handlePlay}
                  title={isPlaying ? 'Pause for everyone (Space)' : 'Play for everyone (Space)'}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    backgroundColor: hasMedia ? '#ffffff' : 'rgba(255,255,255,0.12)',
                    color: hasMedia ? '#121216' : '#6b6b6b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: hasMedia ? '0 3px 14px rgba(255,255,255,0.22)' : 'none',
                  }}
                >
                  {isPlaying ? (
                    <Pause size={16} fill="currentColor" />
                  ) : (
                    <Play size={16} fill="currentColor" style={{ marginLeft: '2px' }} />
                  )}
                </button>

                <button
                  type="button"
                  disabled={!hasMedia}
                  onClick={() => handleSkip(10)}
                  title="Forward 10s"
                  aria-label="Forward 10 seconds"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    color: hasMedia ? '#d4d4d8' : '#4b5563',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <RotateCw size={13} />
                </button>

                <button
                  type="button"
                  disabled={!canNext}
                  onClick={onPlayNext}
                  title="Next track (Shift + Right)"
                  aria-label="Next track"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    color: canNext ? '#fff' : '#4b5563',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <SkipForward size={13} fill="currentColor" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onSetPlaybackMode?.({
                      repeat: nextRepeatValue(),
                      shuffle: Boolean(playbackMode.shuffle),
                    })
                  }
                  title={`Repeat mode: ${playbackMode.repeat}`}
                  aria-label={`Repeat mode ${playbackMode.repeat}`}
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    backgroundColor:
                      playbackMode.repeat !== 'off'
                        ? 'rgba(70, 211, 105, 0.16)'
                        : 'transparent',
                    color: playbackMode.repeat !== 'off' ? '#46d369' : '#848491',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <RepeatIcon size={13} />
                </button>
              </div>
            )}

            {/* Personal Mute / Unmute + Volume */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '9999px',
                backgroundColor: isMuted
                  ? 'rgba(229, 9, 20, 0.16)'
                  : 'rgba(255, 255, 255, 0.06)',
                border: isMuted
                  ? '1px solid rgba(229, 9, 20, 0.4)'
                  : '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <button
                type="button"
                onClick={handleToggleMute}
                title={isMuted ? 'Unmute local audio (M)' : 'Mute local audio (M)'}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                style={{
                  background: 'transparent',
                  color: isMuted ? '#ff6b6b' : '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                }}
              >
                {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                <span className="mt-hide-sm">{isMuted ? 'Muted' : 'Audio'}</span>
              </button>

              <input
                type="range"
                className="mt-slider"
                min="0"
                max="100"
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                aria-label="Local volume"
                style={{ width: '62px' }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default MusicPlayer;
