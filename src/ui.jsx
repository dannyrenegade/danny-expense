// Shared UI pieces: icons, header, sheets, dialogs, toasts, inputs, bars.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatPKR, groupDigits, addMonths, monthLabel, thisMonth } from './logic.js';

const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  spend: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  lent: 'M16 11a4 4 0 1 0-8 0M4 21a8 8 0 0 1 16 0M12 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6',
  savings: 'M3 7h15a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 7l12-4 1 4M16 13h2',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 18l-6-6 6-6',
  next: 'M9 18l6-6-6-6',
  ai: 'M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9zM19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  income: 'M12 3v14M6 11l6 6 6-6M4 21h16',
  budget: 'M12 3a9 9 0 1 0 9 9h-9z M14 3.2A9 9 0 0 1 20.8 10H14z',
  backup: 'M12 3v12M7 10l5 5 5-5M4 17v3h16v-3',
  tag: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM8 8h.01',
  info: 'M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18',
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
  pin: 'M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
};

export function Icon({ name, size = 22 }) {
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" stroke-width={name === 'more' ? 3 : 1.8} stroke-linecap="round" stroke-linejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Header({ title, back, action, sub }) {
  return (
    <header class="header">
      <div class="header-row">
        {back ? (
          <a class="back" href={back} aria-label="Back">
            <Icon name="back" /> <span>Back</span>
          </a>
        ) : <span />}
        {action || <span />}
      </div>
      <h1>{title}</h1>
      {sub && <p class="sub">{sub}</p>}
    </header>
  );
}

export const Money = ({ n, class: cls = '' }) => <span class={'num ' + cls}>{formatPKR(n)}</span>;

export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  // The HTML autofocus attribute is ignored for elements added after page load, so focus
  // the marked field here. A layout effect runs before the tap's task ends, which is what
  // lets iOS open the keyboard.
  useLayoutEffect(() => {
    const el = ref.current && ref.current.querySelector('[data-autofocus]');
    if (el) el.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.documentElement.classList.add('noscroll');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('noscroll');
    };
  }, []);
  return (
    <div class="backdrop" onClick={onClose}>
      <div class="sheet" ref={ref} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div class="sheet-head">
          <button type="button" class="link" onClick={onClose}>Cancel</button>
          <h2>{title}</h2>
          <span class="sheet-head-spacer" />
        </div>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, error, children, id }) {
  return (
    <div class={'field' + (error ? ' has-error' : '')}>
      <label for={id}>{label}</label>
      {children}
      {error ? <p class="error" role="alert">{error}</p> : hint ? <p class="hint">{hint}</p> : null}
    </div>
  );
}

// Text field with the numeric keypad that groups digits as you type: 12,500
export function AmountInput({ id, value, onValue, autoFocus, label = 'Amount', placeholder = '0', compact }) {
  return (
    <div class={'amount-wrap' + (compact ? ' compact' : '')}>
      <span class="amount-prefix" aria-hidden="true">Rs</span>
      <input
        id={id}
        class="amount"
        type="text"
        inputmode="numeric"
        pattern="[0-9,]*"
        autocomplete="off"
        enterkeyhint="done"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        data-autofocus={autoFocus || undefined}
        onInput={(e) => {
          const digits = e.currentTarget.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
          const next = digits ? groupDigits(Number(digits)) : '';
          e.currentTarget.value = next;
          onValue(next);
        }}
      />
    </div>
  );
}

export function SaveBar({ label = 'Save', onDelete, deleteLabel = 'Delete', disabled }) {
  return (
    <div class="save-bar">
      {onDelete && (
        <button type="button" class="btn danger-ghost" onClick={onDelete}>{deleteLabel}</button>
      )}
      <button type="submit" class="btn primary grow" disabled={disabled}>{label}</button>
    </div>
  );
}

export function Bar({ value, max, status, label }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div class={'bar ' + (status || '')} role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100">
      <span style={{ width: pct + '%' }} />
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div class="empty">
      <p class="empty-title">{title}</p>
      {children && <p>{children}</p>}
    </div>
  );
}

export function MonthSwitcher({ month, onChange, max = thisMonth() }) {
  return (
    <div class="month-switch">
      <button type="button" class="icon-btn" aria-label="Previous month" onClick={() => onChange(addMonths(month, -1))}>
        <Icon name="back" />
      </button>
      <span class="month-label">{monthLabel(month, true)}</span>
      <button type="button" class="icon-btn" aria-label="Next month" disabled={month >= max} onClick={() => onChange(addMonths(month, 1))}>
        <Icon name="next" />
      </button>
    </div>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div class="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button type="button" role="radio" aria-checked={o.id === value} class={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---- Imperative dialogs and toasts ----

let showDialog = () => {};
export function ask({ title, body, ok = 'OK', danger = false }) {
  return new Promise((resolve) => showDialog({ title, body, ok, danger, resolve }));
}

export function DialogHost() {
  const [d, setD] = useState(null);
  showDialog = setD;
  if (!d) return null;
  const done = (v) => {
    setD(null);
    d.resolve(v);
  };
  return (
    <div class="backdrop center" onClick={() => done(false)}>
      <div class="dialog" role="alertdialog" aria-modal="true" aria-label={d.title} onClick={(e) => e.stopPropagation()}>
        <h2>{d.title}</h2>
        {d.body && <div class="dialog-body">{d.body}</div>}
        <div class="dialog-actions">
          <button type="button" class="btn ghost" onClick={() => done(false)}>Cancel</button>
          <button type="button" class={'btn ' + (d.danger ? 'danger' : 'primary')} onClick={() => done(true)}>{d.ok}</button>
        </div>
      </div>
    </div>
  );
}

let pushToast = () => {};
export const toast = (text) => pushToast(text);

export function ToastHost() {
  const [t, setT] = useState(null);
  useEffect(() => {
    pushToast = (text) => setT({ text, key: Date.now() });
  }, []);
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => setT(null), 2400);
    return () => clearTimeout(timer);
  }, [t]);
  return t ? <div class="toast" role="status" key={t.key}>{t.text}</div> : null;
}

// Which savings account money goes into or comes out of. value null = "Don't change savings".
export const defaultAccount = (accounts, last) =>
  last === '' ? null : accounts.some((a) => a.id === last) ? last : (accounts[0]?.id || null);

export function AccountPicker({ accounts, value, onChange, label, hintOn, hintOff = 'Savings stays as it is.' }) {
  if (!accounts.length) return null;
  return (
    <div class="field">
      <span class="label">{label}</span>
      <div class="chips" role="radiogroup" aria-label={label}>
        {accounts.map((a) => (
          <button type="button" role="radio" aria-checked={value === a.id} class={'chip' + (value === a.id ? ' on' : '')} onClick={() => onChange(a.id)}>{a.name}</button>
        ))}
        <button type="button" role="radio" aria-checked={!value} class={'chip' + (!value ? ' on' : '')} onClick={() => onChange(null)}>Don't change</button>
      </div>
      <p class="hint">{value ? hintOn : hintOff}</p>
    </div>
  );
}
