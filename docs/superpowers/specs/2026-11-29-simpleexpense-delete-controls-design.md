# Design: Delete controls + detail-modal fix

Date: 2026-11-29 · Status: Proposed

## Intent

Deletion in SimpleExpense is missing or buried: the entry detail modal is unusable on a
phone (the photo covers the whole screen and nothing else is reachable), there is no
direct per-row delete, and there is no way to wipe all entries. This adds those three
things. Everything else the user asked about already exists and is unchanged.

## Scope

In scope:

1. Fix the detail-modal layout so photo, details, and buttons are usable on a phone.
2. A per-row × delete button on each entry row.
3. A "Delete all" button that wipes every entry (and their photos), keeping categories.

Out of scope (already implemented):

- Photo compression — `SEPhotos.processPhoto` runs on every save: max 1600px long side,
  JPEG quality 0.75 (`photos.js`, wired at `app.js:325`).
- Category deletion — per-category Delete button in the Categories list
  (`app.js:101-112`); `SEDB.deleteCategory` blocks while entries reference the category.
- Backup/restore, reports, PWA behavior.

## Root cause (item 1)

`styles.css:120` applies the white-card treatment (`width: min(92vw, 480px);
max-height: 90vh; overflow: auto`) only to `.modal form` and `.modal > div`. The detail
modal's children are `<img id="detail-photo">` and `<dl id="detail-meta">` — neither
matches — so they render bare on the dark overlay with no width, max-height, or scroll
constraints, and `#detail-photo` has no size rule at all. A photo up to 1600px wide
renders at natural size, covers the viewport, and pushes the meta and action buttons
off-screen with nothing scrollable.

## Approaches

- **Item 1:** wrap the detail modal's content (img + dl + actions) in one `<div>` so the
  existing `.modal > div` rule applies to it, and add `#detail-photo { max-width: 100%;
  height: auto; }`. Chosen because it reuses the exact pattern the working entry-form
  modal already follows. Rejected: extending the shared selector to `img`/`dl` (touches
  shared CSS more broadly for no gain) and a dedicated modal class (new naming surface
  for one modal).
- **Item 2:** small × button appended to each `.entry-row` in `renderEntries`;
  `stopPropagation` on click so the row tap doesn't also open the detail modal; same
  confirm + `SEDB.deleteEntry` flow as the modal's Delete button, which stays.
- **Item 3:** new `SEDB.deleteAllEntries()` that clears the `entries` store and the
  `photos` store in one transaction (categories untouched); UI is a danger text button
  in the Entries tab with a count-bearing confirm. Chosen over looping `deleteEntry`
  per row: one transaction, trivially testable.

## Decisions

- Delete all keeps categories (user decision: "wipe entries").
- Confirms: per-row/modal delete unchanged ("Delete this entry and its photo?");
  delete-all: `Delete ALL <n> entries? Their photos are removed too. Categories are
  kept. This cannot be undone.`
- × button: small, right side of the row, danger color, `aria-label="Delete"`.
- Delete-all placement: Entries tab, in the filter/toolbar row.
- `styles.css` stays append-only (project convention).

## Tests

- `tests/db.test.js`: `deleteAllEntries()` clears entries and photos, keeps categories.
- jsdom DOM tests following the existing `tests/dom-*.test.js` pattern: per-row ×
  removes the entry (confirm stubbed); delete-all empties the list while categories
  remain.
- Modal CSS fix: structural verification only (jsdom performs no layout); the user
  verifies on the phone.

## Files touched

- `index.html` — wrapper div inside `#detail-modal`; delete-all button
- `app.js` — × button in `renderEntries`; delete-all handler
- `styles.css` — append-only: `#detail-photo` rule, row × / toolbar button rules
- `db.js` — `deleteAllEntries`
- `tests/db.test.js` + one new DOM test file
