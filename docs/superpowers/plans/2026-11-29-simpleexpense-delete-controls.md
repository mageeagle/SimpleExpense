# Delete Controls + Detail-Modal Fix — Implementation Plan

**Goal:** Ship three small UI/DB changes approved in `docs/superpowers/specs/2026-11-29-simpleexpense-delete-controls-design.md`: (1) fix the detail modal so it is usable on a phone, (2) add a per-row × delete button on each entry row, (3) add a Delete all button backed by a new `SEDB.deleteAllEntries()`.

**Architecture:** Plain script-tag PWA, no build step. `db.js` is the IndexedDB wrapper (UMD: browser global `SEDB` / Node module). `app.js` is one IIFE that owns all rendering and handlers. `styles.css` is **append-only** (project convention — never edit existing rules; new rules go at the end). Tests run under bare `node --test` (Node v26 rejects a positional path arg) against `fake-indexeddb` and jsdom.

**Tech Stack:** Vanilla JS, IndexedDB, jsdom + fake-indexeddb (devDeps), node:test + node:assert.

## Scope notes

- **Out of scope** (already shipped, unchanged): photo compression (`photos.js`, max 1600px / JPEG q0.75), category delete button (`app.js:101-112`), backup/restore, reports, PWA.
- Legacy files are untouched: `old.html`, `old.js`, `batch_receipts.py`, `requirements.txt`. `python batch_receipts.py --test` must keep passing (14/14).
- Amounts stay integer cents (`amountCents`) everywhere; formatting only via `formatCents`.
- Environment quirks: PowerShell — use `;` as command separator, never `&&`. All commands below run from `D:\Github\SimpleExpense`.
- Test baseline before this work: **45 node tests + 14 python**. After: **48 node + 14 python**.

---

## Task 1: `SEDB.deleteAllEntries()` in `db.js`

**Files:**
- Modify: `tests/db.test.js` (new test after the `deleteEntry cascades photo` test, currently line 51)
- Modify: `db.js` (new method after `deleteEntry`, currently lines 70–76)

**Step 1: Write the failing test.** Append this test in `tests/db.test.js`, immediately after the `deleteEntry cascades photo` test (line 51):

```js
test('deleteAllEntries clears entries and photos, keeps categories', async () => {
  const cat = await SEDB.addCategory({ name: 'keep-me' });
  await SEDB.savePhoto('p-all-1', new Blob(['x']), 10, 10);
  await SEDB.savePhoto('p-all-2', new Blob(['y']), 10, 10);
  await SEDB.addEntry(entry({ id: 'all-a', photoId: 'p-all-1' }));
  await SEDB.addEntry(entry({ id: 'all-b', photoId: 'p-all-2' }));
  await SEDB.addEntry(entry({ id: 'all-c' }));
  await SEDB.deleteAllEntries();
  assert.deepStrictEqual(await SEDB.listEntries(), []);
  assert.strictEqual(await SEDB.getPhoto('p-all-1'), null);
  assert.strictEqual(await SEDB.getPhoto('p-all-2'), null);
  assert.deepStrictEqual((await SEDB.listCategories()).map(c => c.id), [cat.id]);
  await SEDB.deleteCategory(cat.id); // keep the shared fake DB clean for later tests
});
```

**Step 2: Run it and watch it fail.**

```
npm test
```

Expected: the new test fails with `SEDB.deleteAllEntries is not a function`; all other tests pass.

**Step 3: Implement.** In `db.js`, add this method to the `SEDB` object literal directly after `deleteEntry` (after line 76):

```js
    async deleteAllEntries() {
      const db = await open();
      const t = db.transaction(['entries', 'photos'], 'readwrite');
      await wrap(t.objectStore('entries').clear());
      await wrap(t.objectStore('photos').clear());
    },
```

One transaction clearing both stores; categories untouched. (Every photo is referenced by an entry's `photoId`, so clearing `photos` alongside `entries` is complete.)

**Step 4: Run the full suite.**

```
npm test
```

Expected: **46/46 node tests pass**. Also confirm the python baseline is untouched:

```
python batch_receipts.py --test
```

Expected: 14/14.

**Step 5: Commit.**

```
git add db.js tests/db.test.js
git commit -m "feat(db): deleteAllEntries clears entries and photos in one transaction"
```

---

## Task 2: Per-row × delete button on entry rows

**Files:**
- Create: `tests/dom-delete.test.js`
- Modify: `app.js` (`renderEntries`, lines 441–447)
- Modify: `styles.css` (append at end of file)

**Step 1: Write the failing DOM test.** Create `tests/dom-delete.test.js`:

```js
// DOM-level tests for the delete controls: per-row × and Delete all.
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const { IDBFactory } = require('fake-indexeddb');

function loadApp() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only' });
  const { window } = dom;
  window.indexedDB = new IDBFactory(); // fresh DB per app load
  window.confirm = () => true; // accept every confirmation dialog
  for (const f of ['money.js', 'aggregate.js', 'db.js', 'photos.js', 'app.js']) {
    window.eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  }
  return window;
}

const tick = ms => new Promise(r => setTimeout(r, ms));

async function seedEntry(window, description) {
  let cats = await window.SEDB.listCategories();
  if (!cats.length) cats = [await window.SEDB.addCategory({ name: 'Food' })];
  await window.SEDB.addEntry({
    id: 'e-' + Math.random().toString(36).slice(2),
    amountCents: 1000,
    description,
    categoryId: cats[0].id,
    date: '2026-11-29',
    createdAt: new Date().toISOString(),
    photoId: null,
  });
  await window.App.refresh();
}

test('per-row × deletes the entry without opening the detail modal', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  await seedEntry(window, 'lunch');
  await seedEntry(window, 'dinner');

  window.App.showTab('entries');
  await tick(50);

  const rows = [...doc.querySelectorAll('#entry-list .entry-row')];
  assert.strictEqual(rows.length, 2);
  const btns = rows.map(r => r.querySelector('.row-delete'));
  assert.ok(btns.every(b => b), 'every row has a × button');

  btns[0].click();
  await tick(300);

  assert.strictEqual((await window.SEDB.listEntries()).length, 1);
  assert.strictEqual(doc.getElementById('detail-modal').hidden, true,
    '× must not open the detail modal');
});
```

**Step 2: Run it and watch it fail.**

```
npm test
```

Expected: the new test fails — no `.row-delete` element exists yet (`btns.every(b => b)` is false). All other tests pass.

**Step 3: Implement in `app.js`.** In `renderEntries`, replace the loop body (lines 441–447):

```js
    for (const e of rows) {
      const li = document.createElement('li');
      li.className = 'entry-row';
      li.innerHTML = `<span>${e.date} · ${escapeHtml(e.description)} <em>(${catName(e.categoryId)})</em></span><span>${formatCents(e.amountCents)}</span>`;
      li.onclick = () => openDetail(e.id);
      list.appendChild(li);
    }
```

with:

```js
    for (const e of rows) {
      const li = document.createElement('li');
      li.className = 'entry-row';
      li.innerHTML = `<span>${e.date} · ${escapeHtml(e.description)} <em>(${catName(e.categoryId)})</em></span><span>${formatCents(e.amountCents)}</span>`;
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
      li.onclick = () => openDetail(e.id);
      list.appendChild(li);
    }
```

Notes:
- `stopPropagation` keeps the row tap from also opening the detail modal.
- Same confirm text as the modal's existing Delete button (`app.js:489`) — consistent UX.
- The modal's own Delete button stays.
- The × is a third flex child of `.entry-row` (rows are `display:flex; justify-content:space-between`), so it lands on the right, after the amount.

**Step 4: Append CSS** to the end of `styles.css`:

```css
/* ===== Delete controls ===== */
.entry-row .row-delete { background: none; color: #c0392b; border: none; }
```

This overrides the legacy `.btn-small` dark background for this one button (two-class selector beats one-class). Padding/size come from `.btn-small`; `#app .btn-small { position: static; }` already un-floats it.

**Step 5: Run the full suite.**

```
npm test
```

Expected: **47/47 node tests pass**.

**Step 6: Commit.**

```
git add app.js styles.css tests/dom-delete.test.js
git commit -m "feat(ui): per-row delete button on entry rows"
```

---

## Task 3: Delete all button in the Entries tab

**Files:**
- Modify: `tests/dom-delete.test.js` (append second test)
- Modify: `index.html` (Entries tab toolbar, line 38)
- Modify: `app.js` (new handler after the filter listeners, line 462)
- Modify: `styles.css` (append at end of file)

**Step 1: Write the failing DOM test.** Append to `tests/dom-delete.test.js`:

```js
test('Delete all wipes every entry but keeps categories', async () => {
  const window = loadApp();
  const doc = window.document;
  await tick(100);
  await seedEntry(window, 'lunch');
  await seedEntry(window, 'dinner');

  window.App.showTab('entries');
  await tick(50);

  doc.getElementById('delete-all-btn').click();
  await tick(300);

  assert.strictEqual((await window.SEDB.listEntries()).length, 0);
  assert.strictEqual((await window.SEDB.listCategories()).length, 1);
});
```

**Step 2: Run it and watch it fail.**

```
npm test
```

Expected: the new test fails — `getElementById('delete-all-btn')` returns null. All other tests pass.

**Step 3: Add the button in `index.html`.** Replace line 38:

```html
        <button id="add-entry-btn" class="btn-primary">+ Add expense</button>
```

with:

```html
        <div class="entries-toolbar">
          <button id="add-entry-btn" class="btn-primary">+ Add expense</button>
          <button id="delete-all-btn" class="btn-small danger">Delete all</button>
        </div>
```

**Step 4: Add the handler in `app.js`.** Insert after the filter listener block (after line 462, `document.getElementById('filter-search').addEventListener('input', renderEntries);`):

```js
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
```

The count-bearing confirm is the exact wording from the design doc.

**Step 5: Append CSS** to the end of `styles.css`:

```css
.entries-toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.entries-toolbar .btn-primary { flex: 1; }
#delete-all-btn { background: none; color: #c0392b; }
```

`.btn-primary` is `width: 100%`; inside the flex toolbar, `flex: 1` keeps it dominant while leaving room for the Delete all button beside it.

**Step 6: Run the full suite.**

```
npm test
```

Expected: **48/48 node tests pass**.

**Step 7: Commit.**

```
git add index.html app.js styles.css tests/dom-delete.test.js
git commit -m "feat(ui): Delete all button wipes entries and photos, keeps categories"
```

---

## Task 4: Detail-modal card layout fix

**Root cause (from the spec):** `styles.css:120` applies the white-card treatment only to `.modal form` and `.modal > div`. The detail modal's children (`<img id="detail-photo">`, `<dl id="detail-meta">`) match neither, so they render bare on the dark overlay with no width/height constraints — a photo up to 1600px wide covers the whole screen and pushes the meta + buttons off-screen.

**Files:**
- Modify: `index.html` (detail modal, lines 100–109)
- Modify: `styles.css` (append at end of file)

**Step 1: Wrap the modal content in a card div.** In `index.html`, replace:

```html
    <!-- Detail modal -->
    <div id="detail-modal" class="modal" hidden>
      <img id="detail-photo" alt="receipt" hidden>
      <dl id="detail-meta"></dl>
      <div class="modal-actions">
        <button id="edit-entry" class="btn-small">Edit</button>
        <button id="delete-entry" class="btn-small danger">Delete</button>
        <button id="close-detail" class="btn-small">Close</button>
      </div>
    </div>
```

with:

```html
    <!-- Detail modal -->
    <div id="detail-modal" class="modal" hidden>
      <div>
        <img id="detail-photo" alt="receipt" hidden>
        <dl id="detail-meta"></dl>
        <div class="modal-actions">
          <button id="edit-entry" class="btn-small">Edit</button>
          <button id="delete-entry" class="btn-small danger">Delete</button>
          <button id="close-detail" class="btn-small">Close</button>
        </div>
      </div>
    </div>
```

The wrapper `<div>` matches the existing `.modal > div` rule (`width: min(92vw, 480px); max-height: 90vh; overflow: auto`) — the same pattern the working entry-form modal uses. No JS change: `openDetail` still targets `#detail-photo` / `#detail-meta` by id.

**Step 2: Append CSS** to the end of `styles.css`:

```css
#detail-photo { max-width: 100%; height: auto; border-radius: 4px; margin-bottom: 8px; }
```

Caps the photo to the card width so the meta and action buttons stay reachable on a phone.

**Step 3: Structural verification** (jsdom performs no layout, so this is verified structurally; the user confirms on the phone):

```
node --check app.js
```

Expected: no output (syntax OK). Then confirm the wrapper exists:

```
git diff index.html
```

Expected: only the added wrapper `<div>` / closing `</div>` inside `#detail-modal`.

Then run the full suite:

```
npm test
```

Expected: **48/48 node tests pass** (no DOM test asserts on layout).

**Step 4: Commit.**

```
git add index.html styles.css
git commit -m "fix(ui): detail modal renders in a bounded card; photo capped to card width"
```

---

## Task 5: README update

**Files:**
- Modify: `README.md`

**Step 1: Add a Features bullet.** In the `## Features` list, insert after the **Filters** line (line 29):

```md
- **Delete controls** — per-row × next to each entry, and a Delete all button (wipes entries + photos, keeps categories)
```

**Step 2: Extend the Manual QA Checklist.** After item 16 (`Legacy old.html still works via double-click`), append:

```md
17. Per-row × on an entry row deletes it (photo record gone too) without opening the modal
18. Delete all wipes every entry + photo, keeps categories
19. Detail modal on a phone: photo, details, and buttons all visible and reachable
```

**Step 3: Verify + commit.**

```
git add README.md
git commit -m "docs: README notes for delete controls and modal fix"
```

---

## Final verification

Run from `D:\Github\SimpleExpense`:

```
npm test
```

Expected: **48/48 node tests pass**.

```
python batch_receipts.py --test
```

Expected: **14/14 pass** (legacy untouched).

Confirm the working tree is clean and master contains five new commits (Tasks 1–5) on top of `51de8bc` (the design doc commit).

## Manual phone QA (user)

1. Open an entry → modal shows photo (capped width), details, Edit/Delete/Close — all reachable.
2. Tap × on a row → confirm → row gone, modal did not open.
3. Tap Delete all → count-bearing confirm → list empty, categories intact (Reports tab).
4. Make a ZIP backup first if real data is at risk (recovery net for Delete all).
