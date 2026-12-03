// DOM tests for the entry form: grayscale default, new-category label visibility.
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

async function openAddForm(window) {
  await tick(100);
  window.document.getElementById('add-entry-btn').click();
  await tick(50);
  return window.document;
}

test('grayscale is checked by default when adding a new entry', async () => {
  const doc = await openAddForm(loadApp());
  assert.strictEqual(doc.getElementById('grayscale-toggle').checked, true);
});

test('grayscale survives form reset (reopen after cancel)', async () => {
  const window = loadApp();
  const doc = await openAddForm(window);
  doc.getElementById('cancel-entry').click();
  await tick(50);
  doc.getElementById('add-entry-btn').click();
  await tick(50);
  assert.strictEqual(doc.getElementById('grayscale-toggle').checked, true);
});

test('new-category label row is visually hidden with the field', async () => {
  const window = loadApp();
  await tick(100);
  await window.SEDB.addCategory({ name: 'Food' });
  const cats = await window.SEDB.listCategories();
  const doc = await openAddForm(window);
  const label = doc.getElementById('f-new-category').closest('label');
  // jsdom applies the UA [hidden] rule natively, so this cannot catch the
  // real-browser hazard (author display rules beating UA [hidden]); that
  // side is pinned by the #entry-form > label[hidden] rule in styles.css
  // and README visual QA item 30.
  const display = () => window.getComputedStyle(label).display;
  const sel = doc.getElementById('f-category');
  sel.value = cats[0].id;
  sel.dispatchEvent(new window.Event('change'));
  await tick(20);
  assert.strictEqual(label.hidden, true);
  assert.strictEqual(display(), 'none');
  sel.value = '__new__';
  sel.dispatchEvent(new window.Event('change'));
  await tick(20);
  assert.strictEqual(label.hidden, false);
  assert.notStrictEqual(display(), 'none'); // visible again (flex in real browsers)
});

test('grayscale is checked by default when editing an entry', async () => {
  const window = loadApp();
  await tick(100);
  await window.SEDB.addCategory({ name: 'Food' });
  const cats = await window.SEDB.listCategories();
  await window.SEDB.addEntry({
    id: 'e1', amountCents: 100, description: 'a', categoryId: cats[0].id,
    date: '2026-12-01', createdAt: new Date().toISOString(), photoId: null,
  });
  await window.App.refresh();
  window.App.showTab('entries');
  const doc = window.document;
  await tick(50);
  doc.querySelector('#entry-list .entry-row').click();
  await tick(50);
  doc.getElementById('edit-entry').click();
  await tick(50);
  assert.strictEqual(doc.getElementById('grayscale-toggle').checked, true);
});

// --- Photo row: hidden native picker replaced by text + filename + Browse ---

function stubPhotoPipeline(window) {
  // jsdom has no object URLs or canvas; keep the pipeline out of these tests.
  window.URL.createObjectURL = () => 'blob:fake';
  window.URL.revokeObjectURL = () => {};
  window.SEPhotos.processPhoto = async () => ({ blob: new window.Blob(['x']) });
}

function pickFile(window, doc, name) {
  const input = doc.getElementById('f-photo');
  const list = [new window.File(['x'], name, { type: 'image/png' })];
  Object.defineProperty(input, 'files', { get: () => list, configurable: true });
  // Emulate the platform clearing the input on value='': jsdom's internal
  // clear cannot reach a shadowed FileList.
  Object.defineProperty(input, 'value', {
    get: () => '',
    set: v => { if (v === '') list.length = 0; },
    configurable: true,
  });
  // Stands in for form.reset(), which also cannot reach the override.
  pickFile.clear = () => { list.length = 0; };
  input.dispatchEvent(new window.Event('change'));
}

test('photo row starts with "No file selected"', async () => {
  const doc = await openAddForm(loadApp());
  assert.strictEqual(doc.getElementById('photo-file-name').textContent, 'No file selected');
});

test('picking a file shows its name in the photo row', async () => {
  const window = loadApp();
  stubPhotoPipeline(window);
  const doc = await openAddForm(window);
  pickFile(window, doc, 'receipt.png');
  await tick(50);
  assert.strictEqual(doc.getElementById('photo-file-name').textContent, 'receipt.png');
});

test('removing the photo restores "No file selected"', async () => {
  const window = loadApp();
  stubPhotoPipeline(window);
  const doc = await openAddForm(window);
  pickFile(window, doc, 'receipt.png');
  await tick(50);
  doc.getElementById('remove-photo').click(); // value='' clears files, then syncs
  await tick(20);
  assert.strictEqual(doc.getElementById('photo-file-name').textContent, 'No file selected');
});

test('cancel and reopen restore "No file selected"', async () => {
  const window = loadApp();
  stubPhotoPipeline(window);
  const doc = await openAddForm(window);
  pickFile(window, doc, 'receipt.png');
  await tick(50);
  doc.getElementById('cancel-entry').click();
  await tick(50);
  pickFile.clear(); // platform clears files on form.reset() at next open
  doc.getElementById('add-entry-btn').click();
  await tick(50);
  assert.strictEqual(doc.getElementById('photo-file-name').textContent, 'No file selected');
});

test('Browse button opens the hidden native picker', async () => {
  const doc = await openAddForm(loadApp());
  const input = doc.getElementById('f-photo');
  assert.strictEqual(input.hidden, true);
  let clicked = false;
  input.click = () => { clicked = true; };
  doc.getElementById('browse-photo-btn').click();
  assert.strictEqual(clicked, true);
});
