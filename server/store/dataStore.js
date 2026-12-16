const mongoose = require('mongoose');
const Room = require('../models/Room');
const Message = require('../models/Message');
const User = require('../models/User');

/**
 * Unified persistence layer that uses MongoDB when connected and
 * transparently falls back to in-memory Maps if MongoDB is offline/unreachable.
 */
class DataStore {
  constructor() {
    this.rooms = new Map();
    this.messages = new Map();
    this.users = new Map();
    this.playbackStates = new Map();
  }

  /** Returns true only when Mongoose has an active connection. */
  isDbConnected() {
    return mongoose.connection.readyState === 1;
  }

  async upsertUser(user) {
    const record = {
      userId: user.userId,
      name: user.name,
      email: user.email || null,
      avatar: user.avatar || null,
      provider: user.provider || 'guest',
    };
    this.users.set(record.userId, record);

    if (this.isDbConnected()) {
      try {
        await User.findOneAndUpdate(
          { userId: record.userId },
          record,
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      } catch (err) {
        console.error('[DataStore.upsertUser] DB error:', err.message);
      }
    }
    return record;
  }

  async createRoom({ roomId, name, ownerId, ownerName }) {
    const roomObj = {
      roomId,
      name,
      ownerId,
      ownerName,
      status: 'active',
      closeReason: null,
      closeMessage: null,
      closedAt: null,
      playbackState: {
        mediaType: null,
        mediaId: null,
        mediaTitle: null,
        artistOrChannel: null,
        thumbnailUrl: null,
        durationSec: 0,
        isPlaying: false,
        timestamp: 0,
        seq: 0,
        updatedAt: Date.now(),
      },
      playbackMode: {
        repeat: 'off',
        shuffle: false,
      },
      queue: [],
      suggestions: [],
      history: [],
      createdAt: new Date(),
    };

    this.rooms.set(roomId, roomObj);
    this.playbackStates.set(roomId, roomObj.playbackState);

    if (this.isDbConnected()) {
      try {
        const created = await Room.create(roomObj);
        return created.toObject();
      } catch (err) {
        console.error('[DataStore.createRoom] DB error:', err.message);
      }
    }
    return roomObj;
  }

  async getRoom(roomId) {
    if (this.isDbConnected()) {
      try {
        const doc = await Room.findOne({ roomId }).lean();
        if (doc) {
          doc.playbackMode = doc.playbackMode || { repeat: 'off', shuffle: false };
          doc.queue = Array.isArray(doc.queue) ? doc.queue : [];
          doc.suggestions = Array.isArray(doc.suggestions) ? doc.suggestions : [];
          doc.history = Array.isArray(doc.history) ? doc.history : [];
          this.rooms.set(roomId, doc);
          if (doc.playbackState && !this.playbackStates.has(roomId)) {
            this.playbackStates.set(roomId, doc.playbackState);
          }
          return doc;
        }
      } catch (err) {
        console.error('[DataStore.getRoom] DB error:', err.message);
      }
    }
    return this.rooms.get(roomId) || null;
  }

  async getRoomsByOwner(ownerId) {
    if (this.isDbConnected()) {
      try {
        const docs = await Room.find({ ownerId, status: { $ne: 'closed' } })
          .sort({ createdAt: -1 })
          .lean();
        return docs;
      } catch (err) {
        console.error('[DataStore.getRoomsByOwner] DB error:', err.message);
      }
    }
    return Array.from(this.rooms.values())
      .filter((r) => r.ownerId === ownerId && r.status !== 'closed')
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async closeRoom(roomId, reason = 'system_closed', message = 'This listening session has been closed.') {
    const closedAt = new Date();
    const cachedRoom = this.rooms.get(roomId);
    if (cachedRoom) {
      cachedRoom.status = 'closed';
      cachedRoom.closeReason = reason;
      cachedRoom.closeMessage = message;
      cachedRoom.closedAt = closedAt;
      if (cachedRoom.playbackState) {
        cachedRoom.playbackState.isPlaying = false;
        cachedRoom.playbackState.updatedAt = Date.now();
      }
    }
    this.playbackStates.delete(roomId);

    if (this.isDbConnected()) {
      try {
        await Room.updateOne(
          { roomId },
          {
            $set: {
              status: 'closed',
              closeReason: reason,
              closeMessage: message,
              closedAt,
              'playbackState.isPlaying': false,
              'playbackState.updatedAt': Date.now(),
            },
          }
        );
      } catch (err) {
        console.error('[DataStore.closeRoom] DB error:', err.message);
      }
    }
  }

  async deleteRoom(roomId) {
    this.rooms.delete(roomId);
    this.messages.delete(roomId);
    this.playbackStates.delete(roomId);

    if (this.isDbConnected()) {
      try {
        await Room.deleteOne({ roomId });
        await Message.deleteMany({ roomId });
      } catch (err) {
        console.error('[DataStore.deleteRoom] DB error:', err.message);
      }
    }
  }

  getPlaybackState(roomId) {
    const state = this.playbackStates.get(roomId);
    if (state) return state;
    const room = this.rooms.get(roomId);
    return room?.playbackState || null;
  }

  async updatePlaybackState(roomId, partialState) {
    const prev = this.getPlaybackState(roomId) || {
      mediaType: null,
      mediaId: null,
      mediaTitle: null,
      artistOrChannel: null,
      thumbnailUrl: null,
      durationSec: 0,
      isPlaying: false,
      timestamp: 0,
      seq: 0,
      updatedAt: Date.now(),
    };
    const next = {
      ...prev,
      ...partialState,
      seq: (prev.seq || 0) + 1,
      updatedAt: Date.now(),
    };
    this.playbackStates.set(roomId, next);

    const cachedRoom = this.rooms.get(roomId);
    if (cachedRoom) {
      cachedRoom.playbackState = next;
    }

    if (this.isDbConnected()) {
      try {
        await Room.updateOne({ roomId }, { $set: { playbackState: next } });
      } catch (err) {
        console.error('[DataStore.updatePlaybackState] DB error:', err.message);
      }
    }
    return next;
  }

  getQueueState(roomId) {
    const room = this.rooms.get(roomId);
    return {
      queue: Array.isArray(room?.queue) ? room.queue : [],
      suggestions: Array.isArray(room?.suggestions) ? room.suggestions : [],
      history: Array.isArray(room?.history) ? room.history : [],
      playbackMode: room?.playbackMode || { repeat: 'off', shuffle: false },
    };
  }

  async updateQueueState(roomId, partialFields) {
    const room = (await this.getRoom(roomId)) || this.rooms.get(roomId);
    if (!room) return null;

    const nextFields = {};
    for (const key of ['queue', 'suggestions', 'history', 'playbackMode']) {
      if (partialFields[key] !== undefined) {
        room[key] = partialFields[key];
        nextFields[key] = partialFields[key];
      }
    }

    if (this.isDbConnected() && Object.keys(nextFields).length > 0) {
      try {
        await Room.updateOne({ roomId }, { $set: nextFields });
      } catch (err) {
        console.error('[DataStore.updateQueueState] DB error:', err.message);
      }
    }

    return {
      queue: room.queue || [],
      suggestions: room.suggestions || [],
      history: room.history || [],
      playbackMode: room.playbackMode || { repeat: 'off', shuffle: false },
    };
  }

  async saveMessage(msgObj) {
    const list = this.messages.get(msgObj.roomId) || [];
    list.push(msgObj);
    if (list.length > 200) list.shift();
    this.messages.set(msgObj.roomId, list);

    if (this.isDbConnected()) {
      try {
        await Message.create(msgObj);
      } catch (err) {
        console.error('[DataStore.saveMessage] DB error:', err.message);
      }
    }
  }

  async getMessages(roomId, limit = 100) {
    if (this.isDbConnected()) {
      try {
        const docs = await Message.find({ roomId })
          .sort({ createdAt: 1 })
          .limit(limit)
          .select('roomId userId username avatar message time -_id')
          .lean();
        return docs;
      } catch (err) {
        console.error('[DataStore.getMessages] DB error:', err.message);
      }
    }
    const list = this.messages.get(roomId) || [];
    return list.slice(-limit);
  }
}

module.exports = { DataStore };
