const crypto = require('crypto');

const CLOSE_MESSAGES = {
  host_left: 'The host has left the room. This listening session has ended.',
  host_ended: 'The host has ended this listening session.',
  host_disconnected: 'The host could not reconnect. This listening session has ended.',
  system_closed: 'This listening session has been closed.',
};

const VALID_REACTIONS = ['flame', 'heart', 'laugh', 'music', 'thumbsup'];

function createEmptyReactionCounts() {
  return { flame: 0, heart: 0, laugh: 0, music: 0, thumbsup: 0 };
}

function normalizeTrackInput(track = {}) {
  const mediaType = track.mediaType === 'audio' ? 'audio' : track.mediaType === 'youtube' ? 'youtube' : null;
  const mediaId = typeof track.mediaId === 'string' ? track.mediaId.trim() : '';
  if (!mediaType || !mediaId) return null;
  return {
    mediaType,
    mediaId: mediaId.slice(0, 300),
    mediaTitle: String(track.mediaTitle || track.title || 'Untitled Track').trim().slice(0, 180),
    artistOrChannel: track.artistOrChannel
      ? String(track.artistOrChannel).trim().slice(0, 120)
      : track.channelTitle
        ? String(track.channelTitle).trim().slice(0, 120)
        : null,
    thumbnailUrl: track.thumbnailUrl ? String(track.thumbnailUrl).trim().slice(0, 500) : null,
    durationSec: Number.isFinite(Number(track.durationSec)) && Number(track.durationSec) > 0
      ? Math.round(Number(track.durationSec))
      : 0,
  };
}

/**
 * Registers Socket.IO handlers for synchronized playback, RBAC, room lifecycle closure,
 * participant session tracking, skip requests, chat delivery acks, and live reactions.
 */
function registerSocketHandlers(io, store, options = {}) {
  const hostGraceMs = typeof options.hostGraceMs === 'number' ? options.hostGraceMs : 30000;

  /** Map<roomId, Map<socketId, { userId, username, avatar, isOwner }>> */
  const roomParticipants = new Map();
  /** Map<roomId, Map<userId, sessionRecord>> */
  const roomMemberSessions = new Map();
  /** Map<roomId, Map<userId, string>> */
  const roomSkipRequests = new Map();
  /** Map<roomId, Record<string, number>> */
  const roomReactionCounts = new Map();
  /** Map<roomId, NodeJS.Timeout> */
  const hostGraceTimers = new Map();

  if (io.httpServer && typeof io.httpServer.once === 'function') {
    io.httpServer.once('close', () => {
      for (const timer of hostGraceTimers.values()) {
        clearTimeout(timer);
      }
      hostGraceTimers.clear();
    });
  }

  function isUserPresentInRoom(roomId, userId) {
    const map = roomParticipants.get(roomId);
    if (!map) return false;
    for (const participant of map.values()) {
      if (participant.userId === userId) return true;
    }
    return false;
  }

  function serializeParticipants(roomId) {
    const sessions = roomMemberSessions.get(roomId);
    if (!sessions) return [];

    return Array.from(sessions.values())
      .map((s) => ({
        userId: s.userId,
        username: s.username,
        avatar: s.avatar || null,
        isOwner: Boolean(s.isOwner),
        role: s.isOwner ? 'Host' : 'Listener',
        online: Boolean(s.online),
        joinedAt: s.joinedAt,
        totalTimeMs: s.totalTimeMs || 0,
        lastSessionStart: s.lastSessionStart || null,
        isMuted: Boolean(s.isMuted),
        currentReaction: s.currentReaction || null,
      }))
      .sort((a, b) => {
        if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.joinedAt - b.joinedAt;
      });
  }

  function getOnlineCount(roomId) {
    const users = serializeParticipants(roomId);
    return users.filter((u) => u.online).length;
  }

  function serializeSkipRequests(roomId) {
    const map = roomSkipRequests.get(roomId);
    if (!map) return { count: 0, requesters: [] };
    const requesters = Array.from(map.entries()).map(([userId, username]) => ({
      userId,
      username,
    }));
    return { count: requesters.length, requesters };
  }

  function getReactionCounts(roomId) {
    if (!roomReactionCounts.has(roomId)) {
      roomReactionCounts.set(roomId, createEmptyReactionCounts());
    }
    return { ...roomReactionCounts.get(roomId) };
  }

  function resetReactionCounts(roomId) {
    const empty = createEmptyReactionCounts();
    roomReactionCounts.set(roomId, empty);
    return { ...empty };
  }

  function upsertMemberSession(roomId, { userId, username, avatar, isOwner }) {
    if (!roomMemberSessions.has(roomId)) {
      roomMemberSessions.set(roomId, new Map());
    }
    const sessions = roomMemberSessions.get(roomId);
    const now = Date.now();
    const existing = sessions.get(userId);
    if (existing) {
      existing.username = username;
      existing.avatar = avatar || existing.avatar || null;
      existing.isOwner = Boolean(isOwner);
      if (!existing.online) {
        existing.online = true;
        existing.lastSessionStart = now;
      }
      return existing;
    }

    const created = {
      userId,
      username,
      avatar: avatar || null,
      isOwner: Boolean(isOwner),
      online: true,
      joinedAt: now,
      totalTimeMs: 0,
      lastSessionStart: now,
      isMuted: false,
      currentReaction: null,
    };
    sessions.set(userId, created);
    return created;
  }

  function markMemberOffline(roomId, userId) {
    const sessions = roomMemberSessions.get(roomId);
    if (!sessions) return;
    const record = sessions.get(userId);
    if (!record || !record.online) return;

    const now = Date.now();
    if (record.lastSessionStart) {
      record.totalTimeMs = (record.totalTimeMs || 0) + Math.max(0, now - record.lastSessionStart);
    }
    record.online = false;
    record.lastSessionStart = null;
  }

  function clearHostGraceTimer(roomId) {
    const existingTimer = hostGraceTimers.get(roomId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      hostGraceTimers.delete(roomId);
      return true;
    }
    return false;
  }

  function computeLivePlaybackState(state) {
    if (!state || !state.mediaId) return null;
    let timestamp = Number(state.timestamp) || 0;
    if (state.isPlaying && state.updatedAt) {
      const elapsedSec = Math.max(0, (Date.now() - state.updatedAt) / 1000);
      timestamp += elapsedSec;
    }
    return {
      mediaType: state.mediaType,
      mediaId: state.mediaId,
      mediaTitle: state.mediaTitle || null,
      artistOrChannel: state.artistOrChannel || null,
      thumbnailUrl: state.thumbnailUrl || null,
      durationSec: Number(state.durationSec) || 0,
      isPlaying: Boolean(state.isPlaying),
      timestamp,
      seq: state.seq || 0,
      serverTime: Date.now(),
    };
  }

  function buildClosedPayload(roomId, reason, overrideMessage = null) {
    return {
      roomId,
      reason: reason || 'system_closed',
      message: overrideMessage || CLOSE_MESSAGES[reason] || CLOSE_MESSAGES.system_closed,
    };
  }

  async function closeRoomSession(roomId, reason = 'system_closed', extraSocket = null) {
    clearHostGraceTimer(roomId);
    const room = await store.getRoom(roomId);
    if (!room) return;

    const payload = buildClosedPayload(roomId, reason, room.status === 'closed' ? room.closeMessage : null);
    if (room.status !== 'closed') {
      await store.closeRoom(roomId, payload.reason, payload.message);
    }

    io.to(roomId).emit('room_closed', payload);
    if (extraSocket && !extraSocket.rooms?.has(roomId)) {
      extraSocket.emit('room_closed', payload);
    }

    const participantMap = roomParticipants.get(roomId);
    if (participantMap) {
      for (const sid of participantMap.keys()) {
        const clientSocket = io.sockets.sockets.get(sid);
        if (clientSocket) {
          clientSocket.roomId = null;
          clientSocket.isOwner = false;
          clientSocket.roomOwnerId = null;
        }
      }
      roomParticipants.delete(roomId);
    }

    roomMemberSessions.delete(roomId);
    roomSkipRequests.delete(roomId);
    roomReactionCounts.delete(roomId);
    io.in(roomId).socketsLeave(roomId);
    console.log(`[RoomLifecycle] Closed room ${roomId} (${payload.reason})`);
  }

  async function appendHistoryFromState(roomId, prevState, overrideAddedByName = null) {
    if (!prevState?.mediaId || !prevState?.mediaType) return null;
    const queueState = store.getQueueState(roomId);
    const nextHistory = [
      ...(queueState.history || []),
      {
        mediaType: prevState.mediaType,
        mediaId: prevState.mediaId,
        mediaTitle: prevState.mediaTitle || 'Untitled Track',
        artistOrChannel: prevState.artistOrChannel || null,
        thumbnailUrl: prevState.thumbnailUrl || null,
        durationSec: Number(prevState.durationSec) || 0,
        addedByName: overrideAddedByName || null,
        playedAt: Date.now(),
      },
    ].slice(-25);
    return store.updateQueueState(roomId, { history: nextHistory });
  }

  function clearTrackEphemeralState(roomId) {
    roomSkipRequests.delete(roomId);
    const sessions = roomMemberSessions.get(roomId);
    if (sessions) {
      for (const s of sessions.values()) {
        s.currentReaction = null;
      }
    }
    const reactionCounts = resetReactionCounts(roomId);
    io.to(roomId).emit('skip_requests_updated', { count: 0, requesters: [] });
    io.to(roomId).emit('participants_updated', {
      onlineCount: getOnlineCount(roomId),
      users: serializeParticipants(roomId),
    });
    io.to(roomId).emit('reaction_counts_updated', { reactionCounts });
  }

  async function broadcastAuthoritativeTrackChange(
    roomId,
    track,
    { autoplay = true, recordPrevious = true, queuePatch = null } = {}
  ) {
    const prevState = store.getPlaybackState(roomId);
    if (recordPrevious && prevState?.mediaId && prevState.mediaId !== track.mediaId) {
      await appendHistoryFromState(roomId, prevState);
    }

    if (queuePatch) {
      await store.updateQueueState(roomId, queuePatch);
    }

    clearTrackEphemeralState(roomId);

    const updated = await store.updatePlaybackState(roomId, {
      mediaType: track.mediaType,
      mediaId: track.mediaId,
      mediaTitle: track.mediaTitle || null,
      artistOrChannel: track.artistOrChannel || null,
      thumbnailUrl: track.thumbnailUrl || null,
      durationSec: Number(track.durationSec) || 0,
      isPlaying: Boolean(autoplay),
      timestamp: 0,
    });

    const eventName = autoplay ? 'sync_play' : 'sync_load';
    io.to(roomId).emit(eventName, {
      mediaType: updated.mediaType,
      mediaId: updated.mediaId,
      mediaTitle: updated.mediaTitle,
      artistOrChannel: updated.artistOrChannel,
      thumbnailUrl: updated.thumbnailUrl,
      durationSec: updated.durationSec || 0,
      timestamp: 0,
      seq: updated.seq,
      serverTime: Date.now(),
    });

    io.to(roomId).emit('queue_state', store.getQueueState(roomId));
    return updated;
  }

  async function verifyOwner(socket, roomId, action) {
    if (!roomId || !socket.userId || socket.roomId !== roomId) {
      return false;
    }
    const room = await store.getRoom(roomId);
    if (!room || room.status === 'closed') {
      socket.emit(
        'room_closed',
        buildClosedPayload(roomId, room?.closeReason || 'system_closed', room?.closeMessage)
      );
      return false;
    }
    socket.roomOwnerId = room.ownerId;
    if (socket.userId !== room.ownerId) {
      console.log(`[RBAC] Blocked "${action}" from listener ${socket.userId} in room ${roomId}`);
      socket.emit('action_denied', {
        action,
        message: 'Only the room host can control playback.',
      });
      return false;
    }
    return true;
  }

  io.on('connection', (socket) => {
    socket.on('sync_ping', (data, ack) => {
      const reply = {
        clientSentAt: data?.clientSentAt || Date.now(),
        serverTime: Date.now(),
      };
      if (typeof ack === 'function') ack(reply);
      else socket.emit('sync_pong', reply);
    });

    socket.on('join_room', async (data) => {
      try {
        const { roomId: rawRoomId, userId, username, avatar } = data || {};
        const roomId = rawRoomId?.trim().toUpperCase();
        if (!roomId || !userId || !username) {
          socket.emit('room_error', { message: 'Missing room or user identity.' });
          return;
        }

        const room = await store.getRoom(roomId);
        if (!room) {
          socket.emit('room_error', {
            message: 'Room not found. Check the room code or invite link and try again.',
          });
          return;
        }
        if (room.status === 'closed') {
          socket.emit(
            'room_closed',
            buildClosedPayload(roomId, room.closeReason || 'host_left', room.closeMessage)
          );
          return;
        }

        if (socket.roomId && socket.roomId !== roomId) {
          const prevMap = roomParticipants.get(socket.roomId);
          if (prevMap) prevMap.delete(socket.id);
          socket.leave(socket.roomId);
        }

        const isOwner = room.ownerId === userId;
        const alreadyInRoom = isUserPresentInRoom(roomId, userId);

        socket.roomId = roomId;
        socket.userId = userId;
        socket.username = username;
        socket.avatar = avatar || null;
        socket.roomOwnerId = room.ownerId;
        socket.isOwner = isOwner;

        socket.join(roomId);

        if (!roomParticipants.has(roomId)) {
          roomParticipants.set(roomId, new Map());
        }
        roomParticipants.get(roomId).set(socket.id, {
          userId,
          username,
          avatar: avatar || null,
          isOwner,
        });

        upsertMemberSession(roomId, { userId, username, avatar, isOwner });

        if (isOwner && clearHostGraceTimer(roomId)) {
          io.to(roomId).emit('host_status', {
            status: 'online',
            message: `${username} reconnected.`,
          });
        }

        const users = serializeParticipants(roomId);
        const onlineCount = getOnlineCount(roomId);

        socket.emit('room_joined', {
          roomId: room.roomId,
          name: room.name,
          status: room.status || 'active',
          ownerId: room.ownerId,
          ownerName: room.ownerName,
          isOwner,
          onlineCount,
          users,
          hostOnline: isUserPresentInRoom(roomId, room.ownerId),
          skipRequests: serializeSkipRequests(roomId),
          reactionCounts: getReactionCounts(roomId),
          queueState: {
            queue: Array.isArray(room.queue) ? room.queue : [],
            suggestions: Array.isArray(room.suggestions) ? room.suggestions : [],
            history: Array.isArray(room.history) ? room.history : [],
            playbackMode: room.playbackMode || { repeat: 'off', shuffle: false },
          },
        });

        socket.to(roomId).emit('user_joined', {
          userId,
          username,
          silent: alreadyInRoom,
          message: `${username} joined the room`,
          onlineCount,
          users,
        });

        store.getMessages(roomId, 100)
          .then((history) => socket.emit('chat_history', history))
          .catch(() => socket.emit('chat_history', []));

        const liveState = computeLivePlaybackState(
          store.getPlaybackState(roomId) || room.playbackState
        );
        if (liveState) {
          socket.emit('sync_state', liveState);
        }
      } catch (err) {
        console.error('[join_room] Error:', err.message);
        socket.emit('room_error', { message: 'Failed to join room.' });
      }
    });

    socket.on('end_room', async (data) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'end_room'))) return;
      await closeRoomSession(roomId, 'host_ended', socket);
    });

    socket.on('leave_room', async (data) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!roomId || socket.roomId !== roomId) return;

      const wasOwner = Boolean(socket.isOwner);
      const leavingUserId = socket.userId;
      const leavingUsername = socket.username || 'A listener';

      const map = roomParticipants.get(roomId);
      if (map) {
        map.delete(socket.id);
        if (map.size === 0) roomParticipants.delete(roomId);
      }

      socket.leave(roomId);
      socket.roomId = null;
      socket.isOwner = false;

      if (wasOwner) {
        await closeRoomSession(roomId, 'host_left', socket);
      } else if (!isUserPresentInRoom(roomId, leavingUserId)) {
        markMemberOffline(roomId, leavingUserId);
        const skipMap = roomSkipRequests.get(roomId);
        if (skipMap && skipMap.delete(leavingUserId)) {
          io.to(roomId).emit('skip_requests_updated', serializeSkipRequests(roomId));
        }
        const users = serializeParticipants(roomId);
        io.to(roomId).emit('user_left', {
          userId: leavingUserId,
          username: leavingUsername,
          message: `${leavingUsername} left the room`,
          onlineCount: getOnlineCount(roomId),
          users,
        });
      }
    });

    socket.on('music_load', async (data) => {
      const {
        roomId,
        mediaType,
        mediaId,
        mediaTitle,
        artistOrChannel,
        thumbnailUrl,
        durationSec,
      } = data || {};
      if (!(await verifyOwner(socket, roomId, 'music_load'))) return;
      if (!mediaType || !mediaId) return;

      const prevState = store.getPlaybackState(roomId);
      if (prevState?.mediaId && prevState.mediaId !== mediaId) {
        await appendHistoryFromState(roomId, prevState);
      }

      clearTrackEphemeralState(roomId);

      const updated = await store.updatePlaybackState(roomId, {
        mediaType,
        mediaId,
        mediaTitle: mediaTitle || null,
        artistOrChannel: artistOrChannel || null,
        thumbnailUrl: thumbnailUrl || null,
        durationSec: Number(durationSec) || 0,
        isPlaying: false,
        timestamp: 0,
      });

      socket.to(roomId).emit('sync_load', {
        mediaType: updated.mediaType,
        mediaId: updated.mediaId,
        mediaTitle: updated.mediaTitle,
        artistOrChannel: updated.artistOrChannel,
        thumbnailUrl: updated.thumbnailUrl,
        durationSec: updated.durationSec || 0,
        seq: updated.seq,
        serverTime: Date.now(),
      });
      io.to(roomId).emit('queue_state', store.getQueueState(roomId));
    });

    socket.on('music_play', async (data) => {
      const {
        roomId,
        mediaType,
        mediaId,
        mediaTitle,
        artistOrChannel,
        thumbnailUrl,
        durationSec,
        timestamp = 0,
      } = data || {};
      if (!(await verifyOwner(socket, roomId, 'music_play'))) return;

      const patch = {
        isPlaying: true,
        timestamp: Number(timestamp) || 0,
      };
      if (mediaType) patch.mediaType = mediaType;
      if (mediaId) patch.mediaId = mediaId;
      if (mediaTitle !== undefined) patch.mediaTitle = mediaTitle;
      if (artistOrChannel !== undefined) patch.artistOrChannel = artistOrChannel;
      if (thumbnailUrl !== undefined) patch.thumbnailUrl = thumbnailUrl;
      if (durationSec !== undefined) patch.durationSec = Number(durationSec) || 0;

      const updated = await store.updatePlaybackState(roomId, patch);

      socket.to(roomId).emit('sync_play', {
        mediaType: updated.mediaType,
        mediaId: updated.mediaId,
        mediaTitle: updated.mediaTitle,
        artistOrChannel: updated.artistOrChannel,
        thumbnailUrl: updated.thumbnailUrl,
        durationSec: updated.durationSec || 0,
        timestamp: updated.timestamp,
        seq: updated.seq,
        serverTime: Date.now(),
      });
    });

    socket.on('music_pause', async (data) => {
      const { roomId, mediaType, timestamp = 0 } = data || {};
      if (!(await verifyOwner(socket, roomId, 'music_pause'))) return;

      const updated = await store.updatePlaybackState(roomId, {
        isPlaying: false,
        timestamp: Number(timestamp) || 0,
      });

      socket.to(roomId).emit('sync_pause', {
        mediaType: mediaType || updated.mediaType,
        timestamp: updated.timestamp,
        seq: updated.seq,
        serverTime: Date.now(),
      });
    });

    socket.on('music_seek', async (data) => {
      const { roomId, mediaType, timestamp = 0, isPlaying } = data || {};
      if (!(await verifyOwner(socket, roomId, 'music_seek'))) return;

      const patch = {
        timestamp: Number(timestamp) || 0,
      };
      if (typeof isPlaying === 'boolean') patch.isPlaying = isPlaying;

      const updated = await store.updatePlaybackState(roomId, patch);

      socket.to(roomId).emit('sync_seek', {
        mediaType: mediaType || updated.mediaType,
        timestamp: updated.timestamp,
        isPlaying: updated.isPlaying,
        seq: updated.seq,
        serverTime: Date.now(),
      });
    });

    socket.on('music_sync_heartbeat', async (data) => {
      const { roomId, mediaType, mediaId, timestamp = 0, isPlaying = true } = data || {};
      if (!(await verifyOwner(socket, roomId, 'music_sync_heartbeat'))) return;

      const updated = await store.updatePlaybackState(roomId, {
        ...(mediaType ? { mediaType } : {}),
        ...(mediaId ? { mediaId } : {}),
        isPlaying: Boolean(isPlaying),
        timestamp: Number(timestamp) || 0,
      });

      socket.to(roomId).emit('sync_heartbeat', {
        mediaType: updated.mediaType,
        mediaId: updated.mediaId,
        mediaTitle: updated.mediaTitle,
        artistOrChannel: updated.artistOrChannel,
        thumbnailUrl: updated.thumbnailUrl,
        durationSec: updated.durationSec || 0,
        isPlaying: updated.isPlaying,
        timestamp: updated.timestamp,
        seq: updated.seq,
        serverTime: Date.now(),
      });
    });

    // ─── Queue, Suggestions & Track Navigation ───
    socket.on('queue_play_now', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'queue_play_now'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const track = normalizeTrackInput(data?.track);
      if (!track) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Invalid track payload.' });
        return;
      }
      await broadcastAuthoritativeTrackChange(roomId, track, { autoplay: true, recordPrevious: true });
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('queue_add', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'queue_add'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const track = normalizeTrackInput(data?.track);
      if (!track) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Invalid track payload.' });
        return;
      }

      const item = {
        queueId: `q_${crypto.randomBytes(5).toString('hex')}`,
        ...track,
        addedByUserId: socket.userId,
        addedByName: socket.username || 'Host',
        addedAt: Date.now(),
      };
      const currentQueue = store.getQueueState(roomId).queue;
      const nextState = await store.updateQueueState(roomId, {
        queue: [...currentQueue, item].slice(0, 60),
      });
      io.to(roomId).emit('queue_state', nextState);
      if (typeof ack === 'function') ack({ ok: true, item });
    });

    socket.on('queue_suggest', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!roomId || socket.roomId !== roomId || !socket.userId) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not connected to this room.' });
        return;
      }
      const room = await store.getRoom(roomId);
      if (!room || room.status === 'closed') {
        if (typeof ack === 'function') ack({ ok: false, error: 'Room is closed.' });
        return;
      }
      const track = normalizeTrackInput(data?.track);
      if (!track) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Invalid track payload.' });
        return;
      }

      const currentSuggestions = store.getQueueState(roomId).suggestions;
      if (currentSuggestions.some((s) => s.mediaType === track.mediaType && s.mediaId === track.mediaId)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'This song is already suggested.' });
        return;
      }

      const suggestion = {
        suggestionId: `sug_${crypto.randomBytes(5).toString('hex')}`,
        ...track,
        suggestedByUserId: socket.userId,
        suggestedByName: socket.username || 'Listener',
        suggestedAt: Date.now(),
      };
      const nextState = await store.updateQueueState(roomId, {
        suggestions: [...currentSuggestions, suggestion].slice(0, 30),
      });
      io.to(roomId).emit('queue_state', nextState);
      if (typeof ack === 'function') ack({ ok: true, suggestion });
    });

    socket.on('queue_approve_suggestion', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'queue_approve_suggestion'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const suggestionId = String(data?.suggestionId || '').trim();
      const { queue, suggestions } = store.getQueueState(roomId);
      const target = suggestions.find((s) => s.suggestionId === suggestionId);
      if (!target) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Suggestion not found.' });
        return;
      }

      const queueItem = {
        queueId: `q_${crypto.randomBytes(5).toString('hex')}`,
        mediaType: target.mediaType,
        mediaId: target.mediaId,
        mediaTitle: target.mediaTitle,
        artistOrChannel: target.artistOrChannel || null,
        thumbnailUrl: target.thumbnailUrl || null,
        durationSec: target.durationSec || 0,
        addedByUserId: target.suggestedByUserId,
        addedByName: target.suggestedByName,
        addedAt: Date.now(),
      };
      const nextState = await store.updateQueueState(roomId, {
        suggestions: suggestions.filter((s) => s.suggestionId !== suggestionId),
        queue: [...queue, queueItem].slice(0, 60),
      });
      io.to(roomId).emit('queue_state', nextState);
      if (typeof ack === 'function') ack({ ok: true, item: queueItem });
    });

    socket.on('queue_dismiss_suggestion', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'queue_dismiss_suggestion'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const suggestionId = String(data?.suggestionId || '').trim();
      const { suggestions } = store.getQueueState(roomId);
      const nextState = await store.updateQueueState(roomId, {
        suggestions: suggestions.filter((s) => s.suggestionId !== suggestionId),
      });
      io.to(roomId).emit('queue_state', nextState);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('queue_reorder', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'queue_reorder'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const fromIndex = Number(data?.fromIndex);
      const toIndex = Number(data?.toIndex);
      const queue = [...store.getQueueState(roomId).queue];
      if (
        !Number.isInteger(fromIndex) ||
        !Number.isInteger(toIndex) ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= queue.length ||
        toIndex >= queue.length
      ) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Invalid queue positions.' });
        return;
      }
      const [moved] = queue.splice(fromIndex, 1);
      queue.splice(toIndex, 0, moved);
      const nextState = await store.updateQueueState(roomId, { queue });
      io.to(roomId).emit('queue_state', nextState);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('queue_remove', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'queue_remove'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const queueId = String(data?.queueId || '').trim();
      const { queue } = store.getQueueState(roomId);
      const nextState = await store.updateQueueState(roomId, {
        queue: queue.filter((q) => q.queueId !== queueId),
      });
      io.to(roomId).emit('queue_state', nextState);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('queue_play_item', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'queue_play_item'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const queueId = String(data?.queueId || '').trim();
      const { queue } = store.getQueueState(roomId);
      const target = queue.find((q) => q.queueId === queueId);
      if (!target) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Queue item not found.' });
        return;
      }
      await broadcastAuthoritativeTrackChange(roomId, target, {
        autoplay: true,
        recordPrevious: true,
        queuePatch: { queue: queue.filter((q) => q.queueId !== queueId) },
      });
      if (typeof ack === 'function') ack({ ok: true });
    });

    async function handleAdvanceNext(socket, roomId, isAutoEnded = false) {
      const action = isAutoEnded ? 'track_ended' : 'queue_play_next';
      if (!(await verifyOwner(socket, roomId, action))) return false;

      const currentState = store.getPlaybackState(roomId);
      const { queue, playbackMode } = store.getQueueState(roomId);

      if (isAutoEnded && playbackMode?.repeat === 'track' && currentState?.mediaId) {
        await broadcastAuthoritativeTrackChange(roomId, currentState, {
          autoplay: true,
          recordPrevious: false,
        });
        return true;
      }

      if (queue.length > 0) {
        const pickIndex = playbackMode?.shuffle ? Math.floor(Math.random() * queue.length) : 0;
        const chosen = queue[pickIndex];
        const remaining = queue.filter((_, idx) => idx !== pickIndex);

        if (playbackMode?.repeat === 'queue' && currentState?.mediaId) {
          remaining.push({
            queueId: `q_${crypto.randomBytes(5).toString('hex')}`,
            mediaType: currentState.mediaType,
            mediaId: currentState.mediaId,
            mediaTitle: currentState.mediaTitle || 'Untitled Track',
            artistOrChannel: currentState.artistOrChannel || null,
            thumbnailUrl: currentState.thumbnailUrl || null,
            durationSec: Number(currentState.durationSec) || 0,
            addedByUserId: socket.userId,
            addedByName: socket.username || 'Host',
            addedAt: Date.now(),
          });
        }

        await broadcastAuthoritativeTrackChange(roomId, chosen, {
          autoplay: true,
          recordPrevious: true,
          queuePatch: { queue: remaining },
        });
        return true;
      }

      if (playbackMode?.repeat === 'queue' && currentState?.mediaId) {
        await broadcastAuthoritativeTrackChange(roomId, currentState, {
          autoplay: true,
          recordPrevious: false,
        });
        return true;
      }

      if (isAutoEnded && currentState?.mediaId) {
        const pausedState = await store.updatePlaybackState(roomId, {
          isPlaying: false,
          timestamp: 0,
        });
        io.to(roomId).emit('sync_pause', {
          mediaType: pausedState.mediaType,
          timestamp: 0,
          seq: pausedState.seq,
          serverTime: Date.now(),
        });
      }
      return false;
    }

    socket.on('queue_play_next', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      const advanced = await handleAdvanceNext(socket, roomId, false);
      if (typeof ack === 'function') ack({ ok: advanced });
    });

    socket.on('track_ended', async (data) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      await handleAdvanceNext(socket, roomId, true);
    });

    socket.on('queue_play_prev', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'queue_play_prev'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const currentState = store.getPlaybackState(roomId);
      const { history, queue } = store.getQueueState(roomId);
      if (!history.length) {
        if (typeof ack === 'function') ack({ ok: false, error: 'No previously played track.' });
        return;
      }

      const prevTrack = history[history.length - 1];
      const nextHistory = history.slice(0, -1);
      const nextQueue = [...queue];

      if (currentState?.mediaId) {
        nextQueue.unshift({
          queueId: `q_${crypto.randomBytes(5).toString('hex')}`,
          mediaType: currentState.mediaType,
          mediaId: currentState.mediaId,
          mediaTitle: currentState.mediaTitle || 'Untitled Track',
          artistOrChannel: currentState.artistOrChannel || null,
          thumbnailUrl: currentState.thumbnailUrl || null,
          durationSec: Number(currentState.durationSec) || 0,
          addedByUserId: socket.userId,
          addedByName: socket.username || 'Host',
          addedAt: Date.now(),
        });
      }

      await broadcastAuthoritativeTrackChange(roomId, prevTrack, {
        autoplay: true,
        recordPrevious: false,
        queuePatch: { history: nextHistory, queue: nextQueue.slice(0, 60) },
      });
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('playback_mode_set', async (data, ack) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!(await verifyOwner(socket, roomId, 'playback_mode_set'))) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Host access required.' });
        return;
      }
      const prevMode = store.getQueueState(roomId).playbackMode || { repeat: 'off', shuffle: false };
      const repeat = ['off', 'track', 'queue'].includes(data?.repeat) ? data.repeat : prevMode.repeat;
      const shuffle = typeof data?.shuffle === 'boolean' ? data.shuffle : Boolean(prevMode.shuffle);
      const nextState = await store.updateQueueState(roomId, {
        playbackMode: { repeat, shuffle },
      });
      io.to(roomId).emit('queue_state', nextState);
      if (typeof ack === 'function') ack({ ok: true, playbackMode: nextState.playbackMode });
    });

    socket.on('playback_issue_report', async (data) => {
      const roomId = (data?.roomId || socket.roomId || '').trim().toUpperCase();
      if (!roomId || socket.roomId !== roomId || !socket.userId) return;

      const room = await store.getRoom(roomId);
      if (!room || room.status === 'closed') return;

      io.to(roomId).emit('host_playback_issue', {
        reporterUserId: socket.userId,
        reporterName: socket.username || 'A listener',
        videoId: data?.videoId ? String(data.videoId).trim().slice(0, 64) : null,
        errorCode: data?.errorCode ?? null,
        errorMessage: data?.errorMessage
          ? String(data.errorMessage).trim().slice(0, 220)
          : 'Unable to play current track on listener device.',
        reportedAt: Date.now(),
      });
    });

    socket.on('participant_mute_state', async (data) => {
      const { roomId, isMuted } = data || {};
      if (!roomId || socket.roomId !== roomId || !socket.userId) return;

      const room = await store.getRoom(roomId);
      if (!room || room.status === 'closed') return;

      const sessions = roomMemberSessions.get(roomId);
      const record = sessions?.get(socket.userId);
      if (record) {
        record.isMuted = Boolean(isMuted);
        io.to(roomId).emit('participants_updated', {
          onlineCount: getOnlineCount(roomId),
          users: serializeParticipants(roomId),
        });
      }
    });

    socket.on('request_skip', async (data) => {
      const { roomId } = data || {};
      if (!roomId || socket.roomId !== roomId || !socket.userId) return;

      const room = await store.getRoom(roomId);
      if (!room || room.status === 'closed') return;

      if (!roomSkipRequests.has(roomId)) {
        roomSkipRequests.set(roomId, new Map());
      }
      const skipMap = roomSkipRequests.get(roomId);
      if (skipMap.has(socket.userId)) {
        skipMap.delete(socket.userId);
      } else {
        skipMap.set(socket.userId, socket.username || 'Listener');
      }

      io.to(roomId).emit('skip_requests_updated', serializeSkipRequests(roomId));
    });

    socket.on('send_message', async (data, ack) => {
      const { roomId, userId, username, avatar, message } = data || {};
      if (!roomId || !userId || !username || !message?.trim()) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Message cannot be empty.' });
        return;
      }
      if (socket.roomId !== roomId || socket.userId !== userId) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not connected to this room.' });
        return;
      }

      const room = await store.getRoom(roomId);
      if (!room || room.status === 'closed') {
        if (typeof ack === 'function') ack({ ok: false, error: 'This listening session has ended.' });
        return;
      }

      const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const msgObj = {
        roomId,
        userId,
        username,
        avatar: avatar || null,
        message: message.trim(),
        time,
      };

      socket.to(roomId).emit('receive_message', msgObj);
      if (typeof ack === 'function') ack({ ok: true, time });

      store.saveMessage(msgObj).catch((err) => {
        console.error('[send_message] Save failed:', err.message);
      });
    });

    socket.on('send_reaction', async (data) => {
      const { roomId, reactionId, username } = data || {};
      if (!roomId || !VALID_REACTIONS.includes(reactionId) || socket.roomId !== roomId) return;

      const room = await store.getRoom(roomId);
      if (!room || room.status === 'closed') return;

      const counts = roomReactionCounts.get(roomId) || createEmptyReactionCounts();
      counts[reactionId] = (counts[reactionId] || 0) + 1;
      roomReactionCounts.set(roomId, counts);

      const sessions = roomMemberSessions.get(roomId);
      const record = sessions?.get(socket.userId);
      if (record) {
        record.currentReaction = { id: reactionId, updatedAt: Date.now() };
        io.to(roomId).emit('participants_updated', {
          onlineCount: getOnlineCount(roomId),
          users: serializeParticipants(roomId),
        });
      }

      const snapshot = { ...counts };
      io.to(roomId).emit('reaction_counts_updated', { reactionCounts: snapshot });
      socket.to(roomId).emit('receive_reaction', {
        reactionId,
        username: username || socket.username,
        reactionCounts: snapshot,
      });
    });

    socket.on('disconnect', async () => {
      const roomId = socket.roomId;
      if (!roomId) return;

      const wasOwner = Boolean(socket.isOwner);
      const leavingUserId = socket.userId;
      const leavingUsername = socket.username || 'A listener';

      const map = roomParticipants.get(roomId);
      if (map) {
        map.delete(socket.id);
        if (map.size === 0) {
          roomParticipants.delete(roomId);
        }
      }

      if (wasOwner && !isUserPresentInRoom(roomId, leavingUserId)) {
        const room = await store.getRoom(roomId);
        if (!room || room.status === 'closed') return;

        markMemberOffline(roomId, leavingUserId);
        io.to(roomId).emit('participants_updated', {
          onlineCount: getOnlineCount(roomId),
          users: serializeParticipants(roomId),
        });

        clearHostGraceTimer(roomId);
        io.to(roomId).emit('host_status', {
          status: 'reconnecting',
          graceSeconds: Math.round(hostGraceMs / 1000),
          message: `Host connection interrupted. Waiting up to ${Math.round(
            hostGraceMs / 1000
          )}s for reconnection...`,
        });

        const timer = setTimeout(() => {
          closeRoomSession(roomId, 'host_disconnected').catch((err) =>
            console.error('[HostGraceTimer] Error closing room:', err.message)
          );
        }, hostGraceMs);
        hostGraceTimers.set(roomId, timer);
        return;
      }

      if (!isUserPresentInRoom(roomId, leavingUserId)) {
        markMemberOffline(roomId, leavingUserId);
        const skipMap = roomSkipRequests.get(roomId);
        if (skipMap && skipMap.delete(leavingUserId)) {
          io.to(roomId).emit('skip_requests_updated', serializeSkipRequests(roomId));
        }
        const users = serializeParticipants(roomId);
        io.to(roomId).emit('user_left', {
          userId: leavingUserId,
          username: leavingUsername,
          message: `${leavingUsername} left the room`,
          onlineCount: getOnlineCount(roomId),
          users,
        });
      }
    });
  });

  return { closeRoomSession };
}

module.exports = { registerSocketHandlers, CLOSE_MESSAGES };
