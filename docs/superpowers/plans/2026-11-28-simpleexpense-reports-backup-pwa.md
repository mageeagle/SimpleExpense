# SimpleExpense Phase 2 — Reports, Backup & PWA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add PDF/XLSX report export, ZIP backup/restore, and PWA installability (manifest + icons + service worker) to the Phase 1 receipt tracker — all client-side, local-only.

**Architecture:** Two new plain-script modules with UMD guards (`reports.js`, `backup.js`) expose pure Node-testable helpers plus browser-only wrappers around pinned CDN libraries (jsPDF, SheetJS, JSZip). The Reports tab in `index.html` gains a date-range picker and four action buttons wired from `app.js`; `manifest.json` + `sw.js` make the app installable and offline-capable. No build step; plain `<script>` includes.

**Tech Stack:** Vanilla HTML/CSS/JS; jsPDF 2.5.1, SheetJS 0.20.3, JSZip 3.10.1 via CDN; Node built-in test runner (`node --test`).

**Spec:** docs/superpowers/specs/2026-09-17-simpleexpense-pwa-design.md

## Global Constraints

- No build step, no ES modules. Plain `<script>` includes. Pure helpers use the existing UMD guard pattern: `if (typeof module !== 'undefined' && module.exports) module.exports = X; else window.X = X;`
- Amounts are always integer cents (`amountCents`); formatting happens only at display via `formatCents` (money.js).
- IndexedDB schema is unchanged: db `simpleexpense`, stores `entries`, `photos`, `categories`. One small addition to `db.js` in Task 2 (`putCategory`).
- CDN URLs are pinned exactly (all verified live):
  - jsPDF → `window.jspdf.jsPDF`: `https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js`
  - SheetJS → `window.XLSX`: `https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js`
  - JSZip → `window.JSZip`: `https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js`
- PDF visual scheme follows the legacy script verbatim: header `(44, 62, 80)`, accent `(52, 152, 219)`, text `(51, 51, 51)`, alternating row `(245, 245, 245)` (batch_receipts.py lines 52–55).
- Backup format: `backup.json` keys exactly `{ schemaVersion, exportedAt, categories, entries }` with `schemaVersion: 1`; photos stored as `photos/<photoId>.jpg`.
- Restore never silently overwrites: ids that already exist are skipped and reported.
- Legacy files stay untouched: `old.html`, `old.js`, `batch_receipts.py`, `requirements.txt`.
- Tests: `npm test` runs `node --test` (auto-discovers `tests/`); legacy suite `python batch_receipts.py --test` must keep passing (14/14).
- Commit messages: conventional style (`feat: ...`, `docs: ...`), one commit per task.

## Review Focus

1. PDF export of a large set (100+ entries with photos): progress indicator updates per photo ("Embedding photo 34/120…"), generation completes, and a single download fires at the end — pinned by Task 1's structural step (per-photo `onProgress` call inside the entry loop).
2. An entry whose photo blob is missing when building the PDF: the page renders metadata plus a "[no photo]" note; the export continues — pinned by Task 1's structural step (null-photo branch).
3. Restoring from a ZIP where an entry's `photoId` has no matching `photos/<id>.jpg`: the entry is imported with `photoId: null` and the summary reports the missing photo — pinned by Task 2's structural step.
4. XLSX export of an empty period (zero entries after filtering): the workbook has header-only sheets, no divide-by-zero in the % column — pinned by Task 1's unit test for `buildXlsxSheets([], [])`.
5. Offline first load after install: the service worker serves the app shell and all three CDN libraries from cache — pinned by Task 4's structural step (precache list contains every app asset + the three CDN URLs).

---

## File Structure

| File | Responsibility |
|---|---|
| `reports.js` (new) | Pure: `buildXlsxSheets`, `fitPhotoToWidth`, `reportFileName`. Browser: `blobToDataUrl`, `exportPdf`, `exportXlsx`. Global `SEReports`. |
| `backup.js` (new) | Pure: `serializeBackup`, `parseBackup`, `photoFileName`, `summarizeRestore`. Browser: `createBackupZip`, `restoreFromZip`. Global `SEBackup`. |
| `db.js` (modify) | Add `putCategory(cat)` — raw put used only by restore (bypasses the name-uniqueness check; duplicate ids are pre-filtered by the caller). |
| `index.html` (modify) | CDN + module script includes; Reports tab UI (date range, buttons, status); manifest/theme-color links; SW registration. |
| `app.js` (modify) | Report period state, `renderReports()`, export/backup/restore handlers, `downloadBlob` helper. |
| `styles.css` (append) | Reports section styles (append-only). |
| `manifest.json` (new) | PWA manifest. |
| `sw.js` (new) | Service worker: precache app shell + CDN assets. |
| `scripts/make-icons.js` (new) | One-shot Node script writing `icon-192.png` / `icon-512.png` (pure PNG encoder, deterministic bytes). |
| `tests/reports.test.js` (new) | Unit tests for reports.js pure helpers. |
| `tests/backup.test.js` (new) | Unit tests for backup.js pure helpers. |
| `tests/db.test.js` (modify) | One new test for `putCategory`. |
| `README.md` (modify) | Exports/backup/PWA sections + expanded QA checklist. |

---

### Task 1: reports.js — sheet builder, photo fit, PDF/XLSX export

**Files:**
- Create: `reports.js`
- Test: `tests/reports.test.js`

**Interfaces:**
- Consumes: `grandTotal`, `totalsByCategory`, `totalsByMonth` from aggregate.js (browser globals; in Node via `require`). `formatCents` from money.js (browser display only). `SEDB.getPhoto` (browser-only path).
- Produces (global `SEReports`):
  - `buildXlsxSheets(entries, categories) -> [{name, rows}]` — three sheets: `Entries`, `By Category`, `By Month`. Rows are arrays; row 0 is the header. Amount cells are numbers (cents/100); % cells are fractions.
  - `fitPhotoToWidth(photoW, photoH, maxW, maxH) -> {w, h, x}` — scaled to fit inside the box, never upscaled, horizontally centered (`x = (maxW - w)/2`).
  - `reportFileName(ext, from, to) -> string`
  - `blobToDataUrl(blob) -> Promise<string>` (browser-only)
  - `exportPdf({entries, categories, from, to, onProgress}) -> Promise<void>` (browser-only; downloads the file)
  - `exportXlsx({entries, categories, from, to}) -> Promise<void>` (browser-only; downloads the file)

Sheet rules (pinned):
- `Entries`: header `['Date','Description','Category','Amount']`; rows sorted date ascending, ties by `createdAt` ascending; category name resolved from `categories`, unknown id → `'(unknown)'`.
- `By Category`: header `['Category','Total','% of total']`; rows from `totalsByCategory` (total descending); `% of total` cell = `total / grandTotal` as a fraction.
- `By Month`: header `['Month','Total', ...categoryNames]` where `categoryNames` = names of categories with at least one entry in the set, sorted alphabetically; one row per month present, ascending; month/category cell = cents/100 or `null` when that month has no entries for that category.

- [ ] **Step 1: Write the failing tests**

Create `tests/reports.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert');
const { buildXlsxSheets, fitPhotoToWidth, reportFileName } = require('../reports.js');

const cats = [
  { id: 'c1', name: 'Food' },
  { id: 'c2', name: 'Travel' },
];
const entries = [
  { id: 'e1', amountCents: 1500, description: 'Lunch', categoryId: 'c1', date: '2026-10-05', createdAt: '2026-10-05T10:00:00Z', photoId: null },
  { id: 'e2', amountCents: 23000, description: 'Flight', categoryId: 'c2', date: '2026-10-12', createdAt: '2026-10-12T10:00:00Z', photoId: null },
  { id: 'e3', amountCents: 700, description: 'Groceries', categoryId: 'c1', date: '2026-11-01', createdAt: '2026-11-01T10:00:00Z', photoId: null },
  { id: 'e4', amountCents: 300, description: 'Coffee', categoryId: 'c1', date: '2026-11-03', createdAt: '2026-11-03T10:00:00Z', photoId: null },
];

test('buildXlsxSheets: Entries sheet is date-ascending with numeric amounts', () => {
  const [entriesSheet] = buildXlsxSheets(entries, cats);
  assert.strictEqual(entriesSheet.name, 'Entries');
  assert.deepStrictEqual(entriesSheet.rows[0], ['Date', 'Description', 'Category', 'Amount']);
  assert.deepStrictEqual(entriesSheet.rows.slice(1), [
    ['2026-10-05', 'Lunch', 'Food', 15],
    ['2026-10-12', 'Flight', 'Travel', 230],
    ['2026-11-01', 'Groceries', 'Food', 7],
    ['2026-11-03', 'Coffee', 'Food', 3],
  ]);
});

test('buildXlsxSheets: By Category totals descending with fraction percents', () => {
  const [, byCat] = buildXlsxSheets(entries, cats);
  assert.strictEqual(byCat.name, 'By Category');
  assert.deepStrictEqual(byCat.rows[0], ['Category', 'Total', '% of total']);
  assert.deepStrictEqual(byCat.rows[1], ['Travel', 230, 23000 / 25500]);
  assert.deepStrictEqual(byCat.rows[2], ['Food', 25, 2500 / 25500]);
});

test('buildXlsxSheets: By Month pivots present categories with null gaps', () => {
  const [, , byMonth] = buildXlsxSheets(entries, cats);
  assert.strictEqual(byMonth.name, 'By Month');
  assert.deepStrictEqual(byMonth.rows[0], ['Month', 'Total', 'Food', 'Travel']);
  assert.deepStrictEqual(byMonth.rows[1], ['2026-10', 245, 15, 230]);
  assert.deepStrictEqual(byMonth.rows[2], ['2026-11', 10, 10, null]);
});

test('buildXlsxSheets: empty input yields header-only sheets, no NaN', () => {
  const sheets = buildXlsxSheets([], []);
  assert.deepStrictEqual(sheets.map(s => s.name), ['Entries', 'By Category', 'By Month']);
  for (const s of sheets) {
    assert.strictEqual(s.rows.length, 1);
    for (const cell of s.rows[0]) assert.ok(typeof cell === 'string');
  }
});

test('fitPhotoToWidth: fits width, caps height, centers, never upscales', () => {
  assert.deepStrictEqual(fitPhotoToWidth(800, 600, 180, 160), { w: 180, h: 135, x: 0 });
  assert.deepStrictEqual(fitPhotoToWidth(400, 1600, 180, 160), { w: 40, h: 160, x: 70 });
  assert.deepStrictEqual(fitPhotoToWidth(100, 100, 180, 160), { w: 100, h: 100, x: 40 });
});

test('reportFileName: all-time and ranged names', () => {
  assert.strictEqual(reportFileName('pdf', null, null), 'simpleexpense-report-all.pdf');
  assert.strictEqual(reportFileName('xlsx', '2026-10-01', '2026-10-31'), 'simpleexpense-report-2026-10-01-to-2026-10-31.xlsx');
  assert.strictEqual(reportFileName('pdf', '2026-10-01', null), 'simpleexpense-report-2026-10-01-to-end.pdf');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../reports.js'`.

- [ ] **Step 3: Implement `reports.js`**

UMD structure like the other modules. Resolve the aggregate helpers at the top:

```js
const Agg = (typeof module !== 'undefined' && module.exports)
  ? require('./aggregate.js')
  : { filterByDateRange, grandTotal, totalsByCategory, totalsByMonth };
```

Pure functions per the sheet rules above. `fitPhotoToWidth`: `scale = Math.min(maxW / photoW, maxH / photoH, 1)`; round `w`, `h`, `x` to 2 decimals. `reportFileName(ext, from, to)`: both null → `simpleexpense-report-all.<ext>`; otherwise `simpleexpense-report-${from || 'begin'}-to-${to || 'end'}.<ext>`.

Browser-only:
- `blobToDataUrl(blob)`: FileReader `readAsDataURL`, resolve with the data URL string.
- `exportPdf({entries, categories, from, to, onProgress})`:
  - `const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });` A4 = 210×297 mm; margin 15 mm; content width 180 mm.
  - Page 1 (summary): header band — fill rect `(0, 0, 210, 18)` in `(44, 62, 80)` with white title "SimpleExpense Report"; below it: period line (`All time` or `${from} – ${to}`), entry-count line, then an accent row — fill rect in `(52, 152, 219)` with white text `Total: <formatCents(grandTotal(entries))>`; then a category table: header row (Category / Total) filled with the header color, data rows alternating white and `(245, 245, 245)`, text color `(51, 51, 51)`.
  - Then one page per entry, sorted date ascending (ties by createdAt): `doc.addPage()`; if the entry has a `photoId`: `SEDB.getPhoto(photoId)` → if non-null: `blobToDataUrl(blob)` → `fitPhotoToWidth(p.width, p.height, 180, 160)` → `doc.addImage(dataUrl, 'JPEG', 15 + fit.x, 20, fit.w, fit.h)`; call `onProgress(i, n)` where i/n counts only entries that have a photo (1-based); if `getPhoto` returns null or the entry has no `photoId`: draw the literal text `[no photo]` at the image position instead. Below the image area (y ≈ 200): date, description, category name, amount (`formatCents`) lines.
  - `doc.save(reportFileName('pdf', from, to))` — exactly once, after the loop.
- `exportXlsx({entries, categories, from, to})`:
  - `const wb = window.XLSX.utils.book_new();` for each sheet from `buildXlsxSheets`: `aoa_to_sheet(sheet.rows)`; set `ws['!cols']` widths (Entries `[12, 30, 16, 12]`; By Category `[16, 12, 12]`; By Month `[10, 12, ...12 per category column]`); assign number formats by iterating cells with row > 1: Entries column D `z = '#,##0.00'`; By Category column B `'#,##0.00'`, column C `'0.0%'`; By Month columns B onward `'#,##0.00'`.
  - `window.XLSX.writeFile(wb, reportFileName('xlsx', from, to))`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all prior tests plus the six new reports tests.

- [ ] **Step 5: Structural verification of browser-only paths**

Run: `node --check reports.js`
Then verify by reading the code (not by tests):
- `onProgress(i, n)` is called inside the per-entry loop, and i/n counts only entries that have a photo.
- The null-photo / no-photoId branch draws the literal text `[no photo]` and does not throw.
- `doc.save(...)` appears exactly once, after the loop.

- [ ] **Step 6: Commit**

```bash
git add reports.js tests/reports.test.js
git commit -m "feat: reports.js — XLSX sheet builder, photo fit, PDF/XLSX export"
```

---

### Task 2: backup.js — serialize/validate + ZIP backup/restore

**Files:**
- Create: `backup.js`
- Modify: `db.js` (add `putCategory`)
- Test: `tests/backup.test.js`
- Test: `tests/db.test.js` (one new test)

**Interfaces:**
- Consumes: `SEDB` (listCategories, listEntries, savePhoto, addEntry, putCategory — browser-only path). `window.JSZip` (browser-only).
- Produces (global `SEBackup`):
  - `SCHEMA_VERSION` — `1`
  - `serializeBackup(categories, entries, exportedAtIso) -> object` — `{ schemaVersion: 1, exportedAt, categories, entries }`; entries keep `photoId`, never contain blobs.
  - `parseBackup(text) -> {categories, entries}` — throws `Error('not a valid backup')` / `Error('unsupported schema version <n>')` on failure.
  - `photoFileName(photoId) -> 'photos/<id>.jpg'`
  - `summarizeRestore(added, skipped, missingPhotos) -> string`
  - `createBackupZip(categories, entries, photos) -> Promise<Blob>` (browser-only; `photos: [{id, blob}]`)
  - `restoreFromZip(file, onStatus) -> Promise<{added, skipped, missingPhotos}>` (browser-only)

Validation rules for `parseBackup` (pinned):
- `JSON.parse` succeeds and the result is a plain object → otherwise `not a valid backup`.
- `obj.schemaVersion === SCHEMA_VERSION` (strict equality) → otherwise `unsupported schema version <value>`.
- `categories` and `entries` are arrays → otherwise `not a valid backup`.
- Every category: `id` and `name` are non-empty strings.
- Every entry: `id` is a string; `amountCents` is an integer > 0; `description`, `categoryId`, `date`, `createdAt` are strings with `date` matching `/^\d{4}-\d{2}-\d{2}$/`; `photoId` is null or a string.
- Any violation → `not a valid backup`.

`summarizeRestore` format (pinned): `'Imported ' + added + ' entries'` + (skipped ? `, ${skipped} skipped (already present)` : '') + (missingPhotos ? `, ${missingPhotos} photos missing` : '').

- [ ] **Step 1: Write the failing tests**

Create `tests/backup.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert');
const SEBackup = require('../backup.js');

const cats = [{ id: 'c1', name: 'Food', createdAt: '2026-01-01T00:00:00Z' }];
const entries = [{
  id: 'e1', amountCents: 1500, description: 'Lunch', categoryId: 'c1',
  date: '2026-10-05', createdAt: '2026-10-05T10:00:00Z', photoId: 'p1',
}];

test('serializeBackup -> parseBackup round-trip', () => {
  const json = JSON.stringify(SEBackup.serializeBackup(cats, entries, '2026-11-28T00:00:00Z'));
  const back = SEBackup.parseBackup(json);
  assert.deepStrictEqual(back.categories, cats);
  assert.deepStrictEqual(back.entries, entries);
});

test('parseBackup rejects bad schema version', () => {
  const bad = JSON.stringify({ schemaVersion: 2, categories: [], entries: [] });
  assert.throws(() => SEBackup.parseBackup(bad), /unsupported schema version 2/);
});

test('parseBackup rejects malformed payloads', () => {
  assert.throws(() => SEBackup.parseBackup('nope'), /not a valid backup/);
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [], entries: 'x' })), /not a valid backup/);
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [], entries: [{ ...entries[0], amountCents: 12.5 }] })), /not a valid backup/);
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [{ id: 'c', name: '' }], entries: [] })), /not a valid backup/);
});

test('photoFileName maps id to zip path', () => {
  assert.strictEqual(SEBackup.photoFileName('abc'), 'photos/abc.jpg');
});

test('summarizeRestore formats the report line', () => {
  assert.strictEqual(SEBackup.summarizeRestore(120, 3, 0), 'Imported 120 entries, 3 skipped (already present)');
  assert.strictEqual(SEBackup.summarizeRestore(5, 0, 2), 'Imported 5 entries, 2 photos missing');
  assert.strictEqual(SEBackup.summarizeRestore(0, 0, 0), 'Imported 0 entries');
});
```

Append to `tests/db.test.js`:

```js
test('putCategory stores a raw record without the name-uniqueness check', async () => {
  await SEDB.addCategory({ name: 'dup-name' });
  const raw = { id: 'raw-1', name: 'DUP-NAME', createdAt: '2026-01-01T00:00:00Z' };
  await SEDB.putCategory(raw);
  const all = await SEDB.listCategories();
  assert.ok(all.some(c => c.id === 'raw-1'));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../backup.js'`; db test fails with `SEDB.putCategory is not a function`.

- [ ] **Step 3: Implement**

`db.js`: add inside the `SEDB` object:

```js
    async putCategory(cat) {
      const db = await open();
      await wrap(tx(db, 'categories', 'readwrite').put(cat));
    },
```

`backup.js`: UMD guard like the other modules. Pure functions per the rules above. Browser-only:
- `createBackupZip(categories, entries, photos)`: `new JSZip()`; `zip.file('backup.json', JSON.stringify(serializeBackup(categories, entries, new Date().toISOString())))`; for each photo `zip.file(photoFileName(p.id), p.blob)`; return `zip.generateAsync({ type: 'blob' })`.
- `restoreFromZip(file, onStatus)`:
  1. `const zip = await window.JSZip.loadAsync(file);`
  2. `const bj = zip.file('backup.json'); if (!bj) throw new Error('Not a SimpleExpense backup (missing backup.json)');`
  3. `const data = parseBackup(await bj.async('string'));` — validation happens before any IndexedDB access.
  4. Build a photo map: for zip files matching `/^photos\/.+\.jpg$/`, key = filename minus `photos/` and `.jpg`.
  5. `onStatus && onStatus('Importing…')`; load existing ids once: `catIds = Set(listCategories ids)`, `entryIds = Set(listEntries ids)`.
  6. Categories first: skip if `catIds.has(c.id)`, else `SEDB.putCategory(c)`.
  7. Entries: skip if `entryIds.has(e.id)` (count as skipped). Otherwise resolve the photo: if `e.photoId` is set and the photo map has that id → `blob = await f.async('blob')`, read dimensions via `createImageBitmap(blob)` (then `bmp.close()`), `SEDB.savePhoto(e.photoId, blob, w, h)`; if `e.photoId` is set but no file exists → `photoId = null`, missingPhotos++; `SEDB.addEntry({ ...e, photoId })`; count as added.
  8. Return `{ added, skipped, missingPhotos }`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all suites.

- [ ] **Step 5: Structural verification of browser-only paths**

Run: `node --check backup.js`
Then verify by reading the code (not by tests):
- `parseBackup` runs before any `SEDB.*` call in `restoreFromZip`.
- The missing-photo branch sets `photoId = null` and increments the missing counter (the entry is still imported).
- Duplicate-id entries are counted as skipped, never overwritten.

- [ ] **Step 6: Commit**

```bash
git add backup.js db.js tests/backup.test.js tests/db.test.js
git commit -m "feat: backup.js — ZIP backup/restore with validation; SEDB.putCategory"
```

---

### Task 3: Reports & backup UI wiring

**Files:**
- Modify: `index.html`
- Modify: `app.js`
- Modify: `styles.css` (append only)

**Interfaces:**
- Consumes: `SEReports.exportPdf/exportXlsx` (Task 1), `SEBackup.createBackupZip/restoreFromZip/summarizeRestore` (Task 2), existing `state.entries/state.categories`, `filterByDateRange`, `grandTotal`, `formatCents`, `SEDB.getPhoto`.
- Produces: DOM ids `report-from`, `report-to`, `report-all-time`, `report-summary`, `export-pdf-btn`, `export-xlsx-btn`, `backup-btn`, `restore-btn`, `restore-file`, `report-status`; app behavior for the four actions.

DOM contract (pinned): replace the contents of `#reports-placeholder` inside `#tab-reports` with:

```html
<h2>Reports</h2>
<div class="filter-row">
  <input type="date" id="report-from">
  <input type="date" id="report-to">
  <button id="report-all-time" class="btn-small">All time</button>
</div>
<p id="report-summary"></p>
<div class="export-actions">
  <button id="export-pdf-btn" class="btn-primary">Export PDF report</button>
  <button id="export-xlsx-btn" class="btn-primary">Export XLSX report</button>
  <button id="backup-btn" class="btn-primary">Backup (ZIP)</button>
  <button id="restore-btn" class="btn-primary">Restore (pick ZIP)</button>
  <input type="file" id="restore-file" accept=".zip,application/zip" hidden>
</div>
<p id="report-status" role="status"></p>
<h2>Categories</h2>
<form id="category-form"><!-- existing form unchanged --></form>
<ul id="category-list" class="cat-manage-list"></ul>
```

(The Categories subsection stays in the tab, no longer nested inside the placeholder div.)

Script includes in `<body>` end up as: money, aggregate, db, photos, then the three CDN scripts (jsPDF, SheetJS, JSZip — pinned URLs), then reports, backup, and finally app.

Behavior (pinned):
- `renderReports()`: rows = `filterByDateRange(state.entries, from, to)`; `#report-summary` text = `${rows.length} entries · ${formatCents(grandTotal(rows))} in period`, or `No entries in this period.` when empty. Called from `renderActive()` alongside `renderCategories()` for the reports tab. `change` listeners on `report-from` / `report-to` call `renderReports()`.
- `#report-all-time` clears both date inputs and re-renders.
- Export handler (`runExport(kind)`): if the filtered set is empty → `alert('No entries in the selected period.')` and stop. Set `#report-status` to `Preparing PDF…` / `Preparing XLSX…`; for PDF pass `onProgress: (i, n) => status.textContent = 'Embedding photo ' + i + '/' + n + '…'`; on success set status to `PDF saved — check your downloads.` / `XLSX saved — check your downloads.`; on failure clear status and `alert('Export failed: ' + err.message)`.
- Backup: collect unique photoIds from `state.entries`, load each via `SEDB.getPhoto` (skip nulls), `SEBackup.createBackupZip(state.categories, state.entries, photos)`, download via a new `downloadBlob(blob, name)` helper (object URL + anchor click + revoke after 10 s) as `simpleexpense-backup-<today YYYY-MM-DD>.zip` (local date). Status `Backup saved — check your downloads.`
- Restore: button → `confirm('Import entries, categories and photos from a backup ZIP?\nExisting items with the same id are skipped — nothing is overwritten.')` → click `#restore-file`; on change: `SEBackup.restoreFromZip(file, t => status.textContent = t)` → `alert(SEBackup.summarizeRestore(res.added, res.skipped, res.missingPhotos))` → `App.refresh()`; on failure clear status and `alert('Restore aborted: ' + err.message)`.

CSS append (append only, no legacy edits): `.export-actions { display: flex; flex-direction: column; gap: 8px; margin: 12px 0; }` and `#report-status { min-height: 1.2em; font-size: 0.9em; color: #555; }`.

- [ ] **Step 1: Structural baseline**

Run: `npm test`
Expected: PASS (40 tests) — baseline before UI changes.

- [ ] **Step 2: Implement HTML, app.js, CSS per the pinned contract above**

- [ ] **Step 3: Structural verification**

Run: `node --check app.js`
Verify by grep/read:
- All 10 new ids present exactly once in `index.html`.
- Script order in `index.html`: money → aggregate → db → photos → jspdf → xlsx → jszip → reports → backup → app.
- `renderReports` is called from `renderActive()` for the reports tab.
- The restore handler calls `SEBackup.restoreFromZip` and surfaces `summarizeRestore` output.
- No edits to legacy rules in `styles.css` (append-only).

- [ ] **Step 4: Run the full suite**

Run: `npm test`
Expected: PASS — 40 tests (no new unit tests; browser wiring verified structurally).

- [ ] **Step 5: Commit**

```bash
git add index.html app.js styles.css
git commit -m "feat: reports & backup UI — date range, PDF/XLSX export, ZIP backup/restore"
```

---

### Task 4: PWA — manifest, icons, service worker

**Files:**
- Create: `manifest.json`, `sw.js`, `scripts/make-icons.js`, `icon-192.png`, `icon-512.png`
- Modify: `index.html`

**Interfaces:**
- Consumes: nothing from earlier tasks (static assets only).
- Produces: an installable PWA; offline cache named `simpleexpense-v1`.

`manifest.json` (pinned exactly):

```json
{
  "name": "SimpleExpense",
  "short_name": "SimpleExpense",
  "description": "Local-only receipt expense tracker",
  "start_url": "./index.html",
  "display": "standalone",
  "background_color": "#f5f6f8",
  "theme_color": "#2c3e50",
  "icons": [
    { "src": "icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}
```

`scripts/make-icons.js` (pinned behavior): pure Node (`fs`, `zlib` only). Writes valid PNGs: signature + IHDR (8-bit RGB) + IDAT (`zlib.deflateSync` of scanlines, filter byte 0 per row) + IEND, with a correct CRC32 table. Drawing: background `#2c3e50`; a centered white rounded rectangle spanning 25%–75% width and 15%–85% height (rounded corners via per-pixel distance check); three horizontal gray `#8a97a5` bars inside as "text lines". Deterministic bytes; writes `icon-192.png` and `icon-512.png` to the repo root. Run once; the PNGs are committed.

`sw.js` (pinned): cache name `simpleexpense-v1`; precache list = `./`, `./index.html`, `./styles.css`, `./manifest.json`, `./icon-192.png`, `./icon-512.png`, `./money.js`, `./aggregate.js`, `./db.js`, `./photos.js`, `./reports.js`, `./backup.js`, `./app.js`, plus the three pinned CDN URLs. install → `caches.open(...).addAll(list)` + `skipWaiting`; activate → delete other caches + `clients.claim`; fetch → navigation requests network-first with `./index.html` cache fallback; other GETs cache-first, storing successful responses.

`index.html`: in `<head>` add `<link rel="manifest" href="manifest.json">`, `<meta name="theme-color" content="#2c3e50">`, `<link rel="apple-touch-icon" href="icon-192.png">`. At the end of `<body>`:

```html
<script>
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js');
  }
</script>
```

- [ ] **Step 1: Write `scripts/make-icons.js` and run it**

Run: `node scripts/make-icons.js`
Expected: creates `icon-192.png` and `icon-512.png`.

- [ ] **Step 2: Verify icon dimensions**

Run: `node -e "const fs=require('fs');for(const f of['icon-192.png','icon-512.png']){const b=fs.readFileSync(f);console.log(f,b.readUInt32BE(16),'x',b.readUInt32BE(20))}"`
Expected: `icon-192.png 192 x 192` and `icon-512.png 512 x 512`.

- [ ] **Step 3: Create `manifest.json` and `sw.js` per the pinned contents above**

- [ ] **Step 4: Wire `index.html` (head links + SW registration) per the pinned snippets above**

- [ ] **Step 5: Structural verification**

Run: `node --check sw.js`
Verify by grep/read:
- The `sw.js` precache list contains all 13 app assets and the three CDN URLs verbatim.
- `index.html` references `manifest.json`, `sw.js`, and both icons.

- [ ] **Step 6: Commit**

```bash
git add manifest.json sw.js scripts/make-icons.js icon-192.png icon-512.png index.html
git commit -m "feat: PWA — manifest, generated icons, offline service worker"
```

---

### Task 5: README + Phase 2 close-out

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: everything from Tasks 1–4.
- Produces: documentation matching shipped behavior; green full regression.

README changes (pinned):
- Features: add items for PDF report, XLSX report, ZIP backup/restore, installable/offline PWA.
- Data & Privacy: replace "Exports and backups arrive in Phase 2." with a sentence stating exports and ZIP backups are available and remain local.
- New sections after Photo Pipeline: **Reports & Exports** (PDF = summary page + one page per entry with photo, `[no photo]` note; XLSX = Entries / By Category / By Month sheets; date-range picker with All time), **Backup & Restore** (ZIP layout `backup.json` + `photos/<id>.jpg`; restore skips duplicate ids and reports them; nothing is overwritten), **PWA** (install from the browser menu; works offline after first load; requires http(s)).
- Manual QA checklist: keep items 1–10, add:
  11. Export PDF opens: summary page + per-entry pages + `[no photo]` case
  12. Export XLSX opens: three sheets, amounts number-formatted
  13. Backup ZIP contains `backup.json` + `photos/*.jpg`
  14. Wipe site data → restore from backup → entries/photos/categories back (duplicate ids skipped when re-restored)
  15. Install to home screen; reload offline — app shell + exports work
  16. Legacy `old.html` still works via double-click
- Development section: mention the new test files (`reports`, `backup`).

- [ ] **Step 1: Apply the README edits above**

- [ ] **Step 2: Full regression**

Run: `npm test`
Expected: PASS — all suites (money, aggregate, db, photos, reports, backup).
Run: `python batch_receipts.py --test`
Expected: `14 passed, 0 failed`.

- [ ] **Step 3: Final structural sweep**

Verify by git/read:
- `old.html`, `old.js`, `batch_receipts.py`, `requirements.txt` unchanged since the start of Phase 2.
- Every file listed in the spec's Files section exists.

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: README for reports, backup/restore, and PWA"
```
