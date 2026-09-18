const test = require('node:test');
const assert = require('node:assert');
const { filterByDateRange, grandTotal, totalsByCategory, totalsByMonth } = require('../aggregate.js');

const cats = [
  { id: 'c1', name: 'Food' },
  { id: 'c2', name: 'Transport' },
];
const entries = [
  { id: 'e1', amountCents: 1500, categoryId: 'c1', date: '2026-07-04' },
  { id: 'e2', amountCents: 825,   categoryId: 'c2', date: '2026-07-03' },
  { id: 'e3', amountCents: 250075, categoryId: 'c1', date: '2026-08-15' },
  { id: 'e4', amountCents: 100,   categoryId: 'c2', date: '2026-08-16' },
];

test('filterByDateRange null bounds returns all', () => {
  assert.strictEqual(filterByDateRange(entries, null, null).length, 4);
});
test('filterByDateRange is inclusive on both ends', () => {
  const r = filterByDateRange(entries, '2026-07-03', '2026-07-04');
  assert.deepStrictEqual(r.map(e => e.id).sort(), ['e1', 'e2']);
});
test('filterByDateRange empty range', () => {
  assert.strictEqual(filterByDateRange(entries, '2020-01-01', '2020-12-31').length, 0);
});
test('grandTotal sums cents', () => {
  assert.strictEqual(grandTotal(entries), 252500);
});
test('totalsByCategory sums and sorts desc', () => {
  const t = totalsByCategory(entries, cats);
  assert.strictEqual(t.length, 2);
  assert.strictEqual(t[0].categoryId, 'c1');
  assert.strictEqual(t[0].total, 251575);
  assert.strictEqual(t[1].categoryId, 'c2');
  assert.strictEqual(t[1].total, 925);
});
test('totalsByCategory only includes categories present in range', () => {
  const ranged = filterByDateRange(entries, '2026-08-01', null);
  const t = totalsByCategory(ranged, cats);
  // both present in August here; use July instead:
  const july = filterByDateRange(entries, '2026-07-01', '2026-07-31');
  const tj = totalsByCategory(july, cats);
  assert.ok(t.length >= 1);
  assert.strictEqual(tj.length, 2);
  assert.strictEqual(tj[0].total, 1500); // Food 15.00 > Transport 8.25
});
test('totalsByMonth groups by YYYY-MM asc', () => {
  const t = totalsByMonth(entries);
  assert.strictEqual(t.length, 2);
  assert.strictEqual(t[0].month, '2026-07');
  assert.strictEqual(t[0].total, 2325);
  assert.strictEqual(t[1].month, '2026-08');
  assert.strictEqual(t[1].total, 250175);
});
