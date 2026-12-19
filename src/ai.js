// AI round trip: export expenses + rules as text for any AI chat, then check and
// apply the JSON changes it sends back. Pure functions, unit tested.
import { isValidDate, monthOf, addMonths, todayISO, expensesInMonth, totalsByCategory } from './logic.js';

export const UNSORTED_ID = 'unsorted';
export const AI_CHANGES_FORMAT = 'danny-expense-ai-changes';
export const AI_VERSION = 1;
export const MAX_NOTE = 200;

export const SCOPES = [
  { id: 'unsorted', label: 'Unsorted only' },
  { id: 'month', label: 'This month' },
  { id: '3months', label: 'Last 3 months' },
];

export function selectExpenses(expenses, scope, today = todayISO()) {
  const month = monthOf(today);
  if (scope === 'unsorted') return expenses.filter((e) => e.categoryId === UNSORTED_ID);
  if (scope === 'month') return expensesInMonth(expenses, month);
  if (scope === '3months') return expenses.filter((e) => e.date >= addMonths(month, -2) + '-01');
  return expenses;
}

const json = (v) => JSON.stringify(v, null, 2);

export function buildAiExport({ expenses, categories, income }, { scope = 'unsorted', today = todayISO() } = {}) {
  const name = (id) => (categories.find((c) => c.id === id) || { name: 'Unsorted' }).name;
  const chosen = selectExpenses(expenses, scope, today)
    .slice()
    .sort((a, b) => (a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1))
    .map((e) => ({ id: e.id, date: e.date, amount: e.amount, category: name(e.categoryId), note: e.note }));
  const targets = categories
    .filter((c) => c.id !== UNSORTED_ID)
    .map((c) => ({ name: c.name, ...(c.note ? { note: c.note } : {}), ...(c.budget ? { budget: c.budget } : {}) }));
  const month = monthOf(today);
  const context = {};
  for (const m of [addMonths(month, -2), addMonths(month, -1), month]) {
    const inMonth = expensesInMonth(expenses, m);
    context[m] = {
      income: income.filter((i) => i.month === m).reduce((t, i) => t + i.amount, 0),
      spent: inMonth.reduce((t, e) => t + e.amount, 0),
      byCategory: Object.fromEntries(totalsByCategory(inMonth).map((t) => [name(t.categoryId), t.total])),
    };
  }
  const scopeLabel = (SCOPES.find((s) => s.id === scope) || { label: scope }).label.toLowerCase();

  return `# Danny Expense: expenses to organise

Made on ${today} by the Danny Expense app. Amounts are Pakistani rupees (PKR), whole numbers. Dates are YYYY-MM-DD.
This file has ${chosen.length} expenses (${scopeLabel}). Please follow the instructions below and reply in the exact format at the end.

## What to do

1. Give every expense the best category from the "Categories" list. Expenses whose category is "Unsorted" must all get a real category. Category notes say what belongs in each one.
2. Write a short, clear note for each expense you change: at most 60 characters, plain English, keep shop and people names.
3. If one expense clearly covers several things with their own amounts (for example the note "petrol 1500 + chai 300"), split it into parts. The parts must add up exactly to the original amount.
4. If I pasted extra spending as plain text after this file (for example "yesterday rickshaw 300"), add each item as a new expense.
5. Create a new category only when none of the existing ones fit and it will be used again. At most 3 new categories.
6. Use the "Context" section to tell me, in a few short sentences, where I am spending too much and what to cut first.

## Rules

- Never change an expense's amount or date. Never delete an expense. A split replaces one expense with its parts.
- Refer to existing expenses by their "id", exactly as given.
- Use category names exactly as listed, or as you define them in "newCategories".
- Amounts are whole rupees: integers only, no decimals, no commas, no "Rs".
- Leave out expenses you would not change.
- Do not put the same id in "updates" and "splits", or twice in either.
- If you are unsure about an expense, leave it out and ask in "questions".

## Reply format

Reply with ONE JSON code block and nothing else, exactly in this shape (empty lists are fine):

\`\`\`json
{
  "format": "${AI_CHANGES_FORMAT}",
  "version": ${AI_VERSION},
  "newCategories": [{ "name": "Pets", "note": "Cat food, vet" }],
  "updates": [{ "id": "EXPENSE_ID", "category": "Fuel", "note": "Petrol at Shell" }],
  "splits": [{ "id": "EXPENSE_ID", "parts": [
    { "amount": 1500, "category": "Fuel", "note": "Petrol" },
    { "amount": 300, "category": "Food", "note": "Chai" }
  ] }],
  "additions": [{ "date": "${today}", "amount": 300, "category": "Transport", "note": "Rickshaw" }],
  "summary": "Two or three sentences on where the money goes and what is too high.",
  "insights": ["One concrete tip per item."],
  "questions": ["Anything you could not decide."]
}
\`\`\`

## Categories

\`\`\`json
${json(targets)}
\`\`\`

## Expenses

\`\`\`json
${json(chosen)}
\`\`\`

## Context: last 3 months

\`\`\`json
${json(context)}
\`\`\`
`;
}

// Finds the JSON object in an AI reply: plain JSON, a fenced code block, or JSON with text around it.
export function extractJson(text) {
  if (text && typeof text === 'object') return text;
  if (typeof text !== 'string') return null;
  const tries = [text.trim()];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) tries.push(fence[1].trim());
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a !== -1 && b > a) tries.push(text.slice(a, b + 1));
  for (const t of tries) {
    try {
      const v = JSON.parse(t);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch { /* try the next form */ }
  }
  return null;
}

const cleanNote = (v, fallback) => (typeof v === 'string' ? v.trim().slice(0, MAX_NOTE) : fallback);
const isAmount = (v) => Number.isSafeInteger(v) && v > 0;
const list = (v) => (Array.isArray(v) ? v : []);
const strings = (v) => list(v).filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim().slice(0, 500)).slice(0, 20);

// Checks an AI reply against the data and returns a plan to preview and apply.
// Bad items are skipped and listed in `problems`; good ones are kept.
export function planAiChanges({ expenses, categories }, reply, { makeId, today = todayISO() } = {}) {
  const obj = extractJson(reply);
  if (!obj) return { ok: false, error: 'No JSON found. Paste the whole reply from the AI, including the JSON block.' };
  if (obj.format !== AI_CHANGES_FORMAT) return { ok: false, error: `This is not a Danny Expense AI reply (expected "format": "${AI_CHANGES_FORMAT}").` };
  if (obj.version !== AI_VERSION) return { ok: false, error: `Unsupported reply version ${JSON.stringify(obj.version)}; expected ${AI_VERSION}.` };

  const problems = [];
  const byName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
  let order = Math.max(-1, ...categories.map((c) => c.order));
  const newCategories = [];
  for (const c of list(obj.newCategories)) {
    const nm = typeof c?.name === 'string' ? c.name.trim().slice(0, 30) : '';
    if (!nm) { problems.push('A new category has no name.'); continue; }
    if (byName.has(nm.toLowerCase())) continue; // already exists: just use it
    if (newCategories.length >= 3) { problems.push(`Too many new categories; skipped "${nm}".`); continue; }
    const rec = { id: makeId(), name: nm, budget: null, order: ++order, note: cleanNote(c.note, '') };
    newCategories.push(rec);
    byName.set(nm.toLowerCase(), rec.id);
  }
  const resolve = (n) => (typeof n === 'string' ? byName.get(n.trim().toLowerCase()) : undefined);
  const byId = new Map(expenses.map((e) => [e.id, e]));
  const touched = new Set();
  const label = (e) => `${e.amount} on ${e.date}${e.note ? ` ("${e.note}")` : ''}`;

  const updates = [];
  let unchanged = 0;
  for (const u of list(obj.updates)) {
    const before = byId.get(u?.id);
    if (!before) { problems.push(`Update for unknown expense id ${JSON.stringify(u?.id)}.`); continue; }
    if (touched.has(before.id)) { problems.push(`Expense ${label(before)} appears more than once; only the first change is used.`); continue; }
    let categoryId = before.categoryId;
    if (u.category !== undefined) {
      categoryId = resolve(u.category);
      if (!categoryId) { problems.push(`Unknown category "${u.category}" for expense ${label(before)}.`); continue; }
    }
    const after = { ...before, categoryId, note: cleanNote(u.note, before.note) };
    if (after.categoryId === before.categoryId && after.note === before.note) { unchanged++; continue; }
    touched.add(before.id);
    updates.push({ before, after });
  }

  const splits = [];
  for (const s of list(obj.splits)) {
    const original = byId.get(s?.id);
    if (!original) { problems.push(`Split for unknown expense id ${JSON.stringify(s?.id)}.`); continue; }
    if (touched.has(original.id)) { problems.push(`Expense ${label(original)} appears more than once; only the first change is used.`); continue; }
    const parts = list(s.parts);
    if (parts.length < 2) { problems.push(`Split of ${label(original)} needs at least 2 parts.`); continue; }
    const bad = parts.find((p) => !isAmount(p?.amount) || !resolve(p?.category));
    if (bad) { problems.push(`Split of ${label(original)} has a part with a bad amount or unknown category (${JSON.stringify(bad)}).`); continue; }
    const total = parts.reduce((t, p) => t + p.amount, 0);
    if (total !== original.amount) { problems.push(`Split of ${label(original)}: parts add up to ${total}, not ${original.amount}.`); continue; }
    touched.add(original.id);
    splits.push({
      original,
      parts: parts.map((p) => ({ id: makeId(), amount: p.amount, categoryId: resolve(p.category), note: cleanNote(p.note, ''), date: original.date })),
    });
  }

  const additions = [];
  for (const a of list(obj.additions)) {
    if (!isAmount(a?.amount)) { problems.push(`New expense with a bad amount (${JSON.stringify(a?.amount)}) skipped.`); continue; }
    if (!isValidDate(a.date) || a.date > today) { problems.push(`New expense of ${a.amount} has a bad or future date (${JSON.stringify(a.date)}).`); continue; }
    const categoryId = resolve(a.category);
    if (!categoryId) { problems.push(`New expense of ${a.amount} has an unknown category "${a.category}".`); continue; }
    additions.push({ id: makeId(), amount: a.amount, categoryId, note: cleanNote(a.note, ''), date: a.date });
  }

  // Only create categories something actually uses.
  const used = new Set([...updates.map((u) => u.after.categoryId), ...splits.flatMap((s) => s.parts.map((p) => p.categoryId)), ...additions.map((a) => a.categoryId)]);
  const keptCategories = newCategories.filter((c) => used.has(c.id));

  return {
    ok: true,
    newCategories: keptCategories,
    updates,
    splits,
    additions,
    unchanged,
    problems,
    summary: typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 2000) : '',
    insights: strings(obj.insights),
    questions: strings(obj.questions),
    count: updates.length + splits.length + additions.length,
  };
}
