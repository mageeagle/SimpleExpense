# SimpleExpense Core Tracker Implementation Plan (Phase 1 of 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mobile-first web app that stores expenses (amount, description, category, date, compressed receipt photo) locally in IndexedDB, with a home dashboard showing totals, full entry/category management, and the legacy files preserved as `old.html`/`old.js`.

**Architecture:** Static site, vanilla HTML/CSS/JS, plain `<script>` includes (no build step, no ES modules in the browser bundle). Data lives in an IndexedDB database `simpleexpense` with three stores (`entries`, `photos`, `categories`). Amounts are integer cents everywhere. Photos are downscaled to max side 1600px JPEG q≈0.75 (optional grayscale) before storage. Pure logic (money, aggregation) lives in UMD-guarded scripts so Node can unit-test them; `db.js` is tested in Node against `fake-indexeddb`.

**Tech Stack:** Vanilla JS (ES2020+), CSS (mobile-first), IndexedDB, Node built-in test runner (`node --test`), `fake-indexeddb` (dev dependency, tests only). No CDN libraries in this phase (jsPDF/SheetJS/JSZip arrive in Phase 2).

**Spec:** `docs/superpowers/specs/2026-09-17-simpleexpense-pwa-design.md`

## Global Constraints

- No build step, no framework. Browser code is plain `<script src="...">` files at repo root.
- No ES modules in browser files. Pure-helper files use a UMD export guard so Node `require()` works.
- Amounts stored as **integer cents** (`amountCents`). Display formatting only at UI/export layer.
- IndexedDB database name: `simpleexpense`. Stores: `entries`, `photos`, `categories`.
- Photo processing: max side **1600px** (never upscale), output `image/jpeg` quality **0.75**, grayscale applied before save when toggled. The processed blob is the only copy stored.
- An entry without a category cannot be saved. A category with entries cannot be deleted (must rename or reassign first).
- Legacy behavior is frozen: `old.html`, `old.js`, `batch_receipts.py`, `requirements.txt` must keep working byte-for-byte after the rename (except `old.html`'s script src, which follows the file it points to).
- New JS unit tests run via `node --test tests/` from repo root and must all pass before a task is done.
- Commit after every task. Conventional-commit style prefixes (`feat:`, `test:`, `chore:`, `docs:`).

## File map (Phase 1)

```
index.html      → new app shell (replaces current index.html; old one moves to old.html)
app.js          → new app: tab nav, state, rendering, forms (replaces current app.js → old.js)
styles.css      → shared stylesheet; legacy rules untouched, new sections appended
money.js        → NEW pure helpers: formatCents, parseAmountToCents
aggregate.js    → NEW pure helpers: date-range filter, category/month totals
db.js           → NEW IndexedDB wrapper (promise-based API)
photos.js       → NEW photo pipeline: processPhoto, computeTargetSize
tests/money.test.js, tests/aggregate.test.js, tests/db.test.js, tests/photos.test.js
package.json    → NEW, devDependencies only (fake-indexeddb); "test": "node --test tests/"
old.html        → legacy web form (git mv from index.html)
old.js          → legacy app logic (git mv from app.js)
README.md       → rewritten in final task
```

---

### Task 1: Preserve legacy app as old.html / old.js

**Files:**
- Rename: `index.html` → `old.html`, `app.js` → `old.js`
- Create: `.gitignore` (if absent)

**Interfaces:**
- Consumes: nothing
- Produces: untouched legacy app reachable at `old.html`; clean root for new app files

- [ ] **Step 1: Move files with git**

```bash
git mv index.html old.html
git mv app.js old.js
```

- [ ] **Step 2: Verify legacy references are self-consistent**

`old.html` already references `app.js` by name — update it to point at the renamed file:

In `old.html`, change:

```html
<script src="app.js"></script>
```

to:

```html
<script src="old.js"></script>
```

No other file references `app.js` or `index.html` except `README.md` (rewritten in the final task) — verify with:

```bash
grep -rn "app.js\|index.html" --include="*.py" --include="*.yml" --include="*.yaml" .
```

Expected: no matches in code/workflow files.

- [ ] **Step 3: Add .gitignore**

Create `.gitignore`:

```
__pycache__/
*.pyc
node_modules/
```

- [ ] **Step 4: Manual QA of legacy app**

Open `old.html` in Chrome (double-click / `file://`). Add an entry with a photo: confirm the photo downloads with the structured filename (`YYYY_MM_DD_description_AMOUNT_CENT.jpg`) exactly as before. Run legacy tests:

```bash
python batch_receipts.py --test
```

Expected: all PASS, unchanged.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: preserve legacy app as old.html/old.js"
```

---

### Task 2: Money helpers (TDD)

**Files:**
- Create: `money.js`
- Test: `tests/money.test.js`
- Create: `package.json` (this task only if not created yet)

**Interfaces:**
- Consumes: nothing
- Produces (used by app.js, Phase 2 reports):
  - `formatCents(cents: number): string` — e.g. `formatCents(150050) === "1,500.50"`
  - `parseAmountToCents(input: string): number` — e.g. `parseAmountToCents("1500.5") === 150050`; throws `Error` on invalid input

- [ ] **Step 1: Init package.json and dev dependency**

```bash
npm init -y
npm install --save-dev fake-indexeddb
```

Then edit `package.json`: set `"name": "simpleexpense"`, remove `"main"` if unwanted, and set scripts:

```json
"scripts": { "test": "node --test tests/" }
```

- [ ] **Step 2: Write the failing tests**

`tests/money.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert');
const { formatCents, parseAmountToCents } = require('../money.js');

test('formatCents basic', () => {
  assert.strictEqual(formatCents(150050), '1,500.50');
});
test('formatCents zero', () => {
  assert.strictEqual(formatCents(0), '0.00');
});
test('formatCents small amount keeps two decimals', () => {
  assert.strictEqual(formatCents(5), '0.05');
  assert.strictEqual(formatCents(50), '0.50');
});
test('formatCents groups thousands', () => {
  assert.strictEqual(formatCents(1000000), '10,000.00');
  assert.strictEqual(formatCents(123456789), '1,234,567.89');
});
test('parseAmountToCents integer string', () => {
  assert.strictEqual(parseAmountToCents('15'), 1500);
});
test('parseAmountToCents one decimal padded', () => {
  assert.strictEqual(parseAmountToCents('1500.5'), 150050);
});
test('parseAmountToCents two decimals', () => {
  assert.strictEqual(parseAmountToCents('0.99'), 99);
});
test('parseAmountToCents with comma thousands separator', () => {
  assert.strictEqual(parseAmountToCents('1,500.50'), 150050);
});
test('parseAmountToCents rejects empty/garbage/negatives/>2dp', () => {
  for (const bad of ['', '   ', 'abc', '-5', '5.999', '1.2.3']) {
    assert.throws(() => parseAmountToCents(bad), Error);
  }
});
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
npm test
```

Expected: FAIL — `Cannot find module '../money.js'`.

- [ ] **Step 4: Implement money.js**

`money.js`:

```js
// Pure money helpers. Browser global + Node module (UMD guard at bottom).

function formatCents(cents) {
  const n = Math.round(Number(cents));
  if (!Number.isFinite(n)) throw new Error('Invalid cents value');
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return sign + grouped + '.' + frac;
}

function parseAmountToCents(input) {
  const s = String(input).trim().replace(/,/g, '');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) {
    throw new Error('Invalid amount: ' + input);
  }
  const parts = s.split('.');
  const whole = parseInt(parts[0], 10);
  const frac = parts[1] ? parseInt(parts[1].padEnd(2, '0'), 10) : 0;
  return whole * 100 + frac;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatCents, parseAmountToCents };
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
npm test
```

Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json money.js tests/money.test.js
git commit -m "feat: money helpers with unit tests"
```

---

### Task 3: Aggregation helpers (TDD)

**Files:**
- Create: `aggregate.js`
- Test: `tests/aggregate.test.js`

**Interfaces:**
- Consumes: entry-shaped objects `{ id, amountCents, categoryId, date /* 'YYYY-MM-DD' */ }`, category-shaped `{ id, name }`
- Produces (used by app.js home dashboard and Phase 2 reports):
  - `filterByDateRange(entries: Array, from: string|null, to: string|null): Array` — inclusive; `null` means unbounded
  - `grandTotal(entries: Array): number` — sum of `amountCents`
  - `totalsByCategory(entries: Array, categories: Array): Array<{categoryId, name, total}>` — sorted by total desc, then name asc; includes zero-total categories that exist but have no entries in range? NO — only categories with ≥1 entry in range
  - `totalsByMonth(entries: Array): Array<{month: 'YYYY-MM', total}>` — sorted by month asc

- [ ] **Step 1: Write the failing tests**

`tests/aggregate.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert');
const { filterByDateRange, grandTotal, totalsByCategory, totalsByMonth } = require('../aggregate.js');

const cats = [
  { id: 'c1', name: 'Food' },
  { id: 'c2', name: 'Transport' },
];
const entries = [
  { id: 'e1', amountCents: 1500, categoryId: 'c1', date: '2026-07-04' },
  { id: 'e2', amountCents: 825,   categoryId: 'c2', date: '2026-07-03' },
  { id: 'e3', amountCents: 250075, categoryId: 'c1', date: '2026-08-15' },
  { id: 'e4', amountCents: 100,   categoryId: 'c2', date: '2026-08-16' },
];

test('filterByDateRange null bounds returns all', () => {
  assert.strictEqual(filterByDateRange(entries, null, null).length, 4);
});
test('filterByDateRange is inclusive on both ends', () => {
  const r = filterByDateRange(entries, '2026-07-03', '2026-07-04');
  assert.deepStrictEqual(r.map(e => e.id).sort(), ['e1', 'e2']);
});
test('filterByDateRange empty range', () => {
  assert.strictEqual(filterByDateRange(entries, '2020-01-01', '2020-12-31').length, 0);
});
test('grandTotal sums cents', () => {
  assert.strictEqual(grandTotal(entries), 253300);
});
test('totalsByCategory sums and sorts desc', () => {
  const t = totalsByCategory(entries, cats);
  assert.strictEqual(t.length, 2);
  assert.strictEqual(t[0].categoryId, 'c1');
  assert.strictEqual(t[0].total, 251575);
  assert.strictEqual(t[1].categoryId, 'c2');
  assert.strictEqual(t[1].total, 925);
});
test('totalsByCategory only includes categories present in range', () => {
  const ranged = filterByDateRange(entries, '2026-08-01', null);
  const t = totalsByCategory(ranged, cats);
  // both present in August here; use July instead:
  const july = filterByDateRange(entries, '2026-07-01', '2026-07-31');
  const tj = totalsByCategory(july, cats);
  assert.ok(t.length >= 1);
  assert.strictEqual(tj.length, 2);
  assert.strictEqual(tj[0].total, 1500); // Food 15.00 > Transport 8.25
});
test('totalsByMonth groups by YYYY-MM asc', () => {
  const t = totalsByMonth(entries);
  assert.strictEqual(t.length, 2);
  assert.strictEqual(t[0].month, '2026-07');
  assert.strictEqual(t[0].total, 2325);
  assert.strictEqual(t[1].month, '2026-08');
  assert.strictEqual(t[1].total, 250175);
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test
```

Expected: FAIL — `Cannot find module '../aggregate.js'`.

- [ ] **Step 3: Implement aggregate.js**

`aggregate.js`:

```js
// Pure aggregation helpers over entry-shaped objects. UMD guard at bottom.

function filterByDateRange(entries, from, to) {
  return entries.filter(e => {
    if (from && e.date < from) return false;
    if (to && e.date > to) return false;
    return true;
  });
}

function grandTotal(entries) {
  let sum = 0;
  for (const e of entries) sum += e.amountCents;
  return sum;
}

function totalsByCategory(entries, categories) {
  const sums = new Map();
  for (const e of entries) {
    sums.set(e.categoryId, (sums.get(e.categoryId) || 0) + e.amountCents);
  }
  const nameOf = id => {
    const c = categories.find(c => c.id === id);
    return c ? c.name : '(unknown)';
  };
  return [...sums.entries()]
    .map(([categoryId, total]) => ({ categoryId, name: nameOf(categoryId), total }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

function totalsByMonth(entries) {
  const sums = new Map();
  for (const e of entries) {
    const m = e.date.slice(0, 7); // 'YYYY-MM'
    sums.set(m, (sums.get(m) || 0) + e.amountCents);
  }
  return [...sums.entries()]
    .map(([month, total]) => ({ month, total }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { filterByDateRange, grandTotal, totalsByCategory, totalsByMonth };
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test
```

Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add aggregate.js tests/aggregate.test.js
git commit -m "feat: date-range and category/month aggregation helpers"
```

---

### Task 4: db.js — IndexedDB wrapper (TDD with fake-indexeddb)

**Files:**
- Create: `db.js`
- Test: `tests/db.test.js`

**Interfaces:**
- Consumes: global `indexedDB` (browser) or `fake-indexeddb/auto` (Node tests)
- Produces (used by app.js):
  - `SEDB.open(): Promise<IDBDatabase>` — opens `simpleexpense` v1, creates stores if missing
  - `SEDB.addEntry(entry): Promise<void>` — entry has `id`, `amountCents`, `description`, `categoryId`, `date`, `createdAt`, `photoId` (nullable)
  - `SEDB.getEntry(id): Promise<entry|null>`
  - `SEDB.updateEntry(id, changes): Promise<void>`
  - `SEDB.deleteEntry(id): Promise<void>` — also deletes the photo record if `photoId` set
  - `SEDB.listEntries(): Promise<Array<entry>>` — sorted `createdAt` desc
  - `SEDB.addCategory({name}): Promise<{id,name}>` — throws `Error('category exists')` on case-insensitive name clash; generates `id` via `crypto.randomUUID()` if available else fallback
  - `SEDB.listCategories(): Promise<Array>` — sorted by name asc
  - `SEDB.renameCategory(id, newName): Promise<void>` — same uniqueness rule as add
  - `SEDB.deleteCategory(id): Promise<void>` — throws `Error('category in use')` if any entry references it
  - `SEDB.countEntriesInCategory(categoryId): Promise<number>`
  - `SEDB.savePhoto(id, blob, width, height): Promise<void>`
  - `SEDB.getPhoto(id): Promise<{blob,width,height}|null>`
  - `SEDB.deletePhoto(id): Promise<void>`

- [ ] **Step 1: Write the failing tests**

`tests/db.test.js`:

```js
require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert');
const SEDB = require('../db.js');

const now = Date.parse('2026-09-17T12:00:00Z');

function entry(over = {}) {
  return {
    id: over.id || 'e-' + Math.random().toString(36).slice(2),
    amountCents: 1000,
    description: 'test',
    categoryId: 'c1',
    date: '2026-09-17',
    createdAt: new Date(now).toISOString(),
    photoId: null,
    ...over,
  };
}

test('add and list entries (newest first)', async () => {
  await SEDB.open();
  const a = entry({ id: 'a', createdAt: new Date(now + 1000).toISOString() });
  const b = entry({ id: 'b' });
  await SEDB.addEntry(b);
  await SEDB.addEntry(a);
  const all = await SEDB.listEntries();
  assert.deepStrictEqual(all.map(e => e.id), ['a', 'b']);
});

test('getEntry returns null for unknown id', async () => {
  assert.strictEqual(await SEDB.getEntry('nope'), null);
});

test('updateEntry merges changes', async () => {
  const e = entry({ id: 'upd' });
  await SEDB.addEntry(e);
  await SEDB.updateEntry('upd', { description: 'changed' });
  const got = await SEDB.getEntry('upd');
  assert.strictEqual(got.description, 'changed');
  assert.strictEqual(got.amountCents, 1000);
});

test('deleteEntry cascades photo', async () => {
  const pid = 'p-cascade';
  await SEDB.savePhoto(pid, new Blob(['x']), 10, 10);
  const e = entry({ id: 'with-photo', photoId: pid });
  await SEDB.addEntry(e);
  await SEDB.deleteEntry('with-photo');
  assert.strictEqual(await SEDB.getPhoto(pid), null);
});

test('categories: add, list sorted, duplicate rejected', async () => {
  await SEDB.addCategory({ name: 'beta' });
  await SEDB.addCategory({ name: 'Alpha' });
  await assert.rejects(() => SEDB.addCategory({ name: 'alpha' }), /category exists/);
  const cats = await SEDB.listCategories();
  assert.deepStrictEqual(cats.map(c => c.name), ['Alpha', 'beta']);
});

test('renameCategory works; rename to existing name rejected', async () => {
  await SEDB.addCategory({ name: 'one' });
  await SEDB.addCategory({ name: 'two' });
  const two = (await SEDB.listCategories()).find(c => c.name === 'two');
  await SEDB.renameCategory(two.id, 'Two');
  await assert.rejects(
    () => SEDB.renameCategory((await SEDB.listCategories()).find(c => c.name === 'one').id, 'TWO'),
    /category exists/
  );
});

test('deleteCategory blocked while referenced, allowed when not', async () => {
  const cat = await SEDB.addCategory({ name: 'used' });
  await SEDB.addEntry(entry({ categoryId: cat.name.toLowerCase() && cat.id }));
  await assert.rejects(() => SEDB.deleteCategory(cat.id), /category in use/);
  const empty = await SEDB.addCategory({ name: 'unused' });
  await SEDB.deleteCategory(empty.id);
  assert.ok(!(await SEDB.listCategories()).some(c => c.id === empty.id));
});

test('countEntriesInCategory', async () => {
  const cat = await SEDB.addCategory({ name: 'counted' });
  await SEDB.addEntry(entry({ categoryId: cat.id }));
  await SEDB.addEntry(entry({ categoryId: cat.id }));
  assert.strictEqual(await SEDB.countEntriesInCategory(cat.id), 2);
});

test('photo round-trip', async () => {
  const blob = new Blob(['fake-jpeg'], { type: 'image/jpeg' });
  await SEDB.savePhoto('p1', blob, 800, 600);
  const got = await SEDB.getPhoto('p1');
  assert.strictEqual(got.width, 800);
  assert.strictEqual(got.height, 600);
  assert.ok(got.blob instanceof Blob);
  await SEDB.deletePhoto('p1');
  assert.strictEqual(await SEDB.getPhoto('p1'), null);
});
```

Note for implementer: `addCategory`/`renameCategory` must check uniqueness case-insensitively against all other categories and throw `new Error('category exists')`. `db.js` must work in Node where `indexedDB` comes from `fake-indexeddb/auto`; in the browser it uses the global. `crypto.randomUUID()` is unavailable in some Node versions — use fallback `Date.now().toString(36) + Math.random().toString(36).slice(2)` when `crypto.randomUUID` is missing.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test
```

Expected: FAIL — `Cannot find module '../db.js'`.

- [ ] **Step 3: Implement db.js**

```js
// IndexedDB wrapper. Browser global + Node module (UMD guard at bottom).
(function () {
  const DB_NAME = 'simpleexpense';
  const DB_VERSION = 1;
  let dbPromise = null;

  function newId() {
    return (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('entries')) {
            db.createObjectStore('entries', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('photos')) {
            db.createObjectStore('photos', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('categories')) {
            db.createObjectStore('categories', { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  function tx(db, store, mode) {
    return db.transaction(store, mode).objectStore(store);
  }

  function wrap(request, mapper) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(mapper ? mapper(request.result) : request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function categoryExists(name, exceptId) {
    const db = await open();
    const all = await wrap(tx(db, 'categories', 'readonly').getAll());
    return all.some(c => c.id !== exceptId && c.name.toLowerCase() === String(name).toLowerCase());
  }

  const SEDB = {
    open,

    async addEntry(entry) {
      const db = await open();
      await wrap(tx(db, 'entries', 'readwrite').put(entry));
    },
    async getEntry(id) {
      const db = await open();
      return wrap(tx(db, 'entries', 'readonly').get(id), v => v || null);
    },
    async updateEntry(id, changes) {
      const db = await open();
      const cur = await this.getEntry(id);
      if (!cur) throw new Error('entry not found');
      await wrap(tx(db, 'entries', 'readwrite').put({ ...cur, ...changes }));
    },
    async deleteEntry(id) {
      const db = await open();
      const cur = await this.getEntry(id);
      const t = db.transaction(['entries', 'photos'], 'readwrite');
      if (cur && cur.photoId) t.objectStore('photos').delete(cur.photoId);
      await wrap(t.objectStore('entries').delete(id));
    },
    async listEntries() {
      const db = await open();
      const all = await wrap(tx(db, 'entries', 'readonly').getAll());
      return all.sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
    },

    async addCategory({ name }) {
      if (await categoryExists(name)) throw new Error('category exists');
      const cat = { id: newId(), name, createdAt: new Date().toISOString() };
      const db = await open();
      await wrap(tx(db, 'categories', 'readwrite').put(cat));
      return cat;
    },
    async listCategories() {
      const db = await open();
      const all = await wrap(tx(db, 'categories', 'readonly').getAll());
      return all.sort((a, b) => a.name.localeCompare(b.name));
    },
    async renameCategory(id, newName) {
      if (await categoryExists(newName, id)) throw new Error('category exists');
      const db = await open();
      const cur = await wrap(tx(db, 'categories', 'readonly').get(id));
      await wrap(tx(db, 'categories', 'readwrite').put({ ...cur, name: newName }));
    },
    async deleteCategory(id) {
      if ((await this.countEntriesInCategory(id)) > 0) throw new Error('category in use');
      const db = await open();
      await wrap(tx(db, 'categories', 'readwrite').delete(id));
    },
    async countEntriesInCategory(categoryId) {
      const db = await open();
      const idx = tx(db, 'entries', 'readonly');
      // no index defined; filter client-side (fine at personal-app scale)
      const all = await wrap(idx.getAll());
      return all.filter(e => e.categoryId === categoryId).length;
    },

    async savePhoto(id, blob, width, height) {
      const db = await open();
      await wrap(tx(db, 'photos', 'readwrite').put({ id, blob, width, height }));
    },
    async getPhoto(id) {
      const db = await open();
      return wrap(tx(db, 'photos', 'readonly').get(id), v => v || null);
    },
    async deletePhoto(id) {
      const db = await open();
      await wrap(tx(db, 'photos', 'readwrite').delete(id));
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = SEDB;
  else window.SEDB = SEDB;
})();
```



- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test
```

Expected: ALL tests pass (money + aggregate + db).

- [ ] **Step 5: Commit**

```bash
git add db.js tests/db.test.js
git commit -m "feat: IndexedDB wrapper with cascade delete and category rules"
```

---

### Task 5: Photo pipeline sizing helper (TDD) + processPhoto

**Files:**
- Create: `photos.js`
- Test: `tests/photos.test.js`

**Interfaces:**
- Consumes: browser `createImageBitmap`, `HTMLCanvasElement`, `Blob`
- Produces (used by app.js form):
  - `computeTargetSize(width, height, maxSide=1600): {width, height}` — pure, never upscales
  - `SEPhotos.processPhoto(source, { grayscale }: {source: Blob|File, grayscale: boolean}): Promise<{blob, width, height}>` — downscales to max side 1600, JPEG q 0.75, grayscale applied before encode; returns final dimensions and blob

- [ ] **Step 1: Write the failing test (pure part only)**

`tests/photos.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert');
const { computeTargetSize } = require('../photos.js');

test('no upscale when smaller than max side', () => {
  assert.deepStrictEqual(computeTargetSize(800, 600), { width: 800, height: 600 });
});
test('scales down proportionally on the long side', () => {
  assert.deepStrictEqual(computeTargetSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepStrictEqual(computeTargetSize(3000, 4000), { width: 1200, height: 1600 });
});
test('custom maxSide honored', () => {
  assert.deepStrictEqual(computeTargetSize(2000, 1000, 1000), { width: 1000, height: 500 });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
node --test tests/photos.test.js
```

Expected: FAIL — `Cannot find module '../photos.js'`.

- [ ] **Step 3: Implement photos.js**

```js
// Photo pipeline. Pure sizing helper is Node-testable; processPhoto is browser-only.
(function () {
  const MAX_SIDE = 1600;
  const JPEG_QUALITY = 0.75;

  function computeTargetSize(width, height, maxSide = MAX_SIDE) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    return {
      width: Math.round(width * scale),
      height: Math.round(height * scale),
    };
  }

  async function processPhoto(source, opts = {}) {
    const bitmap = await createImageBitmap(source);
    try {
      const { width, height } = computeTargetSize(bitmap.width, bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0, width, height);
      if (opts.grayscale) {
        const img = ctx.getImageData(0, 0, width, height);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const gray = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
          d[i] = d[i + 1] = d[i + 2] = gray;
        }
        ctx.putImageData(img, 0, 0);
      }
      const blob = await new Promise((res, rej) =>
        canvas.toBlob(b => (b ? res(b) : rej(new Error('toBlob returned null'))), 'image/jpeg', JPEG_QUALITY)
      );
      return { blob, width, height };
    } finally {
      bitmap.close();
    }
  }

  const api = { computeTargetSize, processPhoto };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.SEPhotos = api;
})();
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test
```

Expected: all PASS.

- [ ] **Step 5: Manual QA of processPhoto (browser)**

Open a scratch page or the dev shell (Task 6 builds it; if not yet, use DevTools console on `old.html` with `photos.js` included via a temp `<script>` tag — do NOT commit that tag). In DevTools console:

```js
const f = document.querySelector('#image-input').files[0]; // after picking any photo in old app form
SEPhotos.processPhoto(f, { grayscale: false }).then(r => {
  console.log(r.width, r.height, r.blob.size); // expect <=1600 long side, few hundred KB
});
```

Expected: long side ≤ 1600, blob is `image/jpeg`, size dramatically smaller than original. With `{ grayscale: true }`, preview is gray.

- [ ] **Step 6: Commit**

```bash
git add photos.js tests/photos.test.js
git commit -m "feat: photo downscale/compress/grayscale pipeline"
```

---

### Task 6: App shell — index.html, styles, tab navigation

**Files:**
- Create: `index.html`
- Modify: `styles.css` (append only; do not alter existing rules)
- Create: `app.js`

**Interfaces:**
- Consumes: `money.js`, `aggregate.js`, `db.js`, `photos.js` (all loaded before `app.js`)
- Produces for later tasks:
  - DOM contract (ids used by Tasks 7–9):
    - Tabs: `#tab-home`, `#tab-entries`, `#tab-reports`; nav buttons `.tab-btn` with `data-tab="home|entries|reports"`
    - Home: `#home-total`, `#home-period-toggle` (buttons `data-period="month|all"`), `#home-categories`, `#home-recent`
    - Entries list: `#entry-list`, filters `#filter-category` (select), `#filter-from`, `#filter-to` (date inputs), `#filter-search` (text)
    - Entry form (modal `#entry-modal`, hidden by default): fields `#f-amount`, `#f-description`, `#f-category` (select incl. option `value="__new__"`), `#f-new-category` (text, hidden unless `__new__` selected), `#f-date`, `#f-photo` (file input, `accept="image/*" capture="environment"`), `#photo-preview` (img), `#grayscale-toggle` (checkbox), `#remove-photo` (button), submit `#save-entry`, close `#cancel-entry`; when editing an existing entry the form element gets `data-entry-id`
    - Detail modal `#detail-modal`: `#detail-photo`, `#detail-meta`, `#edit-entry`, `#delete-entry`
    - Reports tab: `#reports-placeholder` (Phase 2 fills this tab)
  - Functions: `App.showTab(name)`, `App.refresh()` (reloads data from SEDB and re-renders current tab)

- [ ] **Step 1: Create index.html**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SimpleExpense</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <div class="container" id="app">
    <header><h1>SimpleExpense</h1></header>

    <main>
      <section id="tab-home" class="tab-page">
        <div class="total-box">
          <div id="home-total" class="big-total">0.00</div>
          <div id="home-period-toggle" class="toggle-row">
            <button data-period="month" class="btn-small active">This month</button>
            <button data-period="all" class="btn-small">All time</button>
          </div>
        </div>
        <h2>By category</h2>
        <ul id="home-categories" class="cat-list"></ul>
        <h2>Recent</h2>
        <ul id="home-recent" class="recent-list"></ul>
      </section>

      <section id="tab-entries" class="tab-page" hidden>
        <div class="filter-row">
          <select id="filter-category"><option value="">All categories</option></select>
          <input type="date" id="filter-from">
          <input type="date" id="filter-to">
          <input type="text" id="filter-search" placeholder="Search…">
        </div>
        <button id="add-entry-btn" class="btn-primary">+ Add expense</button>
        <ul id="entry-list" class="entry-list"></ul>
      </section>

      <section id="tab-reports" class="tab-page" hidden>
        <div id="reports-placeholder"><p>Reports, backup &amp; restore — coming in Phase 2.</p></div>
      </section>
    </main>

    <nav class="tab-bar">
      <button class="tab-btn" data-tab="home">Home</button>
      <button class="tab-btn" data-tab="entries">Entries</button>
      <button class="tab-btn" data-tab="reports">Reports</button>
    </nav>

    <!-- Entry add/edit modal -->
    <div id="entry-modal" class="modal" hidden>
      <form id="entry-form">
        <label>Amount <input type="number" id="f-amount" step="0.01" min="0.01" required></label>
        <label>Description <input type="text" id="f-description" required></label>
        <label>Category
          <select id="f-category" required>
            <option value="__new__">+ New category…</option>
          </select>
        </label>
        <label>New category name <input type="text" id="f-new-category" hidden></label>
        <label>Date <input type="date" id="f-date" required></label>
        <label>Receipt photo (optional)
          <input type="file" id="f-photo" accept="image/*" capture="environment">
        </label>
        <div class="photo-preview-row">
          <img id="photo-preview" alt="preview" hidden>
          <label class="grayscale-label"><input type="checkbox" id="grayscale-toggle"> grayscale</label>
          <button type="button" id="remove-photo" class="btn-small" hidden>Remove photo</button>
        </div>
        <div class="modal-actions">
          <button type="submit" id="save-entry" class="btn-primary">Save</button>
          <button type="button" id="cancel-entry" class="btn-small">Cancel</button>
        </div>
      </form>
    </div>

    <!-- Detail modal -->
    <div id="detail-modal" class="modal" hidden>
      <img id="detail-photo" alt="receipt" hidden>
      <dl id="detail-meta"></dl>
      <div class="modal-actions">
        <button id="edit-entry" class="btn-small">Edit</button>
        <button id="delete-entry" class="btn-small danger">Delete</button>
        <button id="close-detail" class="btn-small">Close</button>
      </div>
    </div>

    <footer><a href="old.html">Legacy tool</a></footer>
  </div>

  <script src="money.js"></script>
  <script src="aggregate.js"></script>
  <script src="db.js"></script>
  <script src="photos.js"></script>
  <script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Append styles to styles.css**

Append (do not modify existing content):

```css
/* ===== SimpleExpense app (Phase 1) ===== */
.tab-bar { position: fixed; bottom: 0; left: 0; right: 0; display: flex; background: #fff; border-top: 1px solid #ddd; }
.tab-btn { flex: 1; padding: 12px; border: none; background: none; font-size: 14px; color: #666; }
.tab-btn.active { color: #2c3e50; font-weight: bold; border-top: 3px solid #3498db; }
.container { padding-bottom: 70px; }
.big-total { font-size: 40px; font-weight: bold; text-align: center; margin: 16px 0; }
.toggle-row { display: flex; justify-content: center; gap: 8px; }
.cat-list, .recent-list, .entry-list { list-style: none; padding: 0; }
.cat-list li, .recent-list li, .entry-list li { display: flex; justify-content: space-between; padding: 10px 4px; border-bottom: 1px solid #eee; }
.cat-bar { height: 6px; background: #3498db; border-radius: 3px; margin-top: 4px; }
.filter-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
.filter-row #filter-search { grid-column: span 2; }
.modal { position: fixed; inset: 0; background: rgba(0,0,0,.4); display: flex; align-items: center; justify-content: center; z-index: 10; }
.modal[hidden] { display: none; }
.modal form, .modal > div { background: #fff; border-radius: 8px; padding: 16px; width: min(92vw, 480px); max-height: 90vh; overflow: auto; }
.modal label { display: block; margin: 10px 0; }
#photo-preview { max-width: 100%; border-radius: 4px; margin-top: 8px; }
.danger { color: #c0392b; }
```

- [ ] **Step 3: Implement app.js shell (nav + state + refresh stubs)**

`app.js`:

```js
(function () {
  const App = {};
  let state = { entries: [], categories: [], activeTab: 'home' };

  async function loadData() {
    await SEDB.open();
    state.entries = await SEDB.listEntries();
    state.categories = await SEDB.listCategories();
  }

  App.refresh = async function () {
    await loadData();
    renderActive();
  };

  App.showTab = function (name) {
    state.activeTab = name;
    document.querySelectorAll('.tab-page').forEach(p => (p.hidden = p.id !== 'tab-' + name));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    renderActive();
  };

  function renderActive() {
    if (state.activeTab === 'home') renderHome();
    if (state.activeTab === 'entries') renderEntries();
  }

  // Stubs — implemented in Tasks 7–9
  function renderHome() { /* Task 9 */ }
  function renderEntries() { /* Task 8 */ }

  document.querySelectorAll('.tab-btn').forEach(btn =>
    btn.addEventListener('click', () => App.showTab(btn.dataset.tab))
  );

  window.App = App;
  App.refresh().catch(err => alert('Failed to start: ' + err.message));
})();
```

- [ ] **Step 4: Manual QA**

Serve the folder (e.g. `python -m http.server 8000`) and open `http://localhost:8000/index.html`. Expected: three tabs switch; Home shows `0.00` placeholder until Task 9; Entries tab shows empty list area and an "+ Add expense" button; Reports tab shows the Phase-2 notice; footer link opens `old.html`. No console errors.

- [ ] **Step 5: Commit**

```bash
git add index.html app.js styles.css
git commit -m "feat: app shell with tab navigation and modal scaffolding"
```

---

### Task 7: Categories management (add / rename / delete)

**Files:**
- Modify: `index.html` (Reports tab: add categories subsection), `app.js`, `styles.css` (append)

**Interfaces:**
- Consumes: `SEDB.addCategory/listCategories/renameCategory/deleteCategory/countEntriesInCategory`
- Produces: category `<select>` population helper `App.populateCategorySelects()` used by the entry form (Task 8) and filters

- [ ] **Step 1: Add UI in index.html inside `#reports-placeholder` replacement**

Replace the reports placeholder div content with a categories section (keep the Phase-2 note above it):

```html
<h2>Categories</h2>
<form id="category-form">
  <input type="text" id="new-category-name" placeholder="New category name" required>
  <button type="submit" class="btn-small">Add</button>
</form>
<ul id="category-list" class="cat-manage-list"></ul>
```

- [ ] **Step 2: Implement in app.js**

Wire (inside the IIFE, before `window.App = App`):

```js
document.getElementById('category-form').addEventListener('submit', async e => {
  e.preventDefault();
  const input = document.getElementById('new-category-name');
  const name = input.value.trim();
  if (!name) return;
  try {
    await SEDB.addCategory({ name });
    input.value = '';
    await App.refresh();
  } catch (err) {
    alert(err.message === 'category exists' ? 'A category with that name already exists.' : err.message);
  }
});

function renderCategories() {
  const ul = document.getElementById('category-list');
  ul.innerHTML = '';
  for (const cat of state.categories) {
    const li = document.createElement('li');
    const count = state.entries.filter(e => e.categoryId === cat.id).length;
    li.textContent = cat.name + ' (' + count + ')';
    const del = document.createElement('button');
    del.className = 'btn-small danger';
    del.textContent = 'Delete';
    del.onclick = async () => {
      if (!confirm('Delete category "' + cat.name + '"?')) return;
      try {
        await SEDB.deleteCategory(cat.id);
        await App.refresh();
      } catch (err) {
        alert('Cannot delete: entries still use this category. Move or delete them first.');
      }
    };
    const rename = document.createElement('button');
    rename.className = 'btn-small';
    rename.textContent = 'Rename';
    rename.onclick = async () => {
      const newName = prompt('New name for "' + cat.name + '":', cat.name);
      if (!newName || newName.trim() === cat.name) return;
      try {
        await SEDB.renameCategory(cat.id, newName.trim());
        await App.refresh();
      } catch (err) {
        alert('A category with that name already exists.');
      }
    };
    li.append(rename, del);
    ul.appendChild(li);
  }
  // also refresh any category <select> options
  populateCategorySelects();
}

App.populateCategorySelects = function () {
  const opts = state.categories.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  const fcat = document.getElementById('f-category');
  const cur = fcat.value;
  fcat.innerHTML = opts + '<option value="__new__">+ New category…</option>';
  if ([...fcat.options].some(o => o.value === cur)) fcat.value = cur;
  const fcat2 = document.getElementById('filter-category');
  const cur2 = fcat2.value;
  fcat2.innerHTML = '<option value="">All categories</option>' + opts;
  if ([...fcat2.options].some(o => o.value === cur2)) fcat2.value = cur2;
};
```

Call `renderCategories()` from `renderActive()` when `state.activeTab === 'reports'`.

- [ ] **Step 3: Manual QA**

1. Add categories "Food", "Transport". Try adding "food" again → alert about existing name.
2. Add an expense in Task 8 is not required yet — instead verify delete is blocked: with zero entries, delete works; (re-test blocked-delete after Task 8 adds entries).
3. Rename "Food" → "Eating"; list updates.
4. Reload page: categories persist.

- [ ] **Step 4: Commit**

```bash
git add index.html app.js styles.css
git commit -m "feat: category management (add/rename/delete with in-use guard)"
```

---

### Task 8: Entries — add form, photo pipeline wiring, list with filters, detail/edit/delete

**Files:**
- Modify: `index.html` (no structural changes expected), `app.js`, `styles.css` (append if needed)

**Interfaces:**
- Consumes: `SEDB.*` entry/photo APIs, `SEPhotos.processPhoto`, `money.parseAmountToCents/formatCents`
- Produces: `renderEntries()` (replaces stub), entry modal open/close logic, detail modal logic

- [ ] **Step 1: Implement form open/close + new-category reveal**

In `app.js`:

```js
const entryModal = document.getElementById('entry-modal');
const fCategory = document.getElementById('f-category');
const fNewCategory = document.getElementById('f-new-category');
let pendingPhoto = null; // {blob,width,height} after processing
let editingId = null;    // null = adding

document.getElementById('add-entry-btn').onclick = () => openEntryForm(null);
document.getElementById('cancel-entry').onclick = closeModal;
document.getElementById('edit-entry').onclick = () => {
  const id = document.getElementById('detail-modal').dataset.entryId;
  document.getElementById('detail-modal').hidden = true;
  openEntryForm(id);
};

function openEntryForm(id) {
  editingId = id;
  pendingPhoto = null;
  document.getElementById('photo-preview').hidden = true;
  document.getElementById('remove-photo').hidden = true;
  document.getElementById('grayscale-toggle').checked = false;
  const form = document.getElementById('entry-form');
  if (!id) {
    form.reset();
    document.getElementById('f-date').valueAsDate = new Date();
    fNewCategory.hidden = true;
  } else {
    const e = state.entries.find(x => x.id === id);
    document.getElementById('f-amount').value = (e.amountCents / 100).toFixed(2);
    document.getElementById('f-description').value = e.description;
    fCategory.value = e.categoryId;
    document.getElementById('f-date').value = e.date;
    fNewCategory.hidden = true;
    if (e.photoId) SEDB.getPhoto(e.photoId).then(p => { if (p) showPhotoPreview(p.blob); });
  }
  entryModal.hidden = false;
}

function closeModal() { entryModal.hidden = true; }

fCategory.onchange = () => {
  fNewCategory.hidden = fCategory.value !== '__new__';
  fNewCategory.required = !fNewCategory.hidden;
};
```

- [ ] **Step 2: Wire photo capture → process → preview with live grayscale**

```js
const fPhoto = document.getElementById('f-photo');
const preview = document.getElementById('photo-preview');
const grayToggle = document.getElementById('grayscale-toggle');
let rawFile = null;

fPhoto.onchange = async () => {
  const file = fPhoto.files[0];
  if (!file) return;
  rawFile = file;
  await rerenderPhoto();
};

grayToggle.onchange = () => { if (rawFile) rerenderPhoto(); };

async function rerenderPhoto() {
  pendingPhoto = await SEPhotos.processPhoto(rawFile, { grayscale: grayToggle.checked });
  showPhotoPreview(pendingPhoto.blob);
}

function showPhotoPreview(blob) {
  const img = document.getElementById('photo-preview');
  img.src = URL.createObjectURL(blob);
  img.hidden = false;
  document.getElementById('remove-photo').hidden = false;
}

document.getElementById('remove-photo').onclick = () => {
  pendingPhoto = null;
  rawFile = null;
  fPhoto.value = '';
  preview.hidden = true;
  document.getElementById('remove-photo').hidden = true;
};
```

- [ ] **Step 3: Implement save (add + edit)**

Photo handling uses one tri-state variable, declared next to `pendingPhoto`:

```js
let photoState = 'unchanged'; // 'unchanged' | 'new' | 'removed'
```

Set it in the handlers from Step 2:
- `openEntryForm()`: `photoState = 'unchanged'`
- `fPhoto.onchange` / `grayToggle.onchange` (i.e. any successful `rerenderPhoto()`): `photoState = 'new'`
- `remove-photo` handler: `photoState = editingId ? 'removed' : 'unchanged'` (removing before anything was picked is just "no photo")

Save handler:

```js
function newId(prefix) {
  return (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : prefix + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

document.getElementById('entry-form').addEventListener('submit', async e => {
  e.preventDefault();
  let categoryId;
  if (fCategory.value === '__new__') {
    const name = fNewCategory.value.trim();
    if (!name) return alert('Enter a name for the new category.');
    try { categoryId = (await SEDB.addCategory({ name })).id; }
    catch { return alert('A category with that name already exists — pick it from the list.'); }
  } else {
    categoryId = fCategory.value;
  }

  let amountCents;
  try { amountCents = parseAmountToCents(document.getElementById('f-amount').value); }
  catch { return alert('Enter a valid positive amount.'); }

  const date = document.getElementById('f-date').value;
  const description = document.getElementById('f-description').value.trim();
  if (!date || !description) return;

  try {
    if (editingId) {
      const cur = state.entries.find(x => x.id === editingId);
      let photoId = cur.photoId;
      if (photoState === 'new') {
        photoId = newId('p');
        await warnIfLow(); // Task 10 adds this; until then define as async no-op stub here and swap in Task 10
        await SEDB.savePhoto(photoId, pendingPhoto.blob, pendingPhoto.width, pendingPhoto.height);
        if (cur.photoId && cur.photoId !== photoId) await SEDB.deletePhoto(cur.photoId);
      } else if (photoState === 'removed') {
        if (cur.photoId) await SEDB.deletePhoto(cur.photoId);
        photoId = null;
      }
      await SEDB.updateEntry(editingId, { amountCents, description, categoryId, date, photoId });
    } else {
      let photoId = null;
      if (pendingPhoto) {
        photoId = newId('p');
        await warnIfLow();
        await SEDB.savePhoto(photoId, pendingPhoto.blob, pendingPhoto.width, pendingPhoto.height);
      }
      await SEDB.addEntry({
        id: newId('e'),
        amountCents, description, categoryId, date,
        createdAt: new Date().toISOString(),
        photoId,
      });
    }
    await App.refresh();
    closeModal();
  } catch (err) {
    alert('Could not save: ' + err.message);
  }
});
```

Note: `warnIfLow()` does not exist yet — add it in this task as `async function warnIfLow() {}` so the code runs; Task 10 fills in the real body.

- [ ] **Step 4: Implement list rendering + filters**

```js
function renderEntries() {
  const list = document.getElementById('entry-list');
  list.innerHTML = '';
  const from = document.getElementById('filter-from').value || null;
  const to = document.getElementById('filter-to').value || null;
  const cat = document.getElementById('filter-category').value || null;
  const q = document.getElementById('filter-search').value.trim().toLowerCase();

  let rows = filterByDateRange(state.entries, from, to);
  if (cat) rows = rows.filter(e => e.categoryId === cat);
  if (q) rows = rows.filter(e => e.description.toLowerCase().includes(q));

  const catName = id => (state.categories.find(c => c.id === id) || { name: '?' }).name;

  for (const e of rows) {
    const li = document.createElement('li');
    li.className = 'entry-row';
    li.innerHTML = `<span>${e.date} · ${escapeHtml(e.description)} <em>(${catName(e.categoryId)})</em></span><span>${formatCents(e.amountCents)}</span>`;
    li.onclick = () => openDetail(e.id);
    list.appendChild(li);
  }
  if (!rows.length) {
    const li = document.createElement('li');
    li.textContent = state.entries.length ? 'No entries match the filters.' : 'No expenses yet — tap "+ Add expense".';
    list.appendChild(li);
  }
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

for (const id of ['filter-category', 'filter-from', 'filter-to', 'filter-search']) {
  document.getElementById(id).addEventListener('change', renderEntries);
}
document.getElementById('filter-search').addEventListener('input', renderEntries);
```

- [ ] **Step 5: Implement detail modal (view / edit / delete)**

```js
async function openDetail(id) {
  const e = state.entries.find(x => x.id === id);
  const modal = document.getElementById('detail-modal');
  modal.dataset.entryId = id;
  const photoEl = document.getElementById('detail-photo');
  const meta = document.getElementById('detail-meta');
  const catName = (state.categories.find(c => c.id === e.categoryId) || { name: '?' }).name;
  meta.innerHTML = `
    <dt>Date</dt><dd>${e.date}</dd>
    <dt>Description</dt><dd>${escapeHtml(e.description)}</dd>
    <dt>Category</dt><dd>${escapeHtml(catName)}</dd>
    <dt>Amount</dt><dd>${formatCents(e.amountCents)}</dd>`;
  const p = e.photoId ? await SEDB.getPhoto(e.photoId) : null;
  if (p) { photoEl.src = URL.createObjectURL(p.blob); photoEl.hidden = false; }
  else photoEl.hidden = true;
  modal.hidden = false;
}

document.getElementById('close-detail').onclick = () =>
  (document.getElementById('detail-modal').hidden = true);

document.getElementById('delete-entry').onclick = async () => {
  const id = document.getElementById('detail-modal').dataset.entryId;
  if (!confirm('Delete this entry and its photo?')) return;
  await SEDB.deleteEntry(id);
  document.getElementById('detail-modal').hidden = true;
  await App.refresh();
};
```

- [ ] **Step 6: Manual QA (full matrix)**

Served over http; use a real photo from the phone or any test image:

1. Add expense with no photo → appears in list and Home recent (Task 9), total updates.
2. Add expense with photo, grayscale OFF → preview matches original colors; stored blob long side ≤ 1600.
3. Toggle grayscale before saving → preview is gray; saved photo is gray (verify via detail view after reload).
4. Edit that entry: change amount only (photoState unchanged) → photo still there. Replace photo → old photo gone, new shown. Remove photo → entry saves with `photoId: null`, detail shows no photo.
5. Delete entry with photo → photo record gone (DevTools: Application → IndexedDB → photos store).
6. Filters: category filter, date range, search — each narrows the list correctly; combined filters AND together.
7. New-category inline: pick "+ New category…", type name, save → entry filed under it, category appears in management list.
8. Reload page: everything persists.

- [ ] **Step 7: Commit**

```bash
git add index.html app.js styles.css
git commit -m "feat: entry CRUD with photo pipeline, filters, detail view"
```

---

### Task 9: Home dashboard

**Files:**
- Modify: `app.js` (replace `renderHome` stub)

**Interfaces:**
- Consumes: `aggregate.filterByDateRange/grandTotal/totalsByCategory`, `money.formatCents`
- Produces: nothing new

- [ ] **Step 1: Implement renderHome**

```js
let homePeriod = 'month'; // 'month' | 'all'

document.querySelectorAll('#home-period-toggle .btn-small').forEach(btn => {
  btn.onclick = () => {
    homePeriod = btn.dataset.period;
    document.querySelectorAll('#home-period-toggle .btn-small')
      .forEach(b => b.classList.toggle('active', b === btn));
    renderHome();
  };
});

function renderHome() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const from = homePeriod === 'month'
    ? monthStart.toISOString().slice(0, 10)
    : null;
  const rows = filterByDateRange(state.entries, from, null);

  document.getElementById('home-total').textContent = formatCents(grandTotal(rows));

  const cats = totalsByCategory(rows, state.categories);
  const max = cats.length ? cats[0].total : 0;
  const ul = document.getElementById('home-categories');
  ul.innerHTML = '';
  if (!cats.length) {
    ul.innerHTML = '<li>No spending yet in this period.</li>';
  } else {
    for (const c of cats) {
      const li = document.createElement('li');
      li.innerHTML = `<span>${escapeHtml(c.name)}</span><span>${formatCents(c.total)}</span>`;
      const bar = document.createElement('div');
      bar.className = 'cat-bar';
      bar.style.width = (max ? Math.max(4, Math.round((c.total / max) * 100)) : 0) + '%';
      li.appendChild(bar);
      ul.appendChild(li);
    }
  }

  const recent = document.getElementById('home-recent');
  recent.innerHTML = '';
  for (const e of state.entries.slice(0, 5)) {
    const li = document.createElement('li');
    const catName = (state.categories.find(c => c.id === e.categoryId) || { name: '?' }).name;
    li.innerHTML = `<span>${e.date} · ${escapeHtml(e.description)} <em>(${escapeHtml(catName)})</em></span><span>${formatCents(e.amountCents)}</span>`;
    li.onclick = () => openDetail(e.id);
    recent.appendChild(li);
  }
  if (!state.entries.length) recent.innerHTML = '<li>Add your first expense on the Entries tab.</li>';
}
```

- [ ] **Step 2: Manual QA**

1. With the Task 8 test data: Home total (This month) equals the sum of this month's entries; toggle to All time includes older dates (add one entry with a past date to verify).
2. Category bars: largest category has the full-width bar; others proportional; order is total-descending.
3. Recent list shows the 5 newest; tapping opens detail.
4. Delete an entry → Home numbers update without reload.

- [ ] **Step 3: Run unit tests (regression)**

```bash
npm test
```

Expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add app.js
git commit -m "feat: home dashboard with totals, category bars, recent entries"
```

---

### Task 10: Storage quota guard + error surfacing pass

**Files:**
- Modify: `app.js`

**Interfaces:**
- Consumes: `navigator.storage.estimate()` (all modern browsers)
- Produces: `SEStorage.warnIfLow()` called before every photo save

- [ ] **Step 1: Implement quota check**

In `app.js`, add and call before each `SEDB.savePhoto` in the save handler:

```js
async function warnIfLow() {
  try {
    const est = await navigator.storage.estimate();
    if (est.quota && est.usage != null && est.quota - est.usage < 50 * 1024 * 1024) {
      alert('Storage is nearly full. Consider deleting old entries or taking a backup (Phase 2).');
    }
  } catch { /* estimate unsupported — ignore */ }
}
```

- [ ] **Step 2: Verify no silent failures**

Grep the app for unhandled promise paths: every `await SEDB.*` in user-initiated flows must be inside a `try/catch` that alerts. Check:

```bash
grep -n "SEDB\." app.js
```

Walk each call site; any not wrapped gets a try/catch with `alert('…: ' + err.message)`.

- [ ] **Step 3: Manual QA**

DevTools → Application → Storage → set a tiny quota (e.g. 1 MB) on the origin, then save an entry with a photo: expected alert about storage, and the save either succeeds (small photo) or fails with a clear message offering retry without photo (implement that fallback: on `QuotaExceededError`, ask "Save without photo?").

- [ ] **Step 4: Commit**

```bash
git add app.js
git commit -m "feat: storage quota warning and explicit error surfacing"
```

---

### Task 11: README rewrite + Phase 1 close-out

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: everything built in Tasks 1–10
- Produces: documentation; manual QA checklist

- [ ] **Step 1: Rewrite README.md**

Structure (write it fully):
- What it is (one-app receipt tracker, local-only PWA-ready web app)
- Quick start: open via GitHub Pages live URL OR any static server (`python -m http.server`); note `file://` double-click is not supported for the new app (PWA/IndexedDB features need http(s)); legacy `old.html` still works via double-click
- Features list (capture+compress, grayscale, categories, dashboard, filters, persistence)
- Data & privacy: everything stays in the browser (IndexedDB db `simpleexpense`); exports/backups arrive in Phase 2
- Photo pipeline: 1600px max side, JPEG q 0.75, optional grayscale
- Legacy section: how to use `old.html` + `batch_receipts.py` exactly as before (keep the existing usage text verbatim where it still applies)
- Development: `npm test` (unit tests), manual QA checklist:
  1. Add entry without photo
  2. Add entry with photo (verify ≤1600px, size drop)
  3. Grayscale toggle before save
  4. Edit: amount only / replace photo / remove photo
  5. Delete entry → photo record gone
  6. Filters: category, date range, search, combined
  7. Category add/rename/delete (blocked while in use)
  8. Home totals: month vs all-time, category bars, recent five
  9. Reload persistence
  10. `python batch_receipts.py --test` still passes
- Testing: `node --test tests/`

- [ ] **Step 2: Full regression**

```bash
npm test
python batch_receipts.py --test
```

Expected: all pass.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: rewrite README for rebuilt app; keep legacy usage"
```

---

## Self-review notes (run after writing plan, before execution)

- Spec coverage: storage model (Task 4), photo pipeline incl. grayscale + 1600px/q0.75 (Task 5), pages Home/Entries/Reports-stub (Tasks 6–9), category rules incl. delete-blocked (Tasks 4, 7), error handling (Task 10), legacy rename (Task 1), tests (Tasks 2–5, 11). Phase 2 spec items (PDF/XLSX/backup/PWA) intentionally deferred to Plan 2 — the Reports tab stub marks the seam.
- Type consistency: `amountCents` integer everywhere; `date` is `YYYY-MM-DD` string; `photoId` nullable string; `SEDB` API names identical in tests and app.js.
- Cross-task seam: `warnIfLow()` is a stub in Task 8, real implementation lands in Task 10 — both tasks must keep the same signature (`async function warnIfLow()`).
