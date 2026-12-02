const assert = require('node:assert');
const test = require('node:test');
const { CATEGORY_COLORS, colorForIndex } = require('../colors.js');

test('category palette has the six spec colors in order', () => {
  assert.deepStrictEqual(CATEGORY_COLORS, ['#17603F', '#4A6FA5', '#B08A3E', '#7D5A7A', '#3E8A82', '#A55B3E']);
});

test('colorForIndex cycles past six categories', () => {
  assert.strictEqual(colorForIndex(0), '#17603F');
  assert.strictEqual(colorForIndex(5), '#A55B3E');
  assert.strictEqual(colorForIndex(6), '#17603F');
  assert.strictEqual(colorForIndex(7), '#4A6FA5');
});
