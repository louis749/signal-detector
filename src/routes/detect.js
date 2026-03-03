'use strict';

const { Router } = require('express');
const { v4: uuidv4 } = require('uuid');
const { validateDetectPayload, normaliseSignals } = require('../utils/validators');
const { detectSignals } = require('../services/claude-service');

const router = Router();

/**
 * POST /api/detect
 *
 * Synchronous signal detection endpoint.
 * Waits for Claude to process all domains before responding.
 * Best for small batches (1-5 domains). Use /api/webhooks/clay for larger batches.
 *
 * Expected body:
 * {
 *   "domains": ["openai.com", "anthropic.com"],
 *   "signals": ["new_funding", "new_hire"],  // string shortcuts or signal objects
 *   "custom_instructions": "Focus only on events after 2024-01-01."  // optional
 * }
 *
 * Returns:
 * {
 *   "ok": true,
 *   "request_id": "...",
 *   "results": [
 *     {
 *       "domain": "openai.com",
 *       "signals": [
 *         { "signal_type": "new_funding", "found": true, "confidence": "high", ... }
 *       ]
 *     }
 *   ],
 *   "meta": { "domains_processed": 2, "signals_requested": 2, "duration_ms": 4200 }
 * }
 */
router.post('/', async (req, res) => {
  const requestId = uuidv4();
  const logPrefix = `[detect][req:${requestId}]`;
  const startedAt = Date.now();

  console.info(`${logPrefix} Received detection request`);

  // --- Validate ---
  const { valid, errors } = validateDetectPayload(req.body);
  if (!valid) {
    console.warn(`${logPrefix} Validation failed: ${errors.join('; ')}`);
    return res.status(400).json({ ok: false, errors, request_id: requestId });
  }

  const { domains, signals, custom_instructions } = req.body;
  const normalisedSignals = normaliseSignals(signals);

  console.info(`${logPrefix} Detecting ${normalisedSignals.length} signal(s) on domains: [${domains.join(', ')}]`);

  try {
    const domainResults = await detectSignals(domains, normalisedSignals, {
      customInstructions: custom_instructions,
      requestId,
      concurrency: 3,
    });

    // Shape into clean response format
    const results = domainResults.map(({ domain, results: signalResults, error }) => ({
      domain,
      signals: signalResults,
      ...(error ? { error } : {}),
    }));

    const durationMs = Date.now() - startedAt;
    console.info(`${logPrefix} Detection complete in ${durationMs}ms`);

    return res.status(200).json({
      ok: true,
      request_id: requestId,
      results,
      meta: {
        domains_processed: domains.length,
        signals_requested: normalisedSignals.length,
        duration_ms: durationMs,
      },
    });

  } catch (err) {
    const durationMs = Date.now() - startedAt;
    console.error(`${logPrefix} Detection error after ${durationMs}ms: ${err.message}`);
    console.error(err.stack);

    // Distinguish Claude API auth errors from generic failures
    const isAuthError = err.message?.includes('API key') || err.status === 401;
    return res.status(isAuthError ? 401 : 500).json({
      ok: false,
      request_id: requestId,
      error: isAuthError
        ? 'Claude API authentication failed. Check your CLAUDE_API_KEY.'
        : 'Signal detection failed due to an internal error.',
      detail: isAuthError ? undefined : err.message,
    });
  }
});

module.exports = router;
