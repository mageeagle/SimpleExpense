require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert');

test('v1 database upgrades to v2 in place, keeping data', async () => {
  const oldDb = await new Promise((resolve, reject) => {
    const req = indexedDB.open('simpleexpense', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('entries', { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const t = oldDb.transaction('entries', 'readwrite');
  t.objectStore('entries').put({ id: 'legacy', amountCents: 42, description: 'old', categoryId: 'c', date: '2026-01-01', createdAt: '2026-01-01T00:00:00Z', photoId: null });
  await new Promise(r => { t.oncomplete = r; t.onerror = r; });
  oldDb.close();

  const SEDB = require('../db.js');
  await SEDB.open();
  const all = await SEDB.listEntries();
  assert.strictEqual(all.length, 1);
  assert.strictEqual(all[0].id, 'legacy');
  assert.strictEqual(await SEDB.getCurrency(), 'USD');
});
