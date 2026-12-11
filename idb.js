// Tiny IndexedDB helper (no outside libraries). Two stores:
//   kv     — small saved things, e.g. the last records loaded (so the app opens with no signal)
//   outbox — entries saved with no signal, waiting to be sent (photos kept as Blobs)
const DB_NAME = 'grain-graze', VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('This phone cannot save entries offline.'));
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode), s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((r) => { out = r; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage on this phone is full.'));
  });
}
const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const kv = {
  get: (key) => tx('kv', 'readonly', (s) => wrap(s.get(key))),
  set: (key, value) => tx('kv', 'readwrite', (s) => { s.put(value, key); }),
  del: (key) => tx('kv', 'readwrite', (s) => { s.delete(key); }),
};

export const outboxStore = {
  all: () => tx('outbox', 'readonly', (s) => wrap(s.getAll())),
  put: (item) => tx('outbox', 'readwrite', (s) => { s.put(item); }),
  del: (id) => tx('outbox', 'readwrite', (s) => { s.delete(id); }),
  clear: () => tx('outbox', 'readwrite', (s) => { s.clear(); }),
};
