# Design: One Global Editable Currency

Status: proposed · Scope: display + storage only — no data migration

## Requirement

One currency for the whole database. It must be **shown** on every amount,
**editable** by the user, and there must be **only one**. Amounts remain
integer cents internally; currency affects presentation only.

## Decisions (agreed)

- **Approach A**: ISO 4217 code stored; formatting via `Intl.NumberFormat`.
- **Editor location**: `<select>` in the app header, next to the title,
  visible on all tabs.

## Storage

- New `settings` object store in IndexedDB `simpleexpense`; `DB_VERSION` 1 → 2
  (upgrade branch creates the store if missing — existing DBs upgrade in place).
- Single record: `{ id: 'global', currency: 'USD' }`.
- `SEDB.getCurrency()` → returns the code; `'USD'` when the record is absent.
- `SEDB.setCurrency(code)` → validates `/^[A-Z]{3}$/` plus an
  `Intl.NumberFormat` sanity check (throws on unsupported codes), then puts
  the record.
- No migration of existing data: cents are currency-neutral.

## Formatting (`money.js`)

- `formatCents(cents, currency, locale)` — currency is **required** (no
  default, so call sites can't forget it); `locale` defaults to `undefined`
  (device locale).
- Implementation: `new Intl.NumberFormat(locale, { style: 'currency',
  currency })`, with a small formatter cache keyed by `locale|currency`.
- Invalid cents still throw `Invalid cents value`.
- Behavior notes:
  - USD/en → `$1,500.50`; EUR/en → `€1,500.50`; JPY → `¥1,501`
    (zero-decimal currencies round on display — acceptable).
  - Negatives render as `-$1,500.50` per locale rules.
- `parseAmountToCents` unchanged: entry input stays a plain number.
- All display sites pass the live currency from app state:
  home total, category totals, recent list, entry list, detail modal,
  report summary (`app.js`), PDF text (`reports.js`).

## UI

- Header: `<header><h1>SimpleExpense</h1><select id="currency-select"></select></header>`.
- Options rendered at init from a curated `CURRENCIES` constant (~30 common
  ISO codes: USD, EUR, GBP, JPY, CAD, AUD, CHF, CNY, INR, BRL, MXN, ZAR, …)
  sorted by code; option text is the code itself.
- On load: `getCurrency()` → select value + app state → render views.
- On change: `setCurrency(code)` → update state → re-render all tabs.
  Display-only, no confirmation dialog.
- `styles.css`: append-only compact styling for `.currency-select` in the header.

## Exports & backup

- **PDF** (`reports.js`): all three `formatCents` calls pass the currency;
  summary page gains a `Currency: USD` line beside the period line.
- **XLSX**: unchanged — cells stay numeric with Excel's own number formats
  (locale-neutral file; the currency is documented in the PDF and app UI).
- **Backup** (`backup.js`):
  - `serializeBackup(settings, categories, entries, exportedAtIso)` adds
    `settings: { currency }` to the JSON.
  - `SCHEMA_VERSION` stays `1`; `settings` is an **optional** field in
    `parseBackup` (validated when present: `currency` must match `/^[A-Z]{3}$/`).
    Old backups remain restorable; missing settings → default USD.
  - Restore applies `settings.currency` via `SEDB.setCurrency` when present.
  - `createBackupZip` receives the current currency from `app.js`.

## Tests

- `money.test.js`: rewrite format tests for the new signature — pin locale
  `'en'` for determinism: `$1,500.50`, `€1,500.50`, `¥1,501`, negatives,
  invalid-cents throw.
- `db.test.js` (fake-indexeddb): `getCurrency` defaults to USD;
  `setCurrency` round-trips; rejects bad codes; v1→v2 upgrade keeps data.
- `backup.test.js`: serialize includes settings; parse accepts with/without
  settings; rejects malformed `settings.currency`.
- DOM test for the header select (change → persisted + re-render), following
  the existing `dom-category.test.js` pattern.
- XLSX sheet builders unchanged → no report test changes.

## Docs

- `README.md`: feature list + QA checklist entries (currency shown everywhere,
  editable in header, persists across reload, included in backup/PDF).

## Out of scope

Per-entry currencies, exchange rates/conversion, free-text symbols,
multi-currency aggregation. (Explicitly: "there should be only one.")
