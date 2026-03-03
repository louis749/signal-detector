'use strict';

require('dotenv').config();

const express = require('express');
const { v4: uuidv4 } = require('uuid');

const webhooksRouter = require('./routes/webhooks');
const detectRouter = require('./routes/detect');
const enrichRouter = require('./routes/enrich');
const signalsRouter = require('./routes/signals');
const { apiLimiter, detectLimiter } = require('./middleware/rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ──────────────────────────────────────────────────────────────

// Capture raw body for HMAC webhook signature verification, then parse JSON.
// Limit body size to prevent memory exhaustion.
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

// Attach a unique request ID to every incoming request for log tracing
app.use((req, _res, next) => {
  req.requestId = uuidv4();
  next();
});

// Request logger — minimal, never logs full bodies to avoid leaking secrets
app.use((req, _res, next) => {
  console.info(`[http] ${req.method} ${req.path} [req:${req.requestId}]`);
  next();
});

// CORS — tighten this to your actual origin in production
app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Webhook-Signature,X-Clay-Signature');
  next();
});

app.options('*', (_req, res) => res.sendStatus(204));

// Rate limit all /api/* routes
app.use('/api', apiLimiter);

// ─── Routes ──────────────────────────────────────────────────────────────────

/**
 * GET /health
 * Liveness probe used by Railway, load balancers, etc.
 */
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'signal-detector',
    timestamp: new Date().toISOString(),
    env: {
      claude_api_configured: Boolean(process.env.CLAUDE_API_KEY),
      clay_webhook_configured: Boolean(process.env.CLAY_WEBHOOK_URL),
      webhook_signature_enabled: Boolean(process.env.CLAY_WEBHOOK_SECRET),
    },
  });
});

// Stricter rate limit on endpoints that make Claude API calls
app.use('/api/detect', detectLimiter);
app.use('/api/enrich', detectLimiter);

app.use('/api/signals', signalsRouter);
app.use('/api/webhooks', webhooksRouter);
app.use('/api/detect', detectRouter);
app.use('/api/enrich', enrichRouter);

// ─── Error handlers ──────────────────────────────────────────────────────────

// 404
app.use((req, res) => {
  res.status(404).json({ ok: false, error: `Route not found: ${req.method} ${req.path}` });
});

// Global error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  console.error(`[http] Unhandled error [req:${req.requestId}]: ${err.message}`);
  console.error(err.stack);
  res.status(500).json({ ok: false, error: 'Internal server error' });
});

// ─── Start ───────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log('');
  console.log('  Signal Detector — ready');
  console.log('  ────────────────────────────────────────────');
  console.log(`  Health check:       GET  http://localhost:${PORT}/health`);
  console.log(`  Signal templates:   GET  http://localhost:${PORT}/api/signals`);
  console.log(`  Clay enrichment:    POST http://localhost:${PORT}/api/enrich`);
  console.log(`  Sync detection:     POST http://localhost:${PORT}/api/detect`);
  console.log(`  Clay webhook recv:  POST http://localhost:${PORT}/api/webhooks/clay`);
  console.log('  ────────────────────────────────────────────');
  console.log(`  CLAUDE_API_KEY:         ${process.env.CLAUDE_API_KEY ? 'set' : 'MISSING'}`);
  console.log(`  CLAY_WEBHOOK_URL:       ${process.env.CLAY_WEBHOOK_URL ? 'set' : 'not configured (optional)'}`);
  console.log(`  CLAY_WEBHOOK_SECRET:    ${process.env.CLAY_WEBHOOK_SECRET ? 'set (signature verification ON)' : 'not set (verification OFF)'}`);
  console.log('');

  if (!process.env.CLAUDE_API_KEY) {
    console.warn('  WARNING: CLAUDE_API_KEY is not set. Detection endpoints will fail.');
  }
});

module.exports = app;
