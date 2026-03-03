'use strict';

const crypto = require('crypto');

/**
 * Optional HMAC-SHA256 webhook signature verification middleware.
 *
 * Clay (or any sender) should include an HMAC-SHA256 signature of the raw
 * request body in the `X-Webhook-Signature` header:
 *
 *   X-Webhook-Signature: sha256=<hex_digest>
 *
 * The digest is computed over the raw request body bytes using the shared
 * secret stored in CLAY_WEBHOOK_SECRET.
 *
 * If CLAY_WEBHOOK_SECRET is not set, verification is skipped (pass-through).
 * This lets you add the secret later without changing code.
 */
function verifyWebhookSignature(req, res, next) {
  const secret = process.env.CLAY_WEBHOOK_SECRET;

  // Skip verification if no secret is configured
  if (!secret) {
    return next();
  }

  const header = req.headers['x-webhook-signature'] || req.headers['x-clay-signature'];
  if (!header) {
    console.warn(`[verify-signature] Missing signature header for ${req.path} [req:${req.requestId}]`);
    return res.status(401).json({
      ok: false,
      error: 'Missing webhook signature. Include X-Webhook-Signature: sha256=<hmac> header.',
    });
  }

  // Raw body is needed for HMAC — Express must be configured to expose it.
  // We capture rawBody in the express.json verify callback in server.js.
  const rawBody = req.rawBody;
  if (!rawBody) {
    console.error(`[verify-signature] rawBody not available — ensure express.json verify callback is configured`);
    return res.status(500).json({ ok: false, error: 'Signature verification misconfiguration' });
  }

  const expectedHmac = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const expected = `sha256=${expectedHmac}`;

  // Constant-time comparison to prevent timing attacks
  const headerBuf = Buffer.from(header);
  const expectedBuf = Buffer.from(expected);

  if (
    headerBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(headerBuf, expectedBuf)
  ) {
    console.warn(`[verify-signature] Signature mismatch for ${req.path} [req:${req.requestId}]`);
    return res.status(401).json({ ok: false, error: 'Invalid webhook signature' });
  }

  next();
}

module.exports = { verifyWebhookSignature };
