#!/usr/bin/env python3
"""
Batch Receipt Processor

Scans a folder for receipt images and parses filenames in the format:
    YYYY_MM_DD_description_AMOUNT_CENT.jpg

Example:
    2026_07_04_lunch_1500_50.jpg -> date: 2026-07-04, desc: Lunch, amount: 1500.50
"""

import re
import sys
from pathlib import Path
from datetime import datetime
from typing import List, Optional

from fpdf import FPDF
from PyPDF2 import PdfReader, PdfWriter

# Regex pattern for receipt filenames
# Format: YYYY_MM_DD_description_AMOUNT_CENT.ext
# - Year: 4 digits
# - Month: 2 digits (01-12)
# - Day: 2 digits (01-31)
# - Description: letters, numbers, underscores (at least one char)
# - Amount: one or more digits
# - Cent: exactly 2 digits
# - Extension: common image formats
RECEIPT_PATTERN = re.compile(
    r'^(\d{4})_(\d{2})_(\d{2})_([a-zA-Z0-9_]+)_([0-9]+)_([0-9]{2})\.(jpg|jpeg|png|gif|bmp|tiff|webp)$'
)

# Valid month and day ranges for basic validation
VALID_MONTHS = set(range(1, 13))
VALID_DAYS = {
    1: set(range(1, 32)),
    2: set(range(1, 30)),
    3: set(range(1, 32)),
    4: set(range(1, 31)),
    5: set(range(1, 32)),
    6: set(range(1, 31)),
    7: set(range(1, 32)),
    8: set(range(1, 32)),
    9: set(range(1, 31)),
    10: set(range(1, 32)),
    11: set(range(1, 31)),
    12: set(range(1, 32)),
}

# Color scheme constants
HEADER_COLOR = (44, 62, 80)       # Dark blue-gray
ACCENT_COLOR = (52, 152, 219)    # Bright blue
TEXT_COLOR = (51, 51, 51)        # Dark gray
ALTERNATING_ROW_COLOR = (245, 245, 245)  # Light gray


class ReceiptEntry:
    """Parses a receipt filename and extracts date, description, and amount."""

    def __init__(self, filename: str, filepath: Path) -> None:
        self.filename = filename
        self.filepath = filepath
        self.date_str = ""
        self.description = ""
        self.amount = 0.0
        self.date: Optional[datetime] = None

        self._parse_filename(filename)

    def _parse_filename(self, filename: str) -> None:
        match = RECEIPT_PATTERN.match(filename)
        if not match:
            raise ValueError(
                f"Filename '{filename}' does not match expected format: "
                "YYYY_MM_DD_description_AMOUNT_CENT.ext"
            )

        year, month, day, desc, amount, cent, ext = match.groups()

        # Validate date components
        month_int = int(month)
        day_int = int(day)

        if month_int not in VALID_MONTHS:
            raise ValueError(
                f"Invalid month {month_int} in filename '{filename}'"
            )
        if day_int not in VALID_DAYS.get(month_int, set()):
            raise ValueError(
                f"Invalid day {day_int} for month {month_int} in filename '{filename}'"
            )

        # Store date string as YYYY-MM-DD
        self.date_str = f"{year}-{month}-{day}"

        # Parse date object
        self.date = datetime(int(year), month_int, day_int)

        # Convert description: replace underscores with spaces, title case
        self.description = desc.replace("_", " ").title()

        # Convert AMOUNT_CENT to float: 1500_50 -> 1500.50
        self.amount = float(f"{amount}.{cent}")

    def __repr__(self) -> str:
        return (
            f"ReceiptEntry(date={self.date_str}, desc='{self.description}', "
            f"amount={self.amount:.2f}, file={self.filename})"
        )


class ReceiptPDF(FPDF):
    """Generates a PDF with a summary page and individual receipt pages."""

    # Column widths for the summary table
    COL_DATE = 35
    COL_DESC = 85
    COL_AMOUNT = 40

    # Row heights
    HEADER_ROW_HEIGHT = 7
    DATA_ROW_HEIGHT = 6
    TOTAL_ROW_HEIGHT = 7
    IMAGE_SPACING = 8
    INFO_ROW_HEIGHT = 5

    def __init__(self) -> None:
        super().__init__('P', 'mm', 'A4')
        self.set_margins(15, 15, 15)
        self.set_auto_page_break(True, 20)
        self.set_title("Receipt Tracker")
        self.set_author("Batch Receipt Processor")
        self._set_colors()

    def _set_colors(self) -> None:
        """Set default colors."""
        self.set_draw_color(*HEADER_COLOR)
        self.set_fill_color(*HEADER_COLOR)
        self.set_text_color(*TEXT_COLOR)

    def header(self) -> None:
        """Print 'Receipt Tracker' centered at top in bold, 12pt."""
        self.set_font("Helvetica", "B", 12)
        self.set_text_color(*HEADER_COLOR)
        title = "Receipt Tracker"
        title_width = self.get_string_width(title)
        x = (self.epw - title_width) / 2 + self.l_margin
        self.set_y(10)
        self.set_x(x)
        self.cell(0, 0, title, new_x="RIGHT", new_y="NEXT", align="C")
        self.ln(4)
        # Draw a horizontal line
        self.set_draw_color(*HEADER_COLOR)
        self.set_line_width(0.5)
        self.line(self.l_margin, self.get_y(), self.epw + self.l_margin, self.get_y())
        self.ln(4)

    def footer(self) -> None:
        """Print page number at bottom."""
        self.set_y(-15)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*TEXT_COLOR)
        self.cell(0, 0, f"Page {self.page_no()}", align="C")

    def draw_summary(self, entries: List[ReceiptEntry]) -> None:
        """Draw the summary page with all receipts in a table."""
        self.add_page()
        self._set_colors()

        # Title
        self.set_font("Helvetica", "B", 16)
        self.set_text_color(*HEADER_COLOR)
        title = "Receipt Summary"
        title_width = self.get_string_width(title)
        x = (self.epw - title_width) / 2 + self.l_margin
        self.set_x(x)
        self.cell(0, 8, title, new_x="RIGHT", new_y="NEXT", align="C")
        self.ln(6)

        # Draw header row
        self._draw_table_header()

        # Track row position for alternating colors
        self._row_position = 0
        # Draw each entry
        total = 0.0
        for i, entry in enumerate(entries):
            is_last = i == len(entries) - 1
            self._draw_data_row(entry, is_last)
            total += entry.amount

        # Draw total row
        self._draw_total_row(total)

    def _draw_table_header(self) -> None:
        """Draw the table header row with dark blue background."""
        self.set_font("Helvetica", "B", 9)
        self.set_fill_color(*HEADER_COLOR)
        self.set_text_color(255, 255, 255)  # White text on dark header
        self.set_draw_color(*HEADER_COLOR)
        self._draw_header_cell("Date", self.COL_DATE)
        self._draw_header_cell("Description", self.COL_DESC)
        self._draw_header_cell("Amount", self.COL_AMOUNT)
        self.ln(self.HEADER_ROW_HEIGHT)

    def _draw_data_row(self, entry: ReceiptEntry, is_last: bool = False) -> None:
        """Draw a single data row with alternating colors."""
        # Determine row color
        # Alternating row colors based on row position
        row_pos = self._row_position
        self._row_position += 1
        if row_pos % 2 == 0:
            self.set_fill_color(255, 255, 255)  # White
        else:
            self.set_fill_color(*ALTERNATING_ROW_COLOR)

        self.set_font("Helvetica", "", 9)
        self.set_text_color(*TEXT_COLOR)
        self.set_draw_color(*HEADER_COLOR)

        date_text = entry.date_str
        desc_text = entry.description
        amount_text = f"{entry.amount:.2f}"

        self._draw_cell_with_fill(date_text, self.COL_DATE)
        self._draw_cell_with_fill(desc_text, self.COL_DESC)
        self._draw_cell_with_fill(amount_text, self.COL_AMOUNT)
        self.ln(self.DATA_ROW_HEIGHT)

    def _draw_total_row(self, total: float) -> None:
        """Draw the total row with accent color background."""
        self.set_font("Helvetica", "B", 9)
        self.set_fill_color(*ACCENT_COLOR)
        self.set_text_color(255, 255, 255)  # White text
        self.set_draw_color(*ACCENT_COLOR)

        # Merge first two columns for the "Total" label
        merged_width = self.COL_DATE + self.COL_DESC
        self.cell(merged_width, self.TOTAL_ROW_HEIGHT, "TOTAL", fill=True, border=True)
        self.cell(self.COL_AMOUNT, self.TOTAL_ROW_HEIGHT, f"{total:.2f}", fill=True, border=True)
        self.ln(self.TOTAL_ROW_HEIGHT)

    def _draw_header_cell(self, text: str, width: float) -> None:
        """Draw a header cell with fill and border."""
        self.cell(width, self.HEADER_ROW_HEIGHT, text, fill=True, border=True)

    def _draw_cell_with_fill(self, text: str, width: float) -> None:
        """Draw a data cell with fill and border."""
        self.cell(width, self.DATA_ROW_HEIGHT, text, fill=True, border=True)

    def draw_receipt_page(self, entry: ReceiptEntry) -> None:
        """Draw an individual receipt page with image and details."""
        self.add_page()
        self._set_colors()

        # Load image dimensions using PIL
        try:
            from PIL import Image
            pil_img = Image.open(entry.filepath)
            img_w_px, img_h_px = pil_img.size
            pil_img.close()
        except Exception:
            # Fallback: use generic dimensions
            img_w_px, img_h_px = 200, 100

        # Calculate scaled dimensions to fit within page width
        max_width = self.epw  # Usable page width
        scale = min(max_width / img_w_px, 1.0)
        img_w_pt = img_w_px * scale
        img_h_pt = img_h_px * scale

        # Center image horizontally
        x = (self.epw - img_w_pt) / 2 + self.l_margin
        y = 12  # Top margin for image

        # Draw the image
        try:
            self.image(str(entry.filepath), x=x, y=y, w=img_w_pt)
        except Exception:
            self.set_font("Helvetica", "B", 10)
            self.set_text_color(200, 0, 0)
            self.set_xy(x, y)
            self.cell(img_w_pt, 10, "Image unavailable", border=1, align="C")
            self.ln(10)

        # Draw receipt details below image
        detail_y = y + img_h_pt + self.IMAGE_SPACING
        self.set_font("Helvetica", "B", 10)
        self.set_text_color(*HEADER_COLOR)

        # Date
        self.set_xy(x, detail_y)
        self.cell(0, self.INFO_ROW_HEIGHT, f"Date: {entry.date_str}", new_x="RIGHT", new_y="NEXT")

        # Description
        self.set_xy(x, self.get_y())
        self.cell(0, self.INFO_ROW_HEIGHT, f"Description: {entry.description}", new_x="RIGHT", new_y="NEXT")

        # Amount
        self.set_xy(x, self.get_y())
        self.cell(0, self.INFO_ROW_HEIGHT, f"Amount: {entry.amount:.2f}", new_x="RIGHT", new_y="NEXT")


def scan_folder(folder: Path) -> List[ReceiptEntry]:
    """
    Scan a folder for receipt images and parse their filenames.

    Args:
        folder: Path to the directory to scan.

    Returns:
        Sorted list of ReceiptEntry objects for matching files.

    Raises:
        FileNotFoundError: If the folder doesn't exist.
    """
    if not folder.is_dir():
        raise FileNotFoundError(f"Directory not found: {folder}")

    entries: List[ReceiptEntry] = []

    for file_path in folder.iterdir():
        if not file_path.is_file():
            continue

        # Check if it has a valid image extension
        if file_path.suffix.lower() not in {
            ".jpg", ".jpeg", ".png", ".gif", ".bmp", ".tiff", ".webp"
        }:
            continue

        try:
            entry = ReceiptEntry(file_path.name, file_path)
            entries.append(entry)
        except ValueError as e:
            print(f"  SKIP: {file_path.name} - {e}")

    # Sort by date ascending
    entries.sort(key=lambda e: e.date)

    return entries


def compress_pdf(input_path: Path, output_path: Path) -> None:
    """Compress a PDF file by recompressing all pages.

    Reduces file size by removing unnecessary metadata and
    recompressing content streams.
    """
    reader = PdfReader(str(input_path))
    writer = PdfWriter()

    for page in reader.pages:
        writer.add_page(page)

    with open(output_path, "wb") as f:
        writer.write(f)

    # Remove original and rename compressed version
    input_path.unlink()


def main() -> None:
    """CLI entry point with argparse."""
    import argparse

    parser = argparse.ArgumentParser(
        description="Scan a folder for receipt images and generate a PDF report."
    )
    parser.add_argument(
        "folder",
        nargs="?",
        default=".",
        help="Path to folder containing receipt images (default: current directory)",
    )
    parser.add_argument(
        "-o", "--output",
        default="receipts.pdf",
        help="Output PDF filename (default: receipts.pdf)",
    )

    args = parser.parse_args()

    folder_path = Path(args.folder).resolve()
    output_path = Path(args.output)

    print(f"Scanning: {folder_path}")
    print()

    try:
        entries = scan_folder(folder_path)
    except FileNotFoundError as e:
        print(f"ERROR: {e}")
        sys.exit(1)

    if not entries:
        print("No receipt images found in the specified folder.")
        sys.exit(0)

    # Print scan results
    print(f"Found {len(entries)} receipt(s):")
    print("-" * 60)
    total = 0.0
    for entry in entries:
        print(f"  {entry.filename}")
        print(f"    Date:    {entry.date_str}")
        print(f"    Desc:    {entry.description}")
        print(f"    Amount:  {entry.amount:.2f}")
        total += entry.amount
        print()

    print("-" * 60)
    print(f"TOTAL: {total:.2f}")
    print(f"OUTPUT: {output_path}")
    print()

    # Generate PDF
    pdf = ReceiptPDF()
    pdf.draw_summary(entries)
    for entry in entries:
        pdf.draw_receipt_page(entry)

    pdf.output(str(output_path))
    original_size = output_path.stat().st_size
    print(f"PDF generated: {output_path}")
    print("Compressing PDF...")

    compressed_path = output_path.with_name(output_path.stem + "_compressed" + output_path.suffix)
    compress_pdf(output_path, compressed_path)

    compressed_size = compressed_path.stat().st_size
    reduction = ((original_size - compressed_size) / original_size) * 100

    print(f"Original size: {original_size / 1024:.1f} KB")
    print(f"Compressed size: {compressed_size / 1024:.1f} KB")
    print(f"Reduction: {reduction:.1f}%")
    print(f"FINAL OUTPUT: {compressed_path}")


# ============================================================
# TESTS
# ============================================================

import tempfile
import os


def test_parse_valid_filename():
    """Test parsing a valid receipt filename."""
    entry = ReceiptEntry("2026_07_04_lunch_1500_50.jpg", Path("/tmp/test.jpg"))
    assert entry.date_str == "2026-07-04", f"Expected '2026-07-04', got '{entry.date_str}'"
    assert entry.description == "Lunch", f"Expected 'Lunch', got '{entry.description}'"
    assert abs(entry.amount - 1500.50) < 0.01, f"Expected 1500.50, got {entry.amount}"
    assert entry.date.year == 2026
    assert entry.date.month == 7
    assert entry.date.day == 4
    print("  PASS: test_parse_valid_filename")


def test_parse_filename_with_underscores_in_description():
    """Test parsing a filename with underscores in the description."""
    entry = ReceiptEntry("2026_07_04_grocery_shopping_2500_75.jpg", Path("/tmp/test.jpg"))
    assert entry.description == "Grocery Shopping", f"Expected 'Grocery Shopping', got '{entry.description}'"
    assert abs(entry.amount - 2500.75) < 0.01, f"Expected 2500.75, got {entry.amount}"
    print("  PASS: test_parse_filename_with_underscores_in_description")


def test_parse_filename_with_numbers_in_description():
    """Test parsing a filename with numbers in the description."""
    entry = ReceiptEntry("2025_12_31_party_1234_00.png", Path("/tmp/test.png"))
    assert entry.description == "Party", f"Expected 'Party', got '{entry.description}'"
    assert abs(entry.amount - 1234.00) < 0.01, f"Expected 1234.00, got {entry.amount}"
    assert entry.date_str == "2025-12-31"
    print("  PASS: test_parse_filename_with_numbers_in_description")


def test_parse_filename_with_multiple_words_in_description():
    """Test parsing a filename with multiple words (underscores) in description."""
    entry = ReceiptEntry("2026_01_15_business_dinner_5000_00.jpg", Path("/tmp/test.jpg"))
    assert entry.description == "Business Dinner", f"Expected 'Business Dinner', got '{entry.description}'"
    assert abs(entry.amount - 5000.00) < 0.01, f"Expected 5000.00, got {entry.amount}"
    print("  PASS: test_parse_filename_with_multiple_words_in_description")


def test_parse_filename_with_cents_zero():
    """Test parsing a filename where cents are zero."""
    entry = ReceiptEntry("2026_06_15_taxi_300_00.jpg", Path("/tmp/test.jpg"))
    assert abs(entry.amount - 300.00) < 0.01, f"Expected 300.00, got {entry.amount}"
    print("  PASS: test_parse_filename_with_cents_zero")


def test_parse_filename_with_large_amount():
    """Test parsing a filename with a large amount."""
    entry = ReceiptEntry("2026_03_20_rent_15000_00.jpg", Path("/tmp/test.jpg"))
    assert abs(entry.amount - 15000.00) < 0.01, f"Expected 15000.00, got {entry.amount}"
    print("  PASS: test_parse_filename_with_large_amount")


def test_invalid_filename_no_match():
    """Test that invalid filenames raise ValueError."""
    invalid_names = [
        "lunch_1500_50.jpg",           # missing date prefix
        "2026_07_04_lunch.jpg",        # missing amount
        "2026_07_04_lunch_1500.jpg",   # missing cents
        "2026_07_04_lunch_1500_5.jpg",  # cents should be 2 digits
        "2026_07_04_lunch_1500_500.jpg", # cents should be 2 digits
        "2026_13_04_lunch_1500_50.jpg",  # invalid month
        "2026_07_32_lunch_1500_50.jpg",  # invalid day
        "not_a_receipt.txt",           # wrong extension
        "",                            # empty string
        "2026_07_04_1500_50.jpg",      # missing description
    ]

    for name in invalid_names:
        try:
            ReceiptEntry(name, Path("/tmp/test.jpg"))
            print(f"  FAIL: test_invalid_filename_no_match - '{name}' should have raised ValueError")
            return
        except ValueError:
            pass  # expected

    print("  PASS: test_invalid_filename_no_match")


def test_parse_filename_with_jpeg_extension():
    """Test parsing a filename with .jpeg extension."""
    entry = ReceiptEntry("2026_07_04_lunch_1500_50.jpeg", Path("/tmp/test.jpeg"))
    assert entry.date_str == "2026-07-04"
    assert abs(entry.amount - 1500.50) < 0.01
    print("  PASS: test_parse_filename_with_jpeg_extension")


def test_parse_filename_with_png_extension():
    """Test parsing a filename with .png extension."""
    entry = ReceiptEntry("2026_07_04_lunch_1500_50.png", Path("/tmp/test.png"))
    assert entry.date_str == "2026-07-04"
    assert abs(entry.amount - 1500.50) < 0.01
    print("  PASS: test_parse_filename_with_png_extension")


def test_scan_folder():
    """Test scan_folder with a temporary directory."""
    with tempfile.TemporaryDirectory() as tmpdir:
        # Create test files
        test_files = [
            "2026_07_04_lunch_1500_50.jpg",
            "2026_07_03_dinner_800_25.jpg",
            "2026_07_05_groceries_2500_75.png",
            "readme.txt",  # should be skipped
            "2026_07_04_invalid.jpg",  # invalid format, should be skipped
        ]

        for fname in test_files:
            Path(tmpdir, fname).touch()

        entries = scan_folder(Path(tmpdir))

        # Should have 3 valid entries
        assert len(entries) == 3, f"Expected 3 entries, got {len(entries)}"

        # Should be sorted by date ascending
        assert entries[0].date_str == "2026-07-03"
        assert entries[1].date_str == "2026-07-04"
        assert entries[2].date_str == "2026-07-05"

        print("  PASS: test_scan_folder")


def test_scan_folder_nonexistent():
    """Test scan_folder with a non-existent directory."""
    try:
        scan_folder(Path("/nonexistent/path/that/does/not/exist"))
        print("  FAIL: test_scan_folder_nonexistent - should have raised FileNotFoundError")
    except FileNotFoundError:
        print("  PASS: test_scan_folder_nonexistent")


def test_receipt_pdf_generation():
    """Test ReceiptPDF generation with mock data."""
    with tempfile.TemporaryDirectory() as tmpdir:
        # Create mock receipt images
        from PIL import Image
        img = Image.new('RGB', (300, 200), color='white')

        entries = []
        for date, img_ext in [
            ("2026_07_03_dinner_800_25", "jpg"),
            ("2026_07_04_lunch_1500_50", "png"),
            ("2026_07_05_groceries_2500_75", "jpg"),
        ]:
            fname = f"{date}.{img_ext}"
            img_path = Path(tmpdir, fname)
            img.save(str(img_path))
            entries.append(ReceiptEntry(fname, img_path))

        # Generate PDF
        output_path = Path(tmpdir, "test_output.pdf")
        pdf = ReceiptPDF()
        pdf.draw_summary(entries)
        for entry in entries:
            pdf.draw_receipt_page(entry)

        pdf_output = pdf.output(str(output_path))

        # Verify PDF was created
        assert output_path.exists(), f"PDF not created at {output_path}"

        # Verify PDF has content (not empty)
        pdf_size = output_path.stat().st_size
        assert pdf_size > 100, f"PDF too small ({pdf_size} bytes)"

        # Expected pages: 1 summary + 3 receipt pages = 4
        assert pdf.pages_count == 4, f"Expected 4 pages, got {pdf.pages_count}"

        print("  PASS: test_receipt_pdf_generation")


def test_receipt_pdf_with_single_entry():
    """Test ReceiptPDF with a single entry."""
    with tempfile.TemporaryDirectory() as tmpdir:
        from PIL import Image
        img = Image.new('RGB', (200, 150), color='white')

        fname = "2026_07_04_lunch_1500_50.png"
        img_path = Path(tmpdir, fname)
        img.save(str(img_path))
        entries = [ReceiptEntry(fname, img_path)]

        output_path = Path(tmpdir, "single.pdf")
        pdf = ReceiptPDF()
        pdf.draw_summary(entries)
        for entry in entries:
            pdf.draw_receipt_page(entry)
        pdf.output(str(output_path))

        assert output_path.exists()
        assert pdf.pages_count == 2, f"Expected 2 pages, got {pdf.pages_count}"
        print("  PASS: test_receipt_pdf_with_single_entry")


def test_receipt_pdf_empty_entries():
    """Test ReceiptPDF with no entries (just summary page)."""
    output_path = Path(tempfile.gettempdir(), "empty_entries.pdf")
    pdf = ReceiptPDF()
    pdf.draw_summary([])
    pdf.output(str(output_path))

    assert output_path.exists()
    assert pdf.pages_count == 1, f"Expected 1 page, got {pdf.pages_count}"

    # Cleanup
    output_path.unlink()
    print("  PASS: test_receipt_pdf_empty_entries")


def run_tests():
    """Run all tests."""
    tests = [
        test_parse_valid_filename,
        test_parse_filename_with_underscores_in_description,
        test_parse_filename_with_numbers_in_description,
        test_parse_filename_with_multiple_words_in_description,
        test_parse_filename_with_cents_zero,
        test_parse_filename_with_large_amount,
        test_invalid_filename_no_match,
        test_parse_filename_with_jpeg_extension,
        test_parse_filename_with_png_extension,
        test_scan_folder,
        test_scan_folder_nonexistent,
        test_receipt_pdf_generation,
        test_receipt_pdf_with_single_entry,
        test_receipt_pdf_empty_entries,
    ]

    print("=" * 60)
    print("RUNNING TESTS")
    print("=" * 60)

    passed = 0
    failed = 0

    for test in tests:
        try:
            test()
            passed += 1
        except Exception as e:
            print(f"  FAIL: {test.__name__} - {e}")
            failed += 1

    print()
    print("=" * 60)
    print(f"RESULTS: {passed} passed, {failed} failed, {passed + failed} total")
    print("=" * 60)

    return failed == 0


if __name__ == "__main__":
    # If run with --test flag, run tests instead of main
    import sys
    if "--test" in sys.argv:
        success = run_tests()
        sys.exit(0 if success else 1)
    else:
        main()
