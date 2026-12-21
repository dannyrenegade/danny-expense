import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { openDB } from 'idb';
import { planAiChanges, AI_CHANGES_FORMAT, UNSORTED_ID } from '../../src/ai.js';

// Creates the database exactly as app version 1 did, with v1 records (no notes).
async function makeV1Database() {
  const db = await openDB('danny-expense', 1, {
    upgrade(d) {
      d.createObjectStore('sources', { keyPath: 'id' });
      d.createObjectStore('sourceHistory', { keyPath: 'id' }).createIndex('sourceId', 'sourceId');
      d.createObjectStore('loans', { keyPath: 'id' }).createIndex('person', 'person');
      d.createObjectStore('repayments', { keyPath: 'id' }).createIndex('loanId', 'loanId');
      const ex = d.createObjectStore('expenses', { keyPath: 'id' });
      ex.createIndex('date', 'date');
      ex.createIndex('categoryId', 'categoryId');
      d.createObjectStore('categories', { keyPath: 'id' });
      d.createObjectStore('income', { keyPath: 'id' }).createIndex('month', 'month');
      d.createObjectStore('meta', { keyPath: 'key' });
    },
  });
  await db.put('loans', { id: 'l1', person: 'Ali', amount: 10000, date: '2026-11-01', note: '' });
  await db.put('repayments', { id: 'r1', loanId: 'l1', amount: 4000, date: '2026-11-10' });
  await db.put('sources', { id: 's1', name: 'Bank', type: 'bank', platform: '', value: 5, note: '', updatedOn: '2026-12-01' });
  await db.put('sourceHistory', { id: 'h1', sourceId: 's1', value: 5, date: '2026-12-01' });
  await db.put('categories', { id: 'c1', name: 'Food', budget: null, order: 0 });
  await db.put('categories', { id: 'c2', name: 'Fuel', budget: null, order: 1 });
  db.close();
}

describe('upgrading a v1 database', () => {
  it('adds notes to old records and keeps everything else', async () => {
    await makeV1Database();
    const db = await import('../../src/db.js');
    await db.ensureUnsorted();
    const data = await db.exportAll();
    expect(data.repayments).toEqual([{ id: 'r1', loanId: 'l1', amount: 4000, date: '2026-11-10', note: '' }]);
    expect(data.sourceHistory[0].note).toBe('');
    expect(data.categories.map((c) => [c.id, c.note])).toEqual([['c1', ''], ['c2', ''], [UNSORTED_ID, '']]);
    expect(data.loans).toHaveLength(1);
  });

  it('applies an AI plan in one go and undoes it exactly', async () => {
    const db = await import('../../src/db.js');
    await db.put('expenses', { id: 'e1', amount: 1800, categoryId: UNSORTED_ID, note: 'petrol 1500 chai 300', date: '2026-12-17' });
    await db.put('expenses', { id: 'e2', amount: 650, categoryId: UNSORTED_ID, note: 'careem', date: '2026-12-18' });
    const before = await db.exportAll();

    const plan = planAiChanges(before, {
      format: AI_CHANGES_FORMAT, version: 1,
      newCategories: [{ name: 'Transport', note: 'Careem, rickshaw' }],
      updates: [{ id: 'e2', category: 'Transport', note: 'Careem to office' }],
      splits: [{ id: 'e1', parts: [{ amount: 1500, category: 'Fuel', note: 'Petrol' }, { amount: 300, category: 'Food', note: 'Chai' }] }],
      additions: [{ date: '2026-12-16', amount: 300, category: 'Transport', note: 'Rickshaw' }],
      summary: 'Fuel is the biggest cost.',
    }, { makeId: db.uid, today: '2026-12-18' });
    expect(plan.count).toBe(3);
    await db.applyAiPlan(plan);

    const after = await db.exportAll();
    expect(after.expenses.find((e) => e.id === 'e1')).toBeUndefined();
    expect(after.expenses).toHaveLength(4);
    expect(after.expenses.reduce((t, e) => t + e.amount, 0)).toBe(1800 + 650 + 300);
    expect(after.expenses.filter((e) => e.categoryId === UNSORTED_ID)).toHaveLength(0);
    expect(after.categories.some((c) => c.name === 'Transport')).toBe(true);
    expect((await db.getMeta('aiReview')).summary).toBe('Fuel is the biggest cost.');

    expect(await db.undoAiPlan()).toBe(true);
    expect(await db.exportAll()).toEqual(before);
    expect(await db.undoAiPlan()).toBe(false);
  });
});

describe('addIncome', () => {
  it('records income and adds it to the picked savings source with a history point', async () => {
    const db = await import('../../src/db.js');
    await db.put('sources', { id: 'acc', name: 'Meezan', type: 'bank', platform: '', value: 1000, note: '', updatedOn: '2026-12-01' });
    await db.addIncome({ id: 'i1', amount: 50000, month: '2026-12', source: 'Salary', note: '' }, 'acc', '2026-12-20');
    expect((await db.get('sources', 'acc')).value).toBe(51000);
    expect((await db.get('sources', 'acc')).updatedOn).toBe('2026-12-20');
    const hist = (await db.all('sourceHistory')).filter((h) => h.sourceId === 'acc');
    expect(hist.at(-1)).toMatchObject({ value: 51000, date: '2026-12-20', note: '+50000 income (Salary)' });
    expect(await db.get('income', 'i1')).toBeTruthy();
    // Without a source only the income is saved.
    await db.addIncome({ id: 'i2', amount: 700, month: '2026-12', source: '', note: '' }, null, '2026-12-20');
    expect((await db.get('sources', 'acc')).value).toBe(51000);
  });
});

describe('saveWithMove', () => {
  it('repayment adds to an account, lending takes from it, and an overdraw saves nothing', async () => {
    const db = await import('../../src/db.js');
    await db.put('sources', { id: 'wal', name: 'JazzCash', type: 'cash', platform: '', value: 3000, note: '', updatedOn: '2026-12-01' });
    await db.saveWithMove('loans', { id: 'L1', person: 'Ali', amount: 2000, date: '2026-12-21', note: '' },
      { sourceId: 'wal', delta: -2000, date: '2026-12-21', note: 'Lent to Ali' });
    expect((await db.get('sources', 'wal')).value).toBe(1000);
    await db.saveWithMove('repayments', { id: 'R1', loanId: 'L1', amount: 500, date: '2026-12-21', note: '' },
      { sourceId: 'wal', delta: 500, date: '2026-12-21', note: 'Ali paid back' });
    expect((await db.get('sources', 'wal')).value).toBe(1500);
    await expect(db.saveWithMove('loans', { id: 'L2', person: 'Sara', amount: 9000, date: '2026-12-21', note: '' },
      { sourceId: 'wal', delta: -9000, date: '2026-12-21' })).rejects.toThrow(/only has/);
    expect(await db.get('loans', 'L2')).toBeUndefined();
    expect((await db.get('sources', 'wal')).value).toBe(1500);
    const notes = (await db.all('sourceHistory')).filter((h) => h.sourceId === 'wal').map((h) => h.note);
    expect(notes).toEqual(['Lent to Ali', 'Ali paid back']);
  });
  it('a whole day of expenses comes out of one account in one step', async () => {
    const db = await import('../../src/db.js');
    await db.put('sources', { id: 'hbl', name: 'HBL', type: 'bank', platform: '', value: 5000, note: '', updatedOn: '2026-12-01' });
    const day = [
      { id: 'E1', amount: 500, categoryId: 'food', note: '', date: '2026-12-21' },
      { id: 'E2', amount: 1000, categoryId: 'transport', note: '', date: '2026-12-21' },
    ];
    await db.saveWithMove('expenses', day, { sourceId: 'hbl', delta: -1500, date: '2026-12-21', note: 'Spent: today' });
    expect((await db.get('sources', 'hbl')).value).toBe(3500);
    expect(await db.get('expenses', 'E2')).toBeTruthy();
    await expect(db.saveWithMove('expenses', [{ id: 'E3', amount: 9000, categoryId: 'food', note: '', date: '2026-12-21' }],
      { sourceId: 'hbl', delta: -9000, date: '2026-12-21' })).rejects.toThrow(/HBL only has Rs 3,500/);
    expect(await db.get('expenses', 'E3')).toBeUndefined();
  });
});
