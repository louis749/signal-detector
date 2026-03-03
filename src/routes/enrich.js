'use strict';

const { Router } = require('express');
const { v4: uuidv4 } = require('uuid');
const { isValidDomain, validateDetectPayload, normaliseSignals } = require('../utils/validators');
const { detectSignalsForDomain } = require('../services/claude-service');

const router = Router();

/**
 * POST /api/enrich
 *
 * Single-domain, synchronous enrichment endpoint designed for Clay's
 * "HTTP Request" enrichment column. Clay sends one row at a time, waits
 * for the response, and maps the returned JSON to columns — no webhook
 * source required.
 *
 * Request body:
 * {
 *   "domain": "acme.com",                        // single domain string
 *   "signals": ["new_funding", "new_hire"],       // strings or signal objects
 *   "custom_instructions": "..."                  // optional
 * }
 *
 * Response — flat object keyed by signal_type, easy to map in Clay:
 * {
 *   "ok": true,
 *   "domain": "acme.com",
 *   "signals": {
 *     "new_funding": {
 *       "found": true,
 *       "confidence": "high",
 *       "source_url": "https://techcrunch.com/...",
 *       "date": "2024-10-01",
 *       "evidence": "Acme raised $20M Series B led by..."
 *     },
 *     "new_hire": {
 *       "found": false,
 *       "confidence": "none",
 *       "source_url": null,
 *       "date": null,
 *       "evidence": null
 *     }
 *   }
 * }
 *
 * Clay mapping examples:
 *   signals.new_funding.found        → Boolean column "Funding Found"
 *   signals.new_funding.evidence     → Text column "Funding Evidence"
 *   signals.new_funding.source_url   → URL column "Funding Source"
 *   signals.new_hire.found           → Boolean column "New Hire Found"
 */
router.post('/', async (req, res) => {
  const requestId = uuidv4();
  const logPrefix = `[enrich][req:${requestId}]`;
  const startedAt = Date.now();

  // --- Validate ---
  const { body, query } = req;
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Request body must be a JSON object' });
  }

  // Accept either a single domain string or a one-element domains array
  const domain = typeof body.domain === 'string'
    ? body.domain.trim()
    : (Array.isArray(body.domains) && body.domains.length === 1 ? body.domains[0] : null);

  if (!domain || !isValidDomain(domain)) {
    return res.status(400).json({
      ok: false,
      error: 'Provide a valid "domain" string (e.g. "acme.com"). For multiple domains use POST /api/detect.',
    });
  }

  // Signals priority: body.signals → ?signals= query param
  // ?signals= accepts comma-separated string: ?signals=new_funding,new_hire,acquisition
  // or repeated params: ?signals[]=new_funding&signals[]=new_hire
  let signals = body.signals;
  if (!signals && query.signals) {
    signals = Array.isArray(query.signals)
      ? query.signals
      : String(query.signals).split(',').map((s) => s.trim()).filter(Boolean);
  }

  // custom_instructions can also come from query string for URL-only config
  const customInstructions = body.custom_instructions
    || (query.instructions ? String(query.instructions) : undefined);

  const { valid, errors } = validateDetectPayload({ domains: [domain], signals });
  if (!valid) {
    return res.status(400).json({ ok: false, errors, request_id: requestId });
  }

  const normalisedSignals = normaliseSignals(signals);
  console.info(`${logPrefix} Enriching domain="${domain}" with ${normalisedSignals.length} signal(s)`);

  try {
    const rawResults = await detectSignalsForDomain(domain, normalisedSignals, {
      customInstructions,
      requestId,
    });

    // Build flat signals map: { signal_type → result object (without domain/signal_type keys) }
    const signalsMap = {};
    for (const result of rawResults) {
      const { signal_type, domain: _d, ...rest } = result;
      signalsMap[signal_type] = rest;
    }

    const durationMs = Date.now() - startedAt;
    console.info(`${logPrefix} Done in ${durationMs}ms`);

    return res.status(200).json({
      ok: true,
      domain,
      signals: signalsMap,
      _meta: { request_id: requestId, duration_ms: durationMs },
    });

  } catch (err) {
    console.error(`${logPrefix} Error: ${err.message}`);
    const isAuthError = err.message?.includes('API key') || err.status === 401;
    return res.status(isAuthError ? 401 : 500).json({
      ok: false,
      request_id: requestId,
      error: isAuthError
        ? 'Claude API authentication failed. Check CLAUDE_API_KEY.'
        : 'Signal detection failed.',
      detail: isAuthError ? undefined : err.message,
    });
  }
});

module.exports = router;
