import { useState } from 'preact/hooks';
import * as db from '../db.js';
import { useData } from '../data.jsx';
import { parseAmount, groupDigits, todayISO, formatPKR, loanSummary, personTotals, totalOwed, samePerson, dayLabel } from '../logic.js';
import { Header, Sheet, Field, AmountInput, SaveBar, Money, Empty, Bar, AccountPicker, defaultAccount, ask, toast, Icon } from '../ui.jsx';
import { href, go } from '../router.js';

const personPath = (name) => '/lent/' + encodeURIComponent(name.trim().toLowerCase());

function LoanSheet({ loan, person = '', onClose }) {
  const { loans, repayments, sources: accounts, meta, reload } = useData();
  const [from, setFrom] = useState(defaultAccount(accounts, meta.lastLendFrom));
  const [name, setName] = useState(loan?.person || person);
  const [amount, setAmount] = useState(loan ? groupDigits(loan.amount) : '');
  const [date, setDate] = useState(loan?.date || todayISO());
  const [note, setNote] = useState(loan?.note || '');
  const [error, setError] = useState({});
  const names = [...new Set(loans.map((l) => l.person.trim()))].sort();

  async function save(e) {
    e.preventDefault();
    const n = parseAmount(amount);
    const errs = {};
    if (!name.trim()) errs.name = 'Who did you lend to?';
    if (!n) errs.amount = 'Enter the amount in whole rupees.';
    if (loan && n) {
      const back = loanSummary(loan, repayments).returned;
      if (n < back) errs.amount = `${formatPKR(back)} has already been returned on this loan.`;
    }
    if (Object.keys(errs).length) return setError(errs);
    // Keep one spelling per person so their loans group together.
    const existing = names.find((x) => samePerson(x, name));
    const rec = { id: loan?.id || db.uid(), person: existing || name.trim(), amount: n, date, note: note.trim() };
    const acc = !loan && from ? accounts.find((a) => a.id === from) : null;
    try {
      await db.saveWithMove('loans', rec, acc && { sourceId: acc.id, delta: -n, date: todayISO(), note: `Lent to ${rec.person}` });
    } catch (err) {
      return setError({ amount: `${err.message}. Pick another account or "Don't change".` });
    }
    if (!loan) await db.setMeta('lastLendFrom', from || '');
    await reload();
    toast(loan ? 'Loan updated' : `Lent ${formatPKR(n)} to ${rec.person}${acc ? ` · taken from ${acc.name}` : ''}`);
    onClose(rec);
  }

  async function remove() {
    const ok = await ask({ title: 'Delete this loan?', body: 'Its repayments are deleted too.', ok: 'Delete', danger: true });
    if (!ok) return;
    await db.deleteWithChildren('loans', loan.id, 'repayments', 'loanId');
    await reload();
    toast('Loan deleted');
    onClose(null);
  }

  return (
    <Sheet title={loan ? 'Edit loan' : 'Lend money'} onClose={() => onClose()}>
      <form onSubmit={save} novalidate>
        <Field label="Person" id="loan-person" error={error.name}>
          <input id="loan-person" type="text" list="people" value={name} autoComplete="off" placeholder="Name"
            data-autofocus={(!loan && !person) || undefined} onInput={(e) => setName(e.currentTarget.value)} />
          <datalist id="people">{names.map((n) => <option value={n} />)}</datalist>
        </Field>
        <Field label="Amount" id="loan-amount" error={error.amount}>
          <AmountInput id="loan-amount" value={amount} onValue={setAmount} autoFocus={!loan && !!person} />
        </Field>
        <div class="row-2">
          <Field label="Date given" id="loan-date">
            <input id="loan-date" type="date" value={date} max={todayISO()} onInput={(e) => setDate(e.currentTarget.value || todayISO())} />
          </Field>
          <Field label="Note" id="loan-note">
            <input id="loan-note" type="text" value={note} placeholder="Optional" maxLength={120} onInput={(e) => setNote(e.currentTarget.value)} />
          </Field>
        </div>
        {!loan && <AccountPicker accounts={accounts} value={from} onChange={(v) => { setFrom(v); setError({}); }} label="Taken from savings" hintOn="The amount is taken out of this account in Savings. It still counts in Total assets as owed to you." />}
        <SaveBar onDelete={loan ? remove : null} />
      </form>
    </Sheet>
  );
}

function RepaymentSheet({ loan, repayment, onClose }) {
  const { repayments, sources: accounts, meta, reload } = useData();
  const [into, setInto] = useState(defaultAccount(accounts, meta.lastRepayInto));
  const others = repayments.filter((r) => r.id !== repayment?.id);
  const owedBefore = loanSummary(loan, others).owed;
  const [amount, setAmount] = useState(repayment ? groupDigits(repayment.amount) : '');
  const [date, setDate] = useState(repayment?.date || todayISO());
  const [note, setNote] = useState(repayment?.note || '');
  const [error, setError] = useState(null);

  async function save(e) {
    e.preventDefault();
    const n = parseAmount(amount);
    if (!n) return setError('Enter the amount returned.');
    if (n > owedBefore) return setError(`That is more than is owed (${formatPKR(owedBefore)}).`);
    const acc = !repayment && into ? accounts.find((a) => a.id === into) : null;
    await db.saveWithMove('repayments', { id: repayment?.id || db.uid(), loanId: loan.id, amount: n, date, note: note.trim() },
      acc && { sourceId: acc.id, delta: n, date: todayISO(), note: `${loan.person} paid back` });
    if (!repayment) await db.setMeta('lastRepayInto', into || '');
    await reload();
    const left = owedBefore - n;
    toast((left === 0 ? `${loan.person} has paid it all back` : `${formatPKR(left)} still owed`) + (acc ? ` · added to ${acc.name}` : ''));
    onClose();
  }

  async function remove() {
    if (!(await ask({ title: 'Delete this repayment?', body: formatPKR(repayment.amount), ok: 'Delete', danger: true }))) return;
    await db.del('repayments', repayment.id);
    await reload();
    onClose();
  }

  return (
    <Sheet title={repayment ? 'Edit repayment' : `${loan.person} paid back`} onClose={onClose}>
      <form onSubmit={save} novalidate>
        <p class="muted">Still owed on this loan: <Money n={owedBefore} /></p>
        <Field label="Amount returned" id="rep-amount" error={error}>
          <AmountInput id="rep-amount" value={amount} onValue={(v) => { setAmount(v); setError(null); }} autoFocus={!repayment} label="Amount returned" />
        </Field>
        {!repayment && owedBefore > 0 && (
          <button type="button" class="chip" onClick={() => setAmount(groupDigits(owedBefore))}>Full amount ({formatPKR(owedBefore)})</button>
        )}
        <Field label="Date" id="rep-date">
          <input id="rep-date" type="date" value={date} max={todayISO()} onInput={(e) => setDate(e.currentTarget.value || todayISO())} />
        </Field>
        <Field label="Note" id="rep-note">
          <input id="rep-note" type="text" value={note} placeholder="Optional" maxLength={200} onInput={(e) => setNote(e.currentTarget.value)} />
        </Field>
        {!repayment && <AccountPicker accounts={accounts} value={into} onChange={setInto} label="Add to savings" hintOn="The amount is added to this account in Savings, so Total assets stays the same." />}
        <SaveBar onDelete={repayment ? remove : null} />
      </form>
    </Sheet>
  );
}

export function Lent() {
  const { loans, repayments } = useData();
  const [adding, setAdding] = useState(false);
  const [showSettled, setShowSettled] = useState(false);
  const people = personTotals(loans, repayments);
  const open = people.filter((p) => p.owed > 0);
  const settled = people.filter((p) => p.owed === 0);
  const total = totalOwed(loans, repayments);

  return (
    <>
      <Header
        title="Money lent"
        action={<button class="btn small primary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Lend</button>}
      />
      <section class="card hero">
        <p class="label">Owed to you</p>
        <p class="big" data-testid="owed-total"><Money n={total} /></p>
        <p class="muted">{open.length} {open.length === 1 ? 'person' : 'people'} still owe you</p>
      </section>
      {people.length === 0 && <Empty title="Nobody owes you money">When you lend money, tap Lend to keep track of it.</Empty>}
      {open.length > 0 && (
        <div class="list">
          {open.map((p) => (
            <a class="row" href={href(personPath(p.person))} key={p.key}>
              <span class="row-main">
                <span class="row-title">{p.person}</span>
                <span class="row-sub">{formatPKR(p.returned)} of {formatPKR(p.given)} back · {p.loans} {p.loans === 1 ? 'loan' : 'loans'}</span>
                <Bar value={p.returned} max={p.given} label={`${p.person} repaid`} />
              </span>
              <Money n={p.owed} class="row-amount" />
            </a>
          ))}
        </div>
      )}
      {settled.length > 0 && (
        <>
          <button class="link section-toggle" onClick={() => setShowSettled(!showSettled)}>
            {showSettled ? 'Hide' : 'Show'} settled ({settled.length})
          </button>
          {showSettled && (
            <div class="list">
              {settled.map((p) => (
                <a class="row" href={href(personPath(p.person))} key={p.key}>
                  <span class="row-main">
                    <span class="row-title">{p.person}</span>
                    <span class="row-sub">Paid back {formatPKR(p.given)}</span>
                  </span>
                  <span class="badge ok">Settled</span>
                </a>
              ))}
            </div>
          )}
        </>
      )}
      {adding && <LoanSheet onClose={(rec) => { setAdding(false); if (rec) go(personPath(rec.person)); }} />}
    </>
  );
}

export function Person({ personKey }) {
  const { loans, repayments } = useData();
  const [sheet, setSheet] = useState(null);
  const mine = loans.filter((l) => samePerson(l.person, personKey)).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (mine.length === 0) {
    return (
      <>
        <Header title="Not found" back={href('/lent')} />
        <Empty title="No loans for this person" />
      </>
    );
  }
  const name = mine[0].person;
  const p = personTotals(mine, repayments)[0];
  const sorted = [...mine].sort((a, b) => loanSummary(b, repayments).owed - loanSummary(a, repayments).owed || (a.date < b.date ? 1 : -1));

  return (
    <>
      <Header title={name} back={href('/lent')}
        action={<button class="btn small primary" onClick={() => setSheet({ type: 'loan', person: name })}><Icon name="plus" size={18} /> Lend again</button>} />
      <section class="card hero">
        <p class="label">{name} owes you</p>
        <p class="big" data-testid="person-owed"><Money n={p.owed} /></p>
        <p class="muted">Given {formatPKR(p.given)} · returned {formatPKR(p.returned)}</p>
        <Bar value={p.returned} max={p.given} label="Repaid" />
      </section>
      {sorted.map((loan) => {
        const s = loanSummary(loan, repayments);
        const reps = repayments.filter((r) => r.loanId === loan.id).sort((a, b) => (a.date < b.date ? 1 : -1));
        return (
          <section class="card loan" key={loan.id} data-testid="loan">
            <button class="loan-head" onClick={() => setSheet({ type: 'loan', loan })} aria-label={`Edit loan of ${formatPKR(loan.amount)}`}>
              <span>
                <span class="row-title">Lent {formatPKR(s.given)}</span>
                <span class="row-sub">{dayLabel(loan.date)}{loan.note ? ' · ' + loan.note : ''}</span>
              </span>
              <span class={'badge ' + (s.status === 'settled' ? 'ok' : 'open')}>{s.status === 'settled' ? 'Settled' : 'Open'}</span>
            </button>
            <dl class="stats">
              <div><dt>Given</dt><dd><Money n={s.given} /></dd></div>
              <div><dt>Returned</dt><dd><Money n={s.returned} /></dd></div>
              <div><dt>Still owed</dt><dd data-testid="loan-owed"><Money n={s.owed} class={s.owed ? 'neg' : ''} /></dd></div>
            </dl>
            {reps.length > 0 && (
              <div class="list inset">
                {reps.map((r) => (
                  <button class="row compact" key={r.id} onClick={() => setSheet({ type: 'rep', loan, repayment: r })}>
                    <span class="row-main"><span class="row-sub">Paid back {dayLabel(r.date)}{r.note ? ' · ' + r.note : ''}</span></span>
                    <Money n={r.amount} class="pos" />
                  </button>
                ))}
              </div>
            )}
            {s.owed > 0 && (
              <button class="btn secondary full" onClick={() => setSheet({ type: 'rep', loan })}>Record repayment</button>
            )}
          </section>
        );
      })}
      {sheet?.type === 'loan' && (
        <LoanSheet loan={sheet.loan} person={sheet.person} onClose={(rec) => {
          setSheet(null);
          if (rec === null && mine.length === 1) go('/lent');
        }} />
      )}
      {sheet?.type === 'rep' && <RepaymentSheet loan={sheet.loan} repayment={sheet.repayment} onClose={() => setSheet(null)} />}
    </>
  );
}
