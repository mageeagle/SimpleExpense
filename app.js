(function () {
  const App = {};
  let state = { entries: [], categories: [], activeTab: 'home', currency: 'USD' };

  const CURRENCIES = ['AED','AUD','BRL','CAD','CHF','CNY','CZK','DKK','EUR','GBP','HKD','IDR','INR','JPY','KRW','MXN','MYR','NOK','NZD','PHP','PLN','SAR','SGD','SEK','THB','TRY','USD','VND','ZAR'];

  const currencySelect = document.getElementById('currency-select');
  currencySelect.innerHTML = CURRENCIES.map(c => `<option value="${c}">${c}</option>`).join('');
  currencySelect.onchange = async (e) => {
    try {
      await SEDB.setCurrency(e.target.value);
      state.currency = e.target.value;
      renderActive();
    } catch (err) {
      alert('Could not change currency: ' + err.message);
    }
  };

  async function loadData() {
    await SEDB.open();
    state.entries = await SEDB.listEntries();
    state.categories = await SEDB.listCategories();
    const saved = await SEDB.getCurrency();
    state.currency = isSupportedCurrency(saved) ? saved : 'USD';
    currencySelect.value = state.currency;
    App.populateCategorySelects();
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
    if (state.activeTab === 'reports') { renderReports(); renderCategories(); }
  }

  // Categories are name-sorted by db.listCategories(), so this index is stable
  // across renders; unknown ids fall back to the first palette color.
  const categoryColor = id => {
    const i = state.categories.findIndex(c => c.id === id);
    return SEColors.colorForIndex(i < 0 ? 0 : i);
  };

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
    const pad = n => String(n).padStart(2, '0');
    const from = homePeriod === 'month'
      ? now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-01'
      : null;
    const rows = filterByDateRange(state.entries, from, null);

    document.getElementById('home-total').textContent = formatCents(grandTotal(rows), state.currency);

    const cats = totalsByCategory(rows, state.categories);
    const max = cats.length ? cats[0].total : 0;
    const ul = document.getElementById('home-categories');
    ul.innerHTML = '';
    if (!cats.length) {
      ul.innerHTML = '<li>No spending yet in this period.</li>';
    } else {
      for (const c of cats) {
        const li = document.createElement('li');
        li.innerHTML = `<span><span class="cat-dot" style="background-color:${categoryColor(c.categoryId)}"></span>${escapeHtml(c.name)}</span><span class="num">${formatCents(c.total, state.currency)}</span>`;
        const bar = document.createElement('div');
        bar.className = 'cat-bar';
        bar.style.backgroundColor = categoryColor(c.categoryId);
        bar.style.width = (max ? Math.max(4, Math.round((c.total / max) * 100)) : 0) + '%';
        li.appendChild(bar);
        ul.appendChild(li);
      }
    }

    const recent = document.getElementById('home-recent');
    recent.innerHTML = '';
    for (const e of state.entries.slice(0, 5)) {
      const li = document.createElement('li');
      li.tabIndex = -1; // focusable so closing the detail modal can return focus here
      const catName = (state.categories.find(c => c.id === e.categoryId) || { name: '?' }).name;
      li.innerHTML = `<span><span class="num date">${e.date}</span> · ${escapeHtml(e.description)} <em>(${escapeHtml(catName)})</em></span><span class="num">${formatCents(e.amountCents, state.currency)}</span>`;
      li.onclick = () => openDetail(e.id, li);
      recent.appendChild(li);
    }
    if (!state.entries.length) recent.innerHTML = '<li>Add your first expense on the Entries tab.</li>';
  }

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
      li.innerHTML = `<span><span class="cat-dot" style="background-color:${categoryColor(cat.id)}"></span>${escapeHtml(cat.name)} (${count})</span>`;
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
    App.populateCategorySelects();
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

  // ---- Reports & backup (Phase 2) ----

  function renderReports() {
    const from = document.getElementById('report-from').value || null;
    const to = document.getElementById('report-to').value || null;
    const rows = filterByDateRange(state.entries, from, to);
    const summary = document.getElementById('report-summary');
    summary.textContent = rows.length
      ? `${rows.length} entries · ${formatCents(grandTotal(rows), state.currency)} in period`
      : 'No entries in this period.';
  }

  document.getElementById('report-from').addEventListener('change', renderReports);
  document.getElementById('report-to').addEventListener('change', renderReports);
  document.getElementById('report-all-time').onclick = () => {
    document.getElementById('report-from').value = '';
    document.getElementById('report-to').value = '';
    renderReports();
  };

  async function runExport(kind) {
    const from = document.getElementById('report-from').value || null;
    const to = document.getElementById('report-to').value || null;
    const rows = filterByDateRange(state.entries, from, to);
    if (!rows.length) return alert('No entries in the selected period.');
    const status = document.getElementById('report-status');
    status.textContent = kind === 'pdf' ? 'Preparing PDF…' : 'Preparing XLSX…';
    try {
      if (kind === 'pdf') {
        await SEReports.exportPdf({
          entries: rows,
          categories: state.categories,
          from,
          to,
          currency: state.currency,
          onProgress: (i, n) => { status.textContent = 'Embedding photo ' + i + '/' + n + '…'; },
        });
        status.textContent = 'PDF saved — check your downloads.';
      } else {
        await SEReports.exportXlsx({ entries: rows, categories: state.categories, from, to });
        status.textContent = 'XLSX saved — check your downloads.';
      }
    } catch (err) {
      status.textContent = '';
      alert('Export failed: ' + err.message);
    }
  }

  document.getElementById('export-pdf-btn').onclick = () => runExport('pdf');
  document.getElementById('export-xlsx-btn').onclick = () => runExport('xlsx');

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function todayLocal() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }

  document.getElementById('backup-btn').onclick = async () => {
    const status = document.getElementById('report-status');
    status.textContent = 'Preparing backup…';
    try {
      const photoIds = [...new Set(state.entries.map(e => e.photoId).filter(Boolean))];
      const photos = [];
      for (const id of photoIds) {
        const p = await SEDB.getPhoto(id);
        if (p) photos.push(p);
      }
      const blob = await SEBackup.createBackupZip({ currency: state.currency }, state.categories, state.entries, photos);
      downloadBlob(blob, 'simpleexpense-backup-' + todayLocal() + '.zip');
      status.textContent = 'Backup saved — check your downloads.';
    } catch (err) {
      status.textContent = '';
      alert('Backup failed: ' + err.message);
    }
  };

  document.getElementById('restore-btn').onclick = () => {
    if (!confirm('Import entries, categories and photos from a backup ZIP?\nExisting items with the same id are skipped — nothing is overwritten.')) return;
    document.getElementById('restore-file').click();
  };

  document.getElementById('restore-file').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = ''; // allow re-picking the same file
    if (!file) return;
    const status = document.getElementById('report-status');
    try {
      const res = await SEBackup.restoreFromZip(file, t => { status.textContent = t; });
      status.textContent = '';
      alert(SEBackup.summarizeRestore(res.added, res.skipped, res.missingPhotos));
      await App.refresh();
    } catch (err) {
      status.textContent = '';
      alert('Restore aborted: ' + err.message);
    }
  });

  const entryModal = document.getElementById('entry-modal');
  const fCategory = document.getElementById('f-category');
  const fNewCategory = document.getElementById('f-new-category');
  let pendingPhoto = null; // {blob,width,height} after processing
  let photoState = 'unchanged'; // 'unchanged' | 'new' | 'removed'
  let editingId = null;    // null = adding

  // ---- Shared modal behavior ----
  // One open/close pair for both modals: scroll lock via body class,
  // focus into the first focusable element on open, back to the trigger on
  // close, and the modal's photo object URL revoked on every close path.
  let modalTrigger = null;

  function openModal(el, trigger) {
    modalTrigger = trigger || null;
    el.hidden = false;
    document.body.classList.add('modal-open');
    const first = el.querySelector('input, select, button');
    if (first) first.focus();
  }

  function closeModal(el) {
    el.hidden = true;
    if (el === entryModal) clearPhotoPreview();
    else clearDetailPhoto();
    if (![...document.querySelectorAll('.modal')].some(m => !m.hidden)) {
      document.body.classList.remove('modal-open');
    }
    if (modalTrigger && modalTrigger.isConnected) modalTrigger.focus();
    modalTrigger = null;
  }

  // Backdrop tap closes; taps inside the card do not.
  document.querySelectorAll('.modal').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m) closeModal(m); });
  });

  // Escape closes the topmost visible modal (the zoom overlay, if open,
  // takes the first press — declared below, runs only on key events).
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!zoomOverlay.hidden) { closeZoom(); return; }
    const visible = [...document.querySelectorAll('.modal')].filter(m => !m.hidden);
    if (visible.length) closeModal(visible[visible.length - 1]);
  });

  document.getElementById('add-entry-btn').onclick = () => openEntryForm(null, document.getElementById('add-entry-btn'));
  document.getElementById('cancel-entry').onclick = () => closeModal(entryModal);
  document.getElementById('edit-entry').onclick = () => {
    const id = document.getElementById('detail-modal').dataset.entryId;
    closeModal(document.getElementById('detail-modal'));
    openEntryForm(id, document.getElementById('edit-entry'));
  };

  function openEntryForm(id, trigger) {
    App.populateCategorySelects();
    editingId = id;
    pendingPhoto = null;
    photoState = 'unchanged';
    clearPhotoPreview();
    document.getElementById('grayscale-toggle').checked = true;
    const form = document.getElementById('entry-form');
    if (!id) {
      form.reset();
      document.getElementById('f-date').valueAsDate = new Date();
    } else {
      const e = state.entries.find(x => x.id === id);
      document.getElementById('f-amount').value = (e.amountCents / 100).toFixed(2);
      document.getElementById('f-description').value = e.description;
      fCategory.value = e.categoryId;
      document.getElementById('f-date').value = e.date;
      if (e.photoId) SEDB.getPhoto(e.photoId).then(p => { if (p) showPhotoPreview(p.blob); })
        .catch(err => alert('Could not load photo: ' + err.message));
    }
    syncNewCategoryField();
    syncPhotoFileName();
    openModal(entryModal, trigger);
  }

  // Derive the new-category field's visibility from the select's value.
  // Must also run when the form opens: no `change` event fires when the
  // select is already at __new__ (e.g. when no categories exist yet).
  function syncNewCategoryField() {
    fNewCategory.hidden = fCategory.value !== '__new__';
    fNewCategory.required = !fNewCategory.hidden;
    // Hide the whole label row, not just the input: the stacked form layout
    // would otherwise strand the "New category name" text.
    fNewCategory.closest('label').hidden = fNewCategory.hidden;
  }

  fCategory.onchange = syncNewCategoryField;

  const fPhoto = document.getElementById('f-photo');
  const preview = document.getElementById('photo-preview');
  const grayToggle = document.getElementById('grayscale-toggle');
  const fileName = document.getElementById('photo-file-name');
  let rawFile = null;
  let previewUrl = null; // object URL backing #photo-preview

  // The native picker is hidden behind a custom row (text + filename +
  // Browse); keep the displayed name in sync with the input's files.
  function syncPhotoFileName() {
    fileName.textContent = fPhoto.files.length ? fPhoto.files[0].name : 'No file selected';
  }

  document.getElementById('browse-photo-btn').onclick = () => fPhoto.click();

  fPhoto.onchange = async () => {
    const file = fPhoto.files[0];
    if (!file) return;
    rawFile = file;
    syncPhotoFileName();
    await rerenderPhoto();
    photoState = 'new';
  };

  grayToggle.onchange = async () => {
    if (rawFile) {
      await rerenderPhoto();
      photoState = 'new';
    }
  };

  async function rerenderPhoto() {
    pendingPhoto = await SEPhotos.processPhoto(rawFile, { grayscale: grayToggle.checked });
    showPhotoPreview(pendingPhoto.blob);
  }

  // Replaces the current preview image, revoking the previous object URL so
  // long sessions don't accumulate them.
  function showPhotoPreview(blob) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(blob);
    preview.src = previewUrl;
    preview.hidden = false;
    document.getElementById('remove-photo').hidden = false;
  }

  function clearPhotoPreview() {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    preview.hidden = true;
    document.getElementById('remove-photo').hidden = true;
  }

  document.getElementById('remove-photo').onclick = () => {
    pendingPhoto = null;
    rawFile = null;
    fPhoto.value = '';
    syncPhotoFileName();
    clearPhotoPreview();
    photoState = editingId ? 'removed' : 'unchanged';
  };

  function newId(prefix) {
    return (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : prefix + Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  async function warnIfLow() {
    try {
      const est = await navigator.storage.estimate();
      if (est.quota && est.usage != null && est.quota - est.usage < 50 * 1024 * 1024) {
        alert('Storage is nearly full. Consider deleting old entries or taking a backup (Phase 2).');
      }
    } catch { /* estimate unsupported — ignore */ }
  }

  // Returns true if the photo was saved, false if the user chose to skip it
  // after a QuotaExceededError; rethrows any other error.
  async function savePhotoOrAsk(photoId) {
    try {
      await SEDB.savePhoto(photoId, pendingPhoto.blob, pendingPhoto.width, pendingPhoto.height);
      return true;
    } catch (err) {
      if (err && err.name === 'QuotaExceededError' && confirm('Storage is full. Save without photo?')) return false;
      throw err;
    }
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
          await warnIfLow();
          if (!(await savePhotoOrAsk(photoId))) photoId = cur.photoId;
          else if (cur.photoId && cur.photoId !== photoId) await SEDB.deletePhoto(cur.photoId);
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
          if (!(await savePhotoOrAsk(photoId))) photoId = null;
        }
        await SEDB.addEntry({
          id: newId('e'),
          amountCents, description, categoryId, date,
          createdAt: new Date().toISOString(),
          photoId,
        });
      }
      await App.refresh();
      closeModal(entryModal);
    } catch (err) {
      alert('Could not save: ' + err.message);
    }
  });

  function currentSortMode() {
    const v = document.getElementById('sort-select').value;
    return SESort.MODES.includes(v) ? v : 'date-desc';
  }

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

    rows = SESort.sortEntries(rows, currentSortMode(), catName);

    for (const e of rows) {
      const li = document.createElement('li');
      li.className = 'entry-row';
      li.tabIndex = -1; // focusable so closing the detail modal can return focus here
      li.innerHTML = `<span><span class="cat-dot" style="background-color:${categoryColor(e.categoryId)}"></span><span class="num date">${e.date}</span> · ${escapeHtml(e.description)} <em>(${catName(e.categoryId)})</em></span><span class="num">${formatCents(e.amountCents, state.currency)}</span>`;
      const del = document.createElement('button');
      del.className = 'btn-small danger row-delete';
      del.textContent = '×';
      del.setAttribute('aria-label', 'Delete');
      del.onclick = async (ev) => {
        ev.stopPropagation();
        if (!confirm('Delete this entry and its photo?')) return;
        try {
          await SEDB.deleteEntry(e.id);
          await App.refresh();
        } catch (err) {
          alert('Could not delete: ' + err.message);
        }
      };
      li.appendChild(del);
      li.onclick = () => openDetail(e.id, li);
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

  const sortSelect = document.getElementById('sort-select');
  try {
    const saved = localStorage.getItem('se-sort');
    if (SESort.MODES.includes(saved)) sortSelect.value = saved;
  } catch (err) { /* storage unavailable: keep the default */ }
  sortSelect.addEventListener('change', () => {
    try { localStorage.setItem('se-sort', sortSelect.value); } catch (err) { /* ignore */ }
    renderEntries();
  });

  document.getElementById('delete-all-btn').onclick = async () => {
    const n = state.entries.length;
    if (!n) return;
    if (!confirm('Delete ALL ' + n + ' entries? Their photos are removed too. Categories are kept. This cannot be undone.')) return;
    try {
      await SEDB.deleteAllEntries();
      await App.refresh();
    } catch (err) {
      alert('Could not delete: ' + err.message);
    }
  };

  let detailUrl = null; // object URL backing #detail-photo

  function clearDetailPhoto() {
    if (detailUrl) { URL.revokeObjectURL(detailUrl); detailUrl = null; }
    document.getElementById('detail-photo').hidden = true;
  }

  async function openDetail(id, trigger) {
    const e = state.entries.find(x => x.id === id);
    const modal = document.getElementById('detail-modal');
    modal.dataset.entryId = id;
    const photoEl = document.getElementById('detail-photo');
    const meta = document.getElementById('detail-meta');
    const catName = (state.categories.find(c => c.id === e.categoryId) || { name: '?' }).name;
    meta.innerHTML = `
      <dt>Date</dt><dd class="num date">${e.date}</dd>
      <dt>Description</dt><dd>${escapeHtml(e.description)}</dd>
      <dt>Category</dt><dd>${escapeHtml(catName)}</dd>
      <dt>Amount</dt><dd class="num">${formatCents(e.amountCents, state.currency)}</dd>`;
    let p = null;
    try { p = e.photoId ? await SEDB.getPhoto(e.photoId) : null; }
    catch (err) { alert('Could not load photo: ' + err.message); }
    if (p) {
      if (detailUrl) URL.revokeObjectURL(detailUrl);
      detailUrl = URL.createObjectURL(p.blob);
      photoEl.src = detailUrl;
      photoEl.hidden = false;
    } else {
      clearDetailPhoto();
    }
    openModal(modal, trigger);
  }

  document.getElementById('close-detail').onclick = () =>
    closeModal(document.getElementById('detail-modal'));

  // ---- Tap-to-zoom overlay ----
  const zoomOverlay = document.getElementById('zoom-overlay');
  const zoomImg = document.getElementById('zoom-img');

  // The overlay borrows the image's existing object URL (owned by the
  // preview/detail code that created it), so closing it revokes nothing.
  // It always opens over a modal, which already locks body scroll.
  function openZoom(src) {
    zoomImg.src = src;
    zoomOverlay.hidden = false;
  }

  function closeZoom() {
    zoomOverlay.hidden = true;
  }

  document.getElementById('detail-photo').onclick = () =>
    openZoom(document.getElementById('detail-photo').src);
  preview.onclick = () => openZoom(preview.src);
  zoomOverlay.onclick = e => { if (e.target === zoomOverlay) closeZoom(); };

  document.getElementById('delete-entry').onclick = async () => {
    const id = document.getElementById('detail-modal').dataset.entryId;
    if (!confirm('Delete this entry and its photo?')) return;
    try {
      await SEDB.deleteEntry(id);
      closeModal(document.getElementById('detail-modal'));
      await App.refresh();
    } catch (err) {
      alert('Could not delete: ' + err.message);
    }
  };

  document.querySelectorAll('.tab-btn').forEach(btn =>
    btn.addEventListener('click', () => App.showTab(btn.dataset.tab))
  );

  window.App = App;
  App.refresh().catch(err => alert('Failed to start: ' + err.message));
})();
