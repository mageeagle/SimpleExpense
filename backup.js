// Backup/restore: pure serialize/validate helpers + browser-only ZIP backup/restore.
(function () {
  const DB = (typeof module !== 'undefined' && module.exports)
    ? require('./db.js')
    : window.SEDB;
  const { isSupportedCurrency } = (typeof module !== 'undefined' && module.exports)
    ? require('./money.js')
    : window;

  const SCHEMA_VERSION = 1;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function serializeBackup(settings, categories, entries, exportedAtIso) {
    return { schemaVersion: SCHEMA_VERSION, exportedAt: exportedAtIso, settings, categories, entries };
  }

  function isValidSettings(s) {
    return s !== null && typeof s === 'object' && !Array.isArray(s)
      && typeof s.currency === 'string' && /^[A-Z]{3}$/.test(s.currency)
      && isSupportedCurrency(s.currency);
  }

  function isNonEmptyString(v) {
    return typeof v === 'string' && v.length > 0;
  }

  function isValidCategory(c) {
    return c !== null && typeof c === 'object'
      && isNonEmptyString(c.id) && isNonEmptyString(c.name);
  }

  function isValidEntry(e) {
    return e !== null && typeof e === 'object'
      && typeof e.id === 'string'
      && Number.isInteger(e.amountCents) && e.amountCents > 0
      && typeof e.description === 'string'
      && typeof e.categoryId === 'string'
      && typeof e.date === 'string' && DATE_RE.test(e.date)
      && typeof e.createdAt === 'string'
      && (e.photoId === null || typeof e.photoId === 'string');
  }

  function parseBackup(text) {
    let obj;
    try {
      obj = JSON.parse(text);
    } catch {
      throw new Error('not a valid backup');
    }
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
      throw new Error('not a valid backup');
    }
    if (obj.schemaVersion !== SCHEMA_VERSION) {
      throw new Error('unsupported schema version ' + obj.schemaVersion);
    }
    if (obj.settings !== undefined && !isValidSettings(obj.settings)) {
      throw new Error('not a valid backup');
    }
    if (!Array.isArray(obj.categories) || !Array.isArray(obj.entries)) {
      throw new Error('not a valid backup');
    }
    for (const c of obj.categories) {
      if (!isValidCategory(c)) throw new Error('not a valid backup');
    }
    for (const e of obj.entries) {
      if (!isValidEntry(e)) throw new Error('not a valid backup');
    }
    return { categories: obj.categories, entries: obj.entries, settings: obj.settings || null };
  }

  function photoFileName(photoId) {
    return 'photos/' + photoId + '.jpg';
  }

  function summarizeRestore(added, skipped, missingPhotos) {
    let s = 'Imported ' + added + ' entries';
    if (skipped) s += ', ' + skipped + ' skipped (already present)';
    if (missingPhotos) s += ', ' + missingPhotos + ' photos missing';
    return s;
  }

  // ---- Browser-only ----

  async function createBackupZip(settings, categories, entries, photos) {
    const zip = new window.JSZip();
    zip.file('backup.json', JSON.stringify(serializeBackup(settings, categories, entries, new Date().toISOString())));
    for (const p of photos) zip.file(photoFileName(p.id), p.blob);
    return zip.generateAsync({ type: 'blob' });
  }

  async function restoreFromZip(file, onStatus) {
    const zip = await window.JSZip.loadAsync(file);
    const bj = zip.file('backup.json');
    if (!bj) throw new Error('Not a SimpleExpense backup (missing backup.json)');
    const data = parseBackup(await bj.async('string'));

    // Map photoId -> zip entry for files under photos/.
    const photoFiles = {};
    for (const name of Object.keys(zip.files)) {
      const m = /^photos\/(.+)\.jpg$/.exec(name);
      if (m) photoFiles[m[1]] = zip.file(name);
    }

    if (onStatus) onStatus('Importing…');
    const catIds = new Set((await DB.listCategories()).map(c => c.id));
    const entryIds = new Set((await DB.listEntries()).map(e => e.id));

    let added = 0;
    let skipped = 0;
    let missingPhotos = 0;

    // Categories first so entries can reference them.
    for (const c of data.categories) {
      if (catIds.has(c.id)) continue;
      await DB.putCategory(c);
    }

    for (const e of data.entries) {
      if (entryIds.has(e.id)) {
        skipped += 1;
        continue;
      }
      let photoId = e.photoId;
      if (photoId) {
        const f = photoFiles[photoId];
        if (f) {
          const blob = await f.async('blob');
          const bmp = await createImageBitmap(blob);
          const w = bmp.width;
          const h = bmp.height;
          bmp.close();
          await DB.savePhoto(photoId, blob, w, h);
        } else {
          photoId = null;
          missingPhotos += 1;
        }
      }
      await DB.addEntry({ ...e, photoId });
      added += 1;
    }

    if (data.settings && data.settings.currency) await DB.setCurrency(data.settings.currency);

    return { added, skipped, missingPhotos };
  }

  const SEBackup = { SCHEMA_VERSION, serializeBackup, parseBackup, photoFileName, summarizeRestore, createBackupZip, restoreFromZip };

  if (typeof module !== 'undefined' && module.exports) module.exports = SEBackup;
  else window.SEBackup = SEBackup;
})();
