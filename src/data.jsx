// Loads all records into memory (the data is small) and reloads after every change.
import { createContext } from 'preact';
import { useContext, useEffect, useState, useCallback } from 'preact/hooks';
import * as db from './db.js';
import { cashAccounts } from './logic.js';

const DEFAULT_CATEGORIES = ['Food', 'Groceries', 'Transport', 'Fuel', 'Bills', 'Shopping', 'Health', 'Family', 'Fun', 'Other'];

async function ensureSeeded() {
  if (!(await db.getMeta('seeded'))) {
    const existing = await db.all('categories');
    if (existing.filter((c) => c.id !== 'unsorted').length === 0) {
      for (const [order, name] of DEFAULT_CATEGORIES.entries()) {
        await db.put('categories', { id: db.uid(), name, budget: null, order, note: '' });
      }
    }
    await db.setMeta('seeded', true);
  }
  // "Unsorted" is the inbox for quick, unsorted expenses. It always exists.
  await db.ensureUnsorted();
}

const Ctx = createContext(null);

export function DataProvider({ children }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);

  const reload = useCallback(async () => {
    await ensureSeeded();
    const data = await db.exportAll();
    data.categories.sort((a, b) => a.order - b.order);
    const meta = {
      lastBackup: await db.getMeta('lastBackup'),
      lastCategory: await db.getMeta('lastCategory'),
      addMode: await db.getMeta('addMode'),
      lastIncomeSource: await db.getMeta('lastIncomeSource'),
      lastIncomeInto: await db.getMeta('lastIncomeInto'),
      lastLendFrom: await db.getMeta('lastLendFrom'),
      lastRepayInto: await db.getMeta('lastRepayInto'),
      lastPaidFrom: await db.getMeta('lastPaidFrom'),
      aiReview: await db.getMeta('aiReview'),
      aiUndo: await db.getMeta('aiUndo'),
    };
    setState({ ...data, meta, accounts: cashAccounts(data.sources) });
  }, []);

  useEffect(() => {
    reload().catch((e) => setError(e));
  }, []);

  if (error) {
    return (
      <div class="fatal">
        <h1>Storage is not available</h1>
        <p>{String(error.message || error)}</p>
        <p>Private browsing can block storage. Open the app from its Home Screen icon.</p>
      </div>
    );
  }
  if (!state) return <div class="boot" aria-busy="true" />;
  return <Ctx.Provider value={{ ...state, reload }}>{children}</Ctx.Provider>;
}

export const useData = () => useContext(Ctx);

export const categoryName = (categories, id) => (categories.find((c) => c.id === id) || { name: 'Uncategorised' }).name;
