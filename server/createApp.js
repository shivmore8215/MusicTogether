const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const { DataStore } = require('./store/dataStore');
const { createApiRouter } = require('./routes/api');
const { registerSocketHandlers } = require('./socket/registerSocketHandlers');

/**
 * Builds the Express app, HTTP server, Socket.IO server, and shared DataStore.
 */
function createApp(options = {}) {
  const envOrigins = String(process.env.CLIENT_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const allowedOrigins = options.allowedOrigins || [
    'http://localhost:5173',
    'http://localhost:3000',
    ...envOrigins,
  ];

  const corsOptions = {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
      } else {
        cb(null, true); // Allow local LAN devices during exhibition demos
      }
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
  };

  const app = express();
  app.use(cors(corsOptions));
  app.use(express.json());

  const uploadsDir = options.uploadsDir || path.join(__dirname, 'uploads');
  app.use('/uploads', express.static(uploadsDir));

  const store = options.store || new DataStore();
  const server = http.createServer(app);
  const io = new Server(server, { cors: corsOptions });
  const hostGraceMs = typeof options.hostGraceMs === 'number' ? options.hostGraceMs : 30000;
  const lifecycle = registerSocketHandlers(io, store, { hostGraceMs });

  app.get('/', (_req, res) => {
    res.json({ service: 'MusicTogether API', status: 'ok', health: '/api/health' });
  });

  app.use(
    '/api',
    createApiRouter(store, uploadsDir, {
      onRoomDeleted: (roomId) => lifecycle.closeRoomSession(roomId, 'system_closed'),
      youtubeService: options.youtubeService,
    })
  );

  async function connectDatabase(mongoUri = process.env.MONGO_URI) {
    if (!mongoUri) {
      console.log('ℹ️  MONGO_URI not set — running with in-memory persistence.');
      return false;
    }
    try {
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 5000,
      });
      console.log('✅ MongoDB connected');
      return true;
    } catch (err) {
      console.warn(`⚠️  MongoDB unavailable (${err.message}). Running with in-memory fallback.`);
      return false;
    }
  }

  return { app, server, io, store, connectDatabase };
}

module.exports = { createApp };
