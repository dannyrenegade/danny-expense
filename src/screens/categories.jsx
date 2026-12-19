import { useState } from 'preact/hooks';
import * as db from '../db.js';
import { useData } from '../data.jsx';
import { parseAmount, groupDigits, thisMonth, budgetReport, formatPKR, expensesInMonth, monthLabel } from '../logic.js';
import { Header, Sheet, Field, AmountInput, SaveBar, Money, Empty, Bar, ask, toast, Icon } from '../ui.jsx';
import { href } from '../router.js';

function CategorySheet({ category, focusBudget, onClose }) {
  const { categories, expenses, reload } = useData();
  const [name, setName] = useState(category?.name || '');
  const [note, setNote] = useState(category?.note || '');
  const isUnsorted = category?.id === 'unsorted';
  const [budget, setBudget] = useState(category?.budget ? groupDigits(category.budget) : '');
  const [error, setError] = useState({});
  const used = category ? expenses.filter((e) => e.categoryId === category.id).length : 0;

  async function save(e) {
    e.preventDefault();
    const errs = {};
    const n = name.trim();
    if (!n) errs.name = 'Enter a name.';
    else if (categories.some((c) => c.id !== category?.id && c.name.toLowerCase() === n.toLowerCase())) errs.name = 'You already have this category.';
    const b = budget ? parseAmount(budget) : null;
    if (budget && !b) errs.budget = 'Enter a monthly limit in whole rupees, or leave it empty.';
    if (Object.keys(errs).length) return setError(errs);
    const order = category ? category.order : Math.max(-1, ...categories.map((c) => c.order)) + 1;
    await db.put('categories', { id: category?.id || db.uid(), name: isUnsorted ? category.name : n, budget: b, order, note: note.trim() });
    await reload();
    toast(category ? 'Saved' : `Added ${n}`);
    onClose();
  }

  async function remove() {
    if (used > 0) {
      await ask({ title: `${category.name} is in use`, body: `${used} ${used === 1 ? 'expense uses' : 'expenses use'} it. Move or delete those first, or rename the category.`, ok: 'OK' });
      return;
    }
    if (!(await ask({ title: `Delete ${category.name}?`, ok: 'Delete', danger: true }))) return;
    await db.del('categories', category.id);
    await reload();
    onClose();
  }

  return (
    <Sheet title={category ? 'Edit category' : 'New category'} onClose={onClose}>
      <form onSubmit={save} novalidate>
        <Field label="Name" id="cat-name" error={error.name}>
          <input id="cat-name" type="text" value={name} maxLength={30} disabled={isUnsorted} data-autofocus={(!focusBudget && !isUnsorted) || undefined} onInput={(e) => setName(e.currentTarget.value)} />
        </Field>
        <Field label="Note" id="cat-note" hint={isUnsorted ? 'The inbox for quick entries. "Sort with AI" moves them to real categories.' : 'What belongs here, e.g. "Careem, rickshaw, bus". Sort with AI reads this.'}>
          <input id="cat-note" type="text" value={note} placeholder="Optional" maxLength={200} onInput={(e) => setNote(e.currentTarget.value)} />
        </Field>
        <Field label="Monthly budget" id="cat-budget" error={error.budget} hint="Leave empty for no budget. You get a warning at 80% and when you go over.">
          <AmountInput id="cat-budget" value={budget} onValue={setBudget} autoFocus={focusBudget} label="Monthly budget" placeholder="No limit" />
        </Field>
        <SaveBar onDelete={category && !isUnsorted ? remove : null} />
      </form>
    </Sheet>
  );
}

export function Categories() {
  const { categories, expenses, reload } = useData();
  const [sheet, setSheet] = useState(null);

  async function move(i, dir) {
    const a = categories[i], b = categories[i + dir];
    if (!b) return;
    await db.put('categories', { ...a, order: b.order });
    await db.put('categories', { ...b, order: a.order });
    await reload();
  }

  return (
    <>
      <Header title="Categories" back={href('/more')}
        action={<button class="btn small primary" onClick={() => setSheet({})}><Icon name="plus" size={18} /> New</button>} />
      <p class="muted pad">The order here is the order in the Add expense sheet.</p>
      <div class="list">
        {categories.map((c, i) => {
          const n = expenses.filter((e) => e.categoryId === c.id).length;
          return (
            <div class="row static" key={c.id}>
              <button class="row-main as-button" onClick={() => setSheet({ category: c })}>
                <span class="row-title">{c.name}</span>
                <span class="row-sub">{n} {n === 1 ? 'expense' : 'expenses'}{c.budget ? ' · budget ' + formatPKR(c.budget) : ''}{c.note ? ' · ' + c.note : ''}</span>
              </button>
              <span class="reorder">
                <button class="icon-btn" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={18} /></button>
                <button class="icon-btn" aria-label={`Move ${c.name} down`} disabled={i === categories.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={18} /></button>
              </span>
            </div>
          );
        })}
      </div>
      {sheet && <CategorySheet category={sheet.category} onClose={() => setSheet(null)} />}
    </>
  );
}

export function Budgets() {
  const { categories, expenses } = useData();
  const [sheet, setSheet] = useState(null);
  const month = thisMonth();
  const report = budgetReport(categories, expenses, month);
  const byId = Object.fromEntries(report.map((r) => [r.id, r]));
  const spentBy = {};
  for (const e of expensesInMonth(expenses, month)) spentBy[e.categoryId] = (spentBy[e.categoryId] || 0) + e.amount;
  const totalLimit = report.reduce((t, r) => t + r.limit, 0);
  const totalSpent = report.reduce((t, r) => t + r.spent, 0);
  const sorted = [...categories].sort((a, b) => (b.budget ? 1 : 0) - (a.budget ? 1 : 0) || a.order - b.order);

  return (
    <>
      <Header title="Budgets" back={href('/more')} sub={`Monthly limits · ${monthLabel(month, true)}`} />
      {report.length === 0 ? (
        <Empty title="No budgets yet">Tap a category below to give it a monthly limit.</Empty>
      ) : (
        <section class="card hero">
          <p class="label">Budgeted spending this month</p>
          <p class="big"><Money n={totalSpent} /> <span class="of">of {formatPKR(totalLimit)}</span></p>
          <Bar value={totalSpent} max={totalLimit} status={totalSpent > totalLimit ? 'over' : totalSpent * 5 >= totalLimit * 4 ? 'warn' : ''} label="Total budget used" />
        </section>
      )}
      <div class="list">
        {sorted.map((c) => {
          const r = byId[c.id];
          const spent = spentBy[c.id] || 0;
          return (
            <button class="row budget-row" key={c.id} onClick={() => setSheet(c)} data-testid={'budget-' + c.name}>
              <span class="row-main">
                <span class="row-title">
                  {c.name}
                  {r?.status === 'over' && <span class="badge over">Over</span>}
                  {r?.status === 'warn' && <span class="badge warn">80%+</span>}
                </span>
                {r ? (
                  <>
                    <span class="row-sub">{formatPKR(spent)} of {formatPKR(r.limit)} · {r.left >= 0 ? formatPKR(r.left) + ' left' : formatPKR(-r.left) + ' over'}</span>
                    <Bar value={spent} max={r.limit} status={r.status} label={`${c.name} budget`} />
                  </>
                ) : (
                  <span class="row-sub">No limit · {formatPKR(spent)} spent</span>
                )}
              </span>
              <span class="row-amount muted">{r ? 'Edit' : 'Set'}</span>
            </button>
          );
        })}
      </div>
      {sheet && <CategorySheet category={sheet} focusBudget onClose={() => setSheet(null)} />}
    </>
  );
}
