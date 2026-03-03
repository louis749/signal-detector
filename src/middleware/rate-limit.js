'use strict';

const rateLimit = require('express-rate-limit');

/**
 * General API rate limiter — applied to all /api/* routes.
 * 100 requests per 15 minutes per IP.
 */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,  // Return RateLimit-* headers
  legacyHeaders: false,
  message: {
    ok: false,
    error: 'Too many requests. Please wait before retrying.',
  },
  handler: (req, res, _next, options) => {
    console.warn(`[rate-limit] API limit hit: IP=${req.ip} path=${req.path}`);
    res.status(429).json(options.message);
  },
});

/**
 * Stricter limiter for the synchronous /api/detect endpoint,
 * which makes Claude API calls and is more expensive.
 * 20 requests per 15 minutes per IP.
 */
const detectLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: 'Detection rate limit exceeded. The /api/detect endpoint allows 20 requests per 15 minutes.',
  },
  handler: (req, res, _next, options) => {
    console.warn(`[rate-limit] Detect limit hit: IP=${req.ip}`);
    res.status(429).json(options.message);
  },
});

module.exports = { apiLimiter, detectLimiter };
