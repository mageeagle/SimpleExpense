// DOM-level tests for the delete controls: per-row × and Delete all.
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
  window.confirm = () => true; // accept every confirmation dialog
  for (const f of ['money.js', 'aggregate.js', 'db.js', 'photos.js', 'colors.js', 'sort.js', 'app.js']) {
    window.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  }
  return window;
}

const tick = ms => new Promise(r => setTimeout(r, ms));

async function seedEntry(window, description) {
  let cats = await window.SEDB.listCategories();
  if (!cats.length) cats = [await window.SEDB.addCategory({ name: 'Food' })];
  await window.SEDB.addEntry({
    id: 'e-' + Math.random().toString(36).slice(2),
    amountCents: 1000,
    description,
    categoryId: cats[0].id,
    date: '2026-11-29',
    createdAt: new Date().toISOString(),
    photoId: null,
  });
  await window.App.refresh();
}

test('per-row × deletes the entry without opening the detail modal', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  await seedEntry(window, 'lunch');
  await seedEntry(window, 'dinner');

  window.App.showTab('entries');
  await tick(50);

  const rows = [...doc.querySelectorAll('#entry-list .entry-row')];
  assert.strictEqual(rows.length, 2);
  const btns = rows.map(r => r.querySelector('.row-delete'));
  assert.ok(btns.every(b => b), 'every row has a × button');

  btns[0].click();
  await tick(300);

  assert.strictEqual((await window.SEDB.listEntries()).length, 1);
  assert.strictEqual(doc.getElementById('detail-modal').hidden, true,
    '× must not open the detail modal');
});

test('Delete all wipes every entry but keeps categories', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  await seedEntry(window, 'lunch');
  await seedEntry(window, 'dinner');

  window.App.showTab('entries');
  await tick(50);

  doc.getElementById('delete-all-btn').click();
  await tick(300);

  assert.strictEqual((await window.SEDB.listEntries()).length, 0);
  assert.strictEqual((await window.SEDB.listCategories()).length, 1);
});
