// DOM-level tests for the header currency selector.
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
  for (const f of ['money.js', 'aggregate.js', 'db.js', 'photos.js', 'app.js']) {
    window.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  }
  return window;
}

const tick = ms => new Promise(r => setTimeout(r, ms));

// The app formats with the host's default locale (formatCents is called
// without a locale), so derive the expected strings from that same default
// instead of pinning a locale. On an en-US host this yields '$1,500.50'.
const formatHost = (window, currency) =>
  new window.Intl.NumberFormat(undefined, { style: 'currency', currency }).format(1500.5);

test('currency select shows USD by default and renders amounts with symbol', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  const sel = doc.getElementById('currency-select');
  assert.ok(sel, 'select missing from header');
  assert.strictEqual(sel.value, 'USD');
  doc.querySelector('[data-period="all"]').click();
  const cat = await window.SEDB.addCategory({ name: 'Food' });
  await window.SEDB.addEntry({ id: 'e1', amountCents: 150050, description: 'lunch', categoryId: cat.id, date: '2026-12-01', createdAt: new Date().toISOString(), photoId: null });
  await window.App.refresh();
  assert.strictEqual(doc.getElementById('home-total').textContent, formatHost(window, 'USD'));
});

test('changing the currency persists and re-renders all amounts', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  doc.querySelector('[data-period="all"]').click();
  const cat = await window.SEDB.addCategory({ name: 'Food' });
  await window.SEDB.addEntry({ id: 'e1', amountCents: 150050, description: 'lunch', categoryId: cat.id, date: '2026-12-01', createdAt: new Date().toISOString(), photoId: null });
  await window.App.refresh();
  const sel = doc.getElementById('currency-select');
  sel.value = 'EUR';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  await tick(200);
  assert.strictEqual(await window.SEDB.getCurrency(), 'EUR');
  assert.strictEqual(doc.getElementById('home-total').textContent, formatHost(window, 'EUR'));
});
