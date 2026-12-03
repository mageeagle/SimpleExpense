// DOM-level repro: simulate users adding categories through both UI paths.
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

async function addCategoryViaReports(window, name) {
  window.App.showTab('reports');
  const input = window.document.getElementById('new-category-name');
  input.value = name;
  const form = window.document.getElementById('category-form');
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(200);
}

test('adding a first category from the Reports form works', async () => {
  const window = loadApp();
  await tick(100);
  await addCategoryViaReports(window, 'Groceries');
  const cats = await window.SEDB.listCategories();
  assert.ok(cats.some(c => c.name === 'Groceries'), JSON.stringify(cats.map(c => c.name)));
});

test('adding a SECOND category from the Reports form works', async () => {
  const window = loadApp();
  await tick(100);
  await addCategoryViaReports(window, 'Groceries');
  await addCategoryViaReports(window, 'Transport');
  const cats = await window.SEDB.listCategories();
  assert.deepStrictEqual(cats.map(c => c.name).sort(), ['Groceries', 'Transport'],
    JSON.stringify(cats.map(c => c.name)));
});

test('adding a new category via the entry modal (+ New category…) works', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);

  // seed one existing category so the select is non-empty
  await window.SEDB.addCategory({ name: 'Food' });
  await window.App.refresh();

  // open the "add expense" modal
  doc.getElementById('add-entry-btn').click();
  await tick(50);

  const fCat = doc.getElementById('f-category');
  const fNew = doc.getElementById('f-new-category');
  console.log('select options:', [...fCat.options].map(o => o.value).join(','));
  console.log('new-cat field hidden before change:', fNew.hidden);

  // user picks "+ New category…"
  fCat.value = '__new__';
  fCat.dispatchEvent(new window.Event('change', { bubbles: true }));
  console.log('new-cat field hidden after change:', fNew.hidden, 'required:', fNew.required);

  fNew.value = 'Rent';
  doc.getElementById('f-amount').value = '12.50';
  doc.getElementById('f-description').value = 'monthly rent';
  doc.getElementById('f-date').value = '2026-11-28';

  doc.getElementById('entry-form').dispatchEvent(
    new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(300);

  const cats = await window.SEDB.listCategories();
  assert.ok(cats.some(c => c.name === 'Rent'), 'category not created: ' + JSON.stringify(cats.map(c => c.name)));
  const entries = await window.SEDB.listEntries();
  assert.strictEqual(entries.length, 1, 'entry not saved');
  assert.strictEqual(entries[0].description, 'monthly rent');
});
