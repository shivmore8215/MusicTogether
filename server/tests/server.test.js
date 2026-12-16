const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { io: ioClient } = require('socket.io-client');
const { createApp } = require('../createApp');
const {
  createYouTubeService,
  parseIsoDurationToSeconds,
} = require('../services/youtubeService');

function waitForEvent(socket, event, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for event "${event}"`));
    }, timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

test('Sync, RBAC, participant tracking (online/offline/mute/reaction), skip requests, and chat acks', async (t) => {
  const tempUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-uploads-'));
  const { server, io } = createApp({ uploadsDir: tempUploads });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const clients = [];
  t.after(async () => {
    for (const c of clients) c.disconnect();
    io.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempUploads, { recursive: true, force: true });
  });

  // Upsert a Google-style user with an email and confirm email is NOT leaked in participant list
  await fetch(`${baseUrl}/api/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'user_guest_1', name: 'Shivraj' }),
  });

  const createRes = await fetch(`${baseUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Midnight Chill',
      ownerId: 'user_owner',
      ownerName: 'HostOne',
    }),
  });
  assert.equal(createRes.status, 201);
  const room = await createRes.json();

  const ownerSocket = ioClient(baseUrl, { transports: ['websocket'] });
  const listenerSocket = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(ownerSocket, listenerSocket);

  await Promise.all([
    waitForEvent(ownerSocket, 'connect'),
    waitForEvent(listenerSocket, 'connect'),
  ]);

  const ownerJoinP = waitForEvent(ownerSocket, 'room_joined');
  ownerSocket.emit('join_room', {
    roomId: room.roomId,
    userId: 'user_owner',
    username: 'HostOne',
  });
  const ownerJoined = await ownerJoinP;
  assert.equal(ownerJoined.isOwner, true);

  const listenerJoinP = waitForEvent(listenerSocket, 'room_joined');
  listenerSocket.emit('join_room', {
    roomId: room.roomId,
    userId: 'user_guest_1',
    username: 'ListenerOne',
  });
  const listenerJoined = await listenerJoinP;
  assert.equal(listenerJoined.isOwner, false);
  assert.equal(listenerJoined.users.length, 2);
  assert.equal(listenerJoined.users[0].email, undefined);
  assert.equal(typeof listenerJoined.users[1].joinedAt, 'number');

  // Listener mute state updates participants in real time
  const muteUpdateP = waitForEvent(ownerSocket, 'participants_updated');
  listenerSocket.emit('participant_mute_state', { roomId: room.roomId, isMuted: true });
  const muteUpdated = await muteUpdateP;
  const mutedListener = muteUpdated.users.find((u) => u.userId === 'user_guest_1');
  assert.equal(mutedListener.isMuted, true);

  // Listener reaction updates participants' currentReaction
  const reactionUpdateP = waitForEvent(ownerSocket, 'participants_updated');
  listenerSocket.emit('send_reaction', {
    roomId: room.roomId,
    reactionId: 'flame',
    username: 'ListenerOne',
  });
  const reactionUpdated = await reactionUpdateP;
  const reactedListener = reactionUpdated.users.find((u) => u.userId === 'user_guest_1');
  assert.equal(reactedListener.currentReaction.id, 'flame');

  // RBAC blocks listener playback
  const deniedP = waitForEvent(listenerSocket, 'action_denied');
  listenerSocket.emit('music_play', {
    roomId: room.roomId,
    mediaType: 'youtube',
    mediaId: 'jfKfPfyJRdk',
    timestamp: 10,
  });
  assert.equal((await deniedP).action, 'music_play');

  // Host loads & plays YouTube
  const syncLoadP = waitForEvent(listenerSocket, 'sync_load');
  ownerSocket.emit('music_load', {
    roomId: room.roomId,
    mediaType: 'youtube',
    mediaId: 'jfKfPfyJRdk',
    mediaTitle: 'Lo-Fi Radio',
    thumbnailUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
  });
  const syncLoad = await syncLoadP;
  assert.equal(syncLoad.mediaId, 'jfKfPfyJRdk');

  // Skip request toggle updates count and clears on next music_load
  const skipP = waitForEvent(ownerSocket, 'skip_requests_updated');
  listenerSocket.emit('request_skip', { roomId: room.roomId });
  const skipData = await skipP;
  assert.equal(skipData.count, 1);

  const skipClearedP = waitForEvent(ownerSocket, 'skip_requests_updated');
  ownerSocket.emit('music_load', {
    roomId: room.roomId,
    mediaType: 'youtube',
    mediaId: 'dQw4w9WgXcQ',
    mediaTitle: 'Next Track',
  });
  assert.equal((await skipClearedP).count, 0);

  // Chat delivery ack succeeds for valid message and fails for empty message
  const emptyAck = await new Promise((resolve) => {
    listenerSocket.emit(
      'send_message',
      { roomId: room.roomId, userId: 'user_guest_1', username: 'ListenerOne', message: '   ' },
      resolve
    );
  });
  assert.equal(emptyAck.ok, false);

  const ownerRxP = waitForEvent(ownerSocket, 'receive_message');
  const validAck = await new Promise((resolve) => {
    listenerSocket.emit(
      'send_message',
      { roomId: room.roomId, userId: 'user_guest_1', username: 'ListenerOne', message: 'Great vibe!' },
      resolve
    );
  });
  assert.equal(validAck.ok, true);
  assert.equal((await ownerRxP).message, 'Great vibe!');

  // Listener goes offline -> participant record updates to online: false & preserves totalTimeMs
  const leftP = waitForEvent(ownerSocket, 'user_left');
  listenerSocket.disconnect();
  const leftData = await leftP;
  const offlineListener = leftData.users.find((u) => u.userId === 'user_guest_1');
  assert.equal(offlineListener.online, false);
  assert.equal(leftData.onlineCount, 1);
});

test('Room closure reasons (host_ended, host_left, host_disconnected, system_closed) & reconnect handling', async (t) => {
  const tempUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-close-'));
  const { server, io } = createApp({ uploadsDir: tempUploads, hostGraceMs: 220 });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const clients = [];
  t.after(async () => {
    for (const c of clients) c.disconnect();
    io.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempUploads, { recursive: true, force: true });
  });

  // Scenario A: Host manually clicks End Room -> BOTH Host & Listener get "host_ended"
  const roomA = await (
    await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'End Room Test', ownerId: 'host_a', ownerName: 'HostA' }),
    })
  ).json();

  const hostA = ioClient(baseUrl, { transports: ['websocket'] });
  const listenerA = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(hostA, listenerA);
  await Promise.all([waitForEvent(hostA, 'connect'), waitForEvent(listenerA, 'connect')]);

  const haJoin = waitForEvent(hostA, 'room_joined');
  hostA.emit('join_room', { roomId: roomA.roomId, userId: 'host_a', username: 'HostA' });
  await haJoin;

  const laJoin = waitForEvent(listenerA, 'room_joined');
  listenerA.emit('join_room', { roomId: roomA.roomId, userId: 'guest_a', username: 'GuestA' });
  await laJoin;

  const hostEndedP = waitForEvent(hostA, 'room_closed');
  const listenerEndedP = waitForEvent(listenerA, 'room_closed');
  hostA.emit('end_room', { roomId: roomA.roomId });
  const [hostEnded, listenerEnded] = await Promise.all([hostEndedP, listenerEndedP]);
  assert.equal(hostEnded.reason, 'host_ended');
  assert.equal(hostEnded.message, 'The host has ended this listening session.');
  assert.equal(listenerEnded.message, 'The host has ended this listening session.');

  // Disconnected listener reconnecting later receives room_closed & REST returns 410
  const lateReconnect = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(lateReconnect);
  await waitForEvent(lateReconnect, 'connect');
  const lateClosedP = waitForEvent(lateReconnect, 'room_closed');
  lateReconnect.emit('join_room', { roomId: roomA.roomId, userId: 'guest_a', username: 'GuestA' });
  const lateClosed = await lateClosedP;
  assert.equal(lateClosed.message, 'The host has ended this listening session.');

  const restClosed = await fetch(`${baseUrl}/api/rooms/${roomA.roomId}`);
  assert.equal(restClosed.status, 410);
  const restClosedJson = await restClosed.json();
  assert.equal(restClosedJson.message, 'The host has ended this listening session.');

  // Scenario B: Host explicitly leaves -> BOTH Host & Listener get "host_left"
  const roomB = await (
    await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Leave Room Test', ownerId: 'host_b', ownerName: 'HostB' }),
    })
  ).json();

  const hostB = ioClient(baseUrl, { transports: ['websocket'] });
  const listenerB = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(hostB, listenerB);
  await Promise.all([waitForEvent(hostB, 'connect'), waitForEvent(listenerB, 'connect')]);

  const hbJoin = waitForEvent(hostB, 'room_joined');
  hostB.emit('join_room', { roomId: roomB.roomId, userId: 'host_b', username: 'HostB' });
  await hbJoin;
  const lbJoin = waitForEvent(listenerB, 'room_joined');
  listenerB.emit('join_room', { roomId: roomB.roomId, userId: 'guest_b', username: 'GuestB' });
  await lbJoin;

  const hostLeftP = waitForEvent(hostB, 'room_closed');
  const listenerLeftP = waitForEvent(listenerB, 'room_closed');
  hostB.emit('leave_room', { roomId: roomB.roomId });
  const [hostLeft, listenerLeft] = await Promise.all([hostLeftP, listenerLeftP]);
  assert.equal(hostLeft.message, 'The host has left the room. This listening session has ended.');
  assert.equal(listenerLeft.message, 'The host has left the room. This listening session has ended.');

  // Scenario C: Unexpected host disconnect -> grace period -> host_disconnected message
  const roomC = await (
    await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Disconnect Room Test', ownerId: 'host_c', ownerName: 'HostC' }),
    })
  ).json();

  const hostC = ioClient(baseUrl, { transports: ['websocket'] });
  const listenerC = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(hostC, listenerC);
  await Promise.all([waitForEvent(hostC, 'connect'), waitForEvent(listenerC, 'connect')]);

  const hcJoin = waitForEvent(hostC, 'room_joined');
  hostC.emit('join_room', { roomId: roomC.roomId, userId: 'host_c', username: 'HostC' });
  await hcJoin;
  const lcJoin = waitForEvent(listenerC, 'room_joined');
  listenerC.emit('join_room', { roomId: roomC.roomId, userId: 'guest_c', username: 'GuestC' });
  await lcJoin;

  const reconnectingP = waitForEvent(listenerC, 'host_status');
  const closedDisconnectP = waitForEvent(listenerC, 'room_closed');
  hostC.disconnect();
  assert.equal((await reconnectingP).status, 'reconnecting');
  const closedDisconnect = await closedDisconnectP;
  assert.equal(closedDisconnect.reason, 'host_disconnected');
  assert.equal(
    closedDisconnect.message,
    'The host could not reconnect. This listening session has ended.'
  );

  // Scenario D: System room deletion closes active session with system_closed
  const roomD = await (
    await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'System Close Test', ownerId: 'host_d', ownerName: 'HostD' }),
    })
  ).json();

  const listenerD = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(listenerD);
  await waitForEvent(listenerD, 'connect');
  const ldJoin = waitForEvent(listenerD, 'room_joined');
  listenerD.emit('join_room', { roomId: roomD.roomId, userId: 'guest_d', username: 'GuestD' });
  await ldJoin;

  const sysClosedP = waitForEvent(listenerD, 'room_closed');
  const delRes = await fetch(`${baseUrl}/api/rooms/${roomD.roomId}`, {
    method: 'DELETE',
    headers: { 'x-user-id': 'host_d' },
  });
  assert.equal(delRes.status, 200);
  const sysClosed = await sysClosedP;
  assert.equal(sysClosed.reason, 'system_closed');
  assert.equal(sysClosed.message, 'This listening session has been closed.');
});

test('YouTube Data API v3 proxy, ISO duration parser, TTL caching, and missing-key fallback', async (t) => {
  assert.equal(parseIsoDurationToSeconds('PT3M45S'), 225);
  assert.equal(parseIsoDurationToSeconds('PT1H02M05S'), 3725);
  assert.equal(parseIsoDurationToSeconds('invalid'), 0);

  // Part 1: Without YOUTUBE_API_KEY configured
  const prevKey = process.env.YOUTUBE_API_KEY;
  delete process.env.YOUTUBE_API_KEY;
  const tempUnconfigured = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-yt-nokey-'));
  const unconf = createApp({ uploadsDir: tempUnconfigured });
  await new Promise((resolve) => unconf.server.listen(0, '127.0.0.1', resolve));
  const unconfUrl = `http://127.0.0.1:${unconf.server.address().port}`;
  t.after(async () => {
    if (prevKey !== undefined) process.env.YOUTUBE_API_KEY = prevKey;
    unconf.io.close();
    await new Promise((resolve) => unconf.server.close(resolve));
    fs.rmSync(tempUnconfigured, { recursive: true, force: true });
  });

  const cfgRes = await fetch(`${unconfUrl}/api/config`);
  const cfg = await cfgRes.json();
  assert.equal(cfg.youtubeSearchEnabled, false);

  const missingKeyRes = await fetch(`${unconfUrl}/api/youtube/search?q=lofi`);
  assert.equal(missingKeyRes.status, 503);
  const missingKeyJson = await missingKeyRes.json();
  assert.equal(missingKeyJson.code, 'YOUTUBE_API_KEY_MISSING');

  // Part 2: With mocked fetch and API key -> search, browse, related & TTL cache
  let fetchCalls = 0;
  const mockYt = createYouTubeService({
    apiKey: 'fake_yt_api_key',
    fetchFn: async (rawUrl) => {
      fetchCalls += 1;
      const u = new URL(rawUrl);
      if (u.pathname.endsWith('/search')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [
              { id: { videoId: 'vidAlpha001' } },
              { id: { videoId: 'vidBlocked2' } },
              { id: { videoId: 'vidBeta0003' } },
            ],
          }),
        };
      }
      if (u.pathname.endsWith('/videos')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [
              {
                id: 'vidAlpha001',
                snippet: {
                  title: 'Night Drive Synth',
                  channelTitle: 'Midnight Records',
                  thumbnails: { high: { url: 'https://img/alpha.jpg' } },
                },
                contentDetails: { duration: 'PT4M12S' },
                status: { embeddable: true },
                statistics: { viewCount: '54000' },
              },
              {
                id: 'vidBlocked2',
                snippet: { title: 'Blocked Track', channelTitle: 'Label' },
                contentDetails: { duration: 'PT3M00S' },
                status: { embeddable: false },
              },
              {
                id: 'vidBeta0003',
                snippet: {
                  title: 'Neon Horizon',
                  channelTitle: 'Synth Collective',
                  thumbnails: { medium: { url: 'https://img/beta.jpg' } },
                },
                contentDetails: { duration: 'PT2M50S' },
                status: { embeddable: true },
              },
            ],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
  });

  const tempConf = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-yt-ok-'));
  const conf = createApp({ uploadsDir: tempConf, youtubeService: mockYt });
  await new Promise((resolve) => conf.server.listen(0, '127.0.0.1', resolve));
  const confUrl = `http://127.0.0.1:${conf.server.address().port}`;
  t.after(async () => {
    conf.io.close();
    await new Promise((resolve) => conf.server.close(resolve));
    fs.rmSync(tempConf, { recursive: true, force: true });
  });

  const cfgEnabled = await (await fetch(`${confUrl}/api/config`)).json();
  assert.equal(cfgEnabled.youtubeSearchEnabled, true);

  const searchRes1 = await (await fetch(`${confUrl}/api/youtube/search?q=synthwave`)).json();
  assert.equal(searchRes1.cached, false);
  assert.equal(searchRes1.items.length, 2); // non-embeddable filtered out
  assert.equal(searchRes1.items[0].durationSec, 252);
  const callsAfterFirst = fetchCalls;

  const searchRes2 = await (await fetch(`${confUrl}/api/youtube/search?q=synthwave`)).json();
  assert.equal(searchRes2.cached, true);
  assert.equal(fetchCalls, callsAfterFirst);

  const relRes = await (
    await fetch(
      `${confUrl}/api/youtube/related?videoId=vidAlpha001&title=Night%20Drive&channelTitle=Midnight`
    )
  ).json();
  assert.equal(relRes.strategy, 'keyword_search');
  assert.equal(relRes.items.some((i) => i.videoId === 'vidAlpha001'), false);
});

test('Queue RBAC, listener suggestions, reorder/remove, track_ended repeat/next/prev, and reaction counts', async (t) => {
  const tempUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-queue-'));
  const { server, io } = createApp({ uploadsDir: tempUploads });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const clients = [];

  t.after(async () => {
    for (const c of clients) c.disconnect();
    io.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempUploads, { recursive: true, force: true });
  });

  const room = await (
    await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Queue Room', ownerId: 'host_q', ownerName: 'DJHost' }),
    })
  ).json();

  const host = ioClient(baseUrl, { transports: ['websocket'] });
  const listener = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(host, listener);
  await Promise.all([waitForEvent(host, 'connect'), waitForEvent(listener, 'connect')]);

  const hostJoin = waitForEvent(host, 'room_joined');
  host.emit('join_room', { roomId: room.roomId, userId: 'host_q', username: 'DJHost' });
  await hostJoin;

  const listenerJoin = waitForEvent(listener, 'room_joined');
  listener.emit('join_room', { roomId: room.roomId, userId: 'list_q', username: 'ListenerUser' });
  const joinedData = await listenerJoin;
  assert.deepEqual(joinedData.queueState.queue, []);
  assert.equal(joinedData.reactionCounts.heart, 0);

  // Reaction counter increments across clients
  const countP = waitForEvent(host, 'reaction_counts_updated');
  listener.emit('send_reaction', { roomId: room.roomId, reactionId: 'heart', username: 'ListenerUser' });
  const countsSnapshot = await countP;
  assert.equal(countsSnapshot.reactionCounts.heart, 1);

  // Listener cannot add directly or reorder queue
  const deniedQueueAck = await new Promise((resolve) => {
    listener.emit(
      'queue_add',
      {
        roomId: room.roomId,
        track: { mediaType: 'youtube', mediaId: 'vid11111111', mediaTitle: 'Hack Song' },
      },
      resolve
    );
  });
  assert.equal(deniedQueueAck.ok, false);

  // Host adds two tracks
  const q1Ack = await new Promise((resolve) => {
    host.emit(
      'queue_add',
      {
        roomId: room.roomId,
        track: { mediaType: 'youtube', mediaId: 'track000001', mediaTitle: 'Track One', durationSec: 180 },
      },
      resolve
    );
  });
  assert.equal(q1Ack.ok, true);

  const q2Ack = await new Promise((resolve) => {
    host.emit(
      'queue_add',
      {
        roomId: room.roomId,
        track: { mediaType: 'youtube', mediaId: 'track000002', mediaTitle: 'Track Two', durationSec: 200 },
      },
      resolve
    );
  });
  assert.equal(q2Ack.ok, true);

  // Listener suggests a track & Host approves it
  const sugAck = await new Promise((resolve) => {
    listener.emit(
      'queue_suggest',
      {
        roomId: room.roomId,
        track: { mediaType: 'youtube', mediaId: 'track000003', mediaTitle: 'Listener Pick', durationSec: 210 },
      },
      resolve
    );
  });
  assert.equal(sugAck.ok, true);

  const approvedStateP = waitForEvent(listener, 'queue_state');
  const approveAck = await new Promise((resolve) => {
    host.emit('queue_approve_suggestion', { roomId: room.roomId, suggestionId: sugAck.suggestion.suggestionId }, resolve);
  });
  assert.equal(approveAck.ok, true);
  assert.equal(approveAck.item.addedByName, 'ListenerUser');
  const approvedState = await approvedStateP;
  assert.equal(approvedState.suggestions.length, 0);
  assert.equal(approvedState.queue.length, 3);

  // Reorder: move index 2 ("Listener Pick") to index 0, remove index 2 ("Track Two")
  await new Promise((resolve) => {
    host.emit('queue_reorder', { roomId: room.roomId, fromIndex: 2, toIndex: 0 }, resolve);
  });
  const afterRemoveStateP = waitForEvent(host, 'queue_state');
  await new Promise((resolve) => {
    host.emit('queue_remove', { roomId: room.roomId, queueId: q2Ack.item.queueId }, resolve);
  });
  const afterRemoveState = await afterRemoveStateP;
  assert.deepEqual(
    afterRemoveState.queue.map((i) => i.mediaId),
    ['track000003', 'track000001']
  );

  // Host plays next -> plays track000003 ("Listener Pick")
  const syncPlay1P = waitForEvent(listener, 'sync_play');
  const syncQueue1P = waitForEvent(listener, 'queue_state');
  await new Promise((resolve) => host.emit('queue_play_next', { roomId: room.roomId }, resolve));
  const [syncPlay1] = await Promise.all([syncPlay1P, syncQueue1P]);
  assert.equal(syncPlay1.mediaId, 'track000003');

  // Set repeat: track and emit track_ended -> repeats track000003
  const repeatModeQueueP = waitForEvent(listener, 'queue_state');
  await new Promise((resolve) =>
    host.emit('playback_mode_set', { roomId: room.roomId, repeat: 'track', shuffle: false }, resolve)
  );
  await repeatModeQueueP;

  const repeatTrackPlayP = waitForEvent(listener, 'sync_play');
  const repeatTrackQueueP = waitForEvent(listener, 'queue_state');
  host.emit('track_ended', { roomId: room.roomId });
  const [repeatTrackPlay] = await Promise.all([repeatTrackPlayP, repeatTrackQueueP]);
  assert.equal(repeatTrackPlay.mediaId, 'track000003');

  // Switch repeat: off and emit track_ended -> advances to track000001 and logs track000003 in history
  const offModeQueueP = waitForEvent(listener, 'queue_state');
  await new Promise((resolve) =>
    host.emit('playback_mode_set', { roomId: room.roomId, repeat: 'off', shuffle: false }, resolve)
  );
  await offModeQueueP;

  const advancePlayP = waitForEvent(listener, 'sync_play');
  const advanceQueueP = waitForEvent(listener, 'queue_state');
  host.emit('track_ended', { roomId: room.roomId });
  const [advancePlay, advanceQueue] = await Promise.all([advancePlayP, advanceQueueP]);
  assert.equal(advancePlay.mediaId, 'track000001');
  assert.equal(advanceQueue.history.length, 1);
  assert.equal(advanceQueue.history[0].mediaId, 'track000003');

  // Previous track pops history back and restores current track to queue
  const prevPlayP = waitForEvent(listener, 'sync_play');
  const prevQueueP = waitForEvent(listener, 'queue_state');
  await new Promise((resolve) => host.emit('queue_play_prev', { roomId: room.roomId }, resolve));
  const [prevPlay, prevQueue] = await Promise.all([prevPlayP, prevQueueP]);
  assert.equal(prevPlay.mediaId, 'track000003');
  assert.equal(prevQueue.queue[0].mediaId, 'track000001');
  assert.equal(prevQueue.history.length, 0);

  // Late joiner hydrates live playback + queue state immediately
  const late = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(late);
  await waitForEvent(late, 'connect');
  const lateJoinedP = waitForEvent(late, 'room_joined');
  const lateSyncP = waitForEvent(late, 'sync_state');
  late.emit('join_room', { roomId: room.roomId, userId: 'late_q', username: 'LateUser' });
  const [lateJoined, lateSync] = await Promise.all([lateJoinedP, lateSyncP]);
  assert.equal(lateSync.mediaId, 'track000003');
  assert.equal(lateJoined.queueState.queue.length, 1);
});

test('YouTube pre-validation, region-restriction sorting, metadata rejection, and same-song alternatives', async (t) => {
  let fetchCalls = 0;
  const mockItemsById = {
    validOk0001: {
      id: 'validOk0001',
      snippet: {
        title: 'Alfaaz Official Audio - Hamza Malik & Zain Zohaib',
        channelTitle: 'Hamza Malik Official',
        thumbnails: { high: { url: 'https://img/alfaaz-audio.jpg' } },
      },
      contentDetails: { duration: 'PT3M30S' },
      status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: true },
      statistics: { viewCount: '910000' },
    },
    validVid002: {
      id: 'validVid002',
      snippet: {
        title: 'Alfaaz (Official Music Video) | Hamza Malik & Zain Zohaib',
        channelTitle: 'D-Muze India',
        thumbnails: { high: { url: 'https://img/alfaaz-mv.jpg' } },
      },
      contentDetails: { duration: 'PT3M42S' },
      status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: true },
      statistics: { viewCount: '1200000' },
    },
    validLyr003: {
      id: 'validLyr003',
      snippet: {
        title: 'Alfaaz Lyrics Video - Hamza Malik',
        channelTitle: 'Lyrics Hub',
        thumbnails: { medium: { url: 'https://img/alfaaz-lyrics.jpg' } },
      },
      contentDetails: { duration: 'PT3M25S' },
      status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: true },
      statistics: { viewCount: '450000' },
    },
    regionLck04: {
      id: 'regionLck04',
      snippet: {
        title: 'Alfaaz Acoustic Version - Hamza Malik',
        channelTitle: 'Regional Label',
        thumbnails: { high: { url: 'https://img/alfaaz-region.jpg' } },
      },
      contentDetails: {
        duration: 'PT3M20S',
        regionRestriction: { blocked: ['US'] },
      },
      status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: true },
      statistics: { viewCount: '320000' },
    },
    privVid0005: {
      id: 'privVid0005',
      snippet: { title: 'Alfaaz Private Upload', channelTitle: 'Test' },
      contentDetails: { duration: 'PT3M10S' },
      status: { privacyStatus: 'private', uploadStatus: 'processed', embeddable: true },
    },
    rejVid00006: {
      id: 'rejVid00006',
      snippet: { title: 'Alfaaz Removed Upload', channelTitle: 'Test' },
      contentDetails: { duration: 'PT3M10S' },
      status: { privacyStatus: 'public', uploadStatus: 'rejected', embeddable: true },
    },
    noEmbed0007: {
      id: 'noEmbed0007',
      snippet: { title: 'Alfaaz (Embed Disabled) - Hamza Malik', channelTitle: 'Test' },
      contentDetails: { duration: 'PT3M10S' },
      status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: false },
    },
    unrelatd008: {
      id: 'unrelatd008',
      snippet: {
        title: 'Completely Different Electronic Mix 2026',
        channelTitle: 'Other DJ',
      },
      contentDetails: { duration: 'PT5M00S' },
      status: { privacyStatus: 'public', uploadStatus: 'processed', embeddable: true },
      statistics: { viewCount: '5000000' },
    },
  };

  const mockYt = createYouTubeService({
    apiKey: 'fake_yt_api_key',
    fetchFn: async (rawUrl) => {
      fetchCalls += 1;
      const u = new URL(rawUrl);
      if (u.pathname.endsWith('/search')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [
              { id: { videoId: 'regionLck04' } },
              { id: { videoId: 'privVid0005' } },
              { id: { videoId: 'rejVid00006' } },
              { id: { videoId: 'noEmbed0007' } },
              { id: { videoId: 'unrelatd008' } },
              { id: { videoId: 'validLyr003' } },
              { id: { videoId: 'validVid002' } },
              { id: { videoId: 'validOk0001' } },
            ],
          }),
        };
      }
      if (u.pathname.endsWith('/videos')) {
        const ids = (u.searchParams.get('id') || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: ids.map((id) => mockItemsById[id]).filter(Boolean),
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
  });

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-yt-val-'));
  const app = createApp({ uploadsDir: tempDir, youtubeService: mockYt });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${app.server.address().port}`;
  t.after(async () => {
    app.io.close();
    await new Promise((resolve) => app.server.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  // Pre-validation checks via GET /api/youtube/meta
  const validRes = await fetch(`${baseUrl}/api/youtube/meta?videoId=validOk0001`);
  assert.equal(validRes.status, 200);
  const validJson = await validRes.json();
  assert.equal(validJson.verified, true);
  assert.equal(validJson.regionRestricted, false);
  assert.equal(validJson.availabilityStatus, 'embed_ready');

  const regionRes = await fetch(`${baseUrl}/api/youtube/meta?videoId=regionLck04`);
  assert.equal(regionRes.status, 200);
  const regionJson = await regionRes.json();
  assert.equal(regionJson.verified, true);
  assert.equal(regionJson.regionRestricted, true);
  assert.equal(regionJson.availabilityStatus, 'region_restricted');

  for (const blockedId of ['privVid0005', 'rejVid00006', 'noEmbed0007', 'missingId99']) {
    const res = await fetch(`${baseUrl}/api/youtube/meta?videoId=${blockedId}`);
    assert.equal(res.ok, false, `Expected ${blockedId} to be rejected`);
    assert.ok([403, 404, 410].includes(res.status), `Unexpected status ${res.status} for ${blockedId}`);
  }

  // Search filtering & unrestricted-first ordering
  const searchJson = await (await fetch(`${baseUrl}/api/youtube/search?q=Alfaaz`)).json();
  const searchIds = searchJson.items.map((item) => item.videoId);
  assert.equal(searchIds.includes('privVid0005'), false);
  assert.equal(searchIds.includes('rejVid00006'), false);
  assert.equal(searchIds.includes('noEmbed0007'), false);
  assert.ok(searchIds.indexOf('validOk0001') < searchIds.indexOf('regionLck04'));

  // Alternatives: respects excludeIds, filters unrelated tracks, prioritizes Official Audio/Video/Lyrics, caches
  const altQuery =
    `${baseUrl}/api/youtube/alternatives?videoId=validOk0001` +
    `&title=${encodeURIComponent('Alfaaz (Lyrics) - Hamza Malik & Zain Zohaib')}` +
    `&artist=${encodeURIComponent('Hamza Malik')}` +
    `&excludeIds=${encodeURIComponent('validOk0001,noEmbed0007')}`;
  const altRes1 = await (await fetch(altQuery)).json();
  const altIds1 = altRes1.items.map((item) => item.videoId);
  assert.equal(altRes1.cached, false);
  assert.equal(altIds1.includes('validOk0001'), false);
  assert.equal(altIds1.includes('noEmbed0007'), false);
  assert.equal(altIds1.includes('privVid0005'), false);
  assert.equal(altIds1.includes('rejVid00006'), false);
  assert.equal(altIds1.includes('unrelatd008'), false);
  assert.ok(altIds1.includes('validVid002'));
  assert.ok(altIds1.includes('validLyr003'));

  const callsBeforeSecondAlt = fetchCalls;
  const altRes2 = await (await fetch(altQuery)).json();
  assert.equal(altRes2.cached, true);
  assert.equal(fetchCalls, callsBeforeSecondAlt);
});

test('Collaborative playback issue reporting relays to Host and preserves room sync until Host switches track', async (t) => {
  const tempUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'mt-issue-'));
  const { server, io } = createApp({ uploadsDir: tempUploads });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const clients = [];

  t.after(async () => {
    for (const c of clients) c.disconnect();
    io.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempUploads, { recursive: true, force: true });
  });

  const room = await (
    await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fallback Room', ownerId: 'host_fb', ownerName: 'HostDJ' }),
    })
  ).json();

  const host = ioClient(baseUrl, { transports: ['websocket'] });
  const listener = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(host, listener);
  await Promise.all([waitForEvent(host, 'connect'), waitForEvent(listener, 'connect')]);

  const hostJoined = waitForEvent(host, 'room_joined');
  const listenerJoined = waitForEvent(listener, 'room_joined');
  host.emit('join_room', { roomId: room.roomId, userId: 'host_fb', username: 'HostDJ' });
  listener.emit('join_room', { roomId: room.roomId, userId: 'list_fb', username: 'ListenerOne' });
  await Promise.all([hostJoined, listenerJoined]);

  // Host plays initial track
  const initialSyncP = waitForEvent(listener, 'sync_play');
  await new Promise((resolve) =>
    host.emit(
      'queue_play_now',
      {
        roomId: room.roomId,
        track: {
          mediaType: 'youtube',
          mediaId: 'zO0y9LR9kpE',
          title: 'Alfaaz (Lyrics) - Hamza Malik & Zain Zohaib',
        },
      },
      resolve
    )
  );
  const initialSync = await initialSyncP;
  assert.equal(initialSync.mediaId, 'zO0y9LR9kpE');

  // Listener hits playback error and reports it -> Host receives host_playback_issue; room track stays unchanged
  const hostIssueP = waitForEvent(host, 'host_playback_issue');
  listener.emit('playback_issue_report', {
    roomId: room.roomId,
    videoId: 'zO0y9LR9kpE',
    errorCode: 150,
    errorMessage: 'Embedding disabled for this listener region',
  });
  const hostIssue = await hostIssueP;
  assert.equal(hostIssue.reporterUserId, 'list_fb');
  assert.equal(hostIssue.reporterName, 'ListenerOne');
  assert.equal(hostIssue.videoId, 'zO0y9LR9kpE');
  assert.equal(hostIssue.errorCode, 150);

  // Listener cannot forcefully switch the room to an alternative track
  const deniedP = waitForEvent(listener, 'action_denied');
  await new Promise((resolve) =>
    listener.emit(
      'queue_play_now',
      {
        roomId: room.roomId,
        track: { mediaType: 'youtube', mediaId: 'altTrack123', title: 'Alt Track' },
      },
      resolve
    )
  );
  const denied = await deniedP;
  assert.ok(denied.message);

  // Host approves replacement alternative -> syncs both listener and late-joiners
  const nextSyncP = waitForEvent(listener, 'sync_play');
  await new Promise((resolve) =>
    host.emit(
      'queue_play_now',
      {
        roomId: room.roomId,
        track: {
          mediaType: 'youtube',
          mediaId: 'altTrack123',
          title: 'Alfaaz Official Audio',
        },
      },
      resolve
    )
  );
  const nextSync = await nextSyncP;
  assert.equal(nextSync.mediaId, 'altTrack123');

  const late = ioClient(baseUrl, { transports: ['websocket'] });
  clients.push(late);
  await waitForEvent(late, 'connect');
  const lateSyncP = waitForEvent(late, 'sync_state');
  late.emit('join_room', { roomId: room.roomId, userId: 'late_fb', username: 'LateFB' });
  const lateSync = await lateSyncP;
  assert.equal(lateSync.mediaId, 'altTrack123');
});
