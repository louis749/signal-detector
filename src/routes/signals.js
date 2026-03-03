'use strict';

const { Router } = require('express');
const { getTemplates, CATEGORIES } = require('../utils/signal-templates');

const router = Router();

/**
 * GET /api/signals
 *
 * Returns all available signal templates, optionally filtered by category.
 *
 * Query params:
 *   ?category=growth        filter by category
 *   ?format=slim            return only signal_type + signal_name (useful for dropdowns)
 *
 * Response:
 * {
 *   "ok": true,
 *   "categories": ["growth", "talent", ...],
 *   "count": 18,
 *   "signals": [{ "signal_type": "new_funding", "signal_name": "...", ... }]
 * }
 */
router.get('/', (req, res) => {
  const { category, format } = req.query;

  const templates = getTemplates(category);

  const signals = format === 'slim'
    ? templates.map(({ signal_type, signal_name, category: cat }) => ({ signal_type, signal_name, category: cat }))
    : templates;

  res.json({
    ok: true,
    categories: CATEGORIES,
    count: signals.length,
    signals,
  });
});

/**
 * GET /api/signals/:signal_type
 *
 * Returns the full template definition for a specific signal type.
 */
router.get('/:signal_type', (req, res) => {
  const { TEMPLATE_MAP } = require('../utils/signal-templates');
  const template = TEMPLATE_MAP.get(req.params.signal_type);

  if (!template) {
    return res.status(404).json({
      ok: false,
      error: `Signal type "${req.params.signal_type}" not found in templates. It can still be used — Claude will infer its meaning.`,
      available_types: [...TEMPLATE_MAP.keys()],
    });
  }

  res.json({ ok: true, signal: template });
});

module.exports = router;
