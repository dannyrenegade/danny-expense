# Goal
Build a complete personal finance PWA that I install on my iPhone from Safari and use every day, fully offline. It tracks five things: where my savings are, who owes me money, my daily expenses, my income, and my monthly budgets. It also shows me where I am spending too much. Build the whole app, not a first slice. Be bold on usefulness and polish, as long as you stay within the constraints below.

# Context
- Owner and only user: me, on an iPhone. I type all data by hand. Currency: PKR.
- The app is static files hosted on GitHub Pages under a subfolder, e.g. `https://<user>.github.io/<repo>/`. The server never receives my data.
- All data lives on the phone in IndexedDB. No backend, no accounts, no analytics, no third-party requests at runtime.
- Working folder: `/home/danish/Projects/danny-expense`. As of 2026-12-18 it is empty except this `PROMPT.md`, and it is not a git repo. Check it again when you start and tell me if anything is different. The intent is "build the app here from scratch".
- Machine: Fedora Linux, Node 22 and git available, no `gh` CLI.

## Sections
1. **Savings sources.** Each source has a name, a type (bank account, crypto exchange or wallet, cash, goal or other), the platform (e.g. "Meezan Bank", "Binance"), its current value in PKR, an optional note and an "updated on" date. I edit the value by hand. The app shows the total across all sources and the total per type. Keep a history of value changes so I can see how a source changed over time. There are no coin quantities and no live prices.
2. **Borrowers** (people who took money from me). Each loan has a person, an amount, a date given and a note. Repayments are separate records with an amount and a date, and a loan can be repaid in several parts. For each loan, show the amount given, the amount returned and the amount still owed, with the status open or settled. For each person, show the total they still owe across all their loans. Show the grand total owed to me.
3. **Expenses.** Each expense has an amount, a category, an optional note and a date. Adding one must be fast: about 3 taps, with today's date and the last-used category as defaults. Categories can be edited. Show totals per day and per month.
4. **Income / salary.** Each entry has an amount, a month, a source and a note. Show per month: income minus expenses = remaining.
5. **Budgets.** I set a monthly limit per category. The app warns me at 80% and when I go over.
6. **Insights.** Spending by category for this month, this month compared with last month per category, the top categories, and the categories that are over budget. Use simple charts that work offline. Do not load chart libraries from a CDN.
7. **Backup.** Export all data to one versioned JSON file through the iOS share sheet (`navigator.share` with a file, which gives "Save to Files"). Fall back to a download link where share is not available. Import restores the file after checking it, and asks me to confirm before it replaces anything. Show "Last backup: N days ago" and a warning after 14 days.

# Scope
- In scope: all seven sections above, installability, offline mode, the app updating itself, and a deploy guide.
- Out of scope: money I borrowed from others, multiple currencies, live crypto prices, sync between devices, login, push notifications, and any server.
- Daily reminder: the app cannot schedule one. In the README, tell me to use a repeating reminder in the iOS Reminders app, or a Shortcuts automation with "Show Notification". Do **not** suggest "Open URL", because it opens Safari, which keeps its data separately from the installed app.
- You pick the stack. Keep it small: a light framework or plain JS, a bundle under ~150 KB gzipped, and static files GitHub Pages can serve.

# Constraints
- Store money as whole integers (rupees; paisa only if you add decimals). Never use floats for money.
- Store dates as `YYYY-MM-DD` and months as `YYYY-MM`. Index on date for range queries.
- All paths in the manifest, the service worker and the HTML must be relative (`./`) so the app works under a GitHub Pages subfolder.
- Service worker: cache-first for the app shell, with a version number. When a new version is deployed, show a "New version — reload" banner. The app must never get stuck on an old version.
- Call `navigator.storage.persist()` on first run.
- The data schema has a version number, with a migration path for later schema changes.
- Mobile-first layout for a 390×844 iPhone screen. Respect safe-area insets. Add `apple-touch-icon` and status bar meta tags. Use the native date and number inputs (`inputmode="numeric"`).

# Definition of done
- [ ] All seven sections work: create, edit, delete and list, with the totals described above.
- [ ] A loan of 10,000 with repayments of 4,000 and 1,000 shows 5,000 owed. A further repayment of 5,000 marks it settled.
- [ ] Per-person and grand "owed to me" totals are correct across several loans.
- [ ] Monthly remaining = income − expenses, correct for a month with no income and for a month with no expenses.
- [ ] Budgets warn at 80% and when over the limit.
- [ ] Export, then wipe the data, then import, gives back identical data. Import rejects a broken or wrong-version file without changing any data.
- [ ] After one online load, the app loads and works with the network off.
- [ ] A new build is picked up: the update banner appears and reloading shows the new version.
- [ ] The production build served from a subfolder path (not `/`) works: manifest, service worker and icons all load.
- [ ] No network requests to any host other than the app's own origin.
- [ ] `README.md` covers GitHub Pages deploy steps, iPhone install steps, the reminder setup, and backup advice.

# How to verify
- Write the unit tests first, for the money logic: loan balances, per-person totals, monthly remaining, budget thresholds, and export/import round trip and validation. Use Vitest or similar.
- Write end-to-end tests with Playwright on an iPhone-sized viewport, against the production build served from a subfolder (e.g. `npx serve` with the build at `/<repo>/`). Cover: adding an expense, recording a partial repayment, going offline with `context.setOffline(true)` then reloading and using the app, and the update banner after changing the build version.
- Add a test that fails on any request to another origin.
- Take screenshots of every screen at 390×844 and look at them yourself. Fix anything cramped, cut off or hard to tap.
- Keep working until every test passes and every item in "Definition of done" is checked. Then give me the commands to run the tests myself.

# If you get stuck
- If you can't check something (for example, real iOS Safari behaviour you can't run on Linux), say which item it is and what you need, and add it to a "Test on the phone" checklist in the README. Do not guess.
- If a requirement here conflicts with another one, follow the intent in "Goal" and tell me which rule you bent and why.

# Output
1. The working app in the folder: source, tests, build config and `README.md`.
2. A short report:
   - what you built
   - the stack you chose and why
   - test results (commands and pass counts)
   - the screenshot paths
   - the "Test on the phone" checklist
   - anything you left out
