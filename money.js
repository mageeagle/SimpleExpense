// Pure money helpers. Browser global + Node module (UMD guard at bottom).

const formatters = new Map();

// Newer ICU renders unknown-but-well-formed codes (e.g. 'XXX') as '¤'
// instead of throwing, so check membership where the engine exposes it.
let supportedCurrencies = null;

function formatCents(cents, currency, locale) {
  const n = Math.round(Number(cents));
  if (!Number.isFinite(n)) throw new Error('Invalid cents value');
  if (typeof currency !== 'string') throw new RangeError('currency is required');
  const key = (locale || '') + '|' + currency;
  let f = formatters.get(key);
  if (!f) {
    if (typeof Intl.supportedValuesOf === 'function') {
      if (!supportedCurrencies) supportedCurrencies = new Set(Intl.supportedValuesOf('currency'));
      if (!supportedCurrencies.has(currency)) throw new RangeError('Unsupported currency code: ' + currency);
    }
    f = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(key, f);
  }
  return f.format(n / 100);
}

function parseAmountToCents(input) {
  const s = String(input).trim().replace(/,/g, '');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) {
    throw new Error('Invalid amount: ' + input);
  }
  const parts = s.split('.');
  const whole = parseInt(parts[0], 10);
  const frac = parts[1] ? parseInt(parts[1].padEnd(2, '0'), 10) : 0;
  return whole * 100 + frac;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatCents, parseAmountToCents };
}
