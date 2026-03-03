'use strict';

const axios = require('axios');

const MAX_RETRIES = 4;
const INITIAL_BACKOFF_MS = 500;

/**
 * Sleep for `ms` milliseconds.
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Send detection results back to Clay (or any configured webhook URL)
 * with exponential backoff retry logic.
 *
 * @param {object} payload
 * @param {string} payload.company_id
 * @param {string} payload.domain
 * @param {string} payload.company_name
 * @param {object[]} payload.signals_detected
 * @param {'complete'|'partial'|'error'} payload.detection_status
 * @param {string} payload.request_id
 * @param {{ webhookUrl?: string, requestId?: string }} [options]
 * @returns {Promise<{ success: boolean, attempts: number, error?: string }>}
 */
async function sendResultsToClay(payload, options = {}) {
  const webhookUrl = options.webhookUrl || process.env.CLAY_WEBHOOK_URL;
  const requestId = options.requestId || payload.request_id || 'n/a';
  const logPrefix = `[webhook-service][req:${requestId}]`;

  if (!webhookUrl) {
    const msg = 'CLAY_WEBHOOK_URL is not configured — skipping result delivery';
    console.warn(`${logPrefix} ${msg}`);
    return { success: false, attempts: 0, error: msg };
  }

  const body = {
    ...payload,
    timestamp: new Date().toISOString(),
    service: 'signal-detector',
  };

  let lastError;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.info(`${logPrefix}[domain:${payload.domain}] Sending results (attempt ${attempt}/${MAX_RETRIES})`);

      const response = await axios.post(webhookUrl, body, {
        timeout: 10_000,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'signal-detector/1.0',
        },
        // Don't throw on 4xx so we can log the response
        validateStatus: (status) => status < 500,
      });

      if (response.status >= 200 && response.status < 300) {
        console.info(`${logPrefix}[domain:${payload.domain}] Delivered successfully (HTTP ${response.status})`);
        return { success: true, attempts: attempt };
      }

      // 4xx: no point retrying client errors
      const msg = `Clay webhook returned HTTP ${response.status} — not retrying`;
      console.error(`${logPrefix}[domain:${payload.domain}] ${msg}`);
      return { success: false, attempts: attempt, error: msg };

    } catch (err) {
      lastError = err.message ?? String(err);
      console.error(`${logPrefix}[domain:${payload.domain}] Attempt ${attempt} failed: ${lastError}`);

      if (attempt < MAX_RETRIES) {
        const backoffMs = INITIAL_BACKOFF_MS * Math.pow(2, attempt - 1);
        const jitter = Math.floor(Math.random() * 200);
        console.info(`${logPrefix} Retrying in ${backoffMs + jitter}ms...`);
        await sleep(backoffMs + jitter);
      }
    }
  }

  console.error(`${logPrefix}[domain:${payload.domain}] All ${MAX_RETRIES} attempts exhausted. Last error: ${lastError}`);
  return { success: false, attempts: MAX_RETRIES, error: lastError };
}

/**
 * Send results for a full batch of domain results back to Clay.
 * Each domain result is sent as an individual webhook call.
 *
 * @param {{ domain: string, results: object[], error?: string }[]} domainResults
 * @param {{ companies?: object[], requestId?: string, webhookUrl?: string }} [options]
 * @returns {Promise<{ domain: string, success: boolean, attempts: number, error?: string }[]>}
 */
async function sendBatchResultsToClay(domainResults, options = {}) {
  const { companies = [], requestId = 'n/a', webhookUrl } = options;
  const companyMap = new Map(companies.map((c) => [c.domain, c]));

  const outcomes = [];

  for (const { domain, results, error } of domainResults) {
    const company = companyMap.get(domain) || {};
    const payload = {
      request_id: requestId,
      company_id: company.company_id || null,
      company_name: company.company_name || null,
      domain,
      signals_detected: results,
      detection_status: error && results.every((r) => !r.found) ? 'error' : 'complete',
      ...(error ? { error_message: error } : {}),
    };

    const outcome = await sendResultsToClay(payload, { webhookUrl, requestId });
    outcomes.push({ domain, ...outcome });
  }

  return outcomes;
}

module.exports = { sendResultsToClay, sendBatchResultsToClay };
