import { useState } from 'preact/hooks';
import * as db from '../db.js';
import { useData, categoryName } from '../data.jsx';
import { buildAiExport, planAiChanges, selectExpenses, SCOPES, UNSORTED_ID } from '../ai.js';
import { todayISO, formatPKR, dayLabel } from '../logic.js';
import { Header, Segmented, Money, ask, toast, Icon } from '../ui.jsx';
import { href } from '../router.js';

export function aiFileName(today = todayISO()) {
  return `danny-expense-for-ai-${today}.txt`;
}

export function SortWithAi() {
  const data = useData();
  const { expenses, categories, meta, reload } = data;
  const unsorted = expenses.filter((e) => e.categoryId === UNSORTED_ID);
  const [scope, setScope] = useState(unsorted.length ? 'unsorted' : 'month');
  const [reply, setReply] = useState('');
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const count = selectExpenses(expenses, scope).length;
  const name = (id, extra = []) => (extra.find((c) => c.id === id) || { name: categoryName(categories, id) }).name;

  const makeText = () => buildAiExport(data, { scope });

  async function copy() {
    try {
      await navigator.clipboard.writeText(makeText());
      toast(`Copied ${count} expenses with instructions`);
    } catch {
      toast('Copy is blocked here. Use "Share file" instead.');
    }
  }

  // Built from data in memory, so the share sheet opens inside the tap (iOS needs that).
  async function shareFile() {
    const file = new File([makeText()], aiFileName(), { type: 'text/plain' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Expenses for AI' });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function check(text) {
    setError(null);
    const p = planAiChanges(data, text, { makeId: db.uid });
    if (!p.ok) {
      setPlan(null);
      setError(p.error);
      return;
    }
    setPlan(p);
  }

  async function pasteFromClipboard() {
    try {
      const t = await navigator.clipboard.readText();
      setReply(t);
      check(t);
    } catch {
      toast('Paste is blocked here. Long-press the box and choose Paste.');
    }
  }

  async function pickFile(e) {
    const f = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!f) return;
    const t = await f.text();
    setReply(t);
    check(t);
  }

  async function apply() {
    await db.applyAiPlan(plan);
    await reload();
    setPlan(null);
    setReply('');
    toast(`Applied ${plan.count} ${plan.count === 1 ? 'change' : 'changes'}`);
  }

  async function undo() {
    const ok = await ask({
      title: 'Undo the last AI import?',
      body: 'The expenses it changed go back to how they were, and the ones it added are removed.',
      ok: 'Undo', danger: true,
    });
    if (!ok) return;
    await db.undoAiPlan();
    await reload();
    toast('AI import undone');
  }

  const unsortedTotal = unsorted.reduce((t, e) => t + e.amount, 0);

  return (
    <>
      <Header title="Sort with AI" back={href('/more')} />
      <p class="muted pad">
        Log quickly as <b>Unsorted</b> with a note like "petrol 1500 + chai 300". Then let any AI chat (ChatGPT, Claude, Gemini) sort it, split it and tell you where you overspend. Nothing is sent anywhere by the app: you copy and paste.
      </p>

      <section class="card">
        <h3><span class="step">1</span> Export for AI</h3>
        <p class="muted">{unsorted.length ? <>You have <b>{unsorted.length} unsorted</b> {unsorted.length === 1 ? 'expense' : 'expenses'} ({formatPKR(unsortedTotal)}).</> : 'No unsorted expenses. You can still ask the AI to review a month.'}</p>
        <div class="field">
          <span class="label">Which expenses</span>
          <Segmented label="Which expenses" options={SCOPES} value={scope} onChange={setScope} />
          <p class="hint">{count} {count === 1 ? 'expense' : 'expenses'}, plus your categories, budgets and the last 3 months' totals. The file includes the rules and the exact reply format.</p>
        </div>
        <div class="btn-row">
          <button class="btn primary grow" disabled={!count} onClick={copy}>Copy for AI</button>
          <button class="btn secondary grow" disabled={!count} onClick={shareFile}>Share file</button>
        </div>
      </section>

      <section class="card">
        <h3><span class="step">2</span> Ask the AI</h3>
        <p class="muted">
          Paste it into a new chat and send. Optional: below it, also paste spending you wrote elsewhere (e.g. "Mon rickshaw 300, Tue groceries 4200"). The AI adds those as new expenses. It replies with one JSON block.
        </p>
      </section>

      <section class="card">
        <h3><span class="step">3</span> Import the reply</h3>
        <textarea
          class="reply"
          aria-label="AI reply"
          placeholder="Paste the AI's whole reply here"
          value={reply}
          onInput={(e) => { setReply(e.currentTarget.value); setPlan(null); setError(null); }}
        />
        <div class="btn-row">
          <button class="btn secondary grow" onClick={pasteFromClipboard}>Paste</button>
          <label class="btn secondary grow file-btn inline">
            From file
            <input type="file" data-testid="ai-file" onChange={pickFile} />
          </label>
          <button class="btn primary grow" disabled={!reply.trim()} onClick={() => check(reply)}>Check</button>
        </div>
        {error && <p class="error" role="alert">{error}</p>}
      </section>

      {plan && <Preview plan={plan} name={name} onApply={apply} onCancel={() => setPlan(null)} />}

      {meta.aiUndo && !plan && (
        <section class="card">
          <p class="muted">Last AI import: {dayLabel(meta.aiUndo.at.slice(0, 10))}.</p>
          <button class="btn danger-ghost full" onClick={undo}>Undo last AI import</button>
        </section>
      )}
    </>
  );
}

function Preview({ plan, name, onApply, onCancel }) {
  const extra = plan.newCategories;
  const n = (id) => name(id, extra);
  return (
    <section class="card preview" data-testid="ai-preview" aria-label="Changes from the AI">
      <h3>{plan.count ? `${plan.count} ${plan.count === 1 ? 'change' : 'changes'} to apply` : 'Nothing to change'}</h3>

      {plan.summary && <p class="ai-summary">{plan.summary}</p>}

      {extra.length > 0 && (
        <div class="pv-group">
          <h4>New categories</h4>
          {extra.map((c) => <p key={c.id} class="pv-row"><b>{c.name}</b>{c.note && <span class="muted"> · {c.note}</span>}</p>)}
        </div>
      )}

      {plan.updates.length > 0 && (
        <div class="pv-group">
          <h4>Sorted ({plan.updates.length})</h4>
          {plan.updates.map(({ before, after }) => (
            <div key={after.id} class="pv-row">
              <span class="pv-main">
                <span>{before.categoryId !== after.categoryId ? <><s class="muted">{n(before.categoryId)}</s> → <b>{n(after.categoryId)}</b></> : <b>{n(after.categoryId)}</b>}</span>
                <span class="row-sub">{dayLabel(after.date)}{after.note ? ' · ' + after.note : ''}</span>
              </span>
              <Money n={after.amount} />
            </div>
          ))}
        </div>
      )}

      {plan.splits.length > 0 && (
        <div class="pv-group">
          <h4>Split ({plan.splits.length})</h4>
          {plan.splits.map(({ original, parts }) => (
            <div key={original.id} class="pv-split">
              <div class="pv-row"><span class="pv-main"><span>{original.note || n(original.categoryId)}</span><span class="row-sub">{dayLabel(original.date)}</span></span><Money n={original.amount} /></div>
              {parts.map((p) => (
                <div key={p.id} class="pv-row pv-part"><span class="pv-main"><b>{n(p.categoryId)}</b>{p.note && <span class="row-sub">{p.note}</span>}</span><Money n={p.amount} /></div>
              ))}
            </div>
          ))}
        </div>
      )}

      {plan.additions.length > 0 && (
        <div class="pv-group">
          <h4>New expenses ({plan.additions.length})</h4>
          {plan.additions.map((a) => (
            <div key={a.id} class="pv-row">
              <span class="pv-main"><b>{n(a.categoryId)}</b><span class="row-sub">{dayLabel(a.date)}{a.note ? ' · ' + a.note : ''}</span></span>
              <Money n={a.amount} />
            </div>
          ))}
        </div>
      )}

      {plan.insights.length > 0 && (
        <div class="pv-group">
          <h4>Tips</h4>
          <ul class="tips">{plan.insights.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}
      {plan.questions.length > 0 && (
        <div class="pv-group">
          <h4>The AI asks</h4>
          <ul class="tips">{plan.questions.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}
      {(plan.problems.length > 0 || plan.unchanged > 0) && (
        <div class="pv-group warn-box">
          <h4><Icon name="alert" size={16} /> Skipped</h4>
          {plan.unchanged > 0 && <p class="muted">{plan.unchanged} unchanged {plan.unchanged === 1 ? 'entry' : 'entries'}.</p>}
          <ul class="tips">{plan.problems.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}

      <div class="btn-row">
        <button class="btn ghost grow" onClick={onCancel}>Cancel</button>
        <button class="btn primary grow" disabled={!plan.count && !plan.summary} onClick={onApply}>
          {plan.count ? `Apply ${plan.count}` : 'Save tips'}
        </button>
      </div>
    </section>
  );
}
