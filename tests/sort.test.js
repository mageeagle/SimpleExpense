const assert = require('node:assert');
const test = require('node:test');
const { MODES, sortEntries } = require('../sort.js');

const byId = m => id => m[id] || '?';

test('MODES lists the five modes in display order', () => {
  assert.deepStrictEqual(MODES, ['date-desc', 'date-asc', 'amount-desc', 'amount-asc', 'category-asc']);
});

test('date-desc sorts ISO dates newest first', () => {
  const rows = [
    { date: '2026-12-01', amountCents: 100, categoryId: 'c' },
    { date: '2026-12-03', amountCents: 200, categoryId: 'c' },
    { date: '2026-12-02', amountCents: 300, categoryId: 'c' },
  ];
  assert.deepStrictEqual(sortEntries(rows, 'date-desc', byId({})).map(e => e.date), ['2026-12-03', '2026-12-02', '2026-12-01']);
});

test('date-asc sorts oldest first', () => {
  const rows = [
    { date: '2026-12-03', amountCents: 200, categoryId: 'c' },
    { date: '2026-12-01', amountCents: 100, categoryId: 'c' },
    { date: '2026-12-02', amountCents: 300, categoryId: 'c' },
  ];
  assert.deepStrictEqual(sortEntries(rows, 'date-asc', byId({})).map(e => e.date), ['2026-12-01', '2026-12-02', '2026-12-03']);
});

test('amount-desc and amount-asc sort by cents', () => {
  const rows = [
    { date: '2026-12-01', amountCents: 50, categoryId: 'c' },
    { date: '2026-12-01', amountCents: 900, categoryId: 'c' },
    { date: '2026-12-01', amountCents: 100, categoryId: 'c' },
  ];
  assert.deepStrictEqual(sortEntries(rows, 'amount-desc', byId({})).map(e => e.amountCents), [900, 100, 50]);
  assert.deepStrictEqual(sortEntries(rows, 'amount-asc', byId({})).map(e => e.amountCents), [50, 100, 900]);
});

test('equal keys keep input order (stable)', () => {
  const rows = [
    { date: '2026-12-01', amountCents: 100, categoryId: 'a' },
    { date: '2026-12-01', amountCents: 100, categoryId: 'b' },
    { date: '2026-12-01', amountCents: 100, categoryId: 'c' },
  ];
  assert.deepStrictEqual(sortEntries(rows, 'date-desc', byId({})).map(e => e.categoryId), ['a', 'b', 'c']);
});

test('amount-desc breaks equal amounts by newest date first', () => {
  const rows = [
    { date: '2026-12-01', amountCents: 100, categoryId: 'a' },
    { date: '2026-12-03', amountCents: 100, categoryId: 'b' },
  ];
  assert.deepStrictEqual(sortEntries(rows, 'amount-desc', byId({})).map(e => e.date), ['2026-12-03', '2026-12-01']);
});

test('category-asc groups by name A-Z, newest first within each group', () => {
  const names = { c1: 'Bread', c2: 'Rent', c3: 'Bakery' };
  const rows = [
    { date: '2026-12-01', amountCents: 10, categoryId: 'c2' },
    { date: '2026-12-03', amountCents: 20, categoryId: 'c1' },
    { date: '2026-12-02', amountCents: 30, categoryId: 'c3' },
    { date: '2026-12-04', amountCents: 40, categoryId: 'c1' },
  ];
  assert.deepStrictEqual(sortEntries(rows, 'category-asc', byId(names)).map(e => e.categoryId), ['c3', 'c1', 'c1', 'c2']);
});

test('unknown mode returns a copy in original order', () => {
  const rows = [
    { date: '2026-12-01', amountCents: 1, categoryId: 'c' },
    { date: '2026-11-01', amountCents: 2, categoryId: 'c' },
  ];
  const out = sortEntries(rows, 'nope', byId({}));
  assert.notStrictEqual(out, rows);
  assert.deepStrictEqual(out.map(e => e.date), rows.map(e => e.date));
});

test('empty input gives empty output and the input is never mutated', () => {
  assert.deepStrictEqual(sortEntries([], 'date-desc', byId({})), []);
  const rows = [{ date: '2026-12-01', amountCents: 1, categoryId: 'c' }];
  sortEntries(rows, 'date-desc', byId({}));
  assert.strictEqual(rows.length, 1);
});
