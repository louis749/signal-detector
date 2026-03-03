'use strict';

const VALID_SIGNAL_TYPES = new Set([
  'new_funding',
  'new_hire',
  'executive_change',
  'acquisition',
  'merger',
  'product_launch',
  'patent_filing',
  'partnership',
  'layoffs',
  'ipo',
  'expansion',
  'award',
  'press_release',
  'leadership_change',
  'office_opening',
  'office_closing',
]);

/**
 * Validate a domain string (basic sanity check, not full RFC compliance).
 */
function isValidDomain(domain) {
  if (typeof domain !== 'string') return false;
  const trimmed = domain.trim();
  // Reject empty, overly long, or obviously malformed values
  if (!trimmed || trimmed.length > 253) return false;
  // Must not contain spaces or path characters — domains only
  if (/[\s/\\?#]/.test(trimmed)) return false;
  return /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/.test(trimmed);
}

/**
 * Validate a signal object.
 * A signal must have at least a signal_type string.
 * signal_name is optional and used only for display.
 */
function isValidSignal(signal) {
  if (!signal || typeof signal !== 'object') return false;
  if (typeof signal.signal_type !== 'string' || !signal.signal_type.trim()) return false;
  return true;
}

/**
 * Validate the payload arriving on POST /api/webhooks/clay.
 * Returns { valid: boolean, errors: string[] }
 */
function validateClayWebhookPayload(body) {
  const errors = [];

  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Request body must be a JSON object'] };
  }

  // companies[]
  if (!Array.isArray(body.companies) || body.companies.length === 0) {
    errors.push('companies must be a non-empty array');
  } else {
    body.companies.forEach((company, i) => {
      if (!company || typeof company !== 'object') {
        errors.push(`companies[${i}]: must be an object`);
        return;
      }
      if (typeof company.domain !== 'string' || !isValidDomain(company.domain)) {
        errors.push(`companies[${i}].domain: invalid or missing domain`);
      }
      if (typeof company.company_name !== 'string' || !company.company_name.trim()) {
        errors.push(`companies[${i}].company_name: missing or empty`);
      }
    });
  }

  // signals[]
  if (!Array.isArray(body.signals) || body.signals.length === 0) {
    errors.push('signals must be a non-empty array');
  } else {
    body.signals.forEach((signal, i) => {
      if (!isValidSignal(signal)) {
        errors.push(`signals[${i}]: must have a non-empty signal_type string`);
      }
    });
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate the payload arriving on POST /api/detect.
 * Returns { valid: boolean, errors: string[] }
 */
function validateDetectPayload(body) {
  const errors = [];

  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Request body must be a JSON object'] };
  }

  // domains[]
  if (!Array.isArray(body.domains) || body.domains.length === 0) {
    errors.push('domains must be a non-empty array');
  } else {
    if (body.domains.length > 50) {
      errors.push('domains array must not exceed 50 entries per request');
    }
    body.domains.forEach((d, i) => {
      if (!isValidDomain(d)) {
        errors.push(`domains[${i}]: "${d}" is not a valid domain`);
      }
    });
  }

  // signals[]
  if (!Array.isArray(body.signals) || body.signals.length === 0) {
    errors.push('signals must be a non-empty array');
  } else {
    if (body.signals.length > 20) {
      errors.push('signals array must not exceed 20 entries per request');
    }
    body.signals.forEach((s, i) => {
      if (typeof s === 'string') {
        if (!s.trim()) errors.push(`signals[${i}]: empty string`);
      } else if (typeof s === 'object' && s !== null) {
        if (!isValidSignal(s)) {
          errors.push(`signals[${i}]: must have a non-empty signal_type string`);
        }
      } else {
        errors.push(`signals[${i}]: must be a string or signal object`);
      }
    });
  }

  // optional custom_instructions
  if (body.custom_instructions !== undefined && typeof body.custom_instructions !== 'string') {
    errors.push('custom_instructions must be a string');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Normalise a signals array so every element is { signal_type, signal_name }.
 * Accepts both plain strings and signal objects.
 */
function normaliseSignals(signals) {
  return signals.map((s) => {
    if (typeof s === 'string') {
      return { signal_type: s.trim(), signal_name: s.trim() };
    }
    return {
      signal_type: s.signal_type.trim(),
      signal_name: (s.signal_name || s.signal_type).trim(),
    };
  });
}

module.exports = {
  isValidDomain,
  isValidSignal,
  validateClayWebhookPayload,
  validateDetectPayload,
  normaliseSignals,
  VALID_SIGNAL_TYPES,
};
