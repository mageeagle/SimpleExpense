# SimpleExpense - Receipt Expense Tracker

A lightweight expense tracking application with receipt photo support. Track your spending, capture receipts as photos, and generate PDF reports.

## Quick Start

### 🌐 Live Demo (Web App)

Access the web app here: [https://mageeagle.github.io/SimpleExpense/](https://mageeagle.github.io/SimpleExpense/)

### 📱 Web App (Browser)

1. Open the live demo or `index.html` in your browser (Chrome recommended)
2. Enter amount and description
3. Optionally capture/select a receipt photo
4. Click "Save Entry" — the photo is saved to your device
5. Click "Export PDF" to download all records

> **Note:** The web app saves each receipt photo to your device with the naming format `YYYY_MM_DD_description_AMOUNT_CENT.jpg`

### 🐍 Python Batch Script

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

## Features

- **Add expenses** with amount, description, and optional receipt photo
- **Real-time total** calculation in the header
- **Photo capture** from camera or gallery on mobile devices
- **Delete entries** with confirmation
- **PDF export** of all entries with images
- **Offline-first** — works without internet after initial load
- **Persistent storage** using IndexedDB
- **Batch PDF generation** via Python script

## Project Structure

```
SimpleExpense/
├── index.html          # Main HTML file
├── styles.css          # Mobile-first CSS
├── app.js              # Application logic
├── batch_receipts.py   # Python PDF generator script
├── requirements.txt    # Python dependencies
├── README.md           # This file
├── docs/
│   └── superpowers/
│       ├── plans/      # Implementation plans
│       └── specs/      # Design specifications
└── .github/
    └── workflows/      # GitHub Actions
```

## Tech Stack

| Component | Technology |
|-----------|------------|
| Frontend | Vanilla JavaScript (ES6+) |
| Styling | CSS (mobile-first) |
| Storage | IndexedDB API |
| PDF (web) | jsPDF (CDN) |
| PDF (script) | fpdf2 (pip) |
| PDF compression | PyPDF2 (pip) |
| Image processing | PIL/Pillow |

## Development

### Run tests for Python script

```bash
python batch_receipts.py --test
```

### Manual testing

1. Open `index.html` in Chrome
2. Add entries with and without images
3. Verify total updates
4. Test delete functionality
5. Export PDF and verify contents
6. Run the Python script with sample receipt images

## License

MIT
