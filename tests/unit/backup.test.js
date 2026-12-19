import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { buildBackup, parseBackupText, validateBackup, BACKUP_FORMAT, SCHEMA_VERSION, STORES } from '../../src/backup.js';
import * as db from '../../src/db.js';

const sample = () => ({
  sources: [{ id: 's1', name: 'Main', type: 'bank', platform: 'Meezan Bank', value: 250000, note: '', updatedOn: '2026-12-01' }],
  sourceHistory: [{ id: 'h1', sourceId: 's1', value: 250000, date: '2026-12-01', note: 'opening balance' }],
  loans: [{ id: 'l1', person: 'Ali', amount: 10000, date: '2026-11-01', note: 'bike' }],
  repayments: [{ id: 'r1', loanId: 'l1', amount: 4000, date: '2026-11-10', note: 'cash' }],
  expenses: [{ id: 'e1', amount: 1250, categoryId: 'c1', note: 'lunch', date: '2026-12-18' }],
  categories: [{ id: 'c1', name: 'Food', budget: 20000, order: 0, note: '' }, { id: 'unsorted', name: 'Unsorted', budget: null, order: -1, note: '' }],
  income: [{ id: 'i1', amount: 150000, month: '2026-12', source: 'Salary', note: '' }],
});

describe('backup format', () => {
  it('round-trips through JSON text', () => {
    const b = buildBackup(sample(), '2026-12-18T10:00:00.000Z');
    expect(b.format).toBe(BACKUP_FORMAT);
    expect(b.schemaVersion).toBe(SCHEMA_VERSION);
    const r = parseBackupText(JSON.stringify(b));
    expect(r.ok).toBe(true);
    expect(r.data).toEqual(sample());
  });

  const bad = [
    ['not JSON', 'nope{'],
    ['wrong format', JSON.stringify({ ...buildBackup(sample()), format: 'other-app' })],
    ['newer schema', JSON.stringify({ ...buildBackup(sample()), schemaVersion: SCHEMA_VERSION + 1 })],
    ['missing store', (() => { const b = buildBackup(sample()); delete b.data.loans; return JSON.stringify(b); })()],
    ['float money', (() => { const b = buildBackup(sample()); b.data.expenses[0].amount = 12.5; return JSON.stringify(b); })()],
    ['bad date', (() => { const b = buildBackup(sample()); b.data.loans[0].date = '2026-02-31'; return JSON.stringify(b); })()],
    ['orphan repayment', (() => { const b = buildBackup(sample()); b.data.repayments[0].loanId = 'zzz'; return JSON.stringify(b); })()],
    ['duplicate id', (() => { const b = buildBackup(sample()); b.data.expenses.push({ ...b.data.expenses[0] }); return JSON.stringify(b); })()],
    ['unknown source type', (() => { const b = buildBackup(sample()); b.data.sources[0].type = 'gold-bars'; return JSON.stringify(b); })()],
  ];
  for (const [name, text] of bad) {
    it(`rejects ${name}`, () => {
      const r = parseBackupText(text);
      expect(r.ok).toBe(false);
      expect(typeof r.error).toBe('string');
    });
  }

  it('runs migrations from older schema versions', () => {
    const old = { format: BACKUP_FORMAT, schemaVersion: 1, data: sample() };
    const migrations = { 1: (data) => ({ ...data, expenses: data.expenses.map((e) => ({ ...e, note: e.note.toUpperCase() })) }) };
    const r = validateBackup(old, { current: 2, migrations });
    expect(r.ok).toBe(true);
    expect(r.data.expenses[0].note).toBe('LUNCH');
  });

  it('upgrades a real v1 backup: notes added, Unsorted category added', () => {
    const v1 = sample();
    delete v1.sourceHistory[0].note;
    delete v1.repayments[0].note;
    v1.categories = [{ id: 'c1', name: 'Food', budget: 20000, order: 0 }];
    const r = validateBackup({ format: BACKUP_FORMAT, schemaVersion: 1, data: v1 });
    expect(r.ok).toBe(true);
    expect(r.data.repayments[0].note).toBe('');
    expect(r.data.sourceHistory[0].note).toBe('');
    expect(r.data.categories.map((c) => [c.id, c.note])).toEqual([['c1', ''], ['unsorted', '']]);
  });

  it('rejects an old version with no migration path', () => {
    const r = validateBackup({ format: BACKUP_FORMAT, schemaVersion: 1, data: sample() }, { current: 3, migrations: {} });
    expect(r.ok).toBe(false);
  });
});

describe('database round trip', () => {
  beforeEach(async () => {
    await db.wipeAll();
  });

  it('export, wipe, import gives identical data', async () => {
    const s = sample();
    for (const store of STORES) for (const rec of s[store]) await db.put(store, rec);
    const before = await db.exportAll();
    expect(before).toEqual(sortAll(s));

    const text = JSON.stringify(buildBackup(before));
    await db.wipeAll();
    expect(await db.exportAll()).toEqual(Object.fromEntries(STORES.map((k) => [k, []])));

    const parsed = parseBackupText(text);
    expect(parsed.ok).toBe(true);
    await db.replaceAll(parsed.data);
    expect(await db.exportAll()).toEqual(before);
  });

  it('a rejected file leaves existing data untouched', async () => {
    const s = sample();
    for (const store of STORES) for (const rec of s[store]) await db.put(store, rec);
    const before = await db.exportAll();
    const parsed = parseBackupText('{"format":"danny-expense-backup","schemaVersion":1,"data":{}}');
    expect(parsed.ok).toBe(false);
    expect(await db.exportAll()).toEqual(before);
  });

  it('queries expenses by date range through the index', async () => {
    for (const [id, date] of [['a', '2026-11-30'], ['b', '2026-12-01'], ['c', '2026-12-31'], ['d', '2027-01-01']]) {
      await db.put('expenses', { id, amount: 1, categoryId: 'c1', note: '', date });
    }
    const dec = await db.expensesBetween('2026-12-01', '2026-12-31');
    expect(dec.map((e) => e.id).sort()).toEqual(['b', 'c']);
  });
});

function sortAll(data) {
  return Object.fromEntries(STORES.map((k) => [k, [...data[k]].sort((a, b) => (a.id < b.id ? -1 : 1))]));
}
