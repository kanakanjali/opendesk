// server/models.js
const mongoose = require('mongoose');

// ── WORKSPACE ─────────────────────────────────────────────────────────────
const workspaceSchema = new mongoose.Schema({
  name:         { type: String, required: true, trim: true, maxlength: 80 },
  code:         { type: String, required: true, unique: true, uppercase: true },
  passcodeHash: { type: String, required: true },   // bcrypt hash — never plaintext
  createdAt:    { type: Date, default: Date.now },
});

// ── FEEDBACK ──────────────────────────────────────────────────────────────
const feedbackSchema = new mongoose.Schema({
  workspaceCode: { type: String, required: true, uppercase: true, index: true },
  token:         { type: String, required: true, unique: true },  // anon identity
  tokenPrefix:   { type: String, required: true },                // safe prefix for display
  category:      { type: String, enum: ['culture','management','tools','process','other'], default: 'other' },
  sentiment:     { type: String, enum: ['positive','neutral','negative'], default: 'neutral' },
  sentimentScore:{ type: Number, default: 50 },                   // 0-100 numeric score
  text:          { type: String, required: true, trim: true, maxlength: 500 },
  upvotes:       { type: Number, default: 0, min: 0 },
  createdAt:     { type: Date, default: Date.now, index: true },
});

// Compound indexes for common query patterns
feedbackSchema.index({ workspaceCode: 1, createdAt: -1 });
feedbackSchema.index({ workspaceCode: 1, upvotes: -1 });
feedbackSchema.index({ workspaceCode: 1, sentiment: 1 });
feedbackSchema.index({ workspaceCode: 1, text: 'text' });  // full-text search

// ── ACTION ITEMS ──────────────────────────────────────────────────────────
const actionSchema = new mongoose.Schema({
  workspaceCode: { type: String, required: true, uppercase: true, index: true },
  text:          { type: String, required: true, trim: true, maxlength: 200 },
  urgency:       { type: String, enum: ['high','medium','low'], default: 'medium' },
  done:          { type: Boolean, default: false },
  createdAt:     { type: Date, default: Date.now },
});

module.exports = {
  Workspace:  mongoose.model('Workspace',  workspaceSchema),
  Feedback:   mongoose.model('Feedback',   feedbackSchema),
  ActionItem: mongoose.model('ActionItem', actionSchema),
};
