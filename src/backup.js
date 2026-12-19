// Backup file format: build, validate, migrate. Pure functions, unit tested.
import { isValidDate, isValidMonth, SOURCE_TYPES } from './logic.js';

export const BACKUP_FORMAT = 'danny-expense-backup';
// Bump SCHEMA_VERSION when the shape of stored records changes, and add a
// MIGRATIONS[oldVersion] function that turns data of oldVersion into oldVersion + 1.
// The IndexedDB upgrade in db.js must apply the same change to stored records.
export const SCHEMA_VERSION = 2;
const withNote = (list) => list.map((r) => ({ ...r, note: typeof r.note === 'string' ? r.note : '' }));
export const UNSORTED_CATEGORY = { id: 'unsorted', name: 'Unsorted', budget: null, order: -1, note: '' };
export const MIGRATIONS = {
  // v1 -> v2: notes on repayments, savings history and categories; the Unsorted inbox category.
  1: (d) => {
    const categories = withNote(d.categories);
    if (!categories.some((c) => c.id === UNSORTED_CATEGORY.id)) categories.push({ ...UNSORTED_CATEGORY });
    return { ...d, repayments: withNote(d.repayments), sourceHistory: withNote(d.sourceHistory), categories };
  },
};

export const STORES = ['sources', 'sourceHistory', 'loans', 'repayments', 'expenses', 'categories', 'income'];

export function buildBackup(data, exportedAt = new Date().toISOString()) {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    counts: Object.fromEntries(STORES.map((s) => [s, (data[s] || []).length])),
    data: Object.fromEntries(STORES.map((s) => [s, data[s] || []])),
  };
}

export function parseBackupText(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  return validateBackup(obj);
}

const isStr = (v) => typeof v === 'string';
const isNonEmpty = (v) => isStr(v) && v.trim().length > 0;
const isPosInt = (v) => Number.isSafeInteger(v) && v > 0;
const isNonNegInt = (v) => Number.isSafeInteger(v) && v >= 0;
const TYPE_IDS = SOURCE_TYPES.map((t) => t.id);

const RULES = {
  sources: { id: isNonEmpty, name: isNonEmpty, type: (v) => TYPE_IDS.includes(v), platform: isStr, value: isNonNegInt, note: isStr, updatedOn: isValidDate },
  sourceHistory: { id: isNonEmpty, sourceId: isNonEmpty, value: isNonNegInt, date: isValidDate, note: isStr },
  loans: { id: isNonEmpty, person: isNonEmpty, amount: isPosInt, date: isValidDate, note: isStr },
  repayments: { id: isNonEmpty, loanId: isNonEmpty, amount: isPosInt, date: isValidDate, note: isStr },
  expenses: { id: isNonEmpty, amount: isPosInt, categoryId: isNonEmpty, note: isStr, date: isValidDate },
  categories: { id: isNonEmpty, name: isNonEmpty, budget: (v) => v === null || isPosInt(v), order: Number.isSafeInteger, note: isStr },
  income: { id: isNonEmpty, amount: isPosInt, month: isValidMonth, source: isStr, note: isStr },
};

export function validateRecords(data) {
  if (!data || typeof data !== 'object') return 'The file has no data section.';
  for (const store of STORES) {
    const list = data[store];
    if (!Array.isArray(list)) return `The file is missing "${store}".`;
    const ids = new Set();
    for (const [i, rec] of list.entries()) {
      if (!rec || typeof rec !== 'object') return `${store} #${i + 1} is not a record.`;
      for (const [field, ok] of Object.entries(RULES[store])) {
        if (!ok(rec[field])) return `${store} #${i + 1}: "${field}" is invalid (${JSON.stringify(rec[field])}).`;
      }
      if (ids.has(rec.id)) return `${store}: duplicate id ${rec.id}.`;
      ids.add(rec.id);
    }
  }
  const loanIds = new Set(data.loans.map((l) => l.id));
  const bad = data.repayments.find((r) => !loanIds.has(r.loanId));
  if (bad) return `A repayment points to a loan that is not in the file (${bad.loanId}).`;
  const sourceIds = new Set(data.sources.map((s) => s.id));
  const badH = data.sourceHistory.find((h) => !sourceIds.has(h.sourceId));
  if (badH) return `A savings history entry points to a missing source (${badH.sourceId}).`;
  return null;
}

export function validateBackup(obj, { current = SCHEMA_VERSION, migrations = MIGRATIONS } = {}) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'This is not a backup file.' };
  if (obj.format !== BACKUP_FORMAT) return { ok: false, error: 'This file is not a Danny Expense backup.' };
  let v = obj.schemaVersion;
  if (!Number.isSafeInteger(v) || v < 1) return { ok: false, error: 'The backup has no valid version number.' };
  if (v > current) return { ok: false, error: `This backup is from a newer version of the app (v${v}). Update the app first.` };
  let data = obj.data;
  while (v < current) {
    const step = migrations[v];
    if (!step) return { ok: false, error: `Cannot upgrade a v${v} backup.` };
    try {
      data = step(data);
    } catch (e) {
      return { ok: false, error: `Upgrading the backup failed: ${e.message}` };
    }
    v += 1;
  }
  const err = validateRecords(data);
  if (err) return { ok: false, error: err };
  return { ok: true, data: Object.fromEntries(STORES.map((s) => [s, data[s]])), exportedAt: obj.exportedAt || null };
}
