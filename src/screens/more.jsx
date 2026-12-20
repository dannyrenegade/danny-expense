import { useEffect, useState } from 'preact/hooks';
import * as db from '../db.js';
import { useData } from '../data.jsx';
import { buildBackup, parseBackupText, STORES } from '../backup.js';
import { todayISO, daysSince, dayLabel } from '../logic.js';
import { Header, Icon, ask, toast } from '../ui.jsx';
import { href } from '../router.js';
import { checkForUpdate, isPersisted, useUpdate } from '../pwa.js';

const LABELS = {
  sources: 'savings sources', sourceHistory: 'savings history points', loans: 'loans', repayments: 'repayments',
  expenses: 'expenses', categories: 'categories', income: 'income entries',
};

export function backupAge(lastBackup) {
  return lastBackup ? daysSince(lastBackup.slice(0, 10)) : null;
}

export function More() {
  const { meta, expenses } = useData();
  const unsorted = expenses.filter((e) => e.categoryId === 'unsorted').length;
  const age = backupAge(meta.lastBackup);
  const items = [
    ['/ai', 'ai', 'Sort with AI', unsorted ? `${unsorted} unsorted ${unsorted === 1 ? 'expense' : 'expenses'}` : 'Export for AI, import its changes', unsorted > 0],
    ['/assets', 'savings', 'Total assets', 'Savings in hand + money owed to you'],
    ['/insights', 'chart', 'Insights', 'Where your money goes'],
    ['/income', 'income', 'Income', 'Salary and what is left each month'],
    ['/budgets', 'budget', 'Budgets', 'Monthly limits per category'],
    ['/categories', 'tag', 'Categories', 'Rename, add, reorder'],
    ['/backup', 'backup', 'Backup', age === null ? 'Never backed up' : `Last backup ${age === 0 ? 'today' : age + ' days ago'}`, age === null || age > 14],
    ['/about', 'info', 'About & help', 'Version, reminders, storage'],
  ];
  return (
    <>
      <Header title="More" />
      <div class="list">
        {items.map(([path, icon, title, sub, warn]) => (
          <a class="row" href={href(path)} key={path}>
            <span class="row-icon"><Icon name={icon} /></span>
            <span class="row-main">
              <span class="row-title">{title}</span>
              <span class={'row-sub' + (warn ? ' warn-text' : '')}>{sub}</span>
            </span>
            <Icon name="next" size={18} />
          </a>
        ))}
      </div>
    </>
  );
}

export function exportFileName(today = todayISO()) {
  return `danny-expense-backup-${today}.json`;
}

export function Backup() {
  const data = useData();
  const { meta, reload } = data;
  const [importError, setImportError] = useState(null);
  const age = backupAge(meta.lastBackup);
  const counts = STORES.map((s) => [s, data[s].length]).filter(([, n]) => n > 0);

  // Build the file from data already in memory, so share() runs inside the tap
  // (iOS refuses to open the share sheet after a slow async step).
  async function exportData() {
    const payload = Object.fromEntries(STORES.map((s) => [s, data[s]]));
    const text = JSON.stringify(buildBackup(payload), null, 1);
    const name = exportFileName();
    const file = new File([text], name, { type: 'application/json' });
    let done = false;
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Danny Expense backup' });
        done = true;
      } catch (e) {
        if (e.name === 'AbortError') return; // user closed the share sheet
      }
    }
    if (!done) {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    await db.setMeta('lastBackup', new Date().toISOString());
    await reload();
    toast('Backup saved');
  }

  async function importFile(e) {
    const input = e.currentTarget;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    setImportError(null);
    const parsed = parseBackupText(await file.text());
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }
    const summary = STORES.filter((s) => parsed.data[s].length).map((s) => `${parsed.data[s].length} ${LABELS[s]}`).join(', ') || 'no records';
    const when = parsed.exportedAt ? ` from ${dayLabel(parsed.exportedAt.slice(0, 10))}` : '';
    const ok = await ask({
      title: 'Replace all data?',
      body: <><p>The backup{when} has {summary}.</p><p>Everything now in the app is replaced. This cannot be undone.</p></>,
      ok: 'Replace',
      danger: true,
    });
    if (!ok) return;
    await db.replaceAll(parsed.data);
    await reload();
    toast('Backup restored');
  }

  async function erase() {
    const ok = await ask({ title: 'Erase all data?', body: 'Every expense, loan, savings source and income entry is deleted from this phone. Export a backup first.', ok: 'Erase everything', danger: true });
    if (!ok) return;
    await db.wipeAll();
    await reload();
    toast('All data erased');
  }

  return (
    <>
      <Header title="Backup" back={href('/more')} />
      <section class={'card hero' + (age === null || age > 14 ? ' attention' : '')}>
        <p class="label">Last backup</p>
        <p class="big small-big" data-testid="last-backup">{age === null ? 'Never' : age === 0 ? 'Today' : `${age} days ago`}</p>
        <p class="muted">
          Your data lives only on this phone. If you delete the app or lose the phone, it is gone. Export a backup at least every two weeks and keep it in Files or iCloud Drive.
        </p>
        <button class="btn primary full" onClick={exportData}>Export backup</button>
      </section>
      <section class="card">
        <h3>Restore</h3>
        <p class="muted">Pick a backup file. You see what is in it before anything changes.</p>
        <label class="btn secondary full file-btn">
          Import backup…
          <input type="file" data-testid="import-file" onChange={importFile} />
        </label>
        {importError && <p class="error" role="alert">Not imported: {importError}</p>}
      </section>
      <section class="card">
        <h3>On this phone</h3>
        {counts.length ? (
          <ul class="counts">{counts.map(([s, n]) => <li key={s}><span class="num">{n}</span> {LABELS[s]}</li>)}</ul>
        ) : <p class="muted">No data yet.</p>}
        <button class="btn danger-ghost full" onClick={erase}>Erase all data…</button>
      </section>
    </>
  );
}

export function About() {
  const [persisted, setPersisted] = useState(null);
  const [checking, setChecking] = useState(false);
  const update = useUpdate();
  useEffect(() => {
    isPersisted().then(setPersisted);
  }, []);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

  return (
    <>
      <Header title="About & help" back={href('/more')} />
      <section class="card">
        <dl class="kv">
          <div><dt>Version</dt><dd data-testid="app-version">{__APP_VERSION__}</dd></div>
          <div><dt>Installed</dt><dd>{standalone ? 'Yes, from Home Screen' : 'No, running in the browser'}</dd></div>
          <div><dt>Storage</dt><dd>{persisted === true ? 'Protected (persistent)' : persisted === false ? 'Not marked persistent' : 'Unknown'}</dd></div>
        </dl>
        {update ? (
          <button class="btn primary full" onClick={() => update.apply()}>Install new version</button>
        ) : (
          <button class="btn secondary full" disabled={checking} onClick={async () => {
            setChecking(true);
            const ok = await checkForUpdate();
            setChecking(false);
            toast(ok ? 'Checked for updates' : 'Offline or not installed: cannot check now');
          }}>Check for update</button>
        )}
      </section>
      {!standalone && (
        <section class="card attention">
          <h3>Install it</h3>
          <p class="muted">In Safari tap Share, then Add to Home Screen. Always open the app from that icon: Safari keeps a separate copy of the data.</p>
        </section>
      )}
      <section class="card">
        <h3>Daily reminder</h3>
        <p class="muted">The app cannot send notifications by itself. Use one of these:</p>
        <ul class="tips">
          <li><b>Reminders app:</b> new reminder "Log expenses", set a time (e.g. 10 PM), Repeat: Daily.</li>
          <li><b>Shortcuts:</b> Automation → Time of Day → Daily → Run Immediately → action "Show Notification".</li>
        </ul>
        <p class="muted">Then open the app from its Home Screen icon. Do not use "Open URL": it opens Safari, which keeps its data apart from the installed app.</p>
      </section>
      <section class="card">
        <h3>Privacy</h3>
        <p class="muted">All data stays in this app's storage on this phone. The app makes no network requests except to fetch its own new versions.</p>
      </section>
    </>
  );
}
