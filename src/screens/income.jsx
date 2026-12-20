import { useState } from 'preact/hooks';
import * as db from '../db.js';
import { useData } from '../data.jsx';
import { parseAmount, groupDigits, thisMonth, todayISO, formatPKR, monthlyRemaining, monthsWithActivity, monthLabel, isValidMonth } from '../logic.js';
import { Header, Sheet, Field, AmountInput, SaveBar, Money, Empty, Bar, ask, toast, Icon } from '../ui.jsx';
import { href } from '../router.js';

function IncomeSheet({ entry, month, onClose }) {
  const { income, sources: accounts, meta, reload } = useData();
  const [into, setInto] = useState(
    meta.lastIncomeInto === '' ? null // last time: "Don't add"
      : accounts.some((a) => a.id === meta.lastIncomeInto) ? meta.lastIncomeInto : (accounts[0]?.id || null));
  const [amount, setAmount] = useState(entry ? groupDigits(entry.amount) : '');
  const [m, setM] = useState(entry?.month || month || thisMonth());
  const [source, setSource] = useState(entry?.source ?? (meta.lastIncomeSource || 'Salary'));
  const [note, setNote] = useState(entry?.note || '');
  const [error, setError] = useState({});
  const sources = [...new Set(['Salary', ...income.map((i) => i.source).filter(Boolean)])];

  async function save(e) {
    e.preventDefault();
    const n = parseAmount(amount);
    const errs = {};
    if (!n) errs.amount = 'Enter the amount in whole rupees.';
    if (!isValidMonth(m)) errs.month = 'Pick a month.';
    if (Object.keys(errs).length) return setError(errs);
    const rec = { id: entry?.id || db.uid(), amount: n, month: m, source: source.trim(), note: note.trim() };
    const target = !entry && into ? accounts.find((a) => a.id === into) : null;
    // Editing an income never touches savings again: change the account in Savings if needed.
    await db.addIncome(rec, target?.id || null, todayISO());
    if (source.trim()) await db.setMeta('lastIncomeSource', source.trim());
    if (!entry) await db.setMeta('lastIncomeInto', into || '');
    await reload();
    toast(`${entry ? 'Updated' : 'Added'} ${formatPKR(n)} for ${monthLabel(m, true)}${target ? ` · added to ${target.name}` : ''}`);
    onClose();
  }

  async function remove() {
    if (!(await ask({ title: 'Delete this income?', body: `${formatPKR(entry.amount)} · ${entry.source || 'Income'}`, ok: 'Delete', danger: true }))) return;
    await db.del('income', entry.id);
    await reload();
    onClose();
  }

  return (
    <Sheet title={entry ? 'Edit income' : 'Add income'} onClose={onClose}>
      <form onSubmit={save} novalidate>
        <Field label="Amount" id="inc-amount" error={error.amount}>
          <AmountInput id="inc-amount" value={amount} onValue={setAmount} autoFocus={!entry} />
        </Field>
        <div class="row-2">
          <Field label="Month" id="inc-month" error={error.month}>
            <input id="inc-month" type="month" value={m} onInput={(e) => setM(e.currentTarget.value)} />
          </Field>
          <Field label="Source" id="inc-source">
            <input id="inc-source" type="text" list="income-sources" value={source} placeholder="Salary" maxLength={60} onInput={(e) => setSource(e.currentTarget.value)} />
            <datalist id="income-sources">{sources.map((s) => <option value={s} />)}</datalist>
          </Field>
        </div>
        <Field label="Note" id="inc-note">
          <input id="inc-note" type="text" value={note} placeholder="Optional" maxLength={120} onInput={(e) => setNote(e.currentTarget.value)} />
        </Field>
        {!entry && accounts.length > 0 && (
          <div class="field">
            <span class="label">Add to savings</span>
            <div class="chips" role="radiogroup" aria-label="Add to savings">
              {accounts.map((a) => (
                <button type="button" role="radio" aria-checked={into === a.id} class={'chip' + (into === a.id ? ' on' : '')} onClick={() => setInto(a.id)}>{a.name}</button>
              ))}
              <button type="button" role="radio" aria-checked={!into} class={'chip' + (!into ? ' on' : '')} onClick={() => setInto(null)}>Don't add</button>
            </div>
            <p class="hint">{into ? 'The amount is added to this account\'s value in Savings.' : 'Savings stays as it is.'}</p>
          </div>
        )}
        <SaveBar onDelete={entry ? remove : null} />
      </form>
    </Sheet>
  );
}

export function Income() {
  const { income, expenses } = useData();
  const [sheet, setSheet] = useState(null);
  const months = [...new Set([thisMonth(), ...monthsWithActivity(income, expenses)])].sort().reverse();

  return (
    <>
      <Header title="Income" back={href('/more')}
        action={<button class="btn small primary" onClick={() => setSheet({})}><Icon name="plus" size={18} /> Add</button>} />
      <p class="muted pad">Each month: income minus expenses = what is left.</p>
      {income.length === 0 && <Empty title="No income recorded">Add your salary each month to see what is left after spending.</Empty>}
      {months.map((m) => {
        const r = monthlyRemaining(income, expenses, m);
        const entries = income.filter((i) => i.month === m);
        return (
          <section class="card month-card" key={m} data-testid={'month-' + m}>
            <div class="month-card-head">
              <h3>{monthLabel(m, true)}</h3>
              <button class="link" onClick={() => setSheet({ month: m })}>+ Income</button>
            </div>
            <dl class="stats">
              <div><dt>Income</dt><dd><Money n={r.income} /></dd></div>
              <div><dt>Spent</dt><dd><Money n={r.spent} /></dd></div>
              <div><dt>Left</dt><dd data-testid="remaining"><Money n={r.remaining} class={r.remaining < 0 ? 'neg' : 'pos'} /></dd></div>
            </dl>
            {r.income > 0 && <Bar value={r.spent} max={r.income} status={r.spent > r.income ? 'over' : r.spent * 5 >= r.income * 4 ? 'warn' : ''} label="Spent of income" />}
            {entries.length > 0 && (
              <div class="list inset">
                {entries.map((i) => (
                  <button class="row compact" key={i.id} onClick={() => setSheet({ entry: i })}>
                    <span class="row-main">
                      <span class="row-title">{i.source || 'Income'}</span>
                      {i.note && <span class="row-sub">{i.note}</span>}
                    </span>
                    <Money n={i.amount} class="pos" />
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {sheet && <IncomeSheet entry={sheet.entry} month={sheet.month} onClose={() => setSheet(null)} />}
    </>
  );
}
