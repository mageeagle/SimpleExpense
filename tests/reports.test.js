const test = require('node:test');
const assert = require('node:assert');
const { buildXlsxSheets, fitPhotoToWidth, reportFileName } = require('../reports.js');

const cats = [
  { id: 'c1', name: 'Food' },
  { id: 'c2', name: 'Travel' },
];
const entries = [
  { id: 'e1', amountCents: 1500, description: 'Lunch', categoryId: 'c1', date: '2026-10-05', createdAt: '2026-10-05T10:00:00Z', photoId: null },
  { id: 'e2', amountCents: 23000, description: 'Flight', categoryId: 'c2', date: '2026-10-12', createdAt: '2026-10-12T10:00:00Z', photoId: null },
  { id: 'e3', amountCents: 700, description: 'Groceries', categoryId: 'c1', date: '2026-11-01', createdAt: '2026-11-01T10:00:00Z', photoId: null },
  { id: 'e4', amountCents: 300, description: 'Coffee', categoryId: 'c1', date: '2026-11-03', createdAt: '2026-11-03T10:00:00Z', photoId: null },
];

test('buildXlsxSheets: Entries sheet is date-ascending with numeric amounts', () => {
  const [entriesSheet] = buildXlsxSheets(entries, cats);
  assert.strictEqual(entriesSheet.name, 'Entries');
  assert.deepStrictEqual(entriesSheet.rows[0], ['Date', 'Description', 'Category', 'Amount']);
  assert.deepStrictEqual(entriesSheet.rows.slice(1), [
    ['2026-10-05', 'Lunch', 'Food', 15],
    ['2026-10-12', 'Flight', 'Travel', 230],
    ['2026-11-01', 'Groceries', 'Food', 7],
    ['2026-11-03', 'Coffee', 'Food', 3],
  ]);
});

test('buildXlsxSheets: By Category totals descending with fraction percents', () => {
  const [, byCat] = buildXlsxSheets(entries, cats);
  assert.strictEqual(byCat.name, 'By Category');
  assert.deepStrictEqual(byCat.rows[0], ['Category', 'Total', '% of total']);
  assert.deepStrictEqual(byCat.rows[1], ['Travel', 230, 23000 / 25500]);
  assert.deepStrictEqual(byCat.rows[2], ['Food', 25, 2500 / 25500]);
});

test('buildXlsxSheets: By Month pivots present categories with null gaps', () => {
  const [, , byMonth] = buildXlsxSheets(entries, cats);
  assert.strictEqual(byMonth.name, 'By Month');
  assert.deepStrictEqual(byMonth.rows[0], ['Month', 'Total', 'Food', 'Travel']);
  assert.deepStrictEqual(byMonth.rows[1], ['2026-10', 245, 15, 230]);
  assert.deepStrictEqual(byMonth.rows[2], ['2026-11', 10, 10, null]);
});

test('buildXlsxSheets: empty input yields header-only sheets, no NaN', () => {
  const sheets = buildXlsxSheets([], []);
  assert.deepStrictEqual(sheets.map(s => s.name), ['Entries', 'By Category', 'By Month']);
  for (const s of sheets) {
    assert.strictEqual(s.rows.length, 1);
    for (const cell of s.rows[0]) assert.ok(typeof cell === 'string');
  }
});

test('fitPhotoToWidth: fits width, caps height, centers, never upscales', () => {
  assert.deepStrictEqual(fitPhotoToWidth(800, 600, 180, 160), { w: 180, h: 135, x: 0 });
  assert.deepStrictEqual(fitPhotoToWidth(400, 1600, 180, 160), { w: 40, h: 160, x: 70 });
  assert.deepStrictEqual(fitPhotoToWidth(100, 100, 180, 160), { w: 100, h: 100, x: 40 });
});

test('reportFileName: all-time and ranged names', () => {
  assert.strictEqual(reportFileName('pdf', null, null), 'simpleexpense-report-all.pdf');
  assert.strictEqual(reportFileName('xlsx', '2026-10-01', '2026-10-31'), 'simpleexpense-report-2026-10-01-to-2026-10-31.xlsx');
  assert.strictEqual(reportFileName('pdf', '2026-10-01', null), 'simpleexpense-report-2026-10-01-to-end.pdf');
});
