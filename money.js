// Pure money helpers. Browser global + Node module (UMD guard at bottom).

function formatCents(cents) {
  const n = Math.round(Number(cents));
  if (!Number.isFinite(n)) throw new Error('Invalid cents value');
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + grouped + '.' + frac;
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
