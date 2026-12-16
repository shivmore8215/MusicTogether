const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { OAuth2Client } = require('google-auth-library');
const { createYouTubeService, YouTubeApiError } = require('../services/youtubeService');

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(length = 8) {
  let code = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i += 1) {
    code += ROOM_CODE_CHARS[bytes[i] % ROOM_CODE_CHARS.length];
  }
  return code;
}

/**
 * Builds the Express REST router for auth, config, room CRUD, and audio uploads.
 */
function createApiRouter(store, uploadsDir, options = {}) {
  const router = express.Router();
  fs.mkdirSync(uploadsDir, { recursive: true });
  const onRoomDeleted = options.onRoomDeleted || null;
  const ytService = options.youtubeService || createYouTubeService();

  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const oauthClient = googleClientId ? new OAuth2Client(googleClientId) : null;

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.mp3';
      const safeName = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
      cb(null, safeName);
    },
  });

  const allowedExt = new Set(['.mp3', '.wav', '.ogg', '.m4a']);
  const upload = multer({
    storage,
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (allowedExt.has(ext) || file.mimetype.startsWith('audio/')) {
        cb(null, true);
      } else {
        cb(new Error('Only audio files (.mp3, .wav, .ogg, .m4a) are supported.'));
      }
    },
  });

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      dbConnected: store.isDbConnected(),
      authMode: googleClientId ? 'google' : 'guest-uuid',
    });
  });

  router.get('/config', (_req, res) => {
    res.json({
      googleClientId: googleClientId || null,
      authMode: googleClientId ? 'google' : 'guest-uuid',
      dbConnected: store.isDbConnected(),
      youtubeSearchEnabled: ytService.isConfigured(),
    });
  });

  router.post('/auth/google', async (req, res) => {
    if (!oauthClient || !googleClientId) {
      return res.status(400).json({ error: 'Google OAuth is not configured on the server.' });
    }
    const { credential } = req.body || {};
    if (!credential) {
      return res.status(400).json({ error: 'Missing Google credential token.' });
    }

    try {
      const ticket = await oauthClient.verifyIdToken({
        idToken: credential,
        audience: googleClientId,
      });
      const payload = ticket.getPayload();
      if (!payload?.sub) {
        return res.status(401).json({ error: 'Invalid Google token payload.' });
      }

      const user = await store.upsertUser({
        userId: `google_${payload.sub}`,
        name: payload.name || payload.email || 'Listener',
        email: payload.email || null,
        avatar: payload.picture || null,
        provider: 'google',
      });

      return res.json(user);
    } catch (err) {
      console.error('[POST /api/auth/google] Token verify failed:', err.message);
      return res.status(401).json({ error: 'Failed to verify Google sign-in token.' });
    }
  });

  router.post('/auth/guest', async (req, res) => {
    const { userId, name } = req.body || {};
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Display name is required.' });
    }
    const resolvedId = userId?.trim() || `user_${crypto.randomBytes(6).toString('hex')}`;
    const user = await store.upsertUser({
      userId: resolvedId,
      name: name.trim(),
      provider: 'guest',
    });
    return res.json(user);
  });

  router.post('/rooms', async (req, res) => {
    try {
      const { name, ownerId, ownerName, roomId: requestedId } = req.body || {};
      if (!name?.trim() || !ownerId?.trim()) {
        return res.status(400).json({ error: 'Room name and ownerId are required.' });
      }

      let roomId = requestedId?.trim().toUpperCase() || generateRoomCode(8);
      let existing = await store.getRoom(roomId);
      while (existing) {
        roomId = generateRoomCode(8);
        existing = await store.getRoom(roomId);
      }

      const room = await store.createRoom({
        roomId,
        name: name.trim(),
        ownerId: ownerId.trim(),
        ownerName: ownerName?.trim() || 'Host',
      });

      return res.status(201).json(room);
    } catch (err) {
      console.error('[POST /api/rooms] Error:', err.message);
      return res.status(500).json({ error: 'Failed to create room.' });
    }
  });

  router.get('/rooms', async (req, res) => {
    try {
      const { ownerId } = req.query;
      if (!ownerId) {
        return res.json([]);
      }
      const rooms = await store.getRoomsByOwner(String(ownerId));
      return res.json(rooms);
    } catch (err) {
      console.error('[GET /api/rooms] Error:', err.message);
      return res.status(500).json({ error: 'Failed to load rooms.' });
    }
  });

  router.get('/youtube/meta', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return res.status(400).json({ error: 'Invalid YouTube video ID.' });
    }

    const fallbackThumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    // Use official YouTube Data API v3 pre-validation when configured
    if (ytService.isConfigured() && typeof ytService.validateVideoById === 'function') {
      try {
        const verdict = await ytService.validateVideoById(videoId);
        if (!verdict.valid) {
          return res.status(verdict.status || 403).json({
            videoId,
            embeddable: false,
            code: verdict.code || 'VIDEO_UNAVAILABLE',
            title: verdict.title || null,
            author: verdict.channelTitle || null,
            verified: true,
            error: verdict.error || 'This YouTube track cannot be embedded.',
          });
        }
        if (verdict.track) {
          return res.json({
            videoId,
            title: verdict.track.title,
            author: verdict.track.channelTitle,
            thumbnailUrl: verdict.track.thumbnailUrl || fallbackThumb,
            durationSec: verdict.track.durationSec || 0,
            embeddable: true,
            verified: true,
            regionRestricted: Boolean(verdict.track.regionRestricted),
            availabilityStatus: verdict.track.availabilityStatus || 'embed_ready',
          });
        }
      } catch {
        // Fall through to oEmbed check if Data API call transiently fails
      }
    }

    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`;
      const response = await fetch(oembedUrl, { signal: AbortSignal.timeout(3000) });

      if (response.status === 401 || response.status === 403) {
        return res.status(403).json({
          videoId,
          embeddable: false,
          code: 'EMBEDDING_DISABLED',
          verified: false,
          error: 'Embedding is disabled for this track by the uploader or music label.',
        });
      }
      if (response.status === 404) {
        return res.status(404).json({
          videoId,
          embeddable: false,
          code: 'VIDEO_UNAVAILABLE',
          verified: false,
          error: 'This YouTube track or video is unavailable.',
        });
      }
      if (response.ok) {
        const data = await response.json();
        return res.json({
          videoId,
          title: data.title || null,
          author: data.author_name || null,
          thumbnailUrl: data.thumbnail_url || fallbackThumb,
          embeddable: true,
          verified: false,
          availabilityStatus: 'oembed_only',
        });
      }
    } catch {
      // Offline or oEmbed timeout — fall back gracefully to IFrame playback
    }

    return res.json({
      videoId,
      title: null,
      author: null,
      thumbnailUrl: fallbackThumb,
      embeddable: null,
      verified: false,
      availabilityStatus: 'unverified',
    });
  });

  function sendYouTubeError(res, err) {
    if (err instanceof YouTubeApiError || (err && err.status && err.code)) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return res.status(502).json({ error: err?.message || 'YouTube discovery failed.', code: 'YOUTUBE_API_ERROR' });
  }

  router.get('/youtube/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const maxResults = Number(req.query.maxResults) || 12;
      const musicOnly = req.query.musicOnly !== 'false';
      const data = await ytService.searchTracks(q, { maxResults, musicOnly });
      return res.json(data);
    } catch (err) {
      return sendYouTubeError(res, err);
    }
  });

  router.get('/youtube/browse', async (req, res) => {
    try {
      const section = String(req.query.section || 'trending').trim();
      const seedTitle = String(req.query.seedTitle || '').trim();
      const seedChannel = String(req.query.seedChannel || '').trim();
      const maxResults = Number(req.query.maxResults) || 12;
      const data = await ytService.browseTracks(section, { seedTitle, seedChannel, maxResults });
      return res.json(data);
    } catch (err) {
      return sendYouTubeError(res, err);
    }
  });

  router.get('/youtube/related', async (req, res) => {
    try {
      const videoId = String(req.query.videoId || '').trim();
      const title = String(req.query.title || '').trim();
      const channelTitle = String(req.query.channelTitle || '').trim();
      const maxResults = Number(req.query.maxResults) || 10;
      const data = await ytService.getRelatedTracks({ videoId, title, channelTitle, maxResults });
      return res.json(data);
    } catch (err) {
      return sendYouTubeError(res, err);
    }
  });

  router.get('/youtube/alternatives', async (req, res) => {
    try {
      const videoId = String(req.query.videoId || '').trim();
      const title = String(req.query.title || '').trim();
      const channelTitle = String(req.query.channelTitle || '').trim();
      const excludeIds = String(req.query.excludeIds || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const maxResults = Number(req.query.maxResults) || 5;
      const data = await ytService.findAlternativeTracks({
        videoId,
        title,
        channelTitle,
        excludeIds,
        maxResults,
      });
      return res.json(data);
    } catch (err) {
      return sendYouTubeError(res, err);
    }
  });

  router.get('/rooms/:roomId', async (req, res) => {
    try {
      const roomId = req.params.roomId.trim().toUpperCase();
      const room = await store.getRoom(roomId);
      if (!room) {
        return res.status(404).json({ error: 'Room not found.' });
      }
      if (room.status === 'closed') {
        const msg =
          room.closeMessage || 'The host has left the room. This listening session has ended.';
        return res.status(410).json({
          error: msg,
          status: 'closed',
          reason: room.closeReason || 'host_left',
          message: msg,
        });
      }
      return res.json(room);
    } catch (err) {
      console.error('[GET /api/rooms/:roomId] Error:', err.message);
      return res.status(500).json({ error: 'Failed to fetch room.' });
    }
  });

  router.delete('/rooms/:roomId', async (req, res) => {
    try {
      const roomId = req.params.roomId.trim().toUpperCase();
      const requesterId = req.headers['x-user-id'] || req.query.userId || req.body?.userId;
      const room = await store.getRoom(roomId);
      if (!room) {
        return res.status(404).json({ error: 'Room not found.' });
      }
      if (!requesterId || room.ownerId !== requesterId) {
        return res.status(403).json({ error: 'Only the room owner can delete this room.' });
      }

      if (typeof onRoomDeleted === 'function') {
        await onRoomDeleted(roomId);
      }
      await store.deleteRoom(roomId);
      return res.json({ deleted: true, roomId });
    } catch (err) {
      console.error('[DELETE /api/rooms/:roomId] Error:', err.message);
      return res.status(500).json({ error: 'Failed to delete room.' });
    }
  });

  router.post('/rooms/:roomId/upload', (req, res) => {
    upload.single('audio')(req, res, async (err) => {
      if (err) {
        return res.status(400).json({ error: err.message });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No audio file uploaded.' });
      }

      try {
        const roomId = req.params.roomId.trim().toUpperCase();
        const requesterId = req.headers['x-user-id'] || req.body?.userId;
        const room = await store.getRoom(roomId);

        if (!room) {
          fs.unlink(req.file.path, () => {});
          return res.status(404).json({ error: 'Room not found.' });
        }
        if (room.status === 'closed') {
          fs.unlink(req.file.path, () => {});
          return res.status(410).json({ error: 'This listening session has ended.' });
        }
        if (!requesterId || room.ownerId !== requesterId) {
          fs.unlink(req.file.path, () => {});
          return res.status(403).json({ error: 'Only the room owner can upload audio.' });
        }

        return res.json({
          trackUrl: `/uploads/${req.file.filename}`,
          title: req.file.originalname,
        });
      } catch (uploadErr) {
        fs.unlink(req.file.path, () => {});
        return res.status(500).json({ error: 'Audio upload failed.' });
      }
    });
  });

  return router;
}

module.exports = { createApiRouter, generateRoomCode };
