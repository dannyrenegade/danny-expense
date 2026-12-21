import { describe, it, expect } from 'vitest';
import {
  parseAmount, formatPKR, todayISO, addMonths, isValidDate, isValidMonth,
  loanSummary, personTotals, totalOwed,
  monthlyRemaining, monthsWithActivity,
  budgetStatus, budgetReport,
  totalsByDay, totalsByCategory, compareMonths,
  sourceTotals, daysSince,
} from '../../src/logic.js';

describe('parseAmount', () => {
  it('accepts whole rupees with grouping', () => {
    expect(parseAmount('1,250')).toBe(1250);
    expect(parseAmount(' 10 000 ')).toBe(10000);
    expect(parseAmount(500)).toBe(500);
  });
  it('rejects empty, zero, negative, decimal and junk', () => {
    for (const bad of ['', '0', '-5', '12.5', 'abc', null, undefined, '1e9', 12.5, NaN]) {
      expect(parseAmount(bad)).toBeNull();
    }
  });
  it('allows zero only when asked (savings values)', () => {
    expect(parseAmount('0', { allowZero: true })).toBe(0);
  });
  it('rejects values beyond the safe integer range', () => {
    expect(parseAmount('99999999999999999999')).toBeNull();
  });
});

describe('formatPKR', () => {
  it('groups thousands', () => {
    expect(formatPKR(0)).toBe('Rs 0');
    expect(formatPKR(1250)).toBe('Rs 1,250');
    expect(formatPKR(1234567)).toBe('Rs 1,234,567');
    expect(formatPKR(-5000)).toBe('−Rs 5,000');
  });
});

describe('dates', () => {
  it('uses the local calendar day', () => {
    expect(todayISO(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
  it('adds months across years', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2025-12', 1)).toBe('2026-01');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
  });
  it('validates dates and months', () => {
    expect(isValidDate('2026-02-28')).toBe(true);
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('2026-2-3')).toBe(false);
    expect(isValidMonth('2026-12')).toBe(true);
    expect(isValidMonth('2026-13')).toBe(false);
  });
  it('counts days since a date', () => {
    expect(daysSince('2026-12-01', '2026-12-18')).toBe(17);
    expect(daysSince(null, '2026-12-18')).toBeNull();
  });
});

describe('loans', () => {
  const loan = { id: 'L1', person: 'Ali', amount: 10000, date: '2026-11-01', note: '' };

  it('10,000 with 4,000 and 1,000 back leaves 5,000 owed', () => {
    const reps = [
      { id: 'r1', loanId: 'L1', amount: 4000, date: '2026-11-10' },
      { id: 'r2', loanId: 'L1', amount: 1000, date: '2026-11-20' },
    ];
    expect(loanSummary(loan, reps)).toEqual({ given: 10000, returned: 5000, owed: 5000, status: 'open' });
  });

  it('a further 5,000 settles it', () => {
    const reps = [
      { id: 'r1', loanId: 'L1', amount: 4000, date: '2026-11-10' },
      { id: 'r2', loanId: 'L1', amount: 1000, date: '2026-11-20' },
      { id: 'r3', loanId: 'L1', amount: 5000, date: '2026-12-01' },
    ];
    expect(loanSummary(loan, reps)).toEqual({ given: 10000, returned: 10000, owed: 0, status: 'settled' });
  });

  it('ignores repayments of other loans and never goes negative', () => {
    const reps = [
      { id: 'r1', loanId: 'OTHER', amount: 9000, date: '2026-11-10' },
      { id: 'r2', loanId: 'L1', amount: 12000, date: '2026-11-20' },
    ];
    expect(loanSummary(loan, reps)).toEqual({ given: 10000, returned: 12000, owed: 0, status: 'settled' });
  });

  it('totals per person and overall across several loans', () => {
    const loans = [
      { id: 'a1', person: 'Ali', amount: 10000, date: '2026-10-01', note: '' },
      { id: 'a2', person: 'ali ', amount: 3000, date: '2026-11-01', note: '' },
      { id: 'b1', person: 'Bilal', amount: 7000, date: '2026-09-01', note: '' },
      { id: 'c1', person: 'Sara', amount: 2000, date: '2026-09-01', note: '' },
    ];
    const reps = [
      { id: 'x1', loanId: 'a1', amount: 4000, date: '2026-10-10' },
      { id: 'x2', loanId: 'b1', amount: 7000, date: '2026-10-10' },
      { id: 'x3', loanId: 'c1', amount: 500, date: '2026-10-10' },
    ];
    const people = personTotals(loans, reps);
    expect(people.map((p) => [p.person, p.owed, p.loans])).toEqual([
      ['Ali', 9000, 2],
      ['Sara', 1500, 1],
      ['Bilal', 0, 1],
    ]);
    expect(totalOwed(loans, reps)).toBe(10500);
  });

  it('owes nothing with no loans', () => {
    expect(totalOwed([], [])).toBe(0);
    expect(personTotals([], [])).toEqual([]);
  });
});

describe('monthly remaining', () => {
  const income = [
    { id: 'i1', amount: 150000, month: '2026-11', source: 'Salary', note: '' },
    { id: 'i2', amount: 20000, month: '2026-11', source: 'Freelance', note: '' },
  ];
  const expenses = [
    { id: 'e1', amount: 3000, categoryId: 'food', note: '', date: '2026-11-03' },
    { id: 'e2', amount: 7000, categoryId: 'fuel', note: '', date: '2026-11-30' },
    { id: 'e3', amount: 2500, categoryId: 'food', note: '', date: '2026-12-01' },
  ];

  it('income minus expenses for a month', () => {
    expect(monthlyRemaining(income, expenses, '2026-11')).toEqual({ income: 170000, spent: 10000, remaining: 160000 });
  });
  it('a month with no income goes negative', () => {
    expect(monthlyRemaining(income, expenses, '2026-12')).toEqual({ income: 0, spent: 2500, remaining: -2500 });
  });
  it('a month with no expenses keeps all income', () => {
    expect(monthlyRemaining([{ id: 'x', amount: 5000, month: '2027-01', source: '', note: '' }], expenses, '2027-01'))
      .toEqual({ income: 5000, spent: 0, remaining: 5000 });
  });
  it('lists months with activity, newest first', () => {
    expect(monthsWithActivity(income, expenses)).toEqual(['2026-12', '2026-11']);
  });
});

describe('budgets', () => {
  it('ok under 80%, warn from 80% up to the limit, over above it', () => {
    expect(budgetStatus(7999, 10000)).toBe('ok');
    expect(budgetStatus(8000, 10000)).toBe('warn');
    expect(budgetStatus(10000, 10000)).toBe('warn');
    expect(budgetStatus(10001, 10000)).toBe('over');
    expect(budgetStatus(500, null)).toBeNull();
  });
  it('reports per category for one month', () => {
    const cats = [
      { id: 'food', name: 'Food', budget: 10000, order: 0 },
      { id: 'fuel', name: 'Fuel', budget: 5000, order: 1 },
      { id: 'fun', name: 'Fun', budget: null, order: 2 },
    ];
    const ex = [
      { id: '1', amount: 8500, categoryId: 'food', note: '', date: '2026-12-02' },
      { id: '2', amount: 6000, categoryId: 'fuel', note: '', date: '2026-12-03' },
      { id: '3', amount: 9999, categoryId: 'fuel', note: '', date: '2026-11-03' },
      { id: '4', amount: 100, categoryId: 'fun', note: '', date: '2026-12-03' },
    ];
    const r = budgetReport(cats, ex, '2026-12');
    expect(r.map((b) => [b.id, b.spent, b.status])).toEqual([
      ['food', 8500, 'warn'],
      ['fuel', 6000, 'over'],
    ]);
  });
});

describe('spending totals', () => {
  const ex = [
    { id: '1', amount: 100, categoryId: 'food', note: '', date: '2026-12-02' },
    { id: '2', amount: 200, categoryId: 'food', note: '', date: '2026-12-02' },
    { id: '3', amount: 50, categoryId: 'fuel', note: '', date: '2026-12-03' },
    { id: '4', amount: 400, categoryId: 'fuel', note: '', date: '2026-11-03' },
    { id: '5', amount: 70, categoryId: 'gift', note: '', date: '2026-11-04' },
  ];
  it('by day', () => {
    expect(totalsByDay(ex)).toEqual({ '2026-12-02': 300, '2026-12-03': 50, '2026-11-03': 400, '2026-11-04': 70 });
  });
  it('by category, largest first', () => {
    expect(totalsByCategory(ex.filter((e) => e.date.startsWith('2026-12')))).toEqual([
      { categoryId: 'food', total: 300 },
      { categoryId: 'fuel', total: 50 },
    ]);
  });
  it('compares a month with the one before, per category', () => {
    expect(compareMonths(ex, '2026-12')).toEqual([
      { categoryId: 'fuel', current: 50, previous: 400, diff: -350 },
      { categoryId: 'food', current: 300, previous: 0, diff: 300 },
      { categoryId: 'gift', current: 0, previous: 70, diff: -70 },
    ]);
  });
});

describe('savings sources', () => {
  it('totals overall and per type', () => {
    const s = [
      { id: '1', type: 'bank', value: 100000 },
      { id: '2', type: 'crypto', value: 50000 },
      { id: '3', type: 'bank', value: 25000 },
      { id: '4', type: 'cash', value: 0 },
    ];
    expect(sourceTotals(s)).toEqual({ total: 175000, byType: { bank: 125000, crypto: 50000, cash: 0 } });
  });
});

describe('planDayEntries', async () => {
  const { planDayEntries } = await import('../../src/logic.js');
  let i = 0;
  const makeId = () => 'id' + ++i;
  const date = '2026-12-19';

  it('makes one expense per filled category and skips blanks', () => {
    const r = planDayEntries({ date, parts: [
      { categoryId: 'food', amount: '500', note: ' lunch ' },
      { categoryId: 'travel', amount: '1,000' },
      { categoryId: 'bills', amount: '' },
    ], makeId });
    expect(r.ok).toBe(true);
    expect(r.records.map((x) => [x.categoryId, x.amount, x.note, x.date])).toEqual([
      ['food', 500, 'lunch', date], ['travel', 1000, '', date],
    ]);
    expect(r.total).toBe(1500);
    expect(r.leftover).toBe(0);
  });

  it('saves the undivided rest of a total as Unsorted', () => {
    const r = planDayEntries({ date, total: '2,000', parts: [{ categoryId: 'food', amount: '500' }], makeId });
    expect(r.ok).toBe(true);
    expect(r.leftover).toBe(1500);
    expect(r.records[1]).toMatchObject({ categoryId: 'unsorted', amount: 1500 });
    expect(r.total).toBe(2000);
  });

  it('a total with nothing divided becomes one Unsorted expense', () => {
    const r = planDayEntries({ date, total: '800', parts: [], makeId });
    expect(r.records).toHaveLength(1);
    expect(r.records[0]).toMatchObject({ categoryId: 'unsorted', amount: 800 });
  });

  it('refuses parts larger than the total, nothing at all, and bad input', () => {
    expect(planDayEntries({ date, total: '100', parts: [{ categoryId: 'food', amount: '500' }], makeId }).ok).toBe(false);
    expect(planDayEntries({ date, parts: [{ categoryId: 'food', amount: '' }], makeId }).error).toMatch(/at least one/);
    expect(planDayEntries({ date, parts: [{ categoryId: 'food', amount: '12.5' }], makeId }).ok).toBe(false);
    expect(planDayEntries({ date: '2026-13-40', parts: [{ categoryId: 'food', amount: '5' }], makeId }).ok).toBe(false);
  });
});

describe('totalAssets', async () => {
  const { totalAssets } = await import('../../src/logic.js');
  it('adds savings in hand and money still owed, keeping them apart', () => {
    const sources = [
      { id: 'a', type: 'bank', value: 50000 }, { id: 'b', type: 'cash', value: 3000 }, { id: 'c', type: 'bank', value: 7000 },
    ];
    const loans = [
      { id: 'l1', person: 'Ali', amount: 10000 }, { id: 'l2', person: 'ali ', amount: 2000 }, { id: 'l3', person: 'Sara', amount: 5000 },
    ];
    const repayments = [{ loanId: 'l1', amount: 4000 }, { loanId: 'l3', amount: 5000 }];
    const r = totalAssets(sources, loans, repayments);
    expect(r.inHand).toBe(60000);
    expect(r.owed).toBe(8000);
    expect(r.total).toBe(68000);
    expect(r.types.map((t) => [t.id, t.value])).toEqual([['bank', 57000], ['cash', 3000]]);
    expect(r.people.map((p) => [p.person, p.owed])).toEqual([['Ali', 8000]]); // Sara settled: not listed
  });
  it('is all zero with no data', () => {
    expect(totalAssets([], [], [])).toMatchObject({ inHand: 0, owed: 0, total: 0, types: [], people: [] });
  });
  it('counts property in the total but not in hand', () => {
    const sources = [
      { id: 'a', type: 'bank', value: 40000 },
      { id: 'h', type: 'property', name: 'Home', value: 9000000 },
      { id: 'p', type: 'property', name: 'Plot', value: 3000000 },
    ];
    const r = totalAssets(sources, [{ id: 'l1', person: 'Ali', amount: 5000 }], []);
    expect(r.inHand).toBe(40000);
    expect(r.property).toBe(12000000);
    expect(r.total).toBe(12045000);
    expect(r.types.map((t) => t.id)).toEqual(['bank']);
    expect(r.properties.map((p) => p.name)).toEqual(['Home', 'Plot']);
  });
  it('cashAccounts leaves property out of the pay-from and add-to lists', async () => {
    const { cashAccounts } = await import('../../src/logic.js');
    expect(cashAccounts([{ id: 'a', type: 'cash' }, { id: 'h', type: 'property' }]).map((x) => x.id)).toEqual(['a']);
  });
});
