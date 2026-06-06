// server/app.js
// Exports createApp() so the express app can be tested without starting a DB.
require('dotenv').config();

const express  = require('express');
const helmet   = require('helmet');
const cors     = require('cors');
const path     = require('path');
const routes   = require('./routes');

function createApp() {
  const app = express();

  // ── SECURITY HEADERS ────────────────────────────────────────────────────
  app.use(helmet({ contentSecurityPolicy: false }));

  // ── CORS ────────────────────────────────────────────────────────────────
  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(s => s.trim())
    : [];

  app.use(cors({
    origin: (origin, cb) => {
      // Allow same-origin requests (no Origin header) and explicitly allowed origins
      if (!origin || !allowedOrigins.length || allowedOrigins.includes(origin)) {
        cb(null, true);
      } else {
        cb(new Error('CORS: origin not allowed'));
      }
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));

  // ── BODY PARSING ────────────────────────────────────────────────────────
  app.use(express.json({ limit: '50kb' }));  // cap body size

  // ── STATIC FILES ────────────────────────────────────────────────────────
  app.use(express.static(path.join(__dirname, '../public')));

  // ── API ROUTES ──────────────────────────────────────────────────────────
  app.use('/api', routes);

  // ── SPA FALLBACK ────────────────────────────────────────────────────────
  app.get('*', (_req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
  });

  return app;
}

module.exports = { createApp };
