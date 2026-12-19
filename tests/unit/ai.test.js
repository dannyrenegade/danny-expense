import { describe, it, expect } from 'vitest';
import { buildAiExport, planAiChanges, extractJson, AI_CHANGES_FORMAT, UNSORTED_ID } from '../../src/ai.js';

const categories = [
  { id: UNSORTED_ID, name: 'Unsorted', budget: null, order: -1, note: '' },
  { id: 'food', name: 'Food', budget: 20000, order: 0, note: 'Restaurants, chai, snacks' },
  { id: 'fuel', name: 'Fuel', budget: null, order: 1, note: '' },
  { id: 'transport', name: 'Transport', budget: null, order: 2, note: 'Careem, rickshaw' },
];
const expenses = [
  { id: 'e1', amount: 1800, categoryId: UNSORTED_ID, note: 'petrol 1500 + chai 300', date: '2026-12-17' },
  { id: 'e2', amount: 650, categoryId: UNSORTED_ID, note: 'careem', date: '2026-12-18' },
  { id: 'e3', amount: 4000, categoryId: 'food', note: 'dinner', date: '2026-12-10' },
  { id: 'e4', amount: 900, categoryId: 'food', note: 'lunch', date: '2026-10-02' },
];
const income = [{ id: 'i1', amount: 150000, month: '2026-12', source: 'Salary', note: '' }];
const data = { expenses, categories, income };
let n = 0;
const makeId = () => 'new' + ++n;

describe('AI export', () => {
  it('contains the task, the rules, the reply format and only the chosen expenses', () => {
    const text = buildAiExport(data, { scope: 'unsorted', today: '2026-12-18' });
    expect(text).toContain('Never change an expense');
    expect(text).toContain(`"format": "${AI_CHANGES_FORMAT}"`);
    expect(text).toContain('"id": "e1"');
    expect(text).toContain('"id": "e2"');
    expect(text).not.toContain('"id": "e3"');
    expect(text).toContain('Restaurants, chai, snacks'); // category notes guide the AI
    expect(text).not.toContain('"name": "Unsorted"'); // not offered as a target category
  });

  it('this-month scope includes sorted and unsorted expenses of the month', () => {
    const text = buildAiExport(data, { scope: 'month', today: '2026-12-18' });
    for (const id of ['e1', 'e2', 'e3']) expect(text).toContain(`"id": "${id}"`);
    expect(text).not.toContain('"id": "e4"');
  });

  it('includes monthly totals and budgets as context', () => {
    const text = buildAiExport(data, { scope: 'unsorted', today: '2026-12-18' });
    expect(text).toMatch(/"2026-12":\s*\{[^}]*"income":\s*150000/s);
    expect(text).toContain('"budget": 20000');
  });
});

describe('extractJson', () => {
  const obj = { format: AI_CHANGES_FORMAT, version: 1 };
  it('reads plain JSON, fenced JSON and JSON with chatter around it', () => {
    expect(extractJson(JSON.stringify(obj))).toEqual(obj);
    expect(extractJson('Here you go:\n```json\n' + JSON.stringify(obj) + '\n```\nHope it helps')).toEqual(obj);
    expect(extractJson('Sure! ' + JSON.stringify(obj) + ' done')).toEqual(obj);
    expect(extractJson('no json here')).toBeNull();
  });
});

describe('planning AI changes', () => {
  const reply = (extra) => ({ format: AI_CHANGES_FORMAT, version: 1, ...extra });

  it('rejects a reply that is not in the expected format', () => {
    expect(planAiChanges(data, 'hello').ok).toBe(false);
    expect(planAiChanges(data, JSON.stringify({ format: 'other' })).ok).toBe(false);
    expect(planAiChanges(data, JSON.stringify(reply({ version: 9 }))).ok).toBe(false);
  });

  it('updates category (case-insensitive name) and note, keeping amount and date', () => {
    const p = planAiChanges(data, reply({ updates: [{ id: 'e2', category: 'transport', note: 'Careem to office' }] }), { makeId, today: '2026-12-18' });
    expect(p.ok).toBe(true);
    expect(p.updates).toHaveLength(1);
    expect(p.updates[0].after).toEqual({ id: 'e2', amount: 650, categoryId: 'transport', note: 'Careem to office', date: '2026-12-18' });
    expect(p.problems).toEqual([]);
  });

  it('splits only when the parts add up to the original amount', () => {
    const good = planAiChanges(data, reply({
      splits: [{ id: 'e1', parts: [{ amount: 1500, category: 'Fuel', note: 'Petrol' }, { amount: 300, category: 'Food', note: 'Chai' }] }],
    }), { makeId, today: '2026-12-18' });
    expect(good.splits).toHaveLength(1);
    expect(good.splits[0].parts.map((p) => [p.amount, p.categoryId, p.date])).toEqual([[1500, 'fuel', '2026-12-17'], [300, 'food', '2026-12-17']]);

    const bad = planAiChanges(data, reply({
      splits: [{ id: 'e1', parts: [{ amount: 1500, category: 'Fuel' }, { amount: 200, category: 'Food' }] }],
    }), { makeId, today: '2026-12-18' });
    expect(bad.splits).toHaveLength(0);
    expect(bad.problems[0]).toMatch(/add up/);
  });

  it('creates new categories and uses them, but reuses existing names', () => {
    const p = planAiChanges(data, reply({
      newCategories: [{ name: 'Pets', note: 'Cat food, vet' }, { name: 'food' }],
      updates: [{ id: 'e2', category: 'Pets' }],
    }), { makeId, today: '2026-12-18' });
    expect(p.newCategories.map((c) => [c.name, c.note, c.order])).toEqual([['Pets', 'Cat food, vet', 3]]);
    expect(p.updates[0].after.categoryId).toBe(p.newCategories[0].id);
  });

  it('adds new expenses from raw text and checks them', () => {
    const p = planAiChanges(data, reply({
      additions: [
        { date: '2026-12-16', amount: 800, category: 'Transport', note: 'Rickshaw' },
        { date: '2026-13-01', amount: 100, category: 'Food' },
        { date: '2026-12-16', amount: 12.5, category: 'Food' },
        { date: '2027-01-01', amount: 100, category: 'Food' },
      ],
    }), { makeId, today: '2026-12-18' });
    expect(p.additions.map((a) => [a.amount, a.categoryId, a.note])).toEqual([[800, 'transport', 'Rickshaw']]);
    expect(p.problems).toHaveLength(3);
  });

  it('skips unknown ids, unknown categories and unchanged updates, and never touches an expense twice', () => {
    const p = planAiChanges(data, reply({
      updates: [
        { id: 'nope', category: 'Food' },
        { id: 'e3', category: 'Groceries' },
        { id: 'e3', category: 'Food', note: 'dinner' },
        { id: 'e1', category: 'Fuel' },
      ],
      splits: [{ id: 'e1', parts: [{ amount: 900, category: 'Fuel' }, { amount: 900, category: 'Food' }] }],
    }), { makeId, today: '2026-12-18' });
    expect(p.updates.map((u) => u.after.id)).toEqual(['e1']);
    expect(p.splits).toHaveLength(0);
    expect(p.unchanged).toBe(1);
    expect(p.problems.join('\n')).toMatch(/nope/);
    expect(p.problems.join('\n')).toMatch(/Groceries/);
    expect(p.problems.join('\n')).toMatch(/more than once/);
  });

  it('keeps the summary, insights and questions', () => {
    const p = planAiChanges(data, reply({ summary: 'Food is high.', insights: ['Eat out less'], questions: ['What is "xyz"?'] }), { makeId });
    expect(p.summary).toBe('Food is high.');
    expect(p.insights).toEqual(['Eat out less']);
    expect(p.questions).toEqual(['What is "xyz"?']);
    expect(p.count).toBe(0);
  });
});
