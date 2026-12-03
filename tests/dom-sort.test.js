// DOM-level tests for entry sorting: dropdown, persistence, filter interaction.
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const { IDBFactory } = require('fake-indexeddb');

function loadApp({ storedSort, breakStorage } = {}) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only' });
  const { window } = dom;
  window.indexedDB = new IDBFactory(); // fresh DB per app load
  if (breakStorage) {
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: () => { throw new Error('denied'); },
        setItem: () => { throw new Error('denied'); },
      },
    });
  } else if (storedSort !== undefined) {
    window.localStorage.setItem('se-sort', storedSort);
  }
  for (const f of ['money.js', 'aggregate.js', 'db.js', 'photos.js', 'colors.js', 'sort.js', 'app.js']) {
    window.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  }
  return window;
}

const tick = ms => new Promise(r => setTimeout(r, ms));

// specs: [{ cat, desc, cents, date }] inserted in storage order (oldest first).
async function seed(window, specs) {
  await tick(100);
  for (const n of [...new Set(specs.map(s => s.cat))]) await window.SEDB.addCategory({ name: n });
  const cats = await window.SEDB.listCategories();
  const catId = name => cats.find(c => c.name === name).id;
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    await window.SEDB.addEntry({
      id: 'e' + i, amountCents: s.cents, description: s.desc, categoryId: catId(s.cat),
      date: s.date, createdAt: new Date(Date.UTC(2026, 11, 3, 10, 0, i)).toISOString(), photoId: null,
    });
  }
  await window.App.refresh();
  window.App.showTab('entries');
  return { doc: window.document, catId };
}

const rowDates = doc => [...doc.querySelectorAll('#entry-list .entry-row')]
  .map(li => li.querySelector('.num.date').textContent);

const setSort = async (window, mode) => {
  const sel = window.document.getElementById('sort-select');
  sel.value = mode;
  sel.dispatchEvent(new window.Event('change'));
  await tick(50);
};

test('default render is newest first', async () => {
  const { doc } = await seed(loadApp(), [
    { cat: 'Food', desc: 'a', cents: 900, date: '2026-12-01' },
    { cat: 'Food', desc: 'b', cents: 100, date: '2026-12-03' },
    { cat: 'Food', desc: 'c', cents: 500, date: '2026-12-02' },
  ]);
  assert.strictEqual(doc.getElementById('sort-select').value, 'date-desc');
  assert.deepStrictEqual(rowDates(doc), ['2026-12-03', '2026-12-02', '2026-12-01']);
});

test('selecting amount-desc reorders rows by cents', async () => {
  const window = loadApp();
  const { doc } = await seed(window, [
    { cat: 'Food', desc: 'a', cents: 900, date: '2026-12-01' },
    { cat: 'Food', desc: 'b', cents: 100, date: '2026-12-03' },
    { cat: 'Food', desc: 'c', cents: 500, date: '2026-12-02' },
  ]);
  await setSort(window, 'amount-desc');
  assert.deepStrictEqual(rowDates(doc), ['2026-12-01', '2026-12-02', '2026-12-03']);
});

test('selecting category-asc groups by name, newest first within each group', async () => {
  const window = loadApp();
  const { doc } = await seed(window, [
    { cat: 'Zeta', desc: 'z1', cents: 10, date: '2026-12-05' },
    { cat: 'Alpha', desc: 'a1', cents: 30, date: '2026-12-01' },
    { cat: 'Alpha', desc: 'a2', cents: 40, date: '2026-12-04' },
    { cat: 'Zeta', desc: 'z2', cents: 20, date: '2026-12-02' },
  ]);
  await setSort(window, 'category-asc');
  assert.deepStrictEqual(rowDates(doc), ['2026-12-04', '2026-12-01', '2026-12-05', '2026-12-02']);
});

test('sort applies to the filtered set only', async () => {
  const window = loadApp();
  const { doc, catId } = await seed(window, [
    { cat: 'Food', desc: 'f1', cents: 100, date: '2026-12-01' },
    { cat: 'Rent', desc: 'r1', cents: 500, date: '2026-12-02' },
    { cat: 'Food', desc: 'f2', cents: 900, date: '2026-12-03' },
  ]);
  const catSel = doc.getElementById('filter-category');
  catSel.value = catId('Food');
  catSel.dispatchEvent(new window.Event('change'));
  await tick(50);
  await setSort(window, 'amount-asc');
  assert.deepStrictEqual(rowDates(doc), ['2026-12-01', '2026-12-03']);
});

test('sorting with no matching rows keeps the empty-state copy', async () => {
  const window = loadApp();
  const { doc } = await seed(window, [{ cat: 'Food', desc: 'a', cents: 100, date: '2026-12-01' }]);
  const search = doc.getElementById('filter-search');
  search.value = 'zzz';
  search.dispatchEvent(new window.Event('input'));
  await tick(50);
  await setSort(window, 'amount-desc'); // must not throw
  assert.ok(doc.querySelector('#entry-list li').textContent.includes('No entries match'));
});

test('stored choice restores on load', async () => {
  const window = loadApp({ storedSort: 'amount-desc' });
  await tick(100);
  assert.strictEqual(window.document.getElementById('sort-select').value, 'amount-desc');
});

test('invalid stored value falls back to newest first', async () => {
  const window = loadApp({ storedSort: 'bogus' });
  await tick(100);
  assert.strictEqual(window.document.getElementById('sort-select').value, 'date-desc');
});

test('changing the select persists the choice', async () => {
  const window = loadApp();
  await seed(window, [{ cat: 'Food', desc: 'a', cents: 100, date: '2026-12-01' }]);
  await setSort(window, 'amount-asc');
  assert.strictEqual(window.localStorage.getItem('se-sort'), 'amount-asc');
});

test('Home Recent stays in storage order regardless of sort', async () => {
  const window = loadApp();
  const { doc } = await seed(window, [
    { cat: 'Food', desc: 'a', cents: 900, date: '2026-12-01' },
    { cat: 'Food', desc: 'b', cents: 100, date: '2026-12-02' },
    { cat: 'Food', desc: 'c', cents: 500, date: '2026-12-03' },
  ]);
  await setSort(window, 'amount-asc');
  window.App.showTab('home');
  await tick(50);
  const homeDates = [...doc.querySelectorAll('#home-recent li .num.date')].map(el => el.textContent);
  assert.deepStrictEqual(homeDates, ['2026-12-03', '2026-12-02', '2026-12-01']); // storage order, unaffected by sort
});

test('throwing localStorage does not break init or the dropdown', async () => {
  const window = loadApp({ breakStorage: true });
  const { doc } = await seed(window, [
    { cat: 'Food', desc: 'a', cents: 100, date: '2026-12-01' },
    { cat: 'Food', desc: 'b', cents: 900, date: '2026-12-02' },
  ]);
  assert.deepStrictEqual(rowDates(doc), ['2026-12-02', '2026-12-01']); // default still applied
  await setSort(window, 'amount-asc'); // must not throw
  assert.deepStrictEqual(rowDates(doc), ['2026-12-01', '2026-12-02']);
});
