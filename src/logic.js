// Pure money and date logic. No DOM, no IndexedDB: everything here is unit tested.
// Money is always a whole number of rupees (integer). Dates are 'YYYY-MM-DD', months 'YYYY-MM'.

export const SOURCE_TYPES = [
  { id: 'bank', label: 'Bank account' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'cash', label: 'Cash' },
  { id: 'goal', label: 'Goal' },
  { id: 'property', label: 'Property' },
  { id: 'other', label: 'Other' },
];

// Property (a house, a plot) counts in Savings and Total assets, but it is not money in hand:
// income, spending and loans never go in or out of it.
export const isCash = (s) => s.type !== 'property';
export const cashAccounts = (sources) => sources.filter(isCash);

export function parseAmount(input, { allowZero = false } = {}) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isSafeInteger(input)) return null;
    return input > 0 || (allowZero && input === 0) ? input : null;
  }
  const s = String(input).replace(/[,\s]/g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isSafeInteger(n)) return null;
  return n > 0 || (allowZero && n === 0) ? n : null;
}

export function groupDigits(n) {
  return String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatPKR(n) {
  return (n < 0 ? '−' : '') + 'Rs ' + groupDigits(n);
}

const pad = (n) => String(n).padStart(2, '0');

export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const monthOf = (date) => date.slice(0, 7);
export const thisMonth = (d = new Date()) => monthOf(todayISO(d));

export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

export function lastDayOfMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(new Date(y, m, 0).getDate())}`;
}

export function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidMonth(s) {
  return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

export function daysSince(date, today = todayISO()) {
  if (!date) return null;
  const toUTC = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((toUTC(today) - toUTC(date.slice(0, 10))) / 86400000);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function monthLabel(month, long = false) {
  const [y, m] = month.split('-').map(Number);
  return long ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1];
}
export function dayLabel(date, today = todayISO()) {
  if (date === today) return 'Today';
  if (daysSince(date, today) === 1) return 'Yesterday';
  const [y, m, d] = date.split('-').map(Number);
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(y, m - 1, d).getDay()];
  return `${wd} ${d} ${MONTHS[m - 1]}${y !== Number(today.slice(0, 4)) ? ' ' + y : ''}`;
}

const sum = (arr, f = (x) => x.amount) => arr.reduce((t, x) => t + f(x), 0);

// ---- Loans (money I lent) ----

export function loanSummary(loan, repayments) {
  const returned = sum(repayments.filter((r) => r.loanId === loan.id));
  const owed = Math.max(0, loan.amount - returned);
  return { given: loan.amount, returned, owed, status: owed === 0 ? 'settled' : 'open' };
}

const personKey = (name) => name.trim().toLowerCase();

export function personTotals(loans, repayments) {
  const map = new Map();
  for (const loan of loans) {
    const k = personKey(loan.person);
    const s = loanSummary(loan, repayments);
    const p = map.get(k) || { key: k, person: loan.person.trim(), given: 0, returned: 0, owed: 0, loans: 0 };
    p.given += s.given;
    p.returned += Math.min(s.returned, s.given);
    p.owed += s.owed;
    p.loans += 1;
    map.set(k, p);
  }
  return [...map.values()].sort((a, b) => b.owed - a.owed || a.person.localeCompare(b.person));
}

export function totalOwed(loans, repayments) {
  return sum(loans, (l) => loanSummary(l, repayments).owed);
}

export const samePerson = (a, b) => personKey(a) === personKey(b);

// ---- Income vs expenses ----

export const expensesInMonth = (expenses, month) => expenses.filter((e) => e.date.startsWith(month + '-'));

export function monthlyRemaining(income, expenses, month) {
  const inc = sum(income.filter((i) => i.month === month));
  const spent = sum(expensesInMonth(expenses, month));
  return { income: inc, spent, remaining: inc - spent };
}

export function monthsWithActivity(income, expenses) {
  const set = new Set([...income.map((i) => i.month), ...expenses.map((e) => monthOf(e.date))]);
  return [...set].sort().reverse();
}

// ---- Budgets ----

export function budgetStatus(spent, limit) {
  if (!limit) return null;
  if (spent > limit) return 'over';
  if (spent * 5 >= limit * 4) return 'warn'; // spent >= 80% of limit, in integers
  return 'ok';
}

export function budgetReport(categories, expenses, month) {
  const totals = Object.fromEntries(totalsByCategory(expensesInMonth(expenses, month)).map((t) => [t.categoryId, t.total]));
  return categories
    .filter((c) => c.budget)
    .map((c) => {
      const spent = totals[c.id] || 0;
      return { id: c.id, name: c.name, limit: c.budget, spent, left: c.budget - spent, status: budgetStatus(spent, c.budget) };
    });
}

// ---- Spending totals ----

export function totalsByDay(expenses) {
  const out = {};
  for (const e of expenses) out[e.date] = (out[e.date] || 0) + e.amount;
  return out;
}

export function totalsByCategory(expenses) {
  const map = new Map();
  for (const e of expenses) map.set(e.categoryId, (map.get(e.categoryId) || 0) + e.amount);
  return [...map].map(([categoryId, total]) => ({ categoryId, total })).sort((a, b) => b.total - a.total);
}

export function compareMonths(expenses, month) {
  const prev = addMonths(month, -1);
  const cur = Object.fromEntries(totalsByCategory(expensesInMonth(expenses, month)).map((t) => [t.categoryId, t.total]));
  const old = Object.fromEntries(totalsByCategory(expensesInMonth(expenses, prev)).map((t) => [t.categoryId, t.total]));
  const ids = new Set([...Object.keys(cur), ...Object.keys(old)]);
  return [...ids]
    .map((id) => ({ categoryId: id, current: cur[id] || 0, previous: old[id] || 0, diff: (cur[id] || 0) - (old[id] || 0) }))
    .sort((a, b) => Math.max(b.current, b.previous) - Math.max(a.current, a.previous));
}

// Average spend per day so far this month (or over the whole month for past months).
export function dailyAverage(expenses, month, today = todayISO()) {
  const spent = sum(expensesInMonth(expenses, month));
  const days = monthOf(today) === month ? Number(today.slice(8, 10)) : Number(lastDayOfMonth(month).slice(8, 10));
  return days ? Math.round(spent / days) : 0;
}

// ---- Savings ----

export function sourceTotals(sources) {
  const byType = {};
  for (const s of sources) byType[s.type] = (byType[s.type] || 0) + s.value;
  return { total: sum(sources, (s) => s.value), byType };
}

export const sourceTypeLabel = (id) => (SOURCE_TYPES.find((t) => t.id === id) || { label: id }).label;

// "Whole day" entry: one day's spending split across categories.
// parts: [{ categoryId, amount (text or number), note }]. total is optional:
// when given, whatever is not divided is saved as Unsorted so nothing is lost.
export function planDayEntries({ date, total, parts, unsortedId = 'unsorted', makeId }) {
  if (!isValidDate(date)) return { ok: false, error: 'Pick a valid date.' };
  const rows = [];
  for (const p of parts) {
    if (p.amount === '' || p.amount === null || p.amount === undefined) continue;
    const n = parseAmount(p.amount);
    if (!n) return { ok: false, error: 'Amounts must be whole rupees.' };
    rows.push({ categoryId: p.categoryId, amount: n, note: (p.note || '').trim() });
  }
  let t = null;
  if (total !== '' && total !== null && total !== undefined) {
    t = parseAmount(total);
    if (!t) return { ok: false, error: 'Total must be whole rupees.' };
  }
  const divided = rows.reduce((s, r) => s + r.amount, 0);
  if (t !== null && divided > t) {
    return { ok: false, error: `You divided ${formatPKR(divided)}, which is more than the total ${formatPKR(t)}.` };
  }
  const leftover = t === null ? 0 : t - divided;
  if (leftover > 0) rows.push({ categoryId: unsortedId, amount: leftover, note: 'Rest of the day, not divided' });
  if (!rows.length) return { ok: false, error: 'Enter at least one amount.' };
  const records = rows.map((r) => ({ id: makeId(), amount: r.amount, categoryId: r.categoryId, note: r.note, date }));
  return { ok: true, records, divided, leftover, total: divided + leftover };
}

// Everything you own: money in hand (savings sources) plus money others still owe you.
// Owed money is kept apart from savings: it is yours, but not in your hand yet.
export function totalAssets(sources, loans, repayments) {
  const s = sourceTotals(sources);
  const people = personTotals(loans, repayments).filter((p) => p.owed > 0);
  const owed = people.reduce((t, p) => t + p.owed, 0);
  const property = s.byType.property || 0;
  const types = SOURCE_TYPES.filter((t) => t.id !== 'property').map((t) => ({ ...t, value: s.byType[t.id] || 0 })).filter((t) => t.value > 0);
  const properties = sources.filter((x) => !isCash(x)).sort((a, b) => b.value - a.value);
  return { inHand: s.total - property, property, properties, owed, total: s.total + owed, types, people };
}
