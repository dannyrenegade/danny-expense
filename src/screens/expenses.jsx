import { useState } from 'preact/hooks';
import * as db from '../db.js';
import { useData, categoryName } from '../data.jsx';
import {
  parseAmount, groupDigits, todayISO, thisMonth, expensesInMonth, dayLabel, formatPKR,
  totalsByCategory, dailyAverage, monthLabel, planDayEntries,
} from '../logic.js';
import { Header, Sheet, Field, AmountInput, SaveBar, Money, Empty, MonthSwitcher, Segmented, AccountPicker, defaultAccount, ask, toast, Icon } from '../ui.jsx';
import { href } from '../router.js';

const MODES = [{ id: 'one', label: 'One expense' }, { id: 'day', label: 'Whole day' }];

// Add sheet: a single expense, or a whole day's spending split by category.
export function ExpenseSheet({ expense, onClose }) {
  const { meta } = useData();
  const [mode, setMode] = useState(meta.addMode === 'day' ? 'day' : 'one');
  if (expense) return <OneExpense expense={expense} onClose={onClose} />;
  const pick = (m) => { setMode(m); db.setMeta('addMode', m); };
  const tabs = <Segmented label="How to add" options={MODES} value={mode} onChange={pick} />;
  return mode === 'day' ? <DayExpenses tabs={tabs} onClose={onClose} /> : <OneExpense tabs={tabs} onClose={onClose} />;
}

// Takes the money out of the chosen savings account. Refuses to make it negative.
async function payFrom(accounts, from, records, total, label) {
  const acc = from ? accounts.find((a) => a.id === from) : null;
  await db.saveWithMove('expenses', records, acc && { sourceId: acc.id, delta: -total, date: todayISO(), note: `Spent: ${label}` });
  await db.setMeta('lastPaidFrom', from || '');
  return acc;
}
const overdrawn = (err) => `${err.message}. Pick another account or "Don't change".`;
const PAID_HINT = (accounts, id) => `Comes out of ${accounts.find((a) => a.id === id)?.name}.`;

function DayExpenses({ tabs, onClose }) {
  const { categories, sources: accounts, meta, reload } = useData();
  const [from, setFrom] = useState(defaultAccount(accounts, meta.lastPaidFrom));
  const cats = categories.filter((c) => c.id !== 'unsorted');
  const [date, setDate] = useState(todayISO());
  const [total, setTotal] = useState('');
  const [amounts, setAmounts] = useState({});
  const [notes, setNotes] = useState({});
  const [error, setError] = useState(null);

  const divided = cats.reduce((s, c) => s + (parseAmount(amounts[c.id]) || 0), 0);
  const t = parseAmount(total);
  const left = t ? t - divided : 0;

  async function save(e) {
    e.preventDefault();
    const plan = planDayEntries({
      date, total, makeId: db.uid,
      parts: cats.map((c) => ({ categoryId: c.id, amount: amounts[c.id], note: notes[c.id] })),
    });
    if (!plan.ok) return setError(plan.error);
    let acc;
    try { acc = await payFrom(accounts, from, plan.records, plan.total, dayLabel(date).toLowerCase()); }
    catch (err) { return setError(overdrawn(err)); }
    await reload();
    toast(`Added ${formatPKR(plan.total)} for ${dayLabel(date).toLowerCase()} · ${plan.records.length} ${plan.records.length === 1 ? 'entry' : 'entries'}${acc ? ` · from ${acc.name}` : ''}`);
    onClose();
  }

  const setAmount = (id, v) => { setAmounts({ ...amounts, [id]: v }); setError(null); };

  return (
    <Sheet title="Add expense" onClose={onClose}>
      {tabs}
      <form onSubmit={save} novalidate class="day-form">
        <div class="row-2">
          <Field label="Date" id="day-date">
            <input id="day-date" type="date" value={date} max={todayISO()} onInput={(e) => setDate(e.currentTarget.value)} />
          </Field>
          <Field label="Total (optional)" id="day-total">
            <AmountInput id="day-total" compact autoFocus label="Total spent this day" value={total} onValue={(v) => { setTotal(v); setError(null); }} />
          </Field>
        </div>
        <div class="day-sum" data-testid="day-sum">
          <span>Divided <b class="num">{formatPKR(divided)}</b></span>
          {t ? (
            left >= 0
              ? <span>{left > 0 ? <>Left <b class="num">{formatPKR(left)}</b> → saved as Unsorted</> : 'All divided'}</span>
              : <span class="neg-text">Over the total by <b class="num">{formatPKR(-left)}</b></span>
          ) : null}
        </div>
        <p class="hint">Enter what went to each category. Leave the rest blank.</p>
        <div class="day-list" role="group" aria-label="Split by category">
          {cats.map((c) => (
            <div class="day-row" key={c.id}>
              <label for={'day-' + c.id} class="day-cat">{c.name}</label>
              <AmountInput id={'day-' + c.id} compact label={c.name + ' amount'} value={amounts[c.id] || ''} onValue={(v) => setAmount(c.id, v)} />
              {parseAmount(amounts[c.id]) && (
                <input class="day-note" type="text" aria-label={c.name + ' note'} placeholder="Note (optional)" maxLength={200}
                  value={notes[c.id] || ''} onInput={(e) => setNotes({ ...notes, [c.id]: e.currentTarget.value })} />
              )}
            </div>
          ))}
        </div>
        <AccountPicker accounts={accounts} value={from} onChange={(v) => { setFrom(v); setError(null); }} label="Paid from savings"
          hintOn={PAID_HINT(accounts, from)} />
        {error && <p class="error" role="alert">{error}</p>}
        <SaveBar label={`Save ${formatPKR(divided + Math.max(left, 0))}`} />
      </form>
    </Sheet>
  );
}

function OneExpense({ expense, onClose, tabs }) {
  const { categories, sources: accounts, meta, reload } = useData();
  const [from, setFrom] = useState(defaultAccount(accounts, meta.lastPaidFrom));
  const fallbackCat = categories.find((c) => c.id === meta.lastCategory)
    ? meta.lastCategory
    : (categories.find((c) => c.id !== 'unsorted') || categories[0])?.id;
  const [amount, setAmount] = useState(expense ? groupDigits(expense.amount) : '');
  const [categoryId, setCategoryId] = useState(expense?.categoryId || fallbackCat);
  const [date, setDate] = useState(expense?.date || todayISO());
  const [note, setNote] = useState(expense?.note || '');
  const [error, setError] = useState(null);

  async function save(e) {
    e.preventDefault();
    const n = parseAmount(amount);
    if (!n) return setError('Enter an amount in whole rupees.');
    if (!categoryId) return setError('Add a category first (More → Categories).');
    const rec = { id: expense?.id || db.uid(), amount: n, categoryId, note: note.trim(), date: date || todayISO() };
    let acc = null;
    // Editing an expense never touches savings again: change the account in Savings if needed.
    if (expense) await db.put('expenses', rec);
    else {
      try { acc = await payFrom(accounts, from, rec, n, categoryName(categories, categoryId)); }
      catch (err) { return setError(overdrawn(err)); }
    }
    await db.setMeta('lastCategory', categoryId);
    await reload();
    toast(`${expense ? 'Updated' : 'Added'} ${formatPKR(n)} · ${categoryName(categories, categoryId)}${acc ? ` · from ${acc.name}` : ''}`);
    onClose();
  }

  async function remove() {
    if (!(await ask({ title: 'Delete this expense?', body: `${formatPKR(expense.amount)} · ${categoryName(categories, expense.categoryId)}`, ok: 'Delete', danger: true }))) return;
    await db.del('expenses', expense.id);
    await reload();
    toast('Expense deleted');
    onClose();
  }

  return (
    <Sheet title={expense ? 'Edit expense' : 'Add expense'} onClose={onClose}>
      {tabs}
      <form onSubmit={save} novalidate>
        <Field label="Amount" id="exp-amount" error={error}>
          <AmountInput id="exp-amount" value={amount} onValue={(v) => { setAmount(v); setError(null); }} autoFocus={!expense} />
        </Field>
        <div class="field">
          <span class="label">Category</span>
          <div class="chips" role="radiogroup" aria-label="Category">
            {categories.map((c) => (
              <button type="button" role="radio" aria-checked={c.id === categoryId} class={'chip' + (c.id === categoryId ? ' on' : '') + (c.id === 'unsorted' ? ' unsorted' : '')} onClick={() => setCategoryId(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          {categoryId === 'unsorted' && <p class="hint">Not sure? Leave it Unsorted and write what it was in the note. "Sort with AI" can sort it later.</p>}
        </div>
        <div class="row-2">
          <Field label="Date" id="exp-date">
            <input id="exp-date" type="date" value={date} max={todayISO()} onInput={(e) => setDate(e.currentTarget.value)} />
          </Field>
          <Field label="Note" id="exp-note">
            <input id="exp-note" type="text" value={note} placeholder="Optional" maxLength={200} onInput={(e) => setNote(e.currentTarget.value)} />
          </Field>
        </div>
        {!expense && <AccountPicker accounts={accounts} value={from} onChange={(v) => { setFrom(v); setError(null); }} label="Paid from savings"
          hintOn={PAID_HINT(accounts, from)} />}
        <SaveBar onDelete={expense ? remove : null} />
      </form>
    </Sheet>
  );
}

export function ExpenseRow({ e, categories, onClick, showDate }) {
  return (
    <button type="button" class="row" onClick={onClick}>
      <span class="row-main">
        <span class={'row-title' + (e.categoryId === 'unsorted' ? ' unsorted-text' : '')}>{categoryName(categories, e.categoryId)}</span>
        {(e.note || showDate) && <span class="row-sub">{[showDate && dayLabel(e.date), e.note].filter(Boolean).join(' · ')}</span>}
      </span>
      <Money n={e.amount} class="row-amount" />
    </button>
  );
}

export function Expenses() {
  const { expenses, categories } = useData();
  const [month, setMonth] = useState(thisMonth());
  const [filter, setFilter] = useState(null);
  const [editing, setEditing] = useState(null); // expense or 'new'

  const inMonth = expensesInMonth(expenses, month);
  const shown = (filter ? inMonth.filter((e) => e.categoryId === filter) : inMonth)
    .slice()
    .sort((a, b) => (a.date === b.date ? (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1));
  const total = shown.reduce((t, e) => t + e.amount, 0);
  const days = [];
  for (const e of shown) {
    if (!days.length || days[days.length - 1].date !== e.date) days.push({ date: e.date, items: [], total: 0 });
    const d = days[days.length - 1];
    d.items.push(e);
    d.total += e.amount;
  }
  const usedCats = totalsByCategory(inMonth);

  return (
    <>
      <Header
        title="Expenses"
        action={<button class="btn small primary" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> Add</button>}
      />
      <MonthSwitcher month={month} onChange={(m) => { setMonth(m); setFilter(null); }} />
      <section class="card hero">
        <p class="label">{filter ? categoryName(categories, filter) + ' in ' : 'Spent in '}{monthLabel(month, true)}</p>
        <p class="big"><Money n={total} /></p>
        <p class="muted">
          {shown.length} {shown.length === 1 ? 'entry' : 'entries'}
          {!filter && inMonth.length > 0 && <> · about {formatPKR(dailyAverage(expenses, month))} a day</>}
        </p>
      </section>
      {usedCats.length > 1 && (
        <div class="chips scroll" role="radiogroup" aria-label="Filter by category">
          <button type="button" role="radio" aria-checked={!filter} class={'chip' + (!filter ? ' on' : '')} onClick={() => setFilter(null)}>All</button>
          {usedCats.map((c) => (
            <button type="button" role="radio" aria-checked={filter === c.categoryId} class={'chip' + (filter === c.categoryId ? ' on' : '')} onClick={() => setFilter(c.categoryId)}>
              {categoryName(categories, c.categoryId)}
            </button>
          ))}
        </div>
      )}
      {days.length === 0 ? (
        <Empty title="No expenses this month">Tap Add to log what you spent.</Empty>
      ) : (
        days.map((d) => (
          <section class="group" key={d.date}>
            <h3 class="group-head"><span>{dayLabel(d.date)}</span><Money n={d.total} /></h3>
            <div class="list">
              {d.items.map((e) => <ExpenseRow key={e.id} e={e} categories={categories} onClick={() => setEditing(e)} />)}
            </div>
          </section>
        ))
      )}
      <p class="footnote"><a href={href('/insights')}>See where the money goes →</a></p>
      {editing && <ExpenseSheet expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
