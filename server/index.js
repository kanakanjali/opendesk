// server/index.js
require('dotenv').config();
const mongoose = require('mongoose');
const { createApp } = require('./app');

const PORT  = Number(process.env.PORT)  || 3000;
const MONGO = process.env.MONGODB_URI   || 'mongodb://localhost:27017/opendesk';

async function start() {
  try {
    await mongoose.connect(MONGO);
    console.log('✅  MongoDB connected');

    const app = createApp();
    app.listen(PORT, () => {
      console.log(`🚀  OpenDesk running  →  http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('❌  MongoDB connection failed:', err.message);
    console.log('💡  Set MONGODB_URI in .env or start a local MongoDB instance.');
    process.exit(1);
  }
}

start();
