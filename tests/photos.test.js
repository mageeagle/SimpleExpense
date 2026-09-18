const test = require('node:test');
const assert = require('node:assert');
const { computeTargetSize } = require('../photos.js');

test('no upscale when smaller than max side', () => {
  assert.deepStrictEqual(computeTargetSize(800, 600), { width: 800, height: 600 });
});
test('scales down proportionally on the long side', () => {
  assert.deepStrictEqual(computeTargetSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepStrictEqual(computeTargetSize(3000, 4000), { width: 1200, height: 1600 });
});
test('custom maxSide honored', () => {
  assert.deepStrictEqual(computeTargetSize(2000, 1000, 1000), { width: 1000, height: 500 });
});
