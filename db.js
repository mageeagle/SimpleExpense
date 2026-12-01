// IndexedDB wrapper. Browser global + Node module (UMD guard at bottom).
(function () {
  const DB_NAME = 'simpleexpense';
  const DB_VERSION = 2;
  // money.js loads before db.js in index.html, so the browser gets the
  // global function; Node tests get it through require.
  const { isSupportedCurrency } = (typeof module !== 'undefined' && module.exports)
    ? require('./money.js')
    : window;
  let dbPromise = null;

  function newId() {
    return (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('entries')) {
            db.createObjectStore('entries', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('photos')) {
            db.createObjectStore('photos', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('categories')) {
            db.createObjectStore('categories', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  function tx(db, store, mode) {
    return db.transaction(store, mode).objectStore(store);
  }

  function wrap(request, mapper) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(mapper ? mapper(request.result) : request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function categoryExists(name, exceptId) {
    const db = await open();
    const all = await wrap(tx(db, 'categories', 'readonly').getAll());
    return all.some(c => c.id !== exceptId && c.name.toLowerCase() === String(name).toLowerCase());
  }

  const SEDB = {
    open,

    async addEntry(entry) {
      const db = await open();
      await wrap(tx(db, 'entries', 'readwrite').put(entry));
    },
    async getEntry(id) {
      const db = await open();
      return wrap(tx(db, 'entries', 'readonly').get(id), v => v || null);
    },
    async updateEntry(id, changes) {
      const db = await open();
      const cur = await this.getEntry(id);
      if (!cur) throw new Error('entry not found');
      await wrap(tx(db, 'entries', 'readwrite').put({ ...cur, ...changes }));
    },
    async deleteEntry(id) {
      const db = await open();
      const cur = await this.getEntry(id);
      const t = db.transaction(['entries', 'photos'], 'readwrite');
      if (cur && cur.photoId) t.objectStore('photos').delete(cur.photoId);
      await wrap(t.objectStore('entries').delete(id));
    },
    async deleteAllEntries() {
      const db = await open();
      const t = db.transaction(['entries', 'photos'], 'readwrite');
      await wrap(t.objectStore('entries').clear());
      await wrap(t.objectStore('photos').clear());
    },
    async listEntries() {
      const db = await open();
      const all = await wrap(tx(db, 'entries', 'readonly').getAll());
      return all.sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
    },

    async addCategory({ name }) {
      if (await categoryExists(name)) throw new Error('category exists');
      const cat = { id: newId(), name, createdAt: new Date().toISOString() };
      const db = await open();
      await wrap(tx(db, 'categories', 'readwrite').put(cat));
      return cat;
    },
    async putCategory(cat) {
      const db = await open();
      await wrap(tx(db, 'categories', 'readwrite').put(cat));
    },
    async listCategories() {
      const db = await open();
      const all = await wrap(tx(db, 'categories', 'readonly').getAll());
      return all.sort((a, b) => a.name.localeCompare(b.name));
    },
    async renameCategory(id, newName) {
      if (await categoryExists(newName, id)) throw new Error('category exists');
      const db = await open();
      const cur = await wrap(tx(db, 'categories', 'readonly').get(id));
      await wrap(tx(db, 'categories', 'readwrite').put({ ...cur, name: newName }));
    },
    async deleteCategory(id) {
      if ((await this.countEntriesInCategory(id)) > 0) throw new Error('category in use');
      const db = await open();
      await wrap(tx(db, 'categories', 'readwrite').delete(id));
    },
    async countEntriesInCategory(categoryId) {
      const db = await open();
      const idx = tx(db, 'entries', 'readonly');
      // no index defined; filter client-side (fine at personal-app scale)
      const all = await wrap(idx.getAll());
      return all.filter(e => e.categoryId === categoryId).length;
    },

    async getCurrency() {
      const db = await open();
      const rec = await wrap(tx(db, 'settings', 'readonly').get('global'));
      return rec && rec.currency ? rec.currency : 'USD';
    },
    async setCurrency(code) {
      if (typeof code !== 'string' || !/^[A-Z]{3}$/.test(code)) throw new Error('invalid currency: ' + code);
      if (!isSupportedCurrency(code)) throw new Error('unsupported currency: ' + code);
      const db = await open();
      await wrap(tx(db, 'settings', 'readwrite').put({ id: 'global', currency: code }));
    },

    async savePhoto(id, blob, width, height) {
      const db = await open();
      await wrap(tx(db, 'photos', 'readwrite').put({ id, blob, width, height }));
    },
    async getPhoto(id) {
      const db = await open();
      return wrap(tx(db, 'photos', 'readonly').get(id), v => v || null);
    },
    async deletePhoto(id) {
      const db = await open();
      await wrap(tx(db, 'photos', 'readwrite').delete(id));
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = SEDB;
  else window.SEDB = SEDB;
})();
