const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, default: null },
    avatar: { type: String, default: null },
    provider: { type: String, enum: ['google', 'guest'], default: 'guest' },
  },
  {
    timestamps: true,
    bufferCommands: false,
  }
);

module.exports = mongoose.model('User', userSchema);
