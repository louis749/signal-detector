# Signal Detector

A production-ready Node.js service that receives company domains from Clay, detects business signals via the Claude API, and POSTs results back to Clay.

## Architecture

```
Clay → POST /api/webhooks/clay → [async] → Claude API → POST results → Clay
            ↑
     OR direct sync call
            ↓
       POST /api/detect → Claude API → response body
```

## Setup

```bash
cd signal-detector
cp .env.example .env
# Edit .env with your API keys
npm install
npm start
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `CLAUDE_API_KEY` | Yes | Anthropic API key |
| `CLAY_WEBHOOK_URL` | No* | Clay webhook URL to send results back to |
| `PORT` | No | Server port (default: `3000`) |
| `LOG_LEVEL` | No | `debug \| info \| warn \| error` (default: `info`) |

*Required if using the Clay webhook receiver endpoint.

---

## Endpoints

### `GET /health`
Liveness probe. Returns service status and whether API keys are configured.

```json
{
  "status": "ok",
  "service": "signal-detector",
  "timestamp": "2025-01-01T00:00:00.000Z",
  "env": {
    "claude_api_configured": true,
    "clay_webhook_configured": true
  }
}
```

---

### `POST /api/detect` — Synchronous detection

Runs detection and waits for results. Best for small batches (1–10 domains).

**Request:**
```json
{
  "domains": ["openai.com", "anthropic.com"],
  "signals": ["new_funding", "new_hire", "acquisition", "executive_change"],
  "custom_instructions": "Only consider events from 2024 onwards."
}
```

`signals` accepts both string shorthand and full signal objects:
```json
"signals": [
  "new_funding",
  { "signal_type": "new_hire", "signal_name": "Key Executive Hire" }
]
```

**Response:**
```json
{
  "ok": true,
  "request_id": "a1b2c3d4-...",
  "results": [
    {
      "domain": "openai.com",
      "signals": [
        {
          "signal_type": "new_funding",
          "found": true,
          "confidence": "high",
          "source_url": "https://techcrunch.com/...",
          "date": "2024-10-01",
          "evidence": "OpenAI raised $6.6B Series E led by Thrive Capital.",
          "domain": "openai.com"
        }
      ]
    }
  ],
  "meta": {
    "domains_processed": 2,
    "signals_requested": 4,
    "duration_ms": 8200
  }
}
```

**curl example:**
```bash
curl -X POST http://localhost:3000/api/detect \
  -H "Content-Type: application/json" \
  -d '{
    "domains": ["openai.com", "anthropic.com"],
    "signals": ["new_funding", "new_hire", "acquisition", "patent_filing"]
  }'
```

---

### `POST /api/webhooks/clay` — Async Clay integration

Accepts a Clay webhook payload, immediately returns `200`, then asynchronously runs detection and POSTs results back to your Clay webhook URL.

**Request:**
```json
{
  "companies": [
    { "domain": "acme.com", "company_name": "Acme Inc", "company_id": "clay-row-001" }
  ],
  "signals": [
    { "signal_type": "new_funding", "signal_name": "Funding Round" },
    { "signal_type": "executive_change", "signal_name": "Leadership Change" }
  ],
  "clay_webhook_url": "https://api.clay.com/v3/sources/webhook/..."
}
```

`clay_webhook_url` is optional — falls back to `CLAY_WEBHOOK_URL` env var.

**Immediate response (HTTP 200):**
```json
{
  "ok": true,
  "request_id": "a1b2c3d4-...",
  "message": "Detection started for 1 domain(s) and 2 signal(s). Results will be POSTed to your webhook URL when ready."
}
```

**Async payload sent back to Clay:**
```json
{
  "request_id": "a1b2c3d4-...",
  "company_id": "clay-row-001",
  "company_name": "Acme Inc",
  "domain": "acme.com",
  "signals_detected": [
    {
      "signal_type": "new_funding",
      "found": false,
      "confidence": "none",
      "source_url": null,
      "date": null,
      "evidence": null,
      "domain": "acme.com"
    }
  ],
  "detection_status": "complete",
  "timestamp": "2025-01-01T00:01:00.000Z",
  "service": "signal-detector"
}
```

---

## Supported Signal Types (built-in)

| Signal Type | Description |
|---|---|
| `new_funding` | Recent funding round (Seed, Series A–E, etc.) |
| `new_hire` | Notable new employee or executive hire |
| `executive_change` | C-suite or VP-level departure / replacement |
| `acquisition` | Company acquired another company |
| `merger` | Company merged with another |
| `product_launch` | New product or major feature released |
| `patent_filing` | Recent patent application or grant |
| `partnership` | Strategic partnership or integration announced |
| `layoffs` | Workforce reduction announced |
| `ipo` | IPO filing or completion |
| `expansion` | New market, geography, or vertical entered |
| `award` | Industry award or recognition |
| `press_release` | Any notable press release |
| `leadership_change` | Broad leadership structure changes |
| `office_opening` | New office or facility opened |
| `office_closing` | Office or facility closed |

You can also pass any custom string as a signal type — Claude will do its best to detect it.

---

## Deployment (Railway)

1. Push repo to GitHub.
2. Create a new Railway project → Deploy from GitHub repo.
3. Add environment variables in Railway dashboard:
   - `CLAUDE_API_KEY`
   - `CLAY_WEBHOOK_URL`
4. Railway auto-detects `npm start` from `package.json`.
5. Set your public Railway URL as the Clay webhook receiver: `https://your-app.up.railway.app/api/webhooks/clay`.

---

## Error Responses

All error responses follow this shape:

```json
{
  "ok": false,
  "request_id": "...",
  "error": "Human-readable message",
  "errors": ["Validation detail 1", "Validation detail 2"]
}
```

| Status | Meaning |
|---|---|
| `400` | Invalid request payload |
| `401` | Claude API key missing or invalid |
| `500` | Internal server error |

---

## Reliability

- **Concurrency:** Processes up to 3 domains simultaneously by default, with a 500ms pause between chunks to respect API rate limits.
- **Retry logic:** Clay webhook delivery retries up to 4 times with exponential backoff (500ms → 1s → 2s → 4s + jitter).
- **Parse resilience:** If Claude returns malformed JSON, the service falls back to safe "not found" results rather than crashing.
- **Request IDs:** Every request gets a UUID for end-to-end log tracing.
