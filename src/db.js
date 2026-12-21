// IndexedDB storage. All data stays on this device.
import { openDB } from 'idb';
import { STORES, UNSORTED_CATEGORY } from './backup.js';

const DB_NAME = 'danny-expense';
// IndexedDB version. Raise it together with SCHEMA_VERSION in backup.js and add a
// step below that migrates stored records (see the `oldVersion < N` pattern).
const DB_VERSION = 2;

let dbPromise;
export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      async upgrade(db, oldVersion, _newVersion, tx) {
        if (oldVersion < 1) {
          db.createObjectStore('sources', { keyPath: 'id' });
          db.createObjectStore('sourceHistory', { keyPath: 'id' }).createIndex('sourceId', 'sourceId');
          db.createObjectStore('loans', { keyPath: 'id' }).createIndex('person', 'person');
          db.createObjectStore('repayments', { keyPath: 'id' }).createIndex('loanId', 'loanId');
          const ex = db.createObjectStore('expenses', { keyPath: 'id' });
          ex.createIndex('date', 'date');
          ex.createIndex('categoryId', 'categoryId');
          db.createObjectStore('categories', { keyPath: 'id' });
          db.createObjectStore('income', { keyPath: 'id' }).createIndex('month', 'month');
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (oldVersion >= 1 && oldVersion < 2) {
          // v2: every repayment, savings history point and category gets a note.
          for (const store of ['repayments', 'sourceHistory', 'categories']) {
            let cursor = await tx.objectStore(store).openCursor();
            while (cursor) {
              if (typeof cursor.value.note !== 'string') cursor.update({ ...cursor.value, note: '' });
              cursor = await cursor.continue();
            }
          }
        }
        // The Unsorted category itself is ensured on every start (data.jsx).
      },
    });
  }
  return dbPromise;
}

// Ids start with the creation time, so sorting by id keeps entry order within a day.
let lastStamp = 0;
export function uid() {
  const stamp = Math.max(Date.now(), lastStamp + 1);
  lastStamp = stamp;
  const rand = globalThis.crypto?.getRandomValues
    ? [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')
    : Math.random().toString(16).slice(2, 14);
  return stamp.toString(36).padStart(9, '0') + '-' + rand;
}

export const all = async (store) => (await getDB()).getAll(store);
export const get = async (store, id) => (await getDB()).get(store, id);
export const put = async (store, rec) => (await getDB()).put(store, rec);
export const del = async (store, id) => (await getDB()).delete(store, id);

// Saves several records at once: all of them or none.
export async function putMany(store, recs) {
  const db = await getDB();
  const tx = db.transaction(store, 'readwrite');
  for (const r of recs) tx.objectStore(store).put(r);
  await tx.done;
}

export async function expensesBetween(from, to) {
  return (await getDB()).getAllFromIndex('expenses', 'date', IDBKeyRange.bound(from, to));
}

export async function getMeta(key, fallback = null) {
  const r = await (await getDB()).get('meta', key);
  return r ? r.value : fallback;
}
export async function setMeta(key, value) {
  return (await getDB()).put('meta', { key, value });
}

// Save a savings source and record a history point when its value changes.
export async function saveSource(source, prevValue, historyNote = '') {
  const db = await getDB();
  const tx = db.transaction(['sources', 'sourceHistory'], 'readwrite');
  tx.objectStore('sources').put(source);
  if (prevValue === undefined || prevValue !== source.value) {
    tx.objectStore('sourceHistory').put({ id: uid(), sourceId: source.id, value: source.value, date: source.updatedOn, note: historyNote });
  }
  await tx.done;
}

// Saves a record and, when a savings source is picked, moves money in or out of it
// (delta > 0 adds, < 0 takes) with a history point, all in one transaction.
// A source can't go below zero: the whole save is refused instead.
// rec may be one record or an array (a whole day's expenses), saved with one money move.
export async function saveWithMove(store, rec, move) {
  const db = await getDB();
  const tx = db.transaction([store, 'sources', 'sourceHistory'], 'readwrite');
  const fail = (msg) => { tx.done.catch(() => {}); tx.abort(); throw new Error(msg); };
  if (move?.sourceId) {
    const src = await tx.objectStore('sources').get(move.sourceId);
    if (!src) fail('Savings source not found');
    const value = src.value + move.delta;
    if (value < 0) fail(`${src.name} only has ${'Rs ' + src.value.toLocaleString('en-US')}`);
    tx.objectStore('sources').put({ ...src, value, updatedOn: move.date });
    tx.objectStore('sourceHistory').put({ id: uid(), sourceId: src.id, value, date: move.date, note: move.note || '' });
  }
  for (const r of Array.isArray(rec) ? rec : [rec]) tx.objectStore(store).put(r);
  await tx.done;
}

export const addIncome = (rec, sourceId, date) => saveWithMove('income', rec, sourceId && {
  sourceId, delta: rec.amount, date, note: `+${rec.amount} income${rec.source ? ' (' + rec.source + ')' : ''}`,
});

export async function deleteWithChildren(store, id, childStore, indexName) {
  const db = await getDB();
  const tx = db.transaction([store, childStore], 'readwrite');
  tx.objectStore(store).delete(id);
  const keys = await tx.objectStore(childStore).index(indexName).getAllKeys(id);
  for (const k of keys) tx.objectStore(childStore).delete(k);
  await tx.done;
}

export async function exportAll() {
  const db = await getDB();
  const tx = db.transaction(STORES, 'readonly');
  const out = {};
  for (const s of STORES) out[s] = await tx.objectStore(s).getAll();
  await tx.done;
  return out;
}

// Replace everything in one transaction: if any put fails, nothing changes.
export async function replaceAll(data) {
  const db = await getDB();
  const tx = db.transaction(STORES, 'readwrite');
  for (const s of STORES) {
    const os = tx.objectStore(s);
    os.clear();
    for (const rec of data[s]) os.put(rec);
  }
  await tx.done;
}

export async function wipeAll() {
  const db = await getDB();
  const tx = db.transaction([...STORES, 'meta'], 'readwrite');
  for (const s of [...STORES, 'meta']) tx.objectStore(s).clear();
  await tx.done;
}

export async function ensureUnsorted() {
  const db = await getDB();
  if (!(await db.get('categories', UNSORTED_CATEGORY.id))) await db.put('categories', { ...UNSORTED_CATEGORY });
}

// Applies a checked AI plan (see ai.js) in one transaction and keeps what is needed to undo it.
export async function applyAiPlan(plan, at = new Date().toISOString()) {
  const db = await getDB();
  const tx = db.transaction(['expenses', 'categories', 'meta'], 'readwrite');
  const ex = tx.objectStore('expenses');
  const created = [];
  const restore = [];
  for (const c of plan.newCategories) tx.objectStore('categories').put(c);
  for (const u of plan.updates) { restore.push(u.before); ex.put(u.after); }
  for (const s of plan.splits) {
    restore.push(s.original);
    ex.delete(s.original.id);
    for (const p of s.parts) { ex.put(p); created.push(p.id); }
  }
  for (const a of plan.additions) { ex.put(a); created.push(a.id); }
  const meta = tx.objectStore('meta');
  meta.put({ key: 'aiUndo', value: { at, created, restore, categories: plan.newCategories.map((c) => c.id) } });
  meta.put({ key: 'aiReview', value: { at, summary: plan.summary, insights: plan.insights, questions: plan.questions } });
  await tx.done;
}

// Puts back the expenses the last AI import changed and removes what it added.
export async function undoAiPlan() {
  const db = await getDB();
  const tx = db.transaction(['expenses', 'categories', 'meta'], 'readwrite');
  const rec = await tx.objectStore('meta').get('aiUndo');
  if (!rec) { await tx.done; return false; }
  const { created, restore, categories } = rec.value;
  const ex = tx.objectStore('expenses');
  for (const id of created) ex.delete(id);
  for (const r of restore) ex.put(r);
  const stillUsed = new Set((await ex.getAll()).map((e) => e.categoryId));
  for (const id of categories) if (!stillUsed.has(id)) tx.objectStore('categories').delete(id);
  tx.objectStore('meta').delete('aiUndo');
  await tx.done;
  return true;
}
