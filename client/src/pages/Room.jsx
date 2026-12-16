import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CircleAlert,
  Crown,
  Headphones,
  Power,
  Radio,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import MusicPlayer from '../components/MusicPlayer';
import RoomSidebar from '../components/RoomSidebar';
import InviteModal from '../components/InviteModal';
import RoomEndedModal from '../components/RoomEndedModal';
import ToastStack from '../components/ToastStack';
import YouTubeDiscoveryPanel, { YouTubeShortcutsBar } from '../components/YouTubeDiscoveryPanel';
import {
  ReactionsBar,
  ReactionsOverlay,
  useRoomReactions,
} from '../components/Reactions';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { API_BASE } from '../utils/config';

const DEFAULT_QUEUE_STATE = {
  queue: [],
  suggestions: [],
  history: [],
  playbackMode: { repeat: 'off', shuffle: false },
};

function Room() {
  const { roomId: rawRoomId } = useParams();
  const roomId = rawRoomId?.trim().toUpperCase();

  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { socket, connected, reconnecting, clockOffsetMs } = useSocket();

  const initialRoom = location.state?.roomData || null;
  const [roomInfo, setRoomInfo] = useState(initialRoom);
  const [loadingRoom, setLoadingRoom] = useState(!initialRoom);
  const [roomError, setRoomError] = useState('');
  const [closedModal, setClosedModal] = useState(null); // { reason, message }
  const [hostStatus, setHostStatus] = useState({ status: 'online', message: '' });
  const [participants, setParticipants] = useState([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [skipRequests, setSkipRequests] = useState({ count: 0, requesters: [] });
  const [inviteOpen, setInviteOpen] = useState(false);
  const [queueState, setQueueState] = useState(DEFAULT_QUEUE_STATE);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [youtubeSearchEnabled, setYoutubeSearchEnabled] = useState(false);

  // Discovery & Search state
  const [discoveryOpen, setDiscoveryOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1080 : true
  );
  const [activeShortcut, setActiveShortcut] = useState('trending');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [trackEndedPulse, setTrackEndedPulse] = useState(0);

  // Toasts
  const [toasts, setToasts] = useState([]);
  const searchInputRef = useRef(null);
  const roomOwnerIdRef = useRef(initialRoom?.ownerId || null);

  useEffect(() => {
    roomOwnerIdRef.current = roomInfo?.ownerId || null;
  }, [roomInfo?.ownerId]);

  const {
    floating,
    reactionCounts,
    activeReactionId,
    hydrateReactionCounts,
    sendReaction,
  } = useRoomReactions(roomId, socket, user?.name);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (type, message) => {
      if (!message) return;
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      setTimeout(() => {
        dismissToast(id);
      }, 3400);
    },
    [dismissToast]
  );

  // Redirect unauthenticated users to Login while preserving invite URL
  useEffect(() => {
    if (!user) {
      navigate('/', { state: { from: location.pathname }, replace: true });
    }
  }, [user, navigate, location.pathname]);

  // Check server configuration (YouTube Data API v3 status)
  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg) => {
        if (active && cfg) {
          setYoutubeSearchEnabled(Boolean(cfg.youtubeSearchEnabled));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Verify room metadata & active status against backend
  useEffect(() => {
    if (!user || !roomId) return undefined;
    let active = true;

    fetch(`${API_BASE}/api/rooms/${encodeURIComponent(roomId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          const err = new Error(data.error || 'Room not found.');
          err.status = res.status;
          err.reason = data.reason;
          err.closedMessage = data.message || data.error;
          throw err;
        }
        return data;
      })
      .then((data) => {
        if (active) {
          setRoomInfo(data);
          setRoomError('');
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 410) {
          setClosedModal({
            reason: err.reason || 'host_left',
            message:
              err.closedMessage || 'The host has left the room. This listening session has ended.',
          });
        } else {
          setRoomError(err.message);
        }
      })
      .finally(() => {
        if (active) setLoadingRoom(false);
      });

    return () => {
      active = false;
    };
  }, [roomId, user]);

  // Join Socket.IO room, track live participants, queue, reactions, & termination events
  useEffect(() => {
    if (!socket || !user || !roomId || roomError || closedModal) return undefined;

    const emitJoin = () => {
      socket.emit('join_room', {
        roomId,
        userId: user.userId,
        username: user.name,
        avatar: user.avatar || null,
      });
    };

    if (socket.connected) {
      emitJoin();
    }
    socket.on('connect', emitJoin);

    const handleRoomJoined = (data) => {
      if (!data) return;
      if (data.ownerId) {
        roomOwnerIdRef.current = data.ownerId;
      }
      setRoomInfo((prev) => ({
        ...(prev || {}),
        roomId: data.roomId,
        name: data.name,
        status: data.status || 'active',
        ownerId: data.ownerId,
        ownerName: data.ownerName,
      }));
      if (Array.isArray(data.users)) {
        setParticipants(data.users);
        setOnlineCount(data.onlineCount || data.users.filter((u) => u.online).length || 1);
      } else if (typeof data.onlineCount === 'number') {
        setOnlineCount(data.onlineCount);
      }
      if (data.skipRequests) {
        setSkipRequests(data.skipRequests);
      }
      if (data.reactionCounts) {
        hydrateReactionCounts(data.reactionCounts);
      }
      if (data.queueState) {
        setQueueState({
          queue: Array.isArray(data.queueState.queue) ? data.queueState.queue : [],
          suggestions: Array.isArray(data.queueState.suggestions) ? data.queueState.suggestions : [],
          history: Array.isArray(data.queueState.history) ? data.queueState.history : [],
          playbackMode: data.queueState.playbackMode || { repeat: 'off', shuffle: false },
        });
      }
      if (data.hostOnline === false) {
        setHostStatus({
          status: 'reconnecting',
          message: 'Waiting for host connection...',
        });
      } else {
        setHostStatus({ status: 'online', message: '' });
      }
    };

    const handlePresenceUpdate = (data) => {
      if (Array.isArray(data?.users)) {
        setParticipants(data.users);
        setOnlineCount(
          typeof data.onlineCount === 'number'
            ? data.onlineCount
            : data.users.filter((u) => u.online).length
        );
      } else if (typeof data?.onlineCount === 'number') {
        setOnlineCount(Math.max(0, data.onlineCount));
      }
    };

    const handleHostStatus = (data) => {
      if (!data) return;
      setHostStatus({
        status: data.status || 'online',
        message: data.message || '',
      });
    };

    const handleSkipRequestsUpdated = (data) => {
      if (data) {
        setSkipRequests({
          count: Number(data.count) || 0,
          requesters: Array.isArray(data.requesters) ? data.requesters : [],
        });
      }
    };

    const handleQueueState = (next) => {
      if (!next) return;
      setQueueState({
        queue: Array.isArray(next.queue) ? next.queue : [],
        suggestions: Array.isArray(next.suggestions) ? next.suggestions : [],
        history: Array.isArray(next.history) ? next.history : [],
        playbackMode: next.playbackMode || { repeat: 'off', shuffle: false },
      });
    };

    const handleActionDenied = (data) => {
      if (data?.message) {
        pushToast('error', data.message);
      }
    };

    const handleHostPlaybackIssue = (data) => {
      if (!data || data.reporterUserId === user?.userId) return;
      if (roomOwnerIdRef.current === user?.userId) {
        pushToast(
          'error',
          `${data.reporterName || 'A listener'} cannot play this video (${
            data.errorCode ? `Error ${data.errorCode}` : 'playback error'
          }). Consider picking an alternative track.`
        );
      }
    };

    const handleRoomClosed = (data) => {
      setInviteOpen(false);
      setClosedModal({
        reason: data?.reason || 'system_closed',
        message:
          data?.message || 'The host has left the room. This listening session has ended.',
      });
    };

    const handleRoomError = (data) => {
      setRoomError(data?.message || 'Unable to join room.');
    };

    socket.on('room_joined', handleRoomJoined);
    socket.on('user_joined', handlePresenceUpdate);
    socket.on('user_left', handlePresenceUpdate);
    socket.on('participants_updated', handlePresenceUpdate);
    socket.on('host_status', handleHostStatus);
    socket.on('skip_requests_updated', handleSkipRequestsUpdated);
    socket.on('queue_state', handleQueueState);
    socket.on('action_denied', handleActionDenied);
    socket.on('host_playback_issue', handleHostPlaybackIssue);
    socket.on('room_closed', handleRoomClosed);
    socket.on('room_error', handleRoomError);

    return () => {
      socket.off('connect', emitJoin);
      socket.off('room_joined', handleRoomJoined);
      socket.off('user_joined', handlePresenceUpdate);
      socket.off('user_left', handlePresenceUpdate);
      socket.off('participants_updated', handlePresenceUpdate);
      socket.off('host_status', handleHostStatus);
      socket.off('skip_requests_updated', handleSkipRequestsUpdated);
      socket.off('queue_state', handleQueueState);
      socket.off('action_denied', handleActionDenied);
      socket.off('host_playback_issue', handleHostPlaybackIssue);
      socket.off('room_closed', handleRoomClosed);
      socket.off('room_error', handleRoomError);
    };
  }, [socket, user, roomId, roomError, closedModal, hydrateReactionCounts, pushToast]);

  // '/' Shortcut focuses YouTube discovery search
  useEffect(() => {
    const handleSlashShortcut = (e) => {
      if (inviteOpen || closedModal || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setDiscoveryOpen(true);
        setActiveShortcut('search');
        setTimeout(() => searchInputRef.current?.focus(), 20);
      }
    };
    window.addEventListener('keydown', handleSlashShortcut);
    return () => window.removeEventListener('keydown', handleSlashShortcut);
  }, [inviteOpen, closedModal]);

  const isOwner = Boolean(roomInfo && user && roomInfo.ownerId === user.userId);
  const ownerName = roomInfo?.ownerName || 'Host';
  const isRoomClosed = Boolean(closedModal);

  const emitLeaveRoom = useCallback(() => {
    if (socket && roomId) {
      socket.emit('leave_room', { roomId });
    }
  }, [socket, roomId]);

  const handleLeaveRoom = () => {
    if (isOwner) {
      emitLeaveRoom();
      return;
    }
    emitLeaveRoom();
    navigate('/home', { replace: true });
  };

  const handleEndRoom = () => {
    if (!isOwner || !socket || !roomId) return;
    socket.emit('end_room', { roomId });
  };

  const handleAcknowledgeClosed = () => {
    setClosedModal(null);
    setRoomInfo(null);
    setParticipants([]);
    setSkipRequests({ count: 0, requesters: [] });
    setQueueState(DEFAULT_QUEUE_STATE);
    navigate('/home', { replace: true, state: null });
  };

  // Queue & Discovery Socket Dispatchers
  const handlePlayTrackNow = useCallback(
    (track) => {
      if (!socket || !roomId || !isOwner) return;
      socket.emit('queue_play_now', { roomId, track }, (res) => {
        if (res?.ok) pushToast('info', `Playing "${track.mediaTitle}"`);
        else if (res?.error) pushToast('error', res.error);
      });
    },
    [isOwner, pushToast, roomId, socket]
  );

  const handleAddToQueue = useCallback(
    (track) => {
      if (!socket || !roomId || !isOwner) return;
      socket.emit('queue_add', { roomId, track }, (res) => {
        if (res?.ok) pushToast('success', `Added "${track.mediaTitle}" to queue`);
        else if (res?.error) pushToast('error', res.error);
      });
    },
    [isOwner, pushToast, roomId, socket]
  );

  const handleSuggestTrack = useCallback(
    (track) => {
      if (!socket || !roomId) return;
      socket.emit('queue_suggest', { roomId, track }, (res) => {
        if (res?.ok) pushToast('success', `Suggested "${track.mediaTitle}" to Host`);
        else if (res?.error) pushToast('error', res.error);
      });
    },
    [pushToast, roomId, socket]
  );

  const handlePlayQueueItem = useCallback(
    (queueId) => socket?.emit('queue_play_item', { roomId, queueId }),
    [roomId, socket]
  );

  const handleReorderQueue = useCallback(
    (fromIndex, toIndex) => socket?.emit('queue_reorder', { roomId, fromIndex, toIndex }),
    [roomId, socket]
  );

  const handleRemoveQueueItem = useCallback(
    (queueId) => {
      socket?.emit('queue_remove', { roomId, queueId }, (res) => {
        if (res?.ok) pushToast('info', 'Removed track from queue');
      });
    },
    [pushToast, roomId, socket]
  );

  const handleApproveSuggestion = useCallback(
    (suggestionId) => {
      socket?.emit('queue_approve_suggestion', { roomId, suggestionId }, (res) => {
        if (res?.ok) pushToast('success', 'Suggestion added to Upcoming Queue');
      });
    },
    [pushToast, roomId, socket]
  );

  const handleDismissSuggestion = useCallback(
    (suggestionId) => socket?.emit('queue_dismiss_suggestion', { roomId, suggestionId }),
    [roomId, socket]
  );

  const handlePlayNext = useCallback(
    () => socket?.emit('queue_play_next', { roomId }),
    [roomId, socket]
  );

  const handlePlayPrev = useCallback(
    () => socket?.emit('queue_play_prev', { roomId }),
    [roomId, socket]
  );

  const handleSetPlaybackMode = useCallback(
    (mode) => socket?.emit('playback_mode_set', { roomId, ...mode }),
    [roomId, socket]
  );

  const handleSearchSubmit = (q) => {
    setSubmittedQuery(q);
    setActiveShortcut('search');
    setDiscoveryOpen(true);
  };

  const handleSelectShortcut = (shortcutId) => {
    if (shortcutId === 'search') {
      setActiveShortcut('search');
      setDiscoveryOpen(true);
      setTimeout(() => searchInputRef.current?.focus(), 20);
      return;
    }
    setActiveShortcut(shortcutId);
    setDiscoveryOpen(true);
  };

  const handleSearchAgain = useCallback((prefillQuery = '') => {
    const cleaned = String(prefillQuery || '')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) {
      setSearchQuery(cleaned);
      setSubmittedQuery(cleaned);
      setActiveShortcut('search');
    } else {
      setActiveShortcut('search');
    }
    setDiscoveryOpen(true);
    setTimeout(() => searchInputRef.current?.focus(), 30);
  }, []);

  if (!user) return null;

  const hasRequestedSkip = Boolean(
    skipRequests.requesters?.some((r) => r.userId === user.userId)
  );
  const canNext =
    queueState.queue.length > 0 ||
    (queueState.playbackMode?.repeat === 'queue' && Boolean(currentTrack?.mediaId));
  const canPrev = queueState.history.length > 0;

  if (roomError) {
    return (
      <div className="mt-room-shell">
        <Navbar compact />
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <CircleAlert size={48} color="#E50914" style={{ marginBottom: '14px' }} />
          <h2 style={{ fontSize: '1.45rem', fontWeight: 800, marginBottom: '8px' }}>
            Room Unavailable
          </h2>
          <p style={{ color: '#b8b8c2', marginBottom: '22px', maxWidth: '440px', lineHeight: 1.5 }}>
            {roomError}
          </p>
          <button
            type="button"
            onClick={() => navigate('/home', { replace: true })}
            style={{
              backgroundColor: '#E50914',
              color: '#fff',
              padding: '11px 22px',
              borderRadius: '7px',
              fontWeight: 700,
              fontSize: '0.9rem',
            }}
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <div
        className="mt-room-shell"
        aria-hidden={isRoomClosed}
        style={{
          pointerEvents: isRoomClosed ? 'none' : 'auto',
          userSelect: isRoomClosed ? 'none' : 'auto',
        }}
      >
        <Navbar
          compact
          roomRole={isOwner ? 'Host' : 'Listener'}
          onBeforeLeave={(target) => {
            emitLeaveRoom();
            return target === 'home' && isOwner;
          }}
        />

        {/* ─── Top Header: Room Name, Status, Invite, Leave/End (No Room ID exposed) ─── */}
        <div
          style={{
            flexShrink: 0,
            padding: '7px 2%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            backgroundColor: '#131318',
            borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '0.98rem', fontWeight: 800, color: '#fff' }}>
              {loadingRoom ? 'Loading room...' : roomInfo?.name || 'Listening Room'}
            </h1>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 8px',
                borderRadius: '9999px',
                fontSize: '0.66rem',
                fontWeight: 700,
                backgroundColor: isRoomClosed
                  ? 'rgba(229, 9, 20, 0.16)'
                  : hostStatus.status === 'reconnecting'
                    ? 'rgba(245, 197, 24, 0.14)'
                    : 'rgba(70, 211, 105, 0.12)',
                border: isRoomClosed
                  ? '1px solid rgba(229, 9, 20, 0.4)'
                  : hostStatus.status === 'reconnecting'
                    ? '1px solid rgba(245, 197, 24, 0.35)'
                    : '1px solid rgba(70, 211, 105, 0.3)',
                color: isRoomClosed
                  ? '#ff6b6b'
                  : hostStatus.status === 'reconnecting'
                    ? '#f5c518'
                    : '#46d369',
              }}
            >
              <Radio size={10} />
              {isRoomClosed
                ? 'ENDED'
                : hostStatus.status === 'reconnecting'
                  ? 'HOST RECONNECTING'
                  : 'ACTIVE'}
            </span>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                borderRadius: '9999px',
                fontSize: '0.66rem',
                fontWeight: 800,
                backgroundColor: isOwner ? 'rgba(229, 9, 20, 0.16)' : 'rgba(255, 255, 255, 0.06)',
                border: isOwner
                  ? '1px solid rgba(229, 9, 20, 0.4)'
                  : '1px solid rgba(255, 255, 255, 0.1)',
                color: isOwner ? '#ff6b6b' : '#d4d4d8',
              }}
            >
              {isOwner ? <Crown size={10} /> : <Headphones size={10} />}
              {isOwner ? 'HOST' : 'LISTENER'}
            </span>

            <span style={{ fontSize: '0.74rem', color: '#848491', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span>
                Host: <strong style={{ color: '#e4e4e7' }}>{ownerName}</strong>
              </span>
              <span>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                <Users size={11} />
                {onlineCount}
              </span>
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
            {(!connected || reconnecting) && !isRoomClosed && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '4px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(245, 197, 24, 0.14)',
                  border: '1px solid rgba(245, 197, 24, 0.35)',
                  color: '#f5c518',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                }}
              >
                <WifiOff size={12} />
                Reconnecting...
              </span>
            )}

            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 11px',
                borderRadius: '7px',
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: '#ffffff',
                fontSize: '0.74rem',
                fontWeight: 700,
              }}
            >
              <UserPlus size={12} />
              Invite
            </button>

            <button
              type="button"
              onClick={handleLeaveRoom}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: '#ffffff',
                padding: '6px 11px',
                borderRadius: '7px',
                fontSize: '0.74rem',
                fontWeight: 600,
              }}
            >
              <ArrowLeft size={13} />
              Leave Room
            </button>

            {isOwner && (
              <button
                type="button"
                onClick={handleEndRoom}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  backgroundColor: '#E50914',
                  color: '#ffffff',
                  padding: '6px 11px',
                  borderRadius: '7px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                }}
              >
                <Power size={12} />
                End Room
              </button>
            )}
          </div>
        </div>

        {/* Host Reconnecting Warning Strip */}
        {hostStatus.status === 'reconnecting' && hostStatus.message && !isRoomClosed && (
          <div
            style={{
              flexShrink: 0,
              padding: '5px 2%',
              backgroundColor: 'rgba(245, 197, 24, 0.12)',
              borderBottom: '1px solid rgba(245, 197, 24, 0.28)',
              color: '#f5c518',
              fontSize: '0.74rem',
              fontWeight: 600,
              textAlign: 'center',
            }}
          >
            {hostStatus.message}
          </div>
        )}

        {/* ─── Main Split-Screen Workspace ─── */}
        <div className="mt-theatre-grid">
          {/* Left / Main Section */}
          <div className="mt-stage-col">
            <MusicPlayer
              roomId={roomId}
              socket={socket}
              isOwner={isOwner}
              ownerName={ownerName}
              userId={user.userId}
              clockOffsetMs={clockOffsetMs}
              playbackMode={queueState.playbackMode}
              canNext={canNext}
              canPrev={canPrev}
              modalsOpen={inviteOpen || isRoomClosed}
              shortcutsSlot={
                <YouTubeShortcutsBar
                  activeShortcut={activeShortcut}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  onSearchSubmit={handleSearchSubmit}
                  onSelectShortcut={handleSelectShortcut}
                  hasCurrentYouTube={currentTrack?.mediaType === 'youtube' && Boolean(currentTrack?.mediaId)}
                  currentYouTubeId={currentTrack?.mediaId}
                  discoveryOpen={discoveryOpen}
                  onToggleDiscovery={() => setDiscoveryOpen((o) => !o)}
                  searchInputRef={searchInputRef}
                />
              }
              discoverySlot={
                discoveryOpen ? (
                  <YouTubeDiscoveryPanel
                    activeShortcut={activeShortcut}
                    searchQuery={submittedQuery}
                    youtubeSearchEnabled={youtubeSearchEnabled}
                    currentTrack={currentTrack}
                    isOwner={isOwner}
                    queue={queueState.queue}
                    trackEndedPulse={trackEndedPulse}
                    onPlayNow={handlePlayTrackNow}
                    onAddToQueue={handleAddToQueue}
                    onSuggestTrack={handleSuggestTrack}
                    onClose={() => setDiscoveryOpen(false)}
                  />
                ) : null
              }
              reactionsOverlay={<ReactionsOverlay floating={floating} />}
              reactionsSlot={
                <ReactionsBar
                  onReact={sendReaction}
                  counts={reactionCounts}
                  activeReactionId={activeReactionId}
                />
              }
              skipRequests={skipRequests}
              hasRequestedSkip={hasRequestedSkip}
              onToggleSkipRequest={() => socket?.emit('request_skip', { roomId })}
              onPlayNext={handlePlayNext}
              onPlayPrev={handlePlayPrev}
              onSetPlaybackMode={handleSetPlaybackMode}
              onTrackChange={setCurrentTrack}
              onTrackEnded={() => setTrackEndedPulse((n) => n + 1)}
              onSelectAlternative={handlePlayTrackNow}
              onSearchAgain={handleSearchAgain}
            />
          </div>

          {/* Right Sidebar: Listeners | Chat | Queue Tabs */}
          <RoomSidebar
            participants={participants}
            onlineCount={onlineCount}
            loadingParticipants={loadingRoom}
            roomId={roomId}
            user={user}
            ownerId={roomInfo?.ownerId}
            socket={socket}
            isRoomClosed={isRoomClosed}
            isOwner={isOwner}
            currentTrack={currentTrack}
            queueState={queueState}
            onPlayQueueItem={handlePlayQueueItem}
            onReorderQueue={handleReorderQueue}
            onRemoveQueueItem={handleRemoveQueueItem}
            onApproveSuggestion={handleApproveSuggestion}
            onDismissSuggestion={handleDismissSuggestion}
            onPlayTrackNow={handlePlayTrackNow}
            onSetPlaybackMode={handleSetPlaybackMode}
          />
        </div>
      </div>

      {/* Invite Modal (Room ID only visible inside this modal) */}
      <InviteModal
        open={inviteOpen && !isRoomClosed}
        roomId={roomId}
        roomName={roomInfo?.name}
        onClose={() => setInviteOpen(false)}
      />

      {/* Persistent Room Termination Modal */}
      <RoomEndedModal
        open={isRoomClosed}
        reason={closedModal?.reason}
        message={closedModal?.message}
        onAcknowledge={handleAcknowledgeClosed}
      />
    </>
  );
}

export default Room;
