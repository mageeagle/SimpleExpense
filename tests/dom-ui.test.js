// DOM-level tests for per-category colors (dots and bars).
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const { IDBFactory } = require('fake-indexeddb');

function loadApp() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only' });
  const { window } = dom;
  window.indexedDB = new IDBFactory(); // fresh DB per app load
  for (const f of ['money.js', 'aggregate.js', 'db.js', 'photos.js', 'colors.js', 'sort.js', 'app.js']) {
    window.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  }
  return window;
}

const tick = ms => new Promise(r => setTimeout(r, ms));
const PALETTE = ['#17603F', '#4A6FA5', '#B08A3E', '#7D5A7A', '#3E8A82', '#A55B3E'];
// cssstyle normalizes longhand color values to rgb(), so compare in that form.
const rgb = hex => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

test('category dots and bars carry deterministic colors, cycling past six', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  for (const name of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) await window.SEDB.addCategory({ name });
  const cats = await window.SEDB.listCategories();
  await window.SEDB.addEntry({ id: 'e1', amountCents: 1000, description: 'x', categoryId: cats[0].id, date: '2026-12-01', createdAt: new Date().toISOString(), photoId: null });
  await window.App.refresh();

  // Home: the one category with spending shows its color on the bar.
  const bar = doc.querySelector('#home-categories .cat-bar');
  assert.ok(bar, 'home category bar missing');
  assert.strictEqual(bar.style.backgroundColor, rgb(PALETTE[0]));

  // Entries: the row dot matches the entry's category.
  window.App.showTab('entries');
  const dot = doc.querySelector('#entry-list .cat-dot');
  assert.ok(dot, 'entry row dot missing');
  assert.strictEqual(dot.style.backgroundColor, rgb(PALETTE[0]));

  // Reports: seven dots, seventh cycles back to the first palette color.
  window.App.showTab('reports');
  const dots = [...doc.querySelectorAll('#category-list .cat-dot')];
  assert.strictEqual(dots.length, 7, 'expected seven category dots');
  assert.deepStrictEqual(dots.map(d => d.style.backgroundColor), [...PALETTE, PALETTE[0]].map(rgb));
});
