'use strict';

const Anthropic = require('@anthropic-ai/sdk');
const { enrichSignalsWithTemplates } = require('../utils/signal-templates');

// Initialise client lazily so the module can be imported without crashing
// when CLAUDE_API_KEY isn't set yet (e.g. in test environments).
let _client = null;

function getClient() {
  if (!_client) {
    if (!process.env.CLAUDE_API_KEY) {
      throw new Error('CLAUDE_API_KEY environment variable is not set');
    }
    _client = new Anthropic({ apiKey: process.env.CLAUDE_API_KEY });
  }
  return _client;
}

/**
 * Build the detection prompt for a given domain and set of signals.
 *
 * @param {string} domain
 * @param {{ signal_type: string, signal_name: string }[]} signals
 * @param {string} [customInstructions]
 * @returns {string}
 */
function buildPrompt(domain, signals, customInstructions) {
  // Enrich signals with template metadata (description, look_for, recency)
  const enriched = enrichSignalsWithTemplates(signals);

  const signalList = enriched
    .map((s, i) => {
      let line = `${i + 1}. ${s.signal_type}`;
      if (s.signal_name && s.signal_name !== s.signal_type) line += ` — ${s.signal_name}`;
      if (s.description) line += `\n   What to look for: ${s.description}`;
      if (s.look_for) line += `\n   Sources: ${s.look_for}`;
      if (s.recency) line += `\n   Recency: ${s.recency}`;
      return line;
    })
    .join('\n\n');

  const customSection = customInstructions
    ? `\nAdditional instructions:\n${customInstructions}\n`
    : '';

  return `You are a senior business intelligence researcher with access to public web data, news archives, press release databases, LinkedIn, Crunchbase, SEC filings, and patent databases.

Your task: Investigate the company at domain "${domain}" and determine whether any of the following signals are present based on publicly available evidence from the last 12 months.

Signals to detect:
${signalList}
${customSection}
For EACH signal listed above, respond with a JSON object using exactly this structure:
{
  "signal_type": "<exact signal_type value from the list>",
  "found": true | false,
  "confidence": "high" | "medium" | "low" | "none",
  "source_url": "<direct URL to evidence, or null if not found>",
  "date": "<YYYY-MM-DD of the event/article, or null>",
  "evidence": "<1-3 sentence description of what was found, or null>"
}

Rules:
- Return ONLY a valid JSON array containing one object per signal. No markdown, no preamble, no explanation.
- If you cannot find evidence for a signal, set found to false, confidence to "none", and source_url/date/evidence to null.
- Never fabricate sources or dates. Only cite real, verifiable URLs.
- Confidence "high" = direct primary source (SEC filing, official press release, company blog). "medium" = reputable secondary source (TechCrunch, Reuters, Bloomberg). "low" = indirect signal or single unverified mention.
- If multiple sources exist, use the most authoritative one.

Return the JSON array now.`;
}

/**
 * Parse Claude's response text into a structured array.
 * Handles cases where the model wraps JSON in markdown code fences.
 *
 * @param {string} text
 * @returns {object[]}
 */
function parseClaudeResponse(text) {
  let cleaned = text.trim();

  // Strip markdown code fences if present
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  const parsed = JSON.parse(cleaned);
  if (!Array.isArray(parsed)) {
    throw new Error('Expected JSON array from Claude response');
  }
  return parsed;
}

/**
 * Detect signals for a single domain.
 *
 * @param {string} domain
 * @param {{ signal_type: string, signal_name: string }[]} signals
 * @param {{ customInstructions?: string, requestId?: string }} [options]
 * @returns {Promise<object[]>}
 */
async function detectSignalsForDomain(domain, signals, options = {}) {
  const { customInstructions, requestId = 'n/a' } = options;
  const client = getClient();
  const prompt = buildPrompt(domain, signals, customInstructions);

  const logPrefix = `[claude-service][req:${requestId}][domain:${domain}]`;
  console.info(`${logPrefix} Sending detection request for ${signals.length} signal(s)`);

  // Retry up to 3 times on rate limit (429) with exponential backoff
  let response;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      response = await client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 8000,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        messages: [{ role: 'user', content: prompt }],
      });
      break;
    } catch (err) {
      const is429 = err.status === 429 || err.message?.includes('rate_limit');
      if (is429 && attempt < 3) {
        const waitMs = attempt * 30000; // 30s, then 60s
        console.warn(`${logPrefix} Rate limited (attempt ${attempt}/3). Waiting ${waitMs / 1000}s...`);
        await new Promise((r) => setTimeout(r, waitMs));
      } else {
        throw err;
      }
    }
  }

  // Extract final text block — Claude may produce multiple content blocks
  // when using web_search (tool_use blocks interspersed with text blocks).
  const rawText = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('') ?? '';
  console.info(`${logPrefix} Received response (${rawText.length} chars), stop_reason=${response.stop_reason}, blocks=${response.content.length}`);

  let results;
  try {
    results = parseClaudeResponse(rawText);
  } catch (err) {
    console.error(`${logPrefix} Failed to parse Claude response: ${err.message}`);
    console.error(`${logPrefix} Raw response snippet: ${rawText.slice(0, 300)}`);
    // Return safe fallback objects for each signal
    results = signals.map((s) => ({
      signal_type: s.signal_type,
      found: false,
      confidence: 'none',
      source_url: null,
      date: null,
      evidence: null,
      _parse_error: err.message,
    }));
  }

  // Attach domain to each result for downstream use
  return results.map((r) => ({ ...r, domain }));
}

/**
 * Detect signals across multiple domains.
 * Each domain is processed concurrently (up to concurrency limit).
 *
 * @param {string[]} domains
 * @param {{ signal_type: string, signal_name: string }[]} signals
 * @param {{ customInstructions?: string, requestId?: string, concurrency?: number }} [options]
 * @returns {Promise<{ domain: string, results: object[], error?: string }[]>}
 */
async function detectSignals(domains, signals, options = {}) {
  const { customInstructions, requestId = 'n/a', concurrency = 3 } = options;
  const logPrefix = `[claude-service][req:${requestId}]`;
  console.info(`${logPrefix} Starting batch detection: ${domains.length} domain(s), ${signals.length} signal(s), concurrency=${concurrency}`);

  const domainResults = [];

  // Process in chunks to respect concurrency limit and avoid rate limiting
  for (let i = 0; i < domains.length; i += concurrency) {
    const chunk = domains.slice(i, i + concurrency);
    console.info(`${logPrefix} Processing chunk ${Math.floor(i / concurrency) + 1}: domains [${chunk.join(', ')}]`);

    const chunkResults = await Promise.allSettled(
      chunk.map((domain) =>
        detectSignalsForDomain(domain, signals, { customInstructions, requestId }),
      ),
    );

    chunkResults.forEach((outcome, idx) => {
      const domain = chunk[idx];
      if (outcome.status === 'fulfilled') {
        domainResults.push({ domain, results: outcome.value });
      } else {
        const errMsg = outcome.reason?.message ?? String(outcome.reason);
        console.error(`${logPrefix}[domain:${domain}] Detection failed: ${errMsg}`);
        domainResults.push({
          domain,
          results: signals.map((s) => ({
            signal_type: s.signal_type,
            found: false,
            confidence: 'none',
            source_url: null,
            date: null,
            evidence: null,
            domain,
          })),
          error: errMsg,
        });
      }
    });

    // Brief pause between chunks to be respectful of API rate limits
    if (i + concurrency < domains.length) {
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  console.info(`${logPrefix} Batch detection complete: ${domainResults.length} domain(s) processed`);
  return domainResults;
}

module.exports = { detectSignals, detectSignalsForDomain, buildPrompt };
