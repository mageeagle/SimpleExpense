const test = require('node:test');
const assert = require('node:assert');
const { formatCents, parseAmountToCents } = require('../money.js');

test('formatCents basic', () => {
  assert.strictEqual(formatCents(150050), '1,500.50');
});
test('formatCents zero', () => {
  assert.strictEqual(formatCents(0), '0.00');
});
test('formatCents small amount keeps two decimals', () => {
  assert.strictEqual(formatCents(5), '0.05');
  assert.strictEqual(formatCents(50), '0.50');
});
test('formatCents groups thousands', () => {
  assert.strictEqual(formatCents(1000000), '10,000.00');
  assert.strictEqual(formatCents(123456789), '1,234,567.89');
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
