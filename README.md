# Danny Expense

A personal finance app for my iPhone that runs fully offline. It tracks savings sources, money I lent, daily expenses, income and monthly budgets, and shows where I spend too much.

- **All data stays on the phone** (IndexedDB). No server, no account, no analytics. The app makes no requests to any other site.
- **Works offline** after the first visit (service worker).
- **Hosted as static files** on GitHub Pages. The host only serves the code, never your data.

## Sections

| Section | What it does |
|---|---|
| **Home** | This month's spending against income, budget alerts, **Total assets** (savings in hand + money owed to you; tap it for the breakdown), amount owed to you, total savings, today's expenses, and a big **+** button to log an expense quickly. |
| **Expenses** | Expenses by month and day, with totals, daily average and a category filter. Tap an entry to edit or delete it. In Add, the **Whole day** tab splits one day across categories (Food 500, Transport 1,000…); if you enter a total, whatever is not divided is saved as Unsorted. **Paid from savings** takes the amount out of the account you pick, so Savings and Total assets go down; it refuses to take more than the account holds. Pick "Don't change" to leave Savings alone. Editing or deleting an expense does not move money back. |
| **Lent** | Who owes you and how much. Each loan shows given / returned / still owed and Open or Settled. Partial repayments are supported. When you lend, pick the savings account the money came from; when someone pays you back, pick the account it went into. Savings and Total assets then stay correct. |
| **Savings** | Bank accounts, crypto, cash, goals and **property**, each with a value in PKR. A property has an address and a worth you update whenever you like (with history); it counts in Savings and Total assets, but not in "Savings (in hand)", and income, spending and loans never go in or out of it. Shows the total and a total per type. Updating a value keeps a history with a small chart. Money you lend is not counted here, only in Total assets. When you add income (More → Income), pick a savings account and the amount is added to it. |
| **More → Sort with AI** | Export expenses with instructions for any AI chat, then import its reply: it sorts **Unsorted** entries, splits mixed ones, adds spending you pasted as plain text, and says where you overspend. You see every change before it is applied, and you can undo it. |
| **More → Income** | Income per month. Income − expenses = what is left. |
| **More → Budgets** | A monthly limit per category. Warns at 80% and when you go over. |
| **More → Insights** | Spending by category, this month against last month, the last 6 months, day by day, and a "Watch out" list. |
| **More → Categories** | Rename, add, reorder and delete (only when unused). Each category has a note, e.g. "Careem, rickshaw, bus", which tells the AI what belongs there. |
| **More → Backup** | Export to a JSON file through the share sheet, import with a preview, erase everything. |

Amounts are whole rupees. Everything has a note: expenses, loans, repayments, savings sources, value updates, income and categories.

## Sort with AI (unmanaged → managed expenses)

When you're in a hurry, log the amount, pick **Unsorted**, and write what it was in the note, like `petrol 1500 + chai 300`. Home shows how many are waiting.

1. **More → Sort with AI → Copy for AI** (or **Share file**). Pick *Unsorted only*, *This month* or *Last 3 months*. The text contains:
   - the task and the rules, e.g. never change an amount or date, and split parts must add up exactly
   - your categories, with their notes and budgets
   - the expenses, with their ids
   - the last 3 months' totals
   - the exact JSON reply format
2. Paste it into any AI chat (ChatGPT, Claude, Gemini) and send. You can also paste plain-text spending under it, like "Mon rickshaw 300, Tue groceries 4200", and the AI adds those as new expenses.
3. Copy the AI's whole reply, then **Paste** (or **From file**) → **Check**. The app shows every change: re-categorised, split, new expenses and new categories, plus the AI's summary, tips and questions. Anything that breaks the rules is listed under *Skipped* and not applied: an unknown id, parts that don't add up, a future date, a decimal amount.
4. **Apply** saves it all in one step. **Undo last AI import** puts everything back exactly. The AI's summary and tips stay on top of **Insights**.

The app itself never sends anything anywhere. You copy and paste.

## Deploy to GitHub Pages

The built app lives in `docs/`, and GitHub Pages serves that folder directly. No GitHub Action is needed.

1. Build:
   ```bash
   npm install
   npm run build
   ```
2. Commit everything, **including `docs/`**, and push to `main` on `github.com/dannyrenegade/danny-expense`:
   ```bash
   git init -b main
   git add .
   git commit -m "Danny Expense app"
   git remote add origin https://github.com/dannyrenegade/danny-expense.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment**. Set Source to **Deploy from a branch**, Branch to **main**, folder **/docs**, then **Save**.
4. After about a minute the app is at **https://dannyrenegade.github.io/danny-expense/**.

On a free GitHub account the repository must be public for Pages to work. That is fine: the repo contains only code, and your numbers never leave the phone.

All paths are relative (`./`), so the app also works if you rename the repo.

### Publishing a new version

Run `npm run build`, then commit and push `docs/`. The next time you open the app online, it downloads the new version in the background and shows **"New version available — Reload"**. Tap Reload. If you ignore the banner, the new version starts the next time the app is fully closed and reopened. Your data is not touched by updates.

## Install on the iPhone

1. Open **https://dannyrenegade.github.io/danny-expense/** in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open the app **from the new icon** once while online, so it can save itself for offline use.
4. Test it: turn on Airplane Mode and open the app from the icon. It should work.

**Always use the Home Screen icon.** Safari keeps its own copy of website data, separate from the installed app. Anything you enter in a Safari tab will not appear in the app.

## Daily reminder

The app cannot schedule notifications by itself. Pick one:

- **Reminders app:** new reminder "Log expenses", set a time (e.g. 10 PM), **Repeat: Daily**.
- **Shortcuts:** Automation → **+** → **Time of Day** → 10 PM, Daily → **Run Immediately** → action **Show Notification** ("Log today's expenses").

When it fires, open the app from its Home Screen icon. Do **not** use a Shortcuts "Open URL" action: it opens Safari, which keeps its data apart from the installed app.

## Backups (important)

Your data exists only on this phone. **Deleting the app's icon deletes the data.** So does losing or resetting the phone.

- **More → Backup → Export backup** opens the share sheet. Choose **Save to Files** and put it in **iCloud Drive**, so a copy lives off the phone.
- Do this at least every two weeks. The app shows "Last backup: N days ago" and warns you on Home after 14 days.
- **Import backup** shows what is in the file before it replaces anything. Files from other apps, broken files and files from a newer app version are rejected, and your data stays unchanged.
- The backup is plain JSON (`danny-expense-backup-YYYY-MM-DD.json`), readable by any tool.

## Development

Needs Node 22.

```bash
npm install
npm run dev          # dev server (no service worker)
npm test             # unit tests (Vitest): money logic, backup format, AI import checks, v1→v2 upgrade
npm run test:e2e     # end-to-end tests (Playwright, Chromium at 390×844), builds the app itself
npm run build        # production build into docs/
npm run size         # gzipped size check (budget 150 KB)
npm run preview      # serve docs/ at http://localhost:4173/danny-expense/
npm run icons        # regenerate the PNG icons (needs ImageMagick)
```

The e2e tests also take screenshots of every screen (light and dark) into `screenshots/`.

### Code map

```
src/logic.js        money and date logic (pure, unit tested)
src/backup.js       backup format, validation, migrations
src/ai.js           AI export text (rules + format) and checking the AI's reply (pure, unit tested)
src/db.js           IndexedDB stores and indexes
src/data.jsx        loads data into memory, reloads after changes
src/pwa.js          service worker registration, update banner, persistent storage
src/sw-template.js  service worker; the build fills in the version and file list
src/screens/*.jsx   one file per section
src/ui.jsx          shared components (sheets, dialogs, inputs, bars)
vite.config.js      build; writes docs/sw.js with the precache list
scripts/serve.mjs   local server that mimics GitHub Pages under /danny-expense/
```

### Changing the data shape later

1. Raise `SCHEMA_VERSION` in `src/backup.js`, and add `MIGRATIONS[oldVersion]` to upgrade old backup files.
2. Raise `DB_VERSION` in `src/db.js`, and add an `if (oldVersion < N)` step in `upgrade` that changes the stored records the same way.
3. Add a unit test that imports an old-version backup.

## Test on the phone

These can't be checked from Linux, because Playwright runs Chromium, not iOS Safari. Check them once after the first install:

- [ ] Add to Home Screen shows the green wallet icon and the name "Expense".
- [ ] The app opens full screen, and the top status bar doesn't cover the title.
- [ ] The tab bar sits above the home indicator, not under it.
- [ ] Tapping **+** opens the sheet **and the number keypad comes up straight away**.
- [ ] In Airplane Mode the app opens from the icon and you can add an expense.
- [ ] **Export backup** opens the share sheet, and "Save to Files" saves the `.json` file.
- [ ] **Import backup** lets you pick that file from Files. It shouldn't be greyed out.
- [ ] More → About & help shows "Installed: Yes" and "Storage: Protected (persistent)". If it says "Not marked persistent", iOS decides that by itself. Keep exporting backups either way.
- [ ] After you push a new build, opening the app shows "New version available" within a few seconds. Reload shows the new version number in About.
- [ ] Dark mode follows the phone setting.
- [ ] Sort with AI → **Copy for AI**, paste into your AI app, copy its reply back, **Paste** → **Check** → **Apply**. iOS asks to allow pasting the first time. If **Paste** is blocked, long-press the box and choose Paste.
