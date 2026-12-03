const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');
const assert = require('node:assert');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

function makeResponse(url, body) {
  return { url, ok: true, body, clone() { return this; } };
}

// Loads sw.js in a sandbox with stubbed self/caches/fetch so the
// event handlers can be driven directly from the test.
function makeSandbox() {
  const stores = new Map(); // cache name -> Map(url -> response)
  const fetchCalls = [];
  let network = null; // (url) -> response; throws when unset

  const cachesStub = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async addAll(urls) {
          for (const u of urls) if (!store.has(u)) store.set(u, makeResponse(u, 'cached:' + u));
        },
        async put(req, res) { store.set(req.url, res); },
        async match(req) { return store.get(typeof req === 'string' ? req : req.url); },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async match(req) {
      const key = typeof req === 'string' ? req : req.url;
      for (const store of stores.values()) {
        const r = store.get(key);
        if (r) return r;
      }
      return undefined;
    },
  };

  const sandbox = {
    caches: cachesStub,
    fetchCalls,
    cacheStore: (name) => stores.get(name),
    setNetwork(fn) { network = fn; },
  };
  sandbox.fetch = (req) => {
    const url = typeof req === 'string' ? req : req.url;
    fetchCalls.push(url);
    if (!network) return Promise.reject(new Error('unexpected network request in test'));
    try {
      return Promise.resolve(network(url));
    } catch (err) {
      return Promise.reject(err);
    }
  };
  sandbox.self = {
    handlers: {},
    addEventListener(type, fn) { sandbox.self.handlers[type] = fn; },
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  };
  vm.runInNewContext(SRC, sandbox);
  return sandbox;
}

async function install(sb) {
  const before = new Set(await sb.caches.keys());
  const ev = makeEvent(null);
  sb.self.handlers.install(ev);
  await ev.done;
  const after = await sb.caches.keys();
  return after.find((n) => !before.has(n));
}

function makeEvent(request) {
  return {
    request,
    done: null,
    response: null,
    waitUntil(p) { this.done = p; },
    respondWith(p) { this.response = p; },
  };
}

async function runFetch(sb, request) {
  const ev = makeEvent(request);
  sb.self.handlers.fetch(ev);
  return ev.response;
}

test('install precaches all app assets into the versioned cache', async () => {
  const sb = makeSandbox();
  const name = await install(sb);
  assert.ok(name.startsWith('simpleexpense-v'), 'cache name should be versioned');
  const store = sb.cacheStore(name);
  assert.ok(store.has('./app.js'));
  assert.ok(store.has('./colors.js'));
  assert.ok(store.has('./sort.js'));
  assert.ok(store.has('./styles.css'));
  assert.ok(store.has('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'));
});

test('activate removes superseded caches and keeps the current one', async () => {
  const sb = makeSandbox();
  const old = await sb.caches.open('simpleexpense-v1');
  await old.put({ url: './app.js' }, makeResponse('./app.js', 'stale'));
  const current = await install(sb);
  assert.notStrictEqual(current, 'simpleexpense-v1');
  const ev = makeEvent(null);
  sb.self.handlers.activate(ev);
  await ev.done;
  assert.deepStrictEqual(await sb.caches.keys(), [current]);
});

test('local subresource is network-first: fresh copy beats stale cache entry', async () => {
  const sb = makeSandbox();
  const name = await install(sb);
  sb.cacheStore(name).set('./app.js', makeResponse('./app.js', 'STALE'));
  sb.setNetwork((url) => makeResponse(url, 'FRESH'));
  const res = await runFetch(sb, { method: 'GET', mode: 'other', url: './app.js' });
  assert.strictEqual(res.body, 'FRESH');
  assert.ok(sb.fetchCalls.includes('./app.js'), 'network must be consulted for local assets');
  assert.strictEqual(sb.cacheStore(name).get('./app.js').body, 'FRESH', 'cache must be refreshed');
});

test('local subresource falls back to cache when the network fails', async () => {
  const sb = makeSandbox();
  await install(sb);
  sb.setNetwork(() => { throw new Error('offline'); });
  const res = await runFetch(sb, { method: 'GET', mode: 'other', url: './styles.css' });
  assert.strictEqual(res.body, 'cached:./styles.css');
});

test('pinned CDN library is cache-first: served from cache without network', async () => {
  const sb = makeSandbox();
  await install(sb);
  let fetched = false;
  sb.setNetwork(() => { fetched = true; return makeResponse('x', 'net'); });
  const cdn = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  const res = await runFetch(sb, { method: 'GET', mode: 'other', url: cdn });
  assert.strictEqual(res.body, 'cached:' + cdn);
  assert.strictEqual(fetched, false);
});

test('navigation is network-first with cached index.html fallback', async () => {
  const sb = makeSandbox();
  await install(sb);
  sb.setNetwork((url) => makeResponse(url, 'FRESH-INDEX'));
  let res = await runFetch(sb, { method: 'GET', mode: 'navigate', url: './index.html' });
  assert.strictEqual(res.body, 'FRESH-INDEX');
  sb.setNetwork(() => { throw new Error('offline'); });
  res = await runFetch(sb, { method: 'GET', mode: 'navigate', url: './index.html' });
  assert.strictEqual(res.body, 'cached:./index.html');
});
