import { useState } from 'preact/hooks';
import * as db from '../db.js';
import { useData } from '../data.jsx';
import { parseAmount, groupDigits, todayISO, formatPKR, sourceTotals, cashAccounts, SOURCE_TYPES, sourceTypeLabel, daysSince, dayLabel } from '../logic.js';
import { Header, Sheet, Field, AmountInput, SaveBar, Money, Empty, Bar, Segmented, ask, toast, Icon } from '../ui.jsx';
import { href, go } from '../router.js';

function SourceSheet({ source, onClose }) {
  const { reload } = useData();
  const [name, setName] = useState(source?.name || '');
  const [type, setType] = useState(source?.type || 'bank');
  const [platform, setPlatform] = useState(source?.platform || '');
  const [value, setValue] = useState(source ? groupDigits(source.value) : '');
  const [updatedOn, setUpdatedOn] = useState(todayISO());
  const [note, setNote] = useState(source?.note || '');
  const [error, setError] = useState({});
  const isProperty = type === 'property';

  async function save(e) {
    e.preventDefault();
    const v = parseAmount(value, { allowZero: true });
    const errs = {};
    if (!name.trim()) errs.name = isProperty ? 'Give it a name, e.g. "Home" or "Plot in Bahria".' : 'Give it a name, e.g. "Salary account".';
    if (v === null) errs.value = 'Enter the current value in whole rupees (0 is fine).';
    if (Object.keys(errs).length) return setError(errs);
    const changed = !source || source.value !== v;
    const rec = {
      id: source?.id || db.uid(), name: name.trim(), type, platform: platform.trim(), value: v, note: note.trim(),
      updatedOn: changed ? updatedOn : source.updatedOn,
    };
    await db.saveSource(rec, source?.value);
    await reload();
    toast(source ? 'Saved' : `Added ${rec.name}`);
    onClose(rec);
  }

  async function remove() {
    if (!(await ask({ title: `Delete ${source.name}?`, body: 'Its value history is deleted too.', ok: 'Delete', danger: true }))) return;
    await db.deleteWithChildren('sources', source.id, 'sourceHistory', 'sourceId');
    await reload();
    toast('Deleted');
    onClose(null);
  }

  return (
    <Sheet title={source ? 'Edit source' : 'Add savings source'} onClose={() => onClose()}>
      <form onSubmit={save} novalidate>
        <Field label="Name" id="src-name" error={error.name}>
          <input id="src-name" type="text" value={name} placeholder="e.g. Salary account, BTC on Binance" data-autofocus={(!source) || undefined} maxLength={60} onInput={(e) => setName(e.currentTarget.value)} />
        </Field>
        <div class="field">
          <span class="label">Type</span>
          <div class="chips" role="radiogroup" aria-label="Type">
            {SOURCE_TYPES.map((t) => (
              <button type="button" role="radio" aria-checked={t.id === type} class={'chip' + (t.id === type ? ' on' : '')} onClick={() => setType(t.id)}>
                {t.label.replace(' account', '')}
              </button>
            ))}
          </div>
          {isProperty && <p class="hint">A house, flat or plot. It counts in Total assets, but income and spending never go in or out of it. Update its worth whenever you like.</p>}
        </div>
        {isProperty ? (
          <Field label="Address" id="src-platform">
            <textarea id="src-platform" rows={2} value={platform} placeholder="e.g. House 12, Street 4, DHA Phase 6, Lahore" maxLength={200} onInput={(e) => setPlatform(e.currentTarget.value)} />
          </Field>
        ) : (
          <Field label={type === 'crypto' ? 'Exchange or wallet' : type === 'bank' ? 'Bank' : 'Where'} id="src-platform">
            <input id="src-platform" type="text" value={platform} placeholder={type === 'crypto' ? 'Binance, OKX, Trust Wallet…' : type === 'bank' ? 'Meezan Bank, HBL…' : 'Optional'} maxLength={60} onInput={(e) => setPlatform(e.currentTarget.value)} />
          </Field>
        )}
        <Field label={isProperty ? 'Worth today (PKR)' : 'Current value (PKR)'} id="src-value" error={error.value}>
          <AmountInput id="src-value" value={value} onValue={setValue} label={isProperty ? 'Worth today' : 'Current value'} />
        </Field>
        <div class="row-2">
          <Field label="Value as of" id="src-date">
            <input id="src-date" type="date" value={updatedOn} max={todayISO()} onInput={(e) => setUpdatedOn(e.currentTarget.value || todayISO())} />
          </Field>
          <Field label="Note" id="src-note">
            <input id="src-note" type="text" value={note} placeholder="Optional" maxLength={120} onInput={(e) => setNote(e.currentTarget.value)} />
          </Field>
        </div>
        <SaveBar onDelete={source ? remove : null} />
      </form>
    </Sheet>
  );
}

function UpdateValueSheet({ source, onClose }) {
  const { reload } = useData();
  const worth = source.type === 'property';
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState(null);

  async function save(e) {
    e.preventDefault();
    const v = parseAmount(value, { allowZero: true });
    if (v === null) return setError('Enter the new value in whole rupees.');
    await db.saveSource({ ...source, value: v, updatedOn: date }, -1, note.trim()); // -1: always record a history point
    await reload();
    const diff = v - source.value;
    toast(diff === 0 ? 'Value confirmed' : `${diff > 0 ? 'Up' : 'Down'} ${formatPKR(Math.abs(diff))}`);
    onClose();
  }

  return (
    <Sheet title={`Update ${source.name}`} onClose={onClose}>
      <form onSubmit={save} novalidate>
        <p class="muted">Last {worth ? 'worth' : 'value'}: <Money n={source.value} /> on {dayLabel(source.updatedOn)}</p>
        <Field label={worth ? 'Worth today (PKR)' : 'New value (PKR)'} id="upd-value" error={error}>
          <AmountInput id="upd-value" value={value} onValue={(v) => { setValue(v); setError(null); }} autoFocus label={worth ? 'Worth today' : 'New value'} placeholder={groupDigits(source.value)} />
        </Field>
        <Field label="As of" id="upd-date">
          <input id="upd-date" type="date" value={date} max={todayISO()} onInput={(e) => setDate(e.currentTarget.value || todayISO())} />
        </Field>
        <Field label="Note" id="upd-note">
          <input id="upd-note" type="text" value={note} placeholder={worth ? 'e.g. dealer estimate' : 'e.g. bought 100 USDT'} maxLength={200} onInput={(e) => setNote(e.currentTarget.value)} />
        </Field>
        <SaveBar label={worth ? 'Update worth' : 'Update value'} />
      </form>
    </Sheet>
  );
}

const staleness = (date) => {
  const d = daysSince(date);
  if (d === 0) return 'updated today';
  if (d === 1) return 'updated yesterday';
  return `updated ${d} days ago`;
};

export function Savings() {
  const { sources } = useData();
  const [adding, setAdding] = useState(false);
  const { total, byType } = sourceTotals(sources);
  const blurb = 'Add your bank accounts, crypto exchanges, cash, goals and property. You type each value yourself.';
  const types = SOURCE_TYPES.filter((t) => sources.some((s) => s.type === t.id));

  return (
    <>
      <Header title="Savings"
        action={<button class="btn small primary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Add</button>} />
      <section class="card hero">
        <p class="label">Total savings</p>
        <p class="big" data-testid="savings-total"><Money n={total} /></p>
        <p class="muted">
          Across {sources.length} {sources.length === 1 ? 'source' : 'sources'}
          {byType.property > 0 && <> · in hand {formatPKR(sourceTotals(cashAccounts(sources)).total)}</>}
        </p>
        {types.length > 1 && (
          <div class="breakdown">
            {types.map((t) => (
              <div class="breakdown-row" key={t.id}>
                <span>{t.label}</span>
                <Bar value={byType[t.id]} max={total} label={t.label} />
                <Money n={byType[t.id]} />
              </div>
            ))}
          </div>
        )}
      </section>
      {sources.length === 0 && (
        <Empty title="No savings sources yet">{blurb}</Empty>
      )}
      {types.map((t) => (
        <section class="group" key={t.id}>
          <h3 class="group-head"><span>{t.label}</span><Money n={byType[t.id]} /></h3>
          <div class="list">
            {sources.filter((s) => s.type === t.id).sort((a, b) => b.value - a.value).map((s) => (
              <a class="row" href={href('/savings/' + s.id)} key={s.id}>
                <span class="row-main">
                  <span class="row-title">{s.name}</span>
                  <span class={'row-sub' + (daysSince(s.updatedOn) > 30 ? ' warn-text' : '')}>
                    {[s.platform, staleness(s.updatedOn)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <Money n={s.value} class="row-amount" />
              </a>
            ))}
          </div>
        </section>
      ))}
      {adding && <SourceSheet onClose={() => setAdding(false)} />}
    </>
  );
}

function Sparkline({ points }) {
  if (points.length < 2) return null;
  const w = 320, h = 64, pad = 4;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const xy = points.map((p, i) => [pad + (i * (w - 2 * pad)) / (points.length - 1), h - pad - ((p.value - min) * (h - 2 * pad)) / span]);
  const d = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  return (
    <svg class="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Value over time">
      <path d={d + ` L${w - pad} ${h} L${pad} ${h} Z`} class="spark-fill" />
      <path d={d} class="spark-line" />
    </svg>
  );
}

export function SourceDetail({ id }) {
  const { sources, sourceHistory } = useData();
  const [sheet, setSheet] = useState(null);
  const s = sources.find((x) => x.id === id);
  if (!s) {
    return (
      <>
        <Header title="Not found" back={href('/savings')} />
        <Empty title="This source no longer exists" />
      </>
    );
  }
  const history = sourceHistory.filter((h) => h.sourceId === id).sort((a, b) => (a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1));
  const newestFirst = [...history].reverse();

  return (
    <>
      <Header title={s.name} back={href('/savings')} sub={s.type === 'property' ? sourceTypeLabel(s.type) : [sourceTypeLabel(s.type), s.platform].filter(Boolean).join(' · ')}
        action={<button class="btn small ghost" onClick={() => setSheet('edit')}>Edit</button>} />
      <section class="card hero">
        <p class="label">{s.type === 'property' ? 'Worth' : 'Current value'}</p>
        <p class="big" data-testid="source-value"><Money n={s.value} /></p>
        {s.type === 'property' && s.platform && <p class="address" data-testid="source-address"><Icon name="pin" size={16} /> {s.platform}</p>}
        <p class="muted">{staleness(s.updatedOn)}{s.note ? ' · ' + s.note : ''}</p>
        <Sparkline points={history} />
        <button class="btn primary full" onClick={() => setSheet('update')}>{s.type === 'property' ? 'Update worth' : 'Update value'}</button>
      </section>
      {newestFirst.length > 0 && (
        <section class="group">
          <h3 class="group-head"><span>History</span></h3>
          <div class="list">
            {newestFirst.map((h, i) => {
              const prev = newestFirst[i + 1];
              const diff = prev ? h.value - prev.value : null;
              return (
                <div class="row static" key={h.id}>
                  <span class="row-main">
                    <span class="row-title"><Money n={h.value} /></span>
                    <span class="row-sub">{dayLabel(h.date)}{h.note ? ' · ' + h.note : ''}</span>
                  </span>
                  {diff !== null && diff !== 0 && <span class={'num ' + (diff > 0 ? 'pos' : 'neg')}>{diff > 0 ? '+' : '−'}{formatPKR(Math.abs(diff)).replace('Rs ', 'Rs ')}</span>}
                </div>
              );
            })}
          </div>
        </section>
      )}
      {sheet === 'edit' && <SourceSheet source={s} onClose={(rec) => { setSheet(null); if (rec === null) go('/savings'); }} />}
      {sheet === 'update' && <UpdateValueSheet source={s} onClose={() => setSheet(null)} />}
    </>
  );
}
