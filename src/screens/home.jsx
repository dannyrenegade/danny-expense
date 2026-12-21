import { useState } from 'preact/hooks';
import { useData } from '../data.jsx';
import { thisMonth, todayISO, monthLabel, monthlyRemaining, budgetReport, totalOwed, sourceTotals, cashAccounts, formatPKR } from '../logic.js';
import { Money, Bar, Icon } from '../ui.jsx';
import { href } from '../router.js';
import { ExpenseSheet, ExpenseRow } from './expenses.jsx';
import { backupAge } from './more.jsx';

export function Home() {
  const d = useData();
  const { expenses, categories, income, loans, repayments, sources, meta } = d;
  const [editing, setEditing] = useState(null);
  const month = thisMonth();
  const today = todayISO();
  const r = monthlyRemaining(income, expenses, month);
  const unsorted = expenses.filter((e) => e.categoryId === 'unsorted');
  const alerts = budgetReport(categories, expenses, month).filter((b) => b.status !== 'ok');
  const owed = totalOwed(loans, repayments);
  const saved = sourceTotals(cashAccounts(sources)).total;
  const todays = expenses.filter((e) => e.date === today).sort((a, b) => (a.id < b.id ? 1 : -1));
  const todayTotal = todays.reduce((t, e) => t + e.amount, 0);
  const hasData = expenses.length + loans.length + sources.length + income.length > 0;
  const age = backupAge(meta.lastBackup);
  const needsBackup = hasData && (age === null || age > 14);

  return (
    <>
      <header class="header home-header">
        <p class="sub">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>{monthLabel(month, true)}</h1>
      </header>

      {needsBackup && (
        <a class="banner attention" href={href('/backup')}>
          <Icon name="alert" size={20} />
          <span>{age === null ? 'You have never backed up your data.' : `Last backup was ${age} days ago.`} Tap to export.</span>
        </a>
      )}

      {unsorted.length > 0 && (
        <a class="banner ai" href={href('/ai')} data-testid="unsorted-banner">
          <Icon name="ai" size={20} />
          <span>{unsorted.length} unsorted {unsorted.length === 1 ? 'expense' : 'expenses'} ({formatPKR(unsorted.reduce((t, e) => t + e.amount, 0))}). Sort with AI.</span>
        </a>
      )}

      <section class="card hero">
        <p class="label">Spent this month</p>
        <p class="big" data-testid="month-spent"><Money n={r.spent} /></p>
        {r.income > 0 ? (
          <>
            <Bar value={r.spent} max={r.income} status={r.spent > r.income ? 'over' : r.spent * 5 >= r.income * 4 ? 'warn' : ''} label="Spent of income" />
            <p class="muted">
              Income {formatPKR(r.income)} · <span class={r.remaining < 0 ? 'neg' : ''}>{r.remaining < 0 ? `${formatPKR(-r.remaining)} over` : `${formatPKR(r.remaining)} left`}</span>
            </p>
          </>
        ) : (
          <p class="muted"><a href={href('/income')}>Add this month's income</a> to see what is left.</p>
        )}
      </section>

      {alerts.length > 0 && (
        <a class="card alerts" href={href('/budgets')}>
          {alerts.map((a) => (
            <p key={a.id} class={a.status}>
              <Icon name="alert" size={18} />
              {a.status === 'over' ? `${a.name}: ${formatPKR(a.spent - a.limit)} over budget` : `${a.name}: ${formatPKR(a.left)} left of ${formatPKR(a.limit)}`}
            </p>
          ))}
        </a>
      )}

      <a class="tile wide" href={href('/assets')} data-testid="assets-tile">
        <span class="label">Total assets</span>
        <Money n={sourceTotals(sources).total + owed} class="tile-value" />
        <span class="tile-sub">{saved === sourceTotals(sources).total ? 'Savings in hand + money owed to you' : 'In hand + property + owed to you'} <Icon name="next" size={16} /></span>
      </a>
      <div class="tiles">
        <a class="tile" href={href('/lent')}>
          <span class="label">Owed to you</span>
          <Money n={owed} class="tile-value" />
        </a>
        <a class="tile" href={href('/savings')}>
          <span class="label">Savings (in hand)</span>
          <Money n={saved} class="tile-value" />
        </a>
      </div>

      <section class="group">
        <h3 class="group-head"><span>Today</span>{todays.length > 0 && <Money n={todayTotal} />}</h3>
        {todays.length === 0 ? (
          <button class="card empty-today" onClick={() => setEditing('new')}>
            Nothing logged today. <b>Add an expense</b>
          </button>
        ) : (
          <div class="list">
            {todays.map((e) => <ExpenseRow key={e.id} e={e} categories={categories} onClick={() => setEditing(e)} />)}
          </div>
        )}
      </section>

      <button class="fab" aria-label="Add expense" onClick={() => setEditing('new')}>
        <Icon name="plus" size={28} />
      </button>
      {editing && <ExpenseSheet expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
