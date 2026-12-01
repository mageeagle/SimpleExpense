# Global Currency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One global, editable currency for the whole database, shown on every amount.

**Architecture:** An ISO 4217 code lives in a new IndexedDB `settings` store (`{ id: 'global', currency }`). `formatCents(cents, currency, locale)` formats via `Intl.NumberFormat`; a `<select>` in the header edits the code; the value flows through every display site, the PDF export, and ZIP backup/restore. Amounts remain integer cents — currency is presentation only, so there is no data migration.

**Tech Stack:** Vanilla JS (no build step, plain script tags), IndexedDB, `Intl.NumberFormat`, `node:test` + `fake-indexeddb` + `jsdom`.

**Spec:** `global-currency-design.md` (repo root)

## Global Constraints

- Legacy files untouched: `old.html`, `old.js`, `batch_receipts.py`, `requirements.txt`.
- `styles.css` is append-only: new rules are appended at the end; existing rules are never edited.
- `npm test` is bare `node --test`; `python batch_receipts.py --test` must stay 14/14.
- Amounts are always integer cents; no migration of stored data.
- No bundler/build step: browser globals with UMD guards, as in all existing modules.
- Shell is PowerShell: separate commands with `;`, never `&&`.

## Review Focus

1. **Unsupported currency code reaches `formatCents`** → uncaught RangeError mid-render. Expected: codes are validated before storage (`setCurrency`), and `formatCents` throws `RangeError` rather than rendering garbage. Pinned by Task 1 (`'XXX'` throws) and Task 2 (`setCurrency('AAA')` rejects).
2. **Restoring an old backup (schema v1 JSON without `settings`)** must not change the current currency. Expected: currency applied only when present. Pinned by Task 4's parse test (`settings: null`); the apply-if-present line in `restoreFromZip` is browser-only — verify via README QA item 22.
3. **Zero-decimal currencies (JPY/KRW) round on display** (1500.99 → `¥1,501`). Accepted behavior per spec; pinned by Task 1's JPY test.
4. **Changing currency while the detail modal is open** leaves the stale symbol until the modal is closed and reopened. Accepted; noted in README.
5. **ICU/locale differences across machines** make formatted output nondeterministic. Mitigated by convention: every money test pins locale `'en'`.

---

### Task 1: `formatCents(cents, currency, locale)` + wire through all display sites

**Files:**
- Modify: `money.js`
- Modify: `app.js` (state init, 6 `formatCents` call sites, `runExport`)
- Modify: `reports.js` (`exportPdf` options + 3 `formatCents` call sites)
- Test: `tests/money.test.js`

**Interfaces:**
- Produces: `formatCents(cents: number, currency: string, locale?: string): string` — currency is required (missing → `RangeError`); invalid cents → `Error('Invalid cents value')`; unsupported code → `RangeError` from Intl.
- Produces: app state field `state.currency` (initial `'USD'`).
- Produces: `SEReports.exportPdf({ entries, categories, from, to, currency, onProgress })`.
- Consumes: nothing from later tasks.

- [ ] **Step 1: Rewrite the format tests in `tests/money.test.js`**

Keep the existing `parseAmountToCents` tests as-is. Replace the six `formatCents` tests with:

```js
test('formatCents USD with locale en', () => {
  assert.strictEqual(formatCents(150050, 'USD', 'en'), '$1,500.50');
});
test('formatCents zero', () => {
  assert.strictEqual(formatCents(0, 'USD', 'en'), '$0.00');
});
test('formatCents EUR symbol placement', () => {
  assert.strictEqual(formatCents(5, 'EUR', 'en'), '€0.05');
});
test('formatCents JPY rounds to whole units', () => {
  assert.strictEqual(formatCents(150099, 'JPY', 'en'), '¥1,501');
});
test('formatCents negative', () => {
  assert.strictEqual(formatCents(-150050, 'USD', 'en'), '-$1,500.50');
});
test('formatCents throws on invalid cents', () => {
  assert.throws(() => formatCents('x', 'USD'), /Invalid cents value/);
});
test('formatCents requires a currency', () => {
  assert.throws(() => formatCents(150050), RangeError);
});
test('formatCents rejects unsupported currency codes', () => {
  assert.throws(() => formatCents(100, 'XXX'), RangeError);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/money.test.js`
Expected: FAIL — old `formatCents(cents)` signature, e.g. `'$1,500.50' !== '1,500.50'`.

- [ ] **Step 3: Implement `formatCents` in `money.js`**

Replace the body; keep the UMD export and `parseAmountToCents` unchanged. Use a small formatter cache keyed by `locale|currency`:

```js
const formatters = new Map();

function formatCents(cents, currency, locale) {
  const n = Math.round(Number(cents));
  if (!Number.isFinite(n)) throw new Error('Invalid cents value');
  if (typeof currency !== 'string') throw new RangeError('currency is required');
  const key = (locale || '') + '|' + currency;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(key, f);
  }
  return f.format(n / 100);
}
```

- [ ] **Step 4: Update every display site**

- `app.js`: add `currency: 'USD'` to the initial `state` object (line 3). Pass `state.currency` as the second argument at all six `formatCents` call sites (home total, category rows, recent list, report summary, entry rows, detail modal). In `runExport`, add `currency: state.currency` to the `exportPdf` options object (the XLSX branch stays numeric — no change).
- `reports.js`: `exportPdf({ entries, categories, from, to, currency, onProgress })`; pass `currency` at its three `formatCents` call sites (grand total, category table, per-entry amount).

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS — all existing tests plus the rewritten money tests (DOM tests still render, now with `$`).

- [ ] **Step 6: Commit**

```bash
git add money.js app.js reports.js tests/money.test.js
git commit -m "feat(currency): formatCents takes ISO currency via Intl.NumberFormat"
```

---

### Task 2: `settings` store — `SEDB.getCurrency()` / `SEDB.setCurrency(code)`

**Files:**
- Modify: `db.js`
- Test: `tests/db.test.js` (add), create: `tests/db-upgrade.test.js`

**Interfaces:**
- Produces: `SEDB.getCurrency(): Promise<string>` — returns the stored code, `'USD'` when absent.
- Produces: `SEDB.setCurrency(code: string): Promise<void>` — throws `Error('invalid currency: …')` for non-`[A-Z]{3}` values and `Error('unsupported currency: <code>')` for codes Intl rejects.
- Consumes: nothing from Task 1.

- [ ] **Step 1: Add failing tests to `tests/db.test.js`**

```js
test('getCurrency defaults to USD on a fresh database', async () => {
  await SEDB.open();
  assert.strictEqual(await SEDB.getCurrency(), 'USD');
});

test('setCurrency round-trips', async () => {
  await SEDB.setCurrency('EUR');
  assert.strictEqual(await SEDB.getCurrency(), 'EUR');
});

test('setCurrency rejects malformed codes', async () => {
  await assert.rejects(SEDB.setCurrency('usd'), /invalid currency/);
  await assert.rejects(SEDB.setCurrency('US$'), /invalid currency/);
  await assert.rejects(SEDB.setCurrency(123), /invalid currency/);
});

test('setCurrency rejects codes Intl does not support', async () => {
  await assert.rejects(SEDB.setCurrency('AAA'), /unsupported currency/);
});
```

- [ ] **Step 2: Create the upgrade test `tests/db-upgrade.test.js`**

A dedicated file so it can seed a v1 database *before* `db.js` is required (fresh module per process):

```js
require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert');

test('v1 database upgrades to v2 in place, keeping data', async () => {
  const oldDb = await new Promise((resolve, reject) => {
    const req = indexedDB.open('simpleexpense', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('entries', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const t = oldDb.transaction('entries', 'readwrite');
  t.objectStore('entries').put({ id: 'legacy', amountCents: 42, description: 'old', categoryId: 'c', date: '2026-01-01', createdAt: '2026-01-01T00:00:00Z', photoId: null });
  await new Promise(r => { t.oncomplete = r; t.onerror = r; });
  oldDb.close();

  const SEDB = require('../db.js');
  await SEDB.open();
  const all = await SEDB.listEntries();
  assert.strictEqual(all.length, 1);
  assert.strictEqual(all[0].id, 'legacy');
  assert.strictEqual(await SEDB.getCurrency(), 'USD');
});
```

- [ ] **Step 3: Run to verify both fail**

Run: `node --test tests/db.test.js tests/db-upgrade.test.js`
Expected: FAIL — `SEDB.getCurrency is not a function`.

- [ ] **Step 4: Implement in `db.js`**

- Bump `DB_VERSION` from 1 to 2.
- In `onupgradeneeded`, alongside the existing store checks: `if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'id' });`
- Add to `SEDB`:

```js
async getCurrency() {
  const db = await open();
  const rec = await wrap(tx(db, 'settings', 'readonly').get('global'));
  return rec && rec.currency ? rec.currency : 'USD';
},
async setCurrency(code) {
  if (typeof code !== 'string' || !/^[A-Z]{3}$/.test(code)) throw new Error('invalid currency: ' + code);
  try { new Intl.NumberFormat(undefined, { style: 'currency', currency: code }); }
  catch { throw new Error('unsupported currency: ' + code); }
  const db = await open();
  await wrap(tx(db, 'settings', 'readwrite').put({ id: 'global', currency: code }));
},
```

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add db.js tests/db.test.js tests/db-upgrade.test.js
git commit -m "feat(currency): settings store with getCurrency/setCurrency (DB v2)"
```

---

### Task 3: Header currency `<select>`

**Files:**
- Modify: `index.html` (header line 14)
- Modify: `app.js` (CURRENCIES constant, select population, `loadData`, change handler)
- Modify: `styles.css` (append at end)
- Test: create `tests/dom-currency.test.js`

**Interfaces:**
- Consumes: Task 1's `state.currency`; Task 2's `SEDB.getCurrency()` / `SEDB.setCurrency(code)`.
- Produces: `<select id="currency-select">` in the header, populated from a module-local `CURRENCIES` array; changing it persists the code and re-renders the active tab.

- [ ] **Step 1: Write the failing DOM test `tests/dom-currency.test.js`**

Copy the `loadApp` helper and `tick` from `tests/dom-category.test.js` (same pattern: JSDOM over `index.html`, fresh `IDBFactory`, eval of `money.js`, `aggregate.js`, `db.js`, `photos.js`, `app.js`). Then:

```js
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
  assert.strictEqual(doc.getElementById('home-total').textContent, '$1,500.50');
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
  assert.strictEqual(doc.getElementById('home-total').textContent, '€1,500.50');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/dom-currency.test.js`
Expected: FAIL — `select missing from header`.

- [ ] **Step 3: Implement**

- `index.html` header becomes:
  `<header><h1>SimpleExpense</h1><select id="currency-select" class="currency-select" aria-label="Currency"></select></header>`
- `app.js`:
  - Module-local constant (sorted by code):
    `const CURRENCIES = ['AED','AUD','BRL','CAD','CHF','CNY','CZK','DKK','EUR','GBP','HKD','IDR','INR','JPY','KRW','MXN','MYR','NOK','NZD','PHP','PLN','SAR','SGD','SEK','THB','TRY','USD','VND','ZAR'];`
  - At init (near the other element wiring): populate the select with one `<option value="CODE">CODE</option>` per entry.
  - In `loadData`, after `listCategories()`: `state.currency = await SEDB.getCurrency(); currencySelect.value = state.currency;`
  - Change handler:

```js
currencySelect.onchange = async (e) => {
  try {
    await SEDB.setCurrency(e.target.value);
    state.currency = e.target.value;
    renderActive();
  } catch (err) {
    alert('Could not change currency: ' + err.message);
  }
};
```

- `styles.css` — append at the end (the later `header` rule overrides display only; existing rules untouched):

```css
/* Currency selector (global currency feature) */
header { display: flex; align-items: center; justify-content: space-between; }
.currency-select { background: white; color: #2c3e50; border: none; border-radius: 6px; font-size: 1rem; padding: 6px 8px; }
```

- [ ] **Step 4: Run the full suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html app.js styles.css tests/dom-currency.test.js
git commit -m "feat(currency): editable global currency select in header"
```

---

### Task 4: Backup/restore carries the currency setting

**Files:**
- Modify: `backup.js`
- Modify: `app.js` (backup button passes settings)
- Test: `tests/backup.test.js`

**Interfaces:**
- Produces: `serializeBackup(settings, categories, entries, exportedAtIso)` — JSON gains a `settings` key.
- Produces: `parseBackup(text) -> { categories, entries, settings }` where `settings` is `{ currency: '<CODE>' }` or `null`.
- Produces: `createBackupZip(settings, categories, entries, photos)`.
- Consumes: Task 2's `SEDB.setCurrency(code)` (in `restoreFromZip`).

- [ ] **Step 1: Update `tests/backup.test.js`**

Update the existing round-trip test to the new signature (`SEBackup.serializeBackup({ currency: 'EUR' }, cats, entries, '…')`) and add:

```js
test('serializeBackup includes settings', () => {
  const json = JSON.stringify(SEBackup.serializeBackup({ currency: 'EUR' }, cats, entries, '2026-12-01T00:00:00Z'));
  assert.deepStrictEqual(SEBackup.parseBackup(json).settings, { currency: 'EUR' });
});

test('parseBackup defaults settings to null for old backups', () => {
  const old = JSON.stringify({ schemaVersion: 1, exportedAt: 'x', categories: [], entries: [] });
  assert.strictEqual(SEBackup.parseBackup(old).settings, null);
});

test('parseBackup rejects malformed settings', () => {
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [], entries: [], settings: { currency: 'usd' } })), /not a valid backup/);
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [], entries: [], settings: { currency: 5 } })), /not a valid backup/);
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [], entries: [], settings: 'USD' })), /not a valid backup/);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/backup.test.js`
Expected: FAIL — settings not in payload / `parseBackup` returns no `settings`.

- [ ] **Step 3: Implement in `backup.js`**

- `SCHEMA_VERSION` stays `1`.
- Add validator: `function isValidSettings(s) { return s !== null && typeof s === 'object' && !Array.isArray(s) && typeof s.currency === 'string' && /^[A-Z]{3}$/.test(s.currency); }`
- `serializeBackup(settings, categories, entries, exportedAtIso)` → `{ schemaVersion: SCHEMA_VERSION, exportedAt: exportedAtIso, settings, categories, entries }`.
- `parseBackup`: accept `obj.settings === undefined || isValidSettings(obj.settings)` (else `not a valid backup`); return `{ categories, entries, settings: obj.settings || null }`.
- `createBackupZip(settings, categories, entries, photos)` — pass `settings` through to `serializeBackup`.
- `restoreFromZip`: after the import loops, before the `return`, apply only when present:
  `if (data.settings && data.settings.currency) await DB.setCurrency(data.settings.currency);`
- `app.js` backup button: `SEBackup.createBackupZip({ currency: state.currency }, state.categories, state.entries, photos)`.

- [ ] **Step 4: Run the full suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backup.js app.js tests/backup.test.js
git commit -m "feat(currency): include currency setting in backup and restore"
```

---

### Task 5: PDF currency line + README

**Files:**
- Modify: `reports.js` (`exportPdf` summary page)
- Modify: `README.md`

**Interfaces:**
- Consumes: Task 1's `exportPdf` options `currency`.
- Produces: a `Currency: <CODE>` line on the PDF summary page; documented feature.

- [ ] **Step 1: Add the currency line in `exportPdf`**

In `reports.js`, immediately after the period line (`doc.text(from || to ? … : 'All time', MARGIN, y); y += 7;`), insert:

```js
doc.text('Currency: ' + currency, MARGIN, y);
y += 7;
```

Browser-only path — no unit test; the full suite guards against regressions.

- [ ] **Step 2: Update `README.md`**

- Features list: add a bullet — **Global currency** — one editable currency for the whole database (select in the header); shown on every amount, in PDF reports, and in backups.
- Reports & Exports: note the PDF summary shows the active currency; XLSX amounts stay number-formatted (locale-neutral).
- Backup & Restore: `backup.json` includes `settings` (currency); restoring a pre-currency backup leaves the current currency unchanged.
- Known limitation (one line): changing the currency while the detail modal is open leaves the old symbol until the modal is closed and reopened.
- Manual QA Checklist: append items 20–22:
  - 20. Currency select in header: change it → all amounts re-render with the new symbol; persists across reload
  - 21. PDF report shows formatted amounts plus a `Currency:` line
  - 22. Backup ZIP's `backup.json` contains `settings`; restoring an old backup does not change the current currency

- [ ] **Step 3: Verify**

Run: `npm test; python batch_receipts.py --test`
Expected: node suite green; `RESULTS: 14 passed, 0 failed, 14 total`.

- [ ] **Step 4: Commit**

```bash
git add reports.js README.md
git commit -m "feat(currency): show currency in PDF summary; document feature"
```
