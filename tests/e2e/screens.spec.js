// Screenshots of every screen at 390×844 with realistic data, plus layout checks:
// nothing wider than the screen, and every button big enough to tap.
import fs from 'node:fs';
import { test, expect } from './fixtures.js';
import { buildBackup } from '../../src/backup.js';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const monthAgo = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return iso(d).slice(0, 7); };

function sampleData() {
  const cats = ['Food', 'Groceries', 'Transport', 'Fuel', 'Bills', 'Shopping', 'Health', 'Family', 'Fun', 'Other']
    .map((name, order) => ({ id: 'c' + order, name, order, note: name === 'Transport' ? 'Careem, rickshaw, bus' : '', budget: { Food: 25000, Fuel: 12000, Shopping: 15000 }[name] || null }))
    .concat([{ id: 'unsorted', name: 'Unsorted', order: -1, budget: null, note: '' }]);
  const expenses = [];
  const pattern = [['c0', 850, 'Lunch'], ['c3', 4000, ''], ['c1', 6200, 'Weekly groceries'], ['c2', 600, 'Careem'], ['c0', 1400, 'Dinner'], ['c5', 7800, 'Shoes'], ['c4', 9500, 'Electricity'], ['c8', 2500, 'Cinema']];
  const today = new Date().getDate();
  for (let i = 0; i < 80; i++) {
    const [categoryId, amount, note] = pattern[i % pattern.length];
    const date = daysAgo(Math.floor(i * 0.9));
    if (i < 3 && date !== iso(new Date())) continue;
    expenses.push({ id: 'e' + String(i).padStart(3, '0'), categoryId, amount: amount + (i % 5) * 50, note, date });
  }
  expenses.push({ id: 'e900', categoryId: 'c0', amount: 650, note: 'Chai and samosa', date: daysAgo(0) });
  expenses.push({ id: 'e901', categoryId: 'c2', amount: 450, note: '', date: daysAgo(0) });
  expenses.push({ id: 'e902', categoryId: 'unsorted', amount: 1800, note: 'petrol 1500 + chai 300', date: daysAgo(0) });
  expenses.push({ id: 'e903', categoryId: 'unsorted', amount: 3200, note: 'daraz order', date: daysAgo(1) });
  return {
    categories: cats,
    expenses: expenses.filter((e) => e.date >= monthAgo(5) + '-01'),
    income: [0, 1, 2].map((m) => ({ id: 'i' + m, amount: 185000, month: monthAgo(m), source: 'Salary', note: '' }))
      .concat([{ id: 'i9', amount: 25000, month: monthAgo(1), source: 'Freelance', note: 'Logo project' }]),
    loans: [
      { id: 'l1', person: 'Ali', amount: 10000, date: daysAgo(40), note: 'Bike repair' },
      { id: 'l2', person: 'Ali', amount: 5000, date: daysAgo(6), note: '' },
      { id: 'l3', person: 'Bilal Ahmed', amount: 25000, date: daysAgo(70), note: 'Rent help' },
      { id: 'l4', person: 'Sara', amount: 3000, date: daysAgo(90), note: '' },
    ],
    repayments: [
      { id: 'r1', loanId: 'l1', amount: 4000, date: daysAgo(30), note: 'JazzCash' },
      { id: 'r2', loanId: 'l1', amount: 1000, date: daysAgo(12), note: '' },
      { id: 'r3', loanId: 'l3', amount: 10000, date: daysAgo(20), note: 'Bank transfer' },
      { id: 'r4', loanId: 'l4', amount: 3000, date: daysAgo(60), note: '' },
    ],
    sources: [
      { id: 's1', name: 'Salary account', type: 'bank', platform: 'Meezan Bank', value: 342000, note: '', updatedOn: daysAgo(2) },
      { id: 's2', name: 'Savings account', type: 'bank', platform: 'HBL', value: 500000, note: '', updatedOn: daysAgo(45) },
      { id: 's3', name: 'USDT', type: 'crypto', platform: 'Binance', value: 280000, note: '~1000 USDT', updatedOn: daysAgo(1) },
      { id: 's4', name: 'Cash at home', type: 'cash', platform: '', value: 15000, note: '', updatedOn: daysAgo(5) },
      { id: 's5', name: 'Umrah fund', type: 'goal', platform: 'Meezan Bank', value: 120000, note: 'Target 600k', updatedOn: daysAgo(10) },
      { id: 's6', name: 'Plot in Bahria', type: 'property', platform: 'Plot 214, Sector C, Bahria Town, Lahore', value: 4500000, note: '', updatedOn: daysAgo(20) },
    ],
    sourceHistory: [
      { id: 'h1', sourceId: 's3', value: 240000, date: daysAgo(60), note: '' },
      { id: 'h2', sourceId: 's3', value: 265000, date: daysAgo(30), note: '' },
      { id: 'h3', sourceId: 's3', value: 251000, date: daysAgo(15), note: '' },
      { id: 'h4', sourceId: 's3', value: 280000, date: daysAgo(1), note: '' },
      { id: 'h5', sourceId: 's1', value: 342000, date: daysAgo(2), note: '' },
      { id: 'h6', sourceId: 's2', value: 500000, date: daysAgo(45), note: '' },
      { id: 'h7', sourceId: 's4', value: 15000, date: daysAgo(5), note: '' },
      { id: 'h8', sourceId: 's5', value: 120000, date: daysAgo(10), note: '' },
    ],
  };
}

async function seed(page, info) {
  const file = info.outputPath('seed.json');
  fs.writeFileSync(file, JSON.stringify(buildBackup(sampleData())));
  await page.goto('./#/backup');
  await page.getByTestId('import-file').setInputFiles(file);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace' }).click();
  await expect(page.locator('.counts')).toContainText('expenses');
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 5000 });
}

async function checkLayout(page, name) {
  const problems = await page.evaluate(() => {
    const out = [];
    if (document.documentElement.scrollWidth > window.innerWidth) out.push(`page is ${document.documentElement.scrollWidth}px wide`);
    for (const el of document.querySelectorAll('button, .row, .tabbar a, .chip, .btn, .icon-btn')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.right > window.innerWidth + 1 && !el.closest('.scroll')) out.push(`${el.textContent.trim().slice(0, 30)} sticks out on the right`);
      if (r.height < 36) out.push(`${el.className} "${el.textContent.trim().slice(0, 20)}" is only ${Math.round(r.height)}px tall`);
    }
    return out;
  });
  expect(problems, name).toEqual([]);
}

const SCREENS = [
  ['01-home', '#/'],
  ['02-expenses', '#/expenses'],
  ['03-lent', '#/lent'],
  ['04-lent-person', '#/lent/ali'],
  ['05-savings', '#/savings'],
  ['06-savings-source', '#/savings/s3'],
  ['07-more', '#/more'],
  ['08-income', '#/income'],
  ['09-budgets', '#/budgets'],
  ['10-insights', '#/insights'],
  ['11-categories', '#/categories'],
  ['12-backup', '#/backup'],
  ['13-about', '#/about'],
  ['14-sort-with-ai', '#/ai'],
  ['15-total-assets', '#/assets'],
  ['16-property', '#/savings/s6'],
];

for (const scheme of ['light', 'dark']) {
  test(`every screen at 390×844 (${scheme})`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await seed(page, info);
    const dir = `screenshots/${scheme}`;
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, hash] of SCREENS) {
      await page.goto('./' + hash);
      await expect(page.locator('main h1')).toBeVisible();
      await page.waitForTimeout(150);
      await checkLayout(page, name);
      await page.screenshot({ path: `${dir}/${name}.png` });
      if (scheme === 'light') await page.screenshot({ path: `${dir}/${name}-full.png`, fullPage: true });
    }

    // Sheets
    await page.goto('./#/');
    await page.getByRole('button', { name: 'Add expense' }).click();
    await page.keyboard.type('2500');
    await page.waitForTimeout(350);
    await checkLayout(page, 'add expense sheet');
    await page.screenshot({ path: `${dir}/20-sheet-add-expense.png` });
    await page.keyboard.press('Escape');

    await page.goto('./#/lent/ali');
    await page.getByRole('button', { name: 'Record repayment' }).first().click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${dir}/21-sheet-repayment.png` });
    await page.keyboard.press('Escape');

    await page.goto('./#/savings');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.waitForTimeout(350);
    await checkLayout(page, 'add source sheet');
    await page.screenshot({ path: `${dir}/22-sheet-add-source.png` });
    await page.getByRole('radio', { name: 'Property' }).click();
    await page.getByLabel('Address').fill('House 12, Street 4, DHA Phase 6, Lahore');
    await checkLayout(page, 'add property sheet');
    await page.screenshot({ path: `${dir}/24-sheet-add-property.png` });
    await page.keyboard.press('Escape');

    await page.goto('./#/backup');
    await page.getByRole('button', { name: 'Erase all data…' }).click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${dir}/23-dialog-erase.png` });
  });
}
