// IndexedDB storage. Everything the user records lives here, on the device.
//
// Stores
//   kv       settings and small documents (profile, targetOverrides, favorites, foodStats ...)
//   entries  diary rows: food, exercise, note      (index: date)
//   bio      biometric readings                    (index: date, type)
//   fasts    fasting sessions                      (index: start)
//   foods    custom foods, recipes, cached packaged foods (keyPath: key)

const DB_NAME = 'daily-value';
const DB_VERSION = 1;
export const STORES = ['kv', 'entries', 'bio', 'fasts', 'foods'];

let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('kv');
        db.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date');
        const bio = db.createObjectStore('bio', { keyPath: 'id' });
        bio.createIndex('date', 'date');
        bio.createIndex('type', 'type');
        db.createObjectStore('fasts', { keyPath: 'id' }).createIndex('start', 'start');
        db.createObjectStore('foods', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('The database is open in another tab. Close it and reload.'));
    });
  }
  return dbPromise;
}

const asPromise = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });

// ---- change notifications -------------------------------------------------
const listeners = new Set();
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify(stores) {
  for (const fn of listeners) fn(stores);
}

// ---- basic operations -----------------------------------------------------
export async function get(store, key) {
  const db = await open();
  return asPromise(db.transaction(store).objectStore(store).get(key));
}

export async function getAll(store, query) {
  const db = await open();
  return asPromise(db.transaction(store).objectStore(store).getAll(query));
}

export async function byIndex(store, index, query) {
  const db = await open();
  return asPromise(db.transaction(store).objectStore(store).index(index).getAll(query));
}

export async function put(store, value, key) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const s = tx.objectStore(store);
  key === undefined ? s.put(value) : s.put(value, key);
  await done(tx);
  notify([store]);
  return value;
}

export async function putMany(store, values) {
  if (!values.length) return;
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const s = tx.objectStore(store);
  for (const v of values) s.put(v);
  await done(tx);
  notify([store]);
}

export async function del(store, key) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await done(tx);
  notify([store]);
}

export async function delMany(store, keys) {
  if (!keys.length) return;
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const s = tx.objectStore(store);
  for (const k of keys) s.delete(k);
  await done(tx);
  notify([store]);
}

export const kv = {
  get: (key) => get('kv', key),
  set: (key, value) => put('kv', value, key),
};

// ---- domain queries -------------------------------------------------------
export const entriesOn = (date) => byIndex('entries', 'date', IDBKeyRange.only(date));
export const entriesBetween = (from, to) => byIndex('entries', 'date', IDBKeyRange.bound(from, to));
export const bioOn = (date) => byIndex('bio', 'date', IDBKeyRange.only(date));
export const bioBetween = (from, to) => byIndex('bio', 'date', IDBKeyRange.bound(from, to));
export const bioOfType = (type) => byIndex('bio', 'type', IDBKeyRange.only(type));

export async function fastsSince(ms) {
  return byIndex('fasts', 'start', IDBKeyRange.lowerBound(ms));
}

/** The fast in progress, if any (end === null). */
export async function activeFast() {
  const all = await getAll('fasts');
  return all.filter((f) => f.end == null).sort((a, b) => b.start - a.start)[0] || null;
}

// ---- backup ---------------------------------------------------------------
export async function exportAll() {
  const db = await open();
  const tx = db.transaction(STORES);
  const kvStore = tx.objectStore('kv');
  const [kvKeys, kvVals, entries, bio, fasts, foods] = await Promise.all([
    asPromise(kvStore.getAllKeys()),
    asPromise(kvStore.getAll()),
    asPromise(tx.objectStore('entries').getAll()),
    asPromise(tx.objectStore('bio').getAll()),
    asPromise(tx.objectStore('fasts').getAll()),
    asPromise(tx.objectStore('foods').getAll()),
  ]);
  const kvObj = {};
  kvKeys.forEach((k, i) => (kvObj[k] = kvVals[i]));
  return { app: 'daily-value', format: 1, exportedAt: new Date().toISOString(), kv: kvObj, entries, bio, fasts, foods };
}

/** Replace everything with the contents of a backup file. */
export async function importAll(data) {
  if (!data || data.app !== 'daily-value' || data.format !== 1) {
    throw new Error('This file is not a Daily Value backup.');
  }
  for (const s of ['entries', 'bio', 'fasts', 'foods']) {
    if (!Array.isArray(data[s])) throw new Error(`The backup is missing its "${s}" section.`);
  }
  const db = await open();
  const tx = db.transaction(STORES, 'readwrite');
  for (const s of STORES) tx.objectStore(s).clear();
  for (const [k, v] of Object.entries(data.kv || {})) tx.objectStore('kv').put(v, k);
  for (const s of ['entries', 'bio', 'fasts', 'foods']) {
    const store = tx.objectStore(s);
    for (const row of data[s]) store.put(row);
  }
  await done(tx);
  notify(STORES);
}

export async function clearAll() {
  const db = await open();
  const tx = db.transaction(STORES, 'readwrite');
  for (const s of STORES) tx.objectStore(s).clear();
  await done(tx);
  notify(STORES);
}
