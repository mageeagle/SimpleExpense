// DOM-level tests for shared modal behavior: Escape, backdrop tap,
// scroll-lock class, and focus restoration.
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

function escapeKey(window) {
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

// The add button lives in the entries tab; switch to it first, as a real
// user would (jsdom won't focus elements inside a hidden subtree).
async function openEntriesTab(window) {
  await tick(100);
  window.App.showTab('entries');
}

test('opening the entry form locks scroll and focuses the first field', async () => {
  const window = loadApp();
  const doc = window.document;
  await openEntriesTab(window);
  doc.getElementById('add-entry-btn').click();
  assert.strictEqual(doc.getElementById('entry-modal').hidden, false);
  assert.ok(doc.body.classList.contains('modal-open'), 'body should be scroll-locked');
  assert.strictEqual(doc.activeElement.id, 'f-amount');
});

test('Escape closes the entry modal and restores focus to the trigger', async () => {
  const window = loadApp();
  const doc = window.document;
  await openEntriesTab(window);
  doc.getElementById('add-entry-btn').click();
  escapeKey(window);
  assert.strictEqual(doc.getElementById('entry-modal').hidden, true);
  assert.ok(!doc.body.classList.contains('modal-open'));
  assert.strictEqual(doc.activeElement.id, 'add-entry-btn');
});

test('clicking the backdrop closes the modal', async () => {
  const window = loadApp();
  const doc = window.document;
  await openEntriesTab(window);
  doc.getElementById('add-entry-btn').click();
  doc.getElementById('entry-modal').click();
  assert.strictEqual(doc.getElementById('entry-modal').hidden, true);
});

test('clicking inside the card does not close the modal', async () => {
  const window = loadApp();
  const doc = window.document;
  await openEntriesTab(window);
  doc.getElementById('add-entry-btn').click();
  doc.getElementById('entry-form').click();
  assert.strictEqual(doc.getElementById('entry-modal').hidden, false);
});

test('rapid open/close leaves no stuck scroll lock and keeps focus on the trigger', async () => {
  const window = loadApp();
  const doc = window.document;
  await openEntriesTab(window);
  for (let i = 0; i < 3; i++) {
    doc.getElementById('add-entry-btn').click();
    assert.ok(doc.body.classList.contains('modal-open'), `open #${i + 1}: locked`);
    escapeKey(window);
    assert.ok(!doc.body.classList.contains('modal-open'), `close #${i + 1}: unlocked`);
  }
  assert.strictEqual(doc.activeElement.id, 'add-entry-btn');
});

test('edit flow: detail → entry form prefilled, then Escape closes it', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  const cat = await window.SEDB.addCategory({ name: 'Food' });
  await window.SEDB.addEntry({ id: 'e1', amountCents: 1234, description: 'x', categoryId: cat.id, date: '2026-12-01', createdAt: new Date().toISOString(), photoId: null });
  await window.App.refresh();
  window.App.showTab('entries');
  doc.querySelector('#entry-list li').click();
  await tick(50);
  assert.strictEqual(doc.getElementById('detail-modal').hidden, false);
  doc.getElementById('edit-entry').click();
  assert.strictEqual(doc.getElementById('detail-modal').hidden, true, 'detail closed by edit');
  assert.strictEqual(doc.getElementById('entry-modal').hidden, false);
  assert.strictEqual(doc.activeElement.id, 'f-amount');
  assert.strictEqual(doc.getElementById('f-amount').value, '12.34', 'form prefilled');
  escapeKey(window);
  assert.strictEqual(doc.getElementById('entry-modal').hidden, true);
  assert.ok(!doc.body.classList.contains('modal-open'));
});

test('Escape closes the detail modal and restores focus to the row', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  const cat = await window.SEDB.addCategory({ name: 'Food' });
  await window.SEDB.addEntry({ id: 'e1', amountCents: 1000, description: 'x', categoryId: cat.id, date: '2026-12-01', createdAt: new Date().toISOString(), photoId: null });
  await window.App.refresh();
  window.App.showTab('entries');
  const row = doc.querySelector('#entry-list li');
  row.click();
  await tick(50);
  assert.strictEqual(doc.getElementById('detail-modal').hidden, false);
  escapeKey(window);
  assert.strictEqual(doc.getElementById('detail-modal').hidden, true);
  assert.ok(!doc.body.classList.contains('modal-open'));
  assert.strictEqual(doc.activeElement, row, 'focus returns to the opened row');
});
