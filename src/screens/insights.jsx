import { useState } from 'preact/hooks';
import { useData, categoryName } from '../data.jsx';
import {
  thisMonth, addMonths, monthLabel, expensesInMonth, totalsByCategory, compareMonths, budgetReport,
  formatPKR, dailyAverage, monthlyRemaining, lastDayOfMonth, todayISO, dayLabel,
} from '../logic.js';
import { Header, Money, Empty, Bar, MonthSwitcher, Icon } from '../ui.jsx';
import { href } from '../router.js';

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

export function Insights() {
  const { expenses, categories, income, meta } = useData();
  const review = meta.aiReview;
  const [month, setMonth] = useState(thisMonth());
  const inMonth = expensesInMonth(expenses, month);
  const total = inMonth.reduce((t, e) => t + e.amount, 0);
  const prevTotal = expensesInMonth(expenses, addMonths(month, -1)).reduce((t, e) => t + e.amount, 0);
  const byCat = totalsByCategory(inMonth);
  const compare = compareMonths(expenses, month);
  const budgets = budgetReport(categories, expenses, month).filter((b) => b.status !== 'ok');
  const rem = monthlyRemaining(income, expenses, month);
  const name = (id) => categoryName(categories, id);

  // Things to look at: over or near budget, and categories up a lot on last month.
  const flags = [
    ...budgets.map((b) => ({
      key: 'b' + b.id, tone: b.status,
      text: b.status === 'over' ? `${b.name} is ${formatPKR(b.spent - b.limit)} over budget` : `${b.name} has used ${pct(b.spent, b.limit)}% of its budget`,
    })),
    ...compare
      .filter((c) => c.previous > 0 && c.diff > 0 && c.diff * 100 >= c.previous * 25 && c.diff >= 1000)
      .slice(0, 3)
      .map((c) => ({ key: 'c' + c.categoryId, tone: 'warn', text: `${name(c.categoryId)} is up ${pct(c.diff, c.previous)}% on ${monthLabel(addMonths(month, -1))} (+${formatPKR(c.diff)})` })),
  ];
  if (rem.income > 0 && rem.remaining < 0) flags.unshift({ key: 'neg', tone: 'over', text: `You spent ${formatPKR(-rem.remaining)} more than you earned` });

  // Six-month trend.
  const months = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5));
  const trend = months.map((m) => ({ m, total: expensesInMonth(expenses, m).reduce((t, e) => t + e.amount, 0) }));
  const trendMax = Math.max(1, ...trend.map((t) => t.total));

  // Daily spend in this month.
  const lastDay = Number((month === thisMonth() ? todayISO() : lastDayOfMonth(month)).slice(8, 10));
  const perDay = Array.from({ length: lastDay }, (_, i) => {
    const d = `${month}-${String(i + 1).padStart(2, '0')}`;
    return { d, total: inMonth.filter((e) => e.date === d).reduce((t, e) => t + e.amount, 0) };
  });
  const dayMax = Math.max(1, ...perDay.map((d) => d.total));
  const compareMax = Math.max(1, ...compare.map((c) => Math.max(c.current, c.previous)));
  const change = prevTotal ? pct(total - prevTotal, prevTotal) : null;

  return (
    <>
      <Header title="Insights" back={href('/more')} />
      <MonthSwitcher month={month} onChange={setMonth} />
      {review && (review.summary || review.insights?.length > 0) && (
        <section class="card ai-review" data-testid="ai-review">
          <h3><Icon name="ai" size={18} /> AI review <span class="muted">· {dayLabel(review.at.slice(0, 10))}</span></h3>
          {review.summary && <p>{review.summary}</p>}
          {review.insights?.length > 0 && <ul class="tips">{review.insights.map((t, i) => <li key={i}>{t}</li>)}</ul>}
          <a class="btn ghost full" href={href('/ai')}>Sort with AI again</a>
        </section>
      )}
      <section class="card hero">
        <p class="label">Spent in {monthLabel(month, true)}</p>
        <p class="big"><Money n={total} /></p>
        <p class="muted">
          {change === null ? 'Nothing to compare with last month' : change === 0 ? 'Same as last month' : `${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than ${monthLabel(addMonths(month, -1))} (${formatPKR(prevTotal)})`}
          {total > 0 && <> · {formatPKR(dailyAverage(expenses, month))}/day</>}
        </p>
      </section>

      {flags.length > 0 && (
        <section class="card">
          <h3>Watch out</h3>
          <ul class="flags">{flags.map((f) => <li key={f.key} class={f.tone}>{f.text}</li>)}</ul>
        </section>
      )}

      {byCat.length === 0 ? (
        <Empty title="No spending this month" />
      ) : (
        <section class="card">
          <h3>By category</h3>
          <div class="hbars">
            {byCat.map((c, i) => (
              <div class={'hbar' + (i < 3 ? ' top' : '')} key={c.categoryId}>
                <div class="hbar-label"><span>{name(c.categoryId)}</span><span class="num">{formatPKR(c.total)} · {pct(c.total, total)}%</span></div>
                <Bar value={c.total} max={byCat[0].total} label={name(c.categoryId)} />
              </div>
            ))}
          </div>
        </section>
      )}

      {compare.length > 0 && (
        <section class="card">
          <h3>Compared with {monthLabel(addMonths(month, -1), true)}</h3>
          <div class="compare">
            {compare.map((c) => (
              <div class="compare-row" key={c.categoryId}>
                <div class="hbar-label">
                  <span>{name(c.categoryId)}</span>
                  <span class={'num ' + (c.diff > 0 ? 'neg' : c.diff < 0 ? 'pos' : 'muted')}>
                    {c.diff === 0 ? 'same' : (c.diff > 0 ? '▲ ' : '▼ ') + formatPKR(Math.abs(c.diff))}
                  </span>
                </div>
                <div class="pair">
                  <span class="pair-bar now" style={{ width: (c.current / compareMax) * 100 + '%' }} title={formatPKR(c.current)} />
                  <span class="pair-bar before" style={{ width: (c.previous / compareMax) * 100 + '%' }} title={formatPKR(c.previous)} />
                </div>
              </div>
            ))}
          </div>
          <p class="legend"><span class="key now" /> {monthLabel(month)} <span class="key before" /> {monthLabel(addMonths(month, -1))}</p>
        </section>
      )}

      <section class="card">
        <h3>Last 6 months</h3>
        <div class="columns" role="img" aria-label="Spending per month">
          {trend.map((t) => (
            <div class={'col' + (t.m === month ? ' current' : '')} key={t.m}>
              <span class="col-value num">{t.total ? Math.round(t.total / 1000) + 'k' : ''}</span>
              <span class="col-bar" style={{ height: (t.total / trendMax) * 100 + '%' }} />
              <span class="col-label">{monthLabel(t.m)}</span>
            </div>
          ))}
        </div>
      </section>

      {total > 0 && (
        <section class="card">
          <h3>Day by day</h3>
          <div class="days" role="img" aria-label="Spending per day">
            {perDay.map((d) => <span key={d.d} class="day" style={{ height: Math.max(2, (d.total / dayMax) * 100) + '%' }} title={`${d.d}: ${formatPKR(d.total)}`} />)}
          </div>
          <p class="legend">Highest day: {formatPKR(dayMax)}</p>
        </section>
      )}
    </>
  );
}
