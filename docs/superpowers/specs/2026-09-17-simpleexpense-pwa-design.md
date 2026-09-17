# SimpleExpense Rebuild — Single PWA Receipt Tracker (Design Spec)

Date: 2026-09-17
Status: Approved for planning

## Background

Today the project is a two-part flow: a web form (`index.html`/`app.js`) that downloads each
receipt photo with a structured filename (`YYYY_MM_DD_description_AMOUNT_CENT.jpg`), and a Python
script (`batch_receipts.py`) that later scans a folder of such files to produce a PDF. The web
app stores nothing — there is no database, no categories, no dashboard, and no way to see totals
without running the Python script.

This rebuild replaces that with **one app** that does everything: capture, metadata, categories,
live totals, PDF/XLSX reports, and backup — all client-side, local-only.

## Goals

- Take a receipt photo on the phone and attach metadata in one fast flow: amount, description,
  category, date, photo.
- A home view where total spending is visible at a glance (month / all-time, by category).
- Export a PDF report: summary page + one page per expense with its receipt photo embedded.
- Export an XLSX spending report: entries, by-category, by-month sheets, with date-range filter.
- Backup/restore everything (entries + photos) as a real ZIP file.
- Works offline, installable to the phone home screen (PWA).
- Photos are compressed on save; optional grayscale.

## Non-goals (YAGNI)

- No backend, no accounts, no cloud sync. Local-only storage; exports are the backup mechanism.
- No multi-currency, no budgets, no recurring expenses, no income tracking (expenses only).
- No OCR / auto-extraction of amounts from photos.
- No cross-device sync. Data lives in one browser on one device.

## Key decisions (from brainstorming)

| Question | Decision |
|---|---|
| Primary device | Phone, mobile-first |
| Data & backup | Local-only (IndexedDB) + export-as-backup (ZIP) |
| Categories | Fully user-defined (no presets) |
| Report content | Totals by category, monthly breakdown, date-range filtering |
| Excel format | Real `.xlsx` via SheetJS |
| Legacy pipeline | Retained, renamed to `old.html`/`old.js`; `batch_receipts.py` unchanged |
| Photo handling | Downscale to max side 1600px, JPEG q≈0.75, optional grayscale applied before save |

## Architecture

Static site, vanilla HTML/CSS/JS, no build step. Libraries via CDN: jsPDF, SheetJS (xlsx), JSZip.
Served from GitHub Pages (existing deployment) or any static server; PWA features require http(s),
so `file://` double-click is not a supported entry point for the new app (the legacy `old.html`
still works via `file://`).

### Files

```
index.html          → new app shell (was: moved to old.html)
app.js              → UI rendering, navigation, form handling (was: moved to old.js)
db.js               → IndexedDB wrapper: open, CRUD, iteration
photos.js           → canvas downscale / JPEG compress / grayscale pipeline
reports.js          → PDF (jsPDF) and XLSX (SheetJS) generation
backup.js           → ZIP backup/restore (JSZip)
styles.css          → shared stylesheet (legacy kept working; new app may add sections)
manifest.json       → PWA manifest (name, icon, display: standalone)
sw.js               → service worker: cache app shell + CDN assets for offline
README.md           → rewritten for new app; legacy usage section retained
old.html            → legacy web form (current index.html, unmodified)
old.js              → legacy app logic (current app.js, unmodified)
batch_receipts.py   → UNCHANGED
requirements.txt    → UNCHANGED
docs/               → specs/plans (unchanged structure)
```

Plain `<script>` includes (no ES modules) so the codebase stays dependency-free to run; pure
helpers are structured to be loadable by Node for unit tests (UMD-style export guard).

## Data model (IndexedDB)

Database name: `simpleexpense`, one object store per entity.

**entries**
- `id` — string UUID (key)
- `amountCents` — integer (cents; avoids float drift)
- `description` — string
- `categoryId` — string (required; entry creation blocks until a category exists)
- `date` — `YYYY-MM-DD` (user-editable, defaults to today)
- `createdAt` — ISO timestamp
- `photoId` — string|null (FK → photos)

**photos**
- `id` — string UUID (key)
- `blob` — the processed image blob (JPEG; grayscale if selected)
- `mime` — `image/jpeg`
- `width`, `height` — pixel dimensions after processing

**categories**
- `id` — string UUID (key)
- `name` — string (unique, case-insensitive)
- `createdAt` — ISO timestamp

Invariants:
- Deleting an entry deletes its photo blob (single transaction).
- Deleting a category is blocked if any entry references it (message explains; user must
  reassign or delete entries first). Renaming a category is allowed and updates all references
  by id (no data change needed).
- Amounts are always stored as integer cents; formatting (`1500.50`) happens only at display.

## Photo pipeline (`photos.js`)

Input: camera/gallery File (or existing photo on edit).
Steps, all on a canvas in one pass:
1. Load into `createImageBitmap`.
2. Scale so max(side) = 1600px (never upscale).
3. If grayscale toggle is on: convert to luminance gray.
4. `canvas.toBlob('image/jpeg', 0.75)`.

The processed blob is what gets stored — the original full-resolution capture is discarded.
Expected size: ~200–400 KB per photo from a modern phone camera.

UI: after capture, show preview of the *processed* result with a live grayscale toggle
(re-runs step 3–4 on the cached bitmap, no re-capture). User taps Save to proceed.

Storage guard: before saving, if `navigator.storage.estimate()` shows quota headroom under
~50 MB remaining, warn the user that storage is nearly full (non-blocking).

## Pages / UI

Single page, three tabs via bottom tab bar (mobile-first layout):

### Home (default tab)
- Total spent — large number, toggle: **This month** / **All time**.
- Per-category breakdown for the selected period: name, amount, simple proportional bar.
- Last 5 entries (description, date, amount); tap opens detail.
- Empty state: friendly prompt to add the first expense.

### Entries
- List, newest first. Filters: category dropdown, date range (from/to), text search on
  description.
- **Add entry form:**
  - Amount (numeric, required)
  - Description (text, required)
  - Category (dropdown of existing + "+ New category…" inline input)
  - Date (date input, default today)
  - Photo (camera/gallery capture, optional) → processed preview + grayscale toggle
- **Detail view** (tap an entry): full-size photo, all metadata, Edit, Delete (confirm dialog).
- Edit: same form pre-filled; replacing the photo re-runs the pipeline.

### Reports & backup
- Date-range picker (from/to; "all time" option).
- Buttons:
  - **Export PDF report**
  - **Export XLSX report**
  - **Backup (ZIP)**
  - **Restore (pick ZIP)**
- Categories management subsection: list, rename, delete (blocked while referenced, see
  invariants).

### Legacy link
Footer link "Legacy tool" → `old.html`.

## Exports (`reports.js`)

### PDF (jsPDF)
- Page 1 — summary: title, period, grand total, per-category totals table, entry count.
- Then one page per entry (period-filtered, date ascending): receipt photo scaled to fit page
  width (centered), below it: date, description, category, amount.
- Entries without a photo: page shows metadata plus a "[no photo]" note.
- Visual style follows the legacy script's scheme (dark blue-gray header, accent total row).
- Progress indicator during generation ("Embedding photo 34/120…"); generated as a single
  download at the end.

### XLSX (SheetJS)
One workbook, three sheets:
1. **Entries** — Date, Description, Category, Amount (number-formatted).
2. **By Category** — Category, Total, % of period total.
3. **By Month** — Month (YYYY-MM), Total, and per-category columns for months present.
Period-filtered by the selected date range.

### Backup / restore (`backup.js`, JSZip)
- **Backup ZIP** structure:
  ```
  backup.json            # schema version + categories + entries (amountCents, no blobs)
  photos/<photoId>.jpg   # one file per stored photo
  ```
- **Restore:** user picks a ZIP; app validates structure and schema version before touching
  IndexedDB. On success: imports everything. Conflict policy: entries with duplicate ids are
  skipped and reported ("Imported 120 entries, 3 skipped (already present)"). Restore never
  silently overwrites.
- Corrupt/foreign ZIP: abort with a clear message; existing data untouched.

## Error handling

- All IndexedDB operations wrapped; failures surface a visible error message (never silent).
- Export progress UI for long generations; a failed export leaves prior state intact.
- Photo pipeline failure (e.g., unsupported format): offer to save the entry without a photo.
- Corrupt photo on load: placeholder shown, entry and metadata remain usable.
- Destructive actions (delete entry, delete category, restore-import) always behind confirm
  dialogs showing what will happen.
- Quota exceeded on photo save: alert with suggestion to delete old entries or take a backup;
  entry save is retried without photo option offered.

## Testing

- Legacy: unchanged — `python batch_receipts.py --test` must keep passing.
- New JS unit tests (Node built-in test runner, `node --test tests/`):
  - money formatting (cents ↔ display string)
  - date-range filtering and aggregation (per-category totals, per-month totals)
  - backup.json serialization round-trip (pure function, no DOM)
  - filename/zip entry mapping for photos
- Pure helpers live in plain scripts with a UMD-style export guard so Node can `require` them.
- Manual QA checklist in README: add/edit/delete entry; camera capture → compression preview;
  grayscale toggle; all four exports open correctly; backup → wipe → restore round-trip;
  offline reload (PWA); legacy `old.html` still works.

## Out of scope / future ideas (not now)

- Recurring expenses, budgets, income
- OCR amount extraction
- Cloud sync / multi-device
- Bar charts beyond simple proportional bars
