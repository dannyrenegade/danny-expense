import { useState } from 'preact/hooks';
import * as db from '../db.js';
import { useData, categoryName } from '../data.jsx';
import {
  parseAmount, groupDigits, todayISO, thisMonth, expensesInMonth, dayLabel, formatPKR,
  totalsByCategory, dailyAverage, monthLabel,
} from '../logic.js';
import { Header, Sheet, Field, AmountInput, SaveBar, Money, Empty, MonthSwitcher, ask, toast, Icon } from '../ui.jsx';
import { href } from '../router.js';

export function ExpenseSheet({ expense, onClose }) {
  const { categories, meta, reload } = useData();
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
    await db.put('expenses', rec);
    await db.setMeta('lastCategory', categoryId);
    await reload();
    toast(`${expense ? 'Updated' : 'Added'} ${formatPKR(n)} · ${categoryName(categories, categoryId)}`);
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
