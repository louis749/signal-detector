'use strict';

const { Router } = require('express');
const { v4: uuidv4 } = require('uuid');
const { validateClayWebhookPayload, normaliseSignals } = require('../utils/validators');
const { detectSignals } = require('../services/claude-service');
const { sendBatchResultsToClay } = require('../services/webhook-service');
const { verifyWebhookSignature } = require('../middleware/verify-signature');

const router = Router();

/**
 * POST /api/webhooks/clay
 *
 * Receives a batch detection request from Clay.
 * Responds 200 immediately; detection + callback happen asynchronously.
 *
 * Expected body:
 * {
 *   "companies": [{ "domain": "acme.com", "company_name": "Acme Inc", "company_id": "..." }],
 *   "signals": [{ "signal_type": "new_funding", "signal_name": "New Funding Round" }],
 *   "clay_webhook_url": "https://..."  // optional override
 * }
 */
router.post('/clay', verifyWebhookSignature, (req, res) => {
  const requestId = uuidv4();
  const logPrefix = `[webhooks/clay][req:${requestId}]`;

  console.info(`${logPrefix} Received webhook from Clay`);

  // --- Validate ---
  const { valid, errors } = validateClayWebhookPayload(req.body);
  if (!valid) {
    console.warn(`${logPrefix} Validation failed: ${errors.join('; ')}`);
    return res.status(400).json({ ok: false, errors, request_id: requestId });
  }

  const { companies, signals, clay_webhook_url } = req.body;
  const normalisedSignals = normaliseSignals(signals);
  const domains = companies.map((c) => c.domain);

  // Acknowledge immediately — Clay should not wait for detection
  res.status(200).json({
    ok: true,
    request_id: requestId,
    message: `Detection started for ${domains.length} domain(s) and ${normalisedSignals.length} signal(s). Results will be POSTed to your webhook URL when ready.`,
  });

  // --- Run detection async ---
  setImmediate(async () => {
    try {
      console.info(`${logPrefix} Starting async detection for domains: [${domains.join(', ')}]`);

      const domainResults = await detectSignals(domains, normalisedSignals, {
        requestId,
        concurrency: 3,
      });

      console.info(`${logPrefix} Detection complete. Sending results back to Clay.`);

      const deliveryOutcomes = await sendBatchResultsToClay(domainResults, {
        companies,
        requestId,
        webhookUrl: clay_webhook_url, // caller may override default env URL
      });

      const successCount = deliveryOutcomes.filter((o) => o.success).length;
      console.info(`${logPrefix} Delivery complete: ${successCount}/${deliveryOutcomes.length} webhooks delivered successfully`);

    } catch (err) {
      console.error(`${logPrefix} Unexpected error during async processing: ${err.message}`);
      console.error(err.stack);
    }
  });
});

module.exports = router;
