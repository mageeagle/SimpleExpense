const test = require('node:test');
const assert = require('node:assert');
const { formatCents, parseAmountToCents } = require('../money.js');

test('formatCents USD with locale en', () => {
  assert.strictEqual(formatCents(150050, 'USD', 'en'), '$1,500.50');
});
test('formatCents zero', () => {
  assert.strictEqual(formatCents(0, 'USD', 'en'), '$0.00');
});
test('formatCents EUR symbol placement', () => {
  assert.strictEqual(formatCents(5, 'EUR', 'en'), '€0.05');
});
test('formatCents JPY rounds to whole units', () => {
  assert.strictEqual(formatCents(150099, 'JPY', 'en'), '¥1,501');
});
test('formatCents negative', () => {
  assert.strictEqual(formatCents(-150050, 'USD', 'en'), '-$1,500.50');
});
test('formatCents throws on invalid cents', () => {
  assert.throws(() => formatCents('x', 'USD'), /Invalid cents value/);
});
test('formatCents requires a currency', () => {
  assert.throws(() => formatCents(150050), RangeError);
});
test('formatCents rejects unsupported currency codes', () => {
  assert.throws(() => formatCents(100, 'XXX'), RangeError);
});
test('parseAmountToCents integer string', () => {
  assert.strictEqual(parseAmountToCents('15'), 1500);
});
test('parseAmountToCents one decimal padded', () => {
  assert.strictEqual(parseAmountToCents('1500.5'), 150050);
});
test('parseAmountToCents two decimals', () => {
  assert.strictEqual(parseAmountToCents('0.99'), 99);
});
test('parseAmountToCents with comma thousands separator', () => {
  assert.strictEqual(parseAmountToCents('1,500.50'), 150050);
});
test('parseAmountToCents rejects empty/garbage/negatives/>2dp', () => {
  for (const bad of ['', '   ', 'abc', '-5', '5.999', '1.2.3']) {
    assert.throws(() => parseAmountToCents(bad), Error);
  }
});
