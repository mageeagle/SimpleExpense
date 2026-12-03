# SimpleExpense - Receipt Expense Tracker

A one-app receipt tracker: a local-only, PWA-ready web app for tracking expenses with receipt photos. No account, no server — everything stays on your device.

## Quick Start

The rebuilt app needs an `http(s)` origin (PWA/IndexedDB features are not available from `file://`). Open it via the GitHub Pages live URL or any static server:

### Live Demo (Web App)

Access the web app here: [https://mageeagle.github.io/SimpleExpense/](https://mageeagle.github.io/SimpleExpense/)

### Local (any static server)

```bash
python -m http.server
```

Then open `http://localhost:8000/index.html` in your browser (Chrome recommended).

> **Note:** Double-clicking `index.html` (`file://`) is **not** supported by the new app. The legacy `old.html` still works via double-click — see [Legacy](#legacy).

## Features

- **Capture + compress** — receipt photos taken from camera or gallery, downscaled before storage
- **Grayscale** — optional desaturation of receipts before saving
- **Categories** — add, rename, delete (delete blocked while a category is in use)
- **Dashboard** — month vs all-time totals, per-category bars, recent entries
- **Filters** — by category, date range, search text; combinable
- **Delete controls** — per-row × next to each entry, and a Delete all button (wipes entries + photos, keeps categories)
- **Global currency** — one editable currency for the whole database (select in the header); shown on every amount, in PDF reports, and in backups
- **PDF report** — summary page plus one page per entry (receipt photo included, or `[no photo]`)
- **XLSX report** — Entries / By Category / By Month sheets
- **Backup & restore** — full ZIP backup (entries, categories, photos, settings) and restore from a ZIP
- **Installable PWA** — add to home screen; works offline after the first load
- **Persistence** — offline-first; everything stored locally in IndexedDB

## Data & Privacy

Everything stays in the browser: entries, photos, and categories live in the IndexedDB database `simpleexpense`. Nothing is uploaded anywhere. Exports (PDF/XLSX) and ZIP backups are available and remain local — they are downloaded to your device, never sent anywhere.

## Photo Pipeline

Receipt photos are processed before storage:

- Downscaled so the max side is ≤ 1600px
- Saved as JPEG at quality ≈ 0.75
- Optional grayscale (toggle before save)

## Reports & Exports

The Reports tab has a date-range picker with an **All time** button that scopes both exports:

- **Export PDF report** — page 1 is a summary (period, active currency, entry count, grand total, per-category table), followed by one page per entry with its receipt photo (or a `[no photo]` note) and date/description/category/amount. Amounts are formatted in the active currency.
- **Export XLSX report** — three sheets: **Entries** (date, description, category, amount), **By Category** (total and % of total), **By Month** (monthly totals broken down by category). Amounts stay number-formatted and locale-neutral (no currency symbol).

Files download as `simpleexpense-report-all.pdf` / `.xlsx`, or `simpleexpense-report-<from>-to-<to>.pdf` / `.xlsx` when a range is set.

**Currency symbols in PDFs:** jsPDF's built-in fonts only cover the WinAnsi character set, so five currencies in the app's list — ₹ (INR), ₩ (KRW), ฿ (THB), ₱ (PHP), and ₫ (VND) — render their symbols incorrectly in PDF reports. Everything else (the `Currency:` line, XLSX exports, and the app UI) is unaffected.

## Backup & Restore

- **Backup (ZIP)** downloads a ZIP containing `backup.json` (schema version, export timestamp, settings, categories, entries) plus every receipt photo as `photos/<id>.jpg`. The `settings` field carries the active currency.
- **Restore** picks a backup ZIP, validates it, and imports entries, categories, and photos. Existing items with the same id are skipped — nothing is overwritten — and a summary alert reports how many were imported, skipped, and missing. A backup that includes currency settings restores them; restoring a pre-currency backup leaves the current currency unchanged.

## Known Limitations

- Changing the currency while the detail modal is open leaves the old symbol until the modal is closed and reopened.

## PWA

SimpleExpense is installable from the browser menu (Chrome/Edge → "Install app" / add to home screen) and works offline after the first load: the service worker (`sw.js`) precaches the app shell plus the three pinned CDN libraries (jsPDF, SheetJS, JSZip). Like the rest of the app, it requires an `http(s)` origin — `file://` is not supported.

## Legacy

The pre-rebuild app is preserved as `old.html` (+ `old.js`) and works exactly as before, including via double-click (`file://`).

### Web App (Browser)

1. Open `old.html` in your browser (Chrome recommended)
2. Enter amount and description
3. Optionally capture/select a receipt photo
4. Click "Save Entry" — the photo is saved to your device
5. Click "Export PDF" to download all records

> **Note:** The web app saves each receipt photo to your device with the naming format `YYYY_MM_DD_description_AMOUNT_CENT.jpg`

### Python Batch Script

Generate a PDF report from receipt images in a folder:

```bash
# Install dependencies
pip install -r requirements.txt

# Generate PDF from current directory
python batch_receipts.py

# From specific folder
python batch_receipts.py /path/to/receipts

# Custom output filename
python batch_receipts.py . -o report.pdf

# Run tests
python batch_receipts.py --test
```

**Image naming format:** `YYYY_MM_DD_description_AMOUNT_CENT.jpg`

Examples:
- `2026_07_04_lunch_1500_50.jpg` → Lunch, 1500.50
- `2026_07_04_groceries_2500_75.jpg` → Groceries, 2500.75

**Output:** The script generates a PDF with:
- **Page 1:** Summary table of all receipts with total amount
- **Each subsequent page:** Receipt image + date/description/amount
- **Compression:** Automatically compresses the output PDF and saves as `{name}_compressed.pdf`

## Development

### Unit Tests

```bash
npm test
```

Runs the Node.js unit tests for money, aggregation, the IndexedDB wrapper (against `fake-indexeddb`), the photo pipeline, the report helpers (`tests/reports.test.js`), and the backup helpers (`tests/backup.test.js`).

### Manual QA Checklist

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
11. Export PDF opens: summary page + per-entry pages + `[no photo]` case
12. Export XLSX opens: three sheets, amounts number-formatted
13. Backup ZIP contains `backup.json` + `photos/*.jpg`
14. Wipe site data → restore from backup → entries/photos/categories back (duplicate ids skipped when re-restored)
15. Install to home screen; reload offline — app shell + exports work
16. Legacy `old.html` still works via double-click
17. Per-row × on an entry row deletes it (photo record gone too) without opening the modal
18. Delete all wipes every entry + photo, keeps categories
19. Detail modal on a phone: photo, details, and buttons all visible and reachable
20. Currency select in header: change it → all amounts re-render with the new symbol; persists across reload
21. PDF report shows formatted amounts plus a `Currency:` line
22. Backup ZIP's `backup.json` contains `settings`; restoring an old backup does not change the current currency
23. Tall receipt in the entry modal: preview stays ≤ half the screen tall, Save reachable without scrolling through the image
24. Tap-to-zoom: tapping a receipt opens full-size view; tap backdrop or press Escape closes it; page behind doesn't scroll
25. Escape / backdrop tap close both modals; focus returns to the button or row that opened them
26. Seven or more categories: every dot and bar has a distinct color from the six-color palette (seventh cycles back to green)
27. Modal open/close animation is subtle; with `prefers-reduced-motion` set, modals appear instantly
28. App works offline after the `simpleexpense-v4` cache update (install → reload offline → shell + photos render)
29. Sort dropdown reorders the entry list (newest/oldest/largest/smallest/category A–Z); the choice survives a page reload
30. Add-expense modal: fields stack in one aligned column; "Receipt photo", the filename, and the Browse button sit in one vertically centered row (picking a file shows its name there); grayscale is pre-checked

## Testing

```bash
npm test
```

`npm test` runs `node --test`, which auto-discovers `tests/`.

## License

MIT
