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
- **Persistence** — offline-first; everything stored locally in IndexedDB

## Data & Privacy

Everything stays in the browser: entries, photos, and categories live in the IndexedDB database `simpleexpense`. Nothing is uploaded anywhere. Exports and backups arrive in Phase 2.

## Photo Pipeline

Receipt photos are processed before storage:

- Downscaled so the max side is ≤ 1600px
- Saved as JPEG at quality ≈ 0.75
- Optional grayscale (toggle before save)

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

Runs the Node.js unit tests for money, aggregation, the IndexedDB wrapper (against `fake-indexeddb`), and the photo pipeline.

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

## Testing

```bash
npm test
```

`npm test` runs `node --test`, which auto-discovers `tests/`.

## License

MIT
