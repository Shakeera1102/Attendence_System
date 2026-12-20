require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const authRoutes = require('./routes/auth');
const batchRoutes = require('./routes/batches');
const dayRoutes = require('./routes/days');
const studentRoutes = require('./routes/students');
const attendanceRoutes = require('./routes/attendance');
const AttendanceRecord = require('./models/AttendanceRecord');

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI;

const localClientOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5175',
];
const allowedOrigins = new Set([
  ...localClientOrigins,
  ...(process.env.CLIENT_URL || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean),
]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS.`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Vignan Coding Club Attendance API',
    dbState: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/batches', batchRoutes);
app.use('/api/days', dayRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/attendance', attendanceRoutes);

// 404 handler for unknown API routes
app.use('/api/*', (req, res) => {
  res.status(404).json({ message: `API route not found: ${req.method} ${req.originalUrl}` });
});

// Centralized error handler
app.use((err, req, res, _next) => {
  console.error('[Server Error]', err);

  if (err.code === 11000) {
    return res.status(409).json({
      message: 'A duplicate record already exists.',
      details: err.keyValue,
    });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid ID format provided.' });
  }
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ message: messages.join(' ') || 'Validation failed.' });
  }
  if (err.name === 'MulterError') {
    return res.status(400).json({ message: err.message });
  }

  return res.status(err.status || 500).json({
    message: err.message || 'Internal server error.',
  });
});

async function startServer() {
  if (!MONGO_URI) {
    console.error('❌ Missing MONGO_URI in environment variables. Copy .env.example to .env and configure MongoDB Atlas.');
    process.exit(1);
  }
  if (!process.env.JWT_SECRET) {
    console.error('❌ Missing JWT_SECRET in environment variables. Set a strong JWT_SECRET in .env.');
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGO_URI);
    console.log('✅ Connected to MongoDB Atlas');
    try {
      await AttendanceRecord.syncIndexes();
      console.log('✅ AttendanceRecord indexes synced');
    } catch (indexErr) {
      console.warn('⚠️ AttendanceRecord.syncIndexes warning:', indexErr.message);
    }
    app.listen(PORT, () => {
      console.log(`🚀 Server running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('❌ Failed to connect to MongoDB:', err.message);
    process.exit(1);
  }
}

startServer();
