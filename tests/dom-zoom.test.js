// DOM-level tests for the tap-to-zoom overlay and object-URL hygiene.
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
  let created = 0, revoked = 0;
  window.URL.createObjectURL = () => 'blob:fake-' + (++created);
  window.URL.revokeObjectURL = () => { revoked++; };
  window.__zoomStats = () => ({ created, revoked });
  for (const f of ['money.js', 'aggregate.js', 'db.js', 'photos.js', 'colors.js', 'sort.js', 'app.js']) {
    window.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  }
  return window;
}

const tick = ms => new Promise(r => setTimeout(r, ms));

async function seedTwoEntries(window) {
  await tick(100);
  const cat = await window.SEDB.addCategory({ name: 'Food' });
  const blob = new window.Blob(['img'], { type: 'image/jpeg' });
  await window.SEDB.savePhoto('p1', blob, 400, 1600);
  await window.SEDB.savePhoto('p2', blob, 400, 1600);
  await window.SEDB.addEntry({ id: 'e1', amountCents: 1000, description: 'a', categoryId: cat.id, date: '2026-12-01', createdAt: new Date().toISOString(), photoId: 'p1' });
  await window.SEDB.addEntry({ id: 'e2', amountCents: 2000, description: 'b', categoryId: cat.id, date: '2026-12-02', createdAt: new Date().toISOString(), photoId: 'p2' });
  await window.App.refresh();
  window.App.showTab('entries');
}

async function openFirstDetail(window) {
  const doc = window.document;
  doc.querySelector('#entry-list li').click();
  await tick(50);
  return doc.getElementById('detail-photo');
}

test('tapping a detail photo opens the zoom overlay with the same image', async () => {
  const window = loadApp();
  const doc = window.document;
  await seedTwoEntries(window);
  const photo = await openFirstDetail(window);
  assert.strictEqual(photo.hidden, false, 'detail photo should be visible');
  photo.click();
  const zoom = doc.getElementById('zoom-overlay');
  assert.ok(zoom, 'zoom overlay missing from index.html');
  assert.strictEqual(zoom.hidden, false, 'zoom overlay should be visible');
  assert.strictEqual(doc.getElementById('zoom-img').src, photo.src, 'zoom shows the tapped image');
});

test('tapping the entry-form preview opens the zoom overlay', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  window.App.showTab('entries');
  doc.getElementById('add-entry-btn').click();
  const preview = doc.getElementById('photo-preview');
  // Simulate a processed photo already showing in the preview slot
  // (the canvas pipeline is not available under jsdom).
  preview.src = 'blob:fake-preview';
  preview.hidden = false;
  preview.click();
  const zoom = doc.getElementById('zoom-overlay');
  assert.strictEqual(zoom.hidden, false, 'zoom overlay should be visible');
  assert.strictEqual(doc.getElementById('zoom-img').src, preview.src, 'zoom shows the tapped image');
});

test('closing the zoom revokes nothing (it borrows the image URL)', async () => {
  const window = loadApp();
  const doc = window.document;
  await seedTwoEntries(window);
  const photo = await openFirstDetail(window);
  photo.click();
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.strictEqual(doc.getElementById('zoom-overlay').hidden, true);
  assert.strictEqual(window.__zoomStats().revoked, 0, 'borrowed URL must survive zoom close');
});

test('Escape closes the zoom overlay', async () => {
  const window = loadApp();
  const doc = window.document;
  await seedTwoEntries(window);
  const photo = await openFirstDetail(window);
  photo.click();
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.strictEqual(doc.getElementById('zoom-overlay').hidden, true);
});

test('clicking the zoom overlay backdrop closes it', async () => {
  const window = loadApp();
  const doc = window.document;
  await seedTwoEntries(window);
  const photo = await openFirstDetail(window);
  photo.click();
  doc.getElementById('zoom-overlay').click();
  assert.strictEqual(doc.getElementById('zoom-overlay').hidden, true);
});

test('replacing a detail photo revokes the previous object URL', async () => {
  const window = loadApp();
  const doc = window.document;
  await seedTwoEntries(window);
  await openFirstDetail(window);
  // Open the second entry's detail: the first photo's URL must be revoked.
  doc.querySelectorAll('#entry-list li')[1].click();
  await tick(50);
  assert.ok(window.__zoomStats().revoked >= 1, 'previous object URL should be revoked');
});
