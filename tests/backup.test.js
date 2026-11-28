const test = require('node:test');
const assert = require('node:assert');
const SEBackup = require('../backup.js');

const cats = [{ id: 'c1', name: 'Food', createdAt: '2026-01-01T00:00:00Z' }];
const entries = [{
  id: 'e1', amountCents: 1500, description: 'Lunch', categoryId: 'c1',
  date: '2026-10-05', createdAt: '2026-10-05T10:00:00Z', photoId: 'p1',
}];

test('serializeBackup -> parseBackup round-trip', () => {
  const json = JSON.stringify(SEBackup.serializeBackup(cats, entries, '2026-11-28T00:00:00Z'));
  const back = SEBackup.parseBackup(json);
  assert.deepStrictEqual(back.categories, cats);
  assert.deepStrictEqual(back.entries, entries);
});

test('parseBackup rejects bad schema version', () => {
  const bad = JSON.stringify({ schemaVersion: 2, categories: [], entries: [] });
  assert.throws(() => SEBackup.parseBackup(bad), /unsupported schema version 2/);
});

test('parseBackup rejects malformed payloads', () => {
  assert.throws(() => SEBackup.parseBackup('nope'), /not a valid backup/);
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [], entries: 'x' })), /not a valid backup/);
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [], entries: [{ ...entries[0], amountCents: 12.5 }] })), /not a valid backup/);
  assert.throws(() => SEBackup.parseBackup(JSON.stringify({ schemaVersion: 1, categories: [{ id: 'c', name: '' }], entries: [] })), /not a valid backup/);
});

test('photoFileName maps id to zip path', () => {
  assert.strictEqual(SEBackup.photoFileName('abc'), 'photos/abc.jpg');
});

test('summarizeRestore formats the report line', () => {
  assert.strictEqual(SEBackup.summarizeRestore(120, 3, 0), 'Imported 120 entries, 3 skipped (already present)');
  assert.strictEqual(SEBackup.summarizeRestore(5, 0, 2), 'Imported 5 entries, 2 photos missing');
  assert.strictEqual(SEBackup.summarizeRestore(0, 0, 0), 'Imported 0 entries');
});
