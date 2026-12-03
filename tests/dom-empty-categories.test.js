// DOM-level regression test: with ZERO existing categories, the expense modal
// must let the user create a new category (the "+ New category…" option is the
// default selection, so no `change` event fires to reveal the name input).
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

test('with zero categories, the expense modal reveals the new-category name field', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);

  assert.strictEqual((await window.SEDB.listCategories()).length, 0);

  doc.getElementById('add-entry-btn').click();
  await tick(50);

  const fCat = doc.getElementById('f-category');
  const fNew = doc.getElementById('f-new-category');

  // The only option is __new__, and it is the default selection.
  assert.strictEqual(fCat.value, '__new__');

  // BUG: the name field must be visible in this state — no `change` event
  // will ever fire because the select is already at __new__.
  assert.strictEqual(fNew.hidden, false,
    'new-category name input is hidden while select is already at "+ New category…"');
  assert.strictEqual(fNew.required, true);
});

test('with zero categories, saving an entry creates the category and the entry', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);

  doc.getElementById('add-entry-btn').click();
  await tick(50);

  doc.getElementById('f-new-category').value = 'Groceries';
  doc.getElementById('f-amount').value = '12.50';
  doc.getElementById('f-description').value = 'lunch';
  doc.getElementById('f-date').value = '2026-11-28';

  doc.getElementById('entry-form').dispatchEvent(
    new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(300);

  const cats = await window.SEDB.listCategories();
  assert.deepStrictEqual(cats.map(c => c.name), ['Groceries']);
  const entries = await window.SEDB.listEntries();
  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].categoryId, cats[0].id);
});
