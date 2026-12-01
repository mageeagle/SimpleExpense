require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert');
const SEDB = require('../db.js');

const now = Date.parse('2026-09-17T12:00:00Z');

function entry(over = {}) {
  return {
    id: over.id || 'e-' + Math.random().toString(36).slice(2),
    amountCents: 1000,
    description: 'test',
    categoryId: 'c1',
    date: '2026-09-17',
    createdAt: new Date(now).toISOString(),
    photoId: null,
    ...over,
  };
}

test('add and list entries (newest first)', async () => {
  await SEDB.open();
  const a = entry({ id: 'a', createdAt: new Date(now + 1000).toISOString() });
  const b = entry({ id: 'b' });
  await SEDB.addEntry(b);
  await SEDB.addEntry(a);
  const all = await SEDB.listEntries();
  assert.deepStrictEqual(all.map(e => e.id), ['a', 'b']);
});

test('getEntry returns null for unknown id', async () => {
  assert.strictEqual(await SEDB.getEntry('nope'), null);
});

test('updateEntry merges changes', async () => {
  const e = entry({ id: 'upd' });
  await SEDB.addEntry(e);
  await SEDB.updateEntry('upd', { description: 'changed' });
  const got = await SEDB.getEntry('upd');
  assert.strictEqual(got.description, 'changed');
  assert.strictEqual(got.amountCents, 1000);
});

test('deleteEntry cascades photo', async () => {
  const pid = 'p-cascade';
  await SEDB.savePhoto(pid, new Blob(['x']), 10, 10);
  const e = entry({ id: 'with-photo', photoId: pid });
  await SEDB.addEntry(e);
  await SEDB.deleteEntry('with-photo');
  assert.strictEqual(await SEDB.getPhoto(pid), null);
});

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

test('categories: add, list sorted, duplicate rejected', async () => {
  await SEDB.addCategory({ name: 'beta' });
  await SEDB.addCategory({ name: 'Alpha' });
  await assert.rejects(() => SEDB.addCategory({ name: 'alpha' }), /category exists/);
  const cats = await SEDB.listCategories();
  assert.deepStrictEqual(cats.map(c => c.name), ['Alpha', 'beta']);
});

test('renameCategory works; rename to existing name rejected', async () => {
  await SEDB.addCategory({ name: 'one' });
  await SEDB.addCategory({ name: 'two' });
  const two = (await SEDB.listCategories()).find(c => c.name === 'two');
  await SEDB.renameCategory(two.id, 'Two');
  await assert.rejects(
    async () => SEDB.renameCategory((await SEDB.listCategories()).find(c => c.name === 'one').id, 'TWO'),
    /category exists/
  );
});

test('deleteCategory blocked while referenced, allowed when not', async () => {
  const cat = await SEDB.addCategory({ name: 'used' });
  await SEDB.addEntry(entry({ categoryId: cat.name.toLowerCase() && cat.id }));
  await assert.rejects(() => SEDB.deleteCategory(cat.id), /category in use/);
  const empty = await SEDB.addCategory({ name: 'unused' });
  await SEDB.deleteCategory(empty.id);
  assert.ok(!(await SEDB.listCategories()).some(c => c.id === empty.id));
});

test('countEntriesInCategory', async () => {
  const cat = await SEDB.addCategory({ name: 'counted' });
  await SEDB.addEntry(entry({ categoryId: cat.id }));
  await SEDB.addEntry(entry({ categoryId: cat.id }));
  assert.strictEqual(await SEDB.countEntriesInCategory(cat.id), 2);
});

test('photo round-trip', async () => {
  const blob = new Blob(['fake-jpeg'], { type: 'image/jpeg' });
  await SEDB.savePhoto('p1', blob, 800, 600);
  const got = await SEDB.getPhoto('p1');
  assert.strictEqual(got.width, 800);
  assert.strictEqual(got.height, 600);
  assert.ok(got.blob instanceof Blob);
  await SEDB.deletePhoto('p1');
  assert.strictEqual(await SEDB.getPhoto('p1'), null);
});

test('putCategory stores a raw record without the name-uniqueness check', async () => {
  await SEDB.addCategory({ name: 'dup-name' });
  const raw = { id: 'raw-1', name: 'DUP-NAME', createdAt: '2026-01-01T00:00:00Z' };
  await SEDB.putCategory(raw);
  const all = await SEDB.listCategories();
  assert.ok(all.some(c => c.id === 'raw-1'));
});

test('getCurrency defaults to USD on a fresh database', async () => {
  await SEDB.open();
  assert.strictEqual(await SEDB.getCurrency(), 'USD');
});

test('setCurrency round-trips', async () => {
  await SEDB.setCurrency('EUR');
  assert.strictEqual(await SEDB.getCurrency(), 'EUR');
});

test('setCurrency rejects malformed codes', async () => {
  await assert.rejects(SEDB.setCurrency('usd'), /invalid currency/);
  await assert.rejects(SEDB.setCurrency('US$'), /invalid currency/);
  await assert.rejects(SEDB.setCurrency(123), /invalid currency/);
});

test('setCurrency rejects codes Intl does not support', async () => {
  await assert.rejects(SEDB.setCurrency('AAA'), /unsupported currency/);
});
