import { test, expect, addExpense, tab } from './fixtures.js';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

// The whole round trip: log quickly as Unsorted, export for AI, import its reply, check, apply, undo.
test('unsorted expenses: export for AI, import the reply, apply and undo', async ({ page }) => {
  await page.goto('./');
  await addExpense(page, { amount: 1800, category: 'Unsorted', note: 'petrol 1500 + chai 300' });
  await addExpense(page, { amount: 650, category: 'Unsorted', note: 'careem' });
  await addExpense(page, { amount: 2000, category: 'Food', note: 'dinner' });

  const banner = page.getByTestId('unsorted-banner');
  await expect(banner).toContainText('2 unsorted expenses (Rs 2,450)');
  await banner.click();
  await expect(page.getByRole('heading', { name: 'Sort with AI' })).toBeVisible();

  // 1. Export: the clipboard gets the rules, the reply format and only the unsorted expenses.
  await page.getByRole('button', { name: 'Copy for AI' }).click();
  await expect(page.getByText('Copied 2 expenses with instructions')).toBeVisible();
  const exported = await page.evaluate(() => navigator.clipboard.readText());
  expect(exported).toContain('## Rules');
  expect(exported).toContain('"format": "danny-expense-ai-changes"');
  expect(exported).toContain('petrol 1500 + chai 300');
  expect(exported).not.toContain('"note": "dinner"');
  const ids = [...exported.matchAll(/"id": "([^"]+)",\s*"date"/g)].map((m) => m[1]);
  expect(ids).toHaveLength(2);
  const [petrolId, careemId] = ids; // sorted by date then time-prefixed id: the order they were added

  // 2. The "AI" reply, wrapped in chatter like a real chat answer, with one bad item.
  const reply = `Sure! Here are the changes:\n\`\`\`json\n${JSON.stringify({
    format: 'danny-expense-ai-changes', version: 1,
    newCategories: [{ name: 'Rides', note: 'Careem, Uber, rickshaw' }],
    updates: [{ id: careemId, category: 'Rides', note: 'Careem to office' }, { id: 'made-up', category: 'Food' }],
    splits: [{ id: petrolId, parts: [{ amount: 1500, category: 'Fuel', note: 'Petrol' }, { amount: 300, category: 'Food', note: 'Chai' }] }],
    additions: [{ date: await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }), amount: 300, category: 'Rides', note: 'Rickshaw' }],
    summary: 'Rides and fuel are a third of your spending.',
    insights: ['Book Careem less, take the bus twice a week.'],
  })}\n\`\`\`\nLet me know!`;

  // 3. Import: Check shows a preview; nothing changes until Apply.
  await page.getByLabel('AI reply').fill(reply);
  await page.getByRole('button', { name: 'Check' }).click();
  const preview = page.getByTestId('ai-preview');
  await expect(preview.getByRole('heading', { name: '3 changes to apply' })).toBeVisible();
  await expect(preview).toContainText('Rides and fuel are a third');
  await expect(preview).toContainText('Careem to office');
  await expect(preview).toContainText('Rickshaw');
  await expect(preview).toContainText('Update for unknown expense id "made-up"');
  await page.getByRole('button', { name: 'Apply 3' }).click();
  await expect(page.getByText('Applied 3 changes')).toBeVisible();

  // Sorted: no unsorted left, the split parts and the new expense are there, total = 1800 + 650 + 2000 + 300.
  await tab(page, 'Home').click();
  await expect(page.getByTestId('unsorted-banner')).toHaveCount(0);
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 4,750');
  await tab(page, 'Expenses').click();
  await expect(page.locator('.row-title', { hasText: 'Unsorted' })).toHaveCount(0);
  await expect(page.locator('.row-sub', { hasText: 'Petrol' })).toBeVisible();
  await expect(page.locator('.row-sub', { hasText: 'Chai' })).toBeVisible();
  await expect(page.locator('.row-title', { hasText: 'Rides' })).toHaveCount(2);

  // The AI's review is kept on Insights.
  await tab(page, 'More').click();
  await page.getByRole('link', { name: /Insights/ }).click();
  await expect(page.getByTestId('ai-review')).toContainText('take the bus twice a week');

  // Undo puts everything back exactly.
  await tab(page, 'More').click();
  await page.getByRole('link', { name: /Sort with AI/ }).click();
  await page.getByRole('button', { name: 'Undo last AI import' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('AI import undone')).toBeVisible();
  await tab(page, 'Home').click();
  await expect(page.getByTestId('unsorted-banner')).toContainText('2 unsorted expenses (Rs 2,450)');
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 4,450');
});

test('a reply that is not in the format is refused with a clear message', async ({ page }) => {
  await page.goto('./#/ai');
  await page.getByLabel('AI reply').fill('I could not do it, sorry.');
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByRole('alert')).toContainText('No JSON found');
  await page.getByLabel('AI reply').fill('{"format":"something-else"}');
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByRole('alert')).toContainText('not a Danny Expense AI reply');
  await expect(page.getByTestId('ai-preview')).toHaveCount(0);
});

test('notes on repayments, savings updates and categories', async ({ page }) => {
  await page.goto('./#/lent');
  await page.getByRole('button', { name: 'Lend' }).click();
  let sheet = page.getByRole('dialog');
  await sheet.getByLabel('Person').fill('Ali');
  await page.locator('#loan-amount').fill('5000');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Ali' })).toBeVisible(); // Lend opens the person
  await page.getByRole('button', { name: 'Record repayment' }).click();
  sheet = page.getByRole('dialog');
  await page.locator('#rep-amount').fill('2000');
  await sheet.getByLabel('Note').fill('JazzCash');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Paid back today · JazzCash')).toBeVisible();

  await page.goto('./#/savings');
  await page.getByRole('button', { name: 'Add' }).click();
  sheet = page.getByRole('dialog');
  await sheet.getByLabel('Name').fill('Meezan');
  await page.locator('#src-value').fill('100000');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  if (!(await page.getByRole('heading', { name: 'Meezan' }).isVisible())) await page.getByRole('link', { name: /Meezan/ }).click();
  await page.getByRole('button', { name: 'Update value' }).click();
  sheet = page.getByRole('dialog');
  await page.locator('#upd-value').fill('120000');
  await sheet.getByLabel('Note').fill('salary saved');
  await sheet.getByRole('button', { name: 'Update value' }).click();
  await expect(page.getByText('today · salary saved')).toBeVisible();

  await page.goto('./#/categories');
  await page.getByRole('button', { name: /^Transport/ }).click();
  sheet = page.getByRole('dialog');
  await sheet.getByLabel('Note').fill('Careem, rickshaw, bus');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Careem, rickshaw, bus')).toBeVisible();
  // Unsorted cannot be renamed or deleted.
  await page.getByRole('button', { name: /^Unsorted/ }).click();
  await expect(page.getByRole('dialog').getByLabel('Name')).toBeDisabled();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Delete' })).toHaveCount(0);
});
