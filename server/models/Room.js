const mongoose = require('mongoose');

const playbackStateSchema = new mongoose.Schema(
  {
    mediaType: { type: String, enum: ['youtube', 'audio', null], default: null },
    mediaId: { type: String, default: null },
    mediaTitle: { type: String, default: null },
    artistOrChannel: { type: String, default: null },
    thumbnailUrl: { type: String, default: null },
    durationSec: { type: Number, default: 0 },
    isPlaying: { type: Boolean, default: false },
    timestamp: { type: Number, default: 0 },
    seq: { type: Number, default: 0 },
    updatedAt: { type: Number, default: () => Date.now() },
  },
  { _id: false }
);

const queueItemSchema = new mongoose.Schema(
  {
    queueId: { type: String, required: true },
    mediaType: { type: String, enum: ['youtube', 'audio'], required: true },
    mediaId: { type: String, required: true },
    mediaTitle: { type: String, required: true },
    artistOrChannel: { type: String, default: null },
    thumbnailUrl: { type: String, default: null },
    durationSec: { type: Number, default: 0 },
    addedByUserId: { type: String, required: true },
    addedByName: { type: String, required: true },
    addedAt: { type: Number, default: () => Date.now() },
  },
  { _id: false }
);

const suggestionItemSchema = new mongoose.Schema(
  {
    suggestionId: { type: String, required: true },
    mediaType: { type: String, enum: ['youtube', 'audio'], required: true },
    mediaId: { type: String, required: true },
    mediaTitle: { type: String, required: true },
    artistOrChannel: { type: String, default: null },
    thumbnailUrl: { type: String, default: null },
    durationSec: { type: Number, default: 0 },
    suggestedByUserId: { type: String, required: true },
    suggestedByName: { type: String, required: true },
    suggestedAt: { type: Number, default: () => Date.now() },
  },
  { _id: false }
);

const historyItemSchema = new mongoose.Schema(
  {
    mediaType: { type: String, enum: ['youtube', 'audio'], required: true },
    mediaId: { type: String, required: true },
    mediaTitle: { type: String, required: true },
    artistOrChannel: { type: String, default: null },
    thumbnailUrl: { type: String, default: null },
    durationSec: { type: Number, default: 0 },
    addedByName: { type: String, default: null },
    playedAt: { type: Number, default: () => Date.now() },
  },
  { _id: false }
);

const playbackModeSchema = new mongoose.Schema(
  {
    repeat: { type: String, enum: ['off', 'track', 'queue'], default: 'off' },
    shuffle: { type: Boolean, default: false },
  },
  { _id: false }
);

const roomSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    ownerId: { type: String, required: true, index: true },
    ownerName: { type: String, required: true, trim: true },
    status: { type: String, enum: ['active', 'closed'], default: 'active', index: true },
    closeReason: {
      type: String,
      enum: ['host_left', 'host_ended', 'host_disconnected', 'system_closed', null],
      default: null,
    },
    closeMessage: { type: String, default: null },
    closedAt: { type: Date, default: null },
    playbackState: { type: playbackStateSchema, default: () => ({}) },
    playbackMode: { type: playbackModeSchema, default: () => ({ repeat: 'off', shuffle: false }) },
    queue: { type: [queueItemSchema], default: () => [] },
    suggestions: { type: [suggestionItemSchema], default: () => [] },
    history: { type: [historyItemSchema], default: () => [] },
    createdAt: { type: Date, default: Date.now },
  },
  {
    bufferCommands: false,
  }
);

module.exports = mongoose.model('Room', roomSchema);
