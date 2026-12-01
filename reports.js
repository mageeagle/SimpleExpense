// Report export: pure sheet/fit/name helpers + browser-only PDF/XLSX export.
(function () {
  const Agg = (typeof module !== 'undefined' && module.exports)
    ? require('./aggregate.js')
    : { filterByDateRange, grandTotal, totalsByCategory, totalsByMonth };

  function sortEntriesAsc(entries) {
    return [...entries].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1
        : a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);
  }

  function categoryNameOf(id, categories) {
    const c = categories.find(c => c.id === id);
    return c ? c.name : '(unknown)';
  }

  function buildEntriesSheet(entries, categories) {
    const rows = [['Date', 'Description', 'Category', 'Amount']];
    for (const e of sortEntriesAsc(entries)) {
      rows.push([e.date, e.description, categoryNameOf(e.categoryId, categories), e.amountCents / 100]);
    }
    return { name: 'Entries', rows };
  }

  function buildByCategorySheet(entries, categories) {
    const total = Agg.grandTotal(entries);
    const rows = [['Category', 'Total', '% of total']];
    for (const c of Agg.totalsByCategory(entries, categories)) {
      rows.push([c.name, c.total / 100, c.total / total]);
    }
    return { name: 'By Category', rows };
  }

  function buildByMonthSheet(entries, categories) {
    // Categories present in the set (by id), names sorted alphabetically.
    const present = new Map(); // categoryId -> name
    for (const e of entries) {
      if (!present.has(e.categoryId)) present.set(e.categoryId, categoryNameOf(e.categoryId, categories));
    }
    const cats = [...present.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const sums = new Map(); // `${month}|${categoryId}` -> cents
    for (const e of entries) {
      const key = e.date.slice(0, 7) + '|' + e.categoryId;
      sums.set(key, (sums.get(key) || 0) + e.amountCents);
    }
    const rows = [['Month', 'Total', ...cats.map(c => c[1])]];
    for (const m of Agg.totalsByMonth(entries)) {
      const row = [m.month, m.total / 100];
      for (const [id] of cats) {
        const cents = sums.get(m.month + '|' + id);
        row.push(cents == null ? null : cents / 100);
      }
      rows.push(row);
    }
    return { name: 'By Month', rows };
  }

  function buildXlsxSheets(entries, categories) {
    return [
      buildEntriesSheet(entries, categories),
      buildByCategorySheet(entries, categories),
      buildByMonthSheet(entries, categories),
    ];
  }

  function fitPhotoToWidth(photoW, photoH, maxW, maxH) {
    const scale = Math.min(maxW / photoW, maxH / photoH, 1);
    const r = v => Math.round(v * 100) / 100;
    const w = r(photoW * scale);
    const h = r(photoH * scale);
    return { w, h, x: r((maxW - w) / 2) };
  }

  function reportFileName(ext, from, to) {
    if (!from && !to) return 'simpleexpense-report-all.' + ext;
    return `simpleexpense-report-${from || 'begin'}-to-${to || 'end'}.${ext}`;
  }

  // ---- Browser-only ----

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function exportPdf({ entries, categories, from, to, currency, onProgress }) {
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const MARGIN = 15;
    const CONTENT_W = 180; // A4 width (210 mm) minus both margins

    // Page 1: summary.
    doc.setFillColor(44, 62, 80);
    doc.rect(0, 0, 210, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    doc.text('SimpleExpense Report', MARGIN, 12);

    let y = 30;
    doc.setTextColor(51, 51, 51);
    doc.setFontSize(11);
    doc.text(from || to ? `${from || 'begin'} – ${to || 'end'}` : 'All time', MARGIN, y);
    y += 7;
    doc.text('Currency: ' + currency, MARGIN, y);
    y += 7;
    doc.text(`${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`, MARGIN, y);
    y += 10;

    // Accent row with the grand total.
    doc.setFillColor(52, 152, 219);
    doc.rect(MARGIN, y, CONTENT_W, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text(`Total: ${formatCents(Agg.grandTotal(entries), currency)}`, MARGIN + 3, y + 7);
    y += 18;

    // Category table: header row in the header color, data rows alternating.
    doc.setFontSize(10);
    doc.setFillColor(44, 62, 80);
    doc.rect(MARGIN, y, CONTENT_W, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text('Category', MARGIN + 3, y + 5.5);
    doc.text('Total', MARGIN + 120, y + 5.5);
    y += 8;
    doc.setTextColor(51, 51, 51);
    Agg.totalsByCategory(entries, categories).forEach((c, i) => {
      if (i % 2 === 1) {
        doc.setFillColor(245, 245, 245);
        doc.rect(MARGIN, y, CONTENT_W, 8, 'F');
      }
      doc.text(c.name, MARGIN + 3, y + 5.5);
      doc.text(formatCents(c.total, currency), MARGIN + 120, y + 5.5);
      y += 8;
    });

    // One page per entry, date ascending (ties by createdAt).
    const sorted = sortEntriesAsc(entries);
    const photoTotal = sorted.filter(e => e.photoId).length;
    let photoOrdinal = 0;
    for (const e of sorted) {
      doc.addPage();
      let drewPhoto = false;
      if (e.photoId) {
        photoOrdinal += 1;
        const p = await SEDB.getPhoto(e.photoId).catch(() => null);
        if (p) {
          const dataUrl = await blobToDataUrl(p.blob);
          const fit = fitPhotoToWidth(p.width, p.height, CONTENT_W, 160);
          doc.addImage(dataUrl, 'JPEG', MARGIN + fit.x, 20, fit.w, fit.h);
          if (onProgress) onProgress(photoOrdinal, photoTotal);
          drewPhoto = true;
        }
      }
      if (!drewPhoto) {
        doc.setTextColor(51, 51, 51);
        doc.setFontSize(11);
        doc.text('[no photo]', MARGIN + CONTENT_W / 2, 20 + 80, { align: 'center' });
      }
      // Entry details below the image area.
      doc.setFontSize(12);
      let ty = 200;
      doc.text(e.date, MARGIN, ty); ty += 7;
      doc.text(e.description, MARGIN, ty); ty += 7;
      doc.text(categoryNameOf(e.categoryId, categories), MARGIN, ty); ty += 7;
      doc.text(formatCents(e.amountCents, currency), MARGIN, ty);
    }

    doc.save(reportFileName('pdf', from, to));
  }

  async function exportXlsx({ entries, categories, from, to }) {
    const wb = window.XLSX.utils.book_new();
    for (const sheet of buildXlsxSheets(entries, categories)) {
      const ws = window.XLSX.utils.aoa_to_sheet(sheet.rows);
      if (sheet.name === 'Entries') {
        ws['!cols'] = [{ wch: 12 }, { wch: 30 }, { wch: 16 }, { wch: 12 }];
        for (const cell of Object.keys(ws)) {
          if (cell[0] === 'D' && Number(cell.slice(1)) > 1) ws[cell].z = '#,##0.00';
        }
      } else if (sheet.name === 'By Category') {
        ws['!cols'] = [{ wch: 16 }, { wch: 12 }, { wch: 12 }];
        for (const cell of Object.keys(ws)) {
          if (Number(cell.slice(1)) > 1) {
            if (cell[0] === 'B') ws[cell].z = '#,##0.00';
            if (cell[0] === 'C') ws[cell].z = '0.0%';
          }
        }
      } else { // By Month
        ws['!cols'] = [{ wch: 10 }, { wch: 12 }, ...sheet.rows[0].slice(2).map(() => ({ wch: 12 }))];
        for (const cell of Object.keys(ws)) {
          if (cell[0] !== 'A' && Number(cell.slice(1)) > 1) ws[cell].z = '#,##0.00';
        }
      }
      wb.Sheets[sheet.name] = ws;
      wb.SheetNames.push(sheet.name);
    }
    window.XLSX.writeFile(wb, reportFileName('xlsx', from, to));
  }

  const SEReports = { buildXlsxSheets, fitPhotoToWidth, reportFileName, blobToDataUrl, exportPdf, exportXlsx };

  if (typeof module !== 'undefined' && module.exports) module.exports = SEReports;
  else window.SEReports = SEReports;
})();
