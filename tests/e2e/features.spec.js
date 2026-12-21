import { test, expect, addExpense, tab } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('add, edit and delete an expense from Home in three taps', async ({ page }) => {
  // Tap 1: the + button. Then type. Tap 2: Save. Category defaults to the last used one.
  await page.getByRole('button', { name: 'Add expense' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await expect(sheet.getByLabel('Amount')).toBeFocused();
  await page.keyboard.type('1250');
  await expect(sheet.getByLabel('Amount')).toHaveValue('1,250');
  await sheet.getByRole('radio', { name: 'Fuel', exact: true }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 1,250');

  // Next time Fuel is already picked.
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('radio', { name: 'Fuel', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.type('750');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 2,000');

  // Edit from the Today list, then delete.
  await page.getByRole('button', { name: /Fuel\s*Rs 750/ }).click();
  const edit = page.getByRole('dialog', { name: 'Edit expense' });
  await edit.getByLabel('Amount').fill('800');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 2,050');
  await page.getByRole('button', { name: /Fuel\s*Rs 800/ }).click();
  await page.getByRole('dialog', { name: 'Edit expense' }).getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 1,250');

  // Expenses tab shows it under Today with the month total.
  await tab(page, 'Expenses').click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(page.locator('.hero .big')).toHaveText('Rs 1,250');
});

test('rejects an empty or decimal amount', async ({ page }) => {
  await page.getByRole('button', { name: 'Add expense' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toContainText('Enter an amount');
});

test('loan of 10,000 repaid 4,000 + 1,000 shows 5,000 owed, then 5,000 more settles it', async ({ page }) => {
  await tab(page, 'Lent').click();
  await page.getByRole('button', { name: 'Lend' }).click();
  const sheet = page.getByRole('dialog', { name: 'Lend money' });
  await sheet.getByLabel('Person').fill('Ali');
  await sheet.getByLabel('Amount').fill('10000');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('heading', { name: 'Ali', level: 1 })).toBeVisible();
  await expect(page.getByTestId('person-owed')).toHaveText('Rs 10,000');

  for (const amount of ['4000', '1000']) {
    await page.getByRole('button', { name: 'Record repayment' }).click();
    const rep = page.getByRole('dialog', { name: 'Ali paid back' });
    await rep.getByLabel('Amount returned').fill(amount);
    await rep.getByRole('button', { name: 'Save' }).click();
    await expect(rep).toBeHidden();
  }
  await expect(page.getByTestId('loan-owed')).toHaveText('Rs 5,000');
  await expect(page.getByTestId('person-owed')).toHaveText('Rs 5,000');
  await expect(page.getByTestId('loan').getByText('Open', { exact: true })).toBeVisible();

  // Over-repaying is refused.
  await page.getByRole('button', { name: 'Record repayment' }).click();
  let rep = page.getByRole('dialog', { name: 'Ali paid back' });
  await rep.getByLabel('Amount returned').fill('6000');
  await rep.getByRole('button', { name: 'Save' }).click();
  await expect(rep.getByRole('alert')).toContainText('more than is owed');
  await rep.getByLabel('Amount returned').fill('5000');
  await rep.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByTestId('loan-owed')).toHaveText('Rs 0');
  await expect(page.getByTestId('loan').getByText('Settled', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record repayment' })).toHaveCount(0);
});

test('per-person and total owed across several loans', async ({ page }) => {
  await tab(page, 'Lent').click();
  const lend = async (person, amount) => {
    await page.getByRole('button', { name: /^(Lend|Lend again)$/ }).click();
    const s = page.getByRole('dialog', { name: 'Lend money' });
    if (person) await s.getByLabel('Person').fill(person);
    await s.getByLabel('Amount').fill(amount);
    await s.getByRole('button', { name: 'Save' }).click();
    await expect(s).toBeHidden();
  };
  await lend('Ali', '10000');
  await lend(null, '3000'); // "Lend again" on Ali's page keeps the name
  await expect(page.getByTestId('person-owed')).toHaveText('Rs 13,000');
  await page.getByRole('link', { name: 'Back' }).click();
  await lend('bilal', '7000');
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByTestId('owed-total')).toHaveText('Rs 20,000');
  await expect(page.getByRole('link', { name: /Ali.*2 loans.*Rs 13,000/s })).toBeVisible();
  await expect(page.getByRole('link', { name: /bilal.*1 loan.*Rs 7,000/s })).toBeVisible();
});

test('income minus expenses, and budget warnings at 80% and over', async ({ page }) => {
  await tab(page, 'More').click();
  await page.getByRole('link', { name: /Budgets/ }).click();
  await page.getByTestId('budget-Food').click();
  const cat = page.getByRole('dialog', { name: 'Edit category' });
  await cat.getByLabel('Monthly budget').fill('10000');
  await cat.getByRole('button', { name: 'Save' }).click();

  await tab(page, 'Home').click();
  await addExpense(page, { amount: 7999, category: 'Food' });
  await expect(page.locator('.alerts')).toHaveCount(0);
  await addExpense(page, { amount: 1, category: 'Food' });
  await expect(page.locator('.alerts')).toContainText('Food: Rs 2,000 left of Rs 10,000');
  await addExpense(page, { amount: 2001, category: 'Food' });
  await expect(page.locator('.alerts')).toContainText('Food: Rs 1 over budget');

  await tab(page, 'More').click();
  await page.getByRole('link', { name: /Budgets/ }).click();
  await expect(page.getByTestId('budget-Food').getByText('Over', { exact: true })).toBeVisible();

  // Income: this month has 10,001 spent.
  await tab(page, 'More').click();
  await page.getByRole('link', { name: /Income/ }).click();
  const month = new Date().toISOString().slice(0, 7);
  await expect(page.getByTestId('month-' + month).getByTestId('remaining')).toHaveText('−Rs 10,001');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const inc = page.getByRole('dialog', { name: 'Add income' });
  await inc.getByLabel('Amount').fill('150000');
  await inc.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('month-' + month).getByTestId('remaining')).toHaveText('Rs 139,999');
});

test('savings sources: totals per type and value history', async ({ page }) => {
  await tab(page, 'Savings').click();
  const add = async (name, type, platform, value) => {
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const s = page.getByRole('dialog', { name: 'Add savings source' });
    await s.getByLabel('Name').fill(name);
    await s.getByRole('radio', { name: type }).click();
    await s.getByRole('textbox', { name: /Bank|Exchange|Where/ }).fill(platform);
    await s.getByLabel('Current value').fill(value);
    await s.getByRole('button', { name: 'Save' }).click();
    await expect(s).toBeHidden();
  };
  await add('Salary account', 'Bank', 'Meezan Bank', '250000');
  await add('BTC', 'Crypto', 'Binance', '120000');
  await expect(page.getByTestId('savings-total')).toHaveText('Rs 370,000');

  await page.getByRole('link', { name: /BTC/ }).click();
  await page.getByRole('button', { name: 'Update value' }).click();
  const upd = page.getByRole('dialog', { name: 'Update BTC' });
  await upd.getByLabel('New value').fill('135000');
  await upd.getByRole('button', { name: 'Update value' }).click();
  await expect(page.locator('.hero .big')).toHaveText('Rs 135,000');
  await expect(page.locator('.row.static')).toHaveCount(2);
  await expect(page.getByText('+Rs 15,000')).toBeVisible();
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByTestId('savings-total')).toHaveText('Rs 385,000');
});

test('Whole day: split one day across categories, rest goes to Unsorted', async ({ page }) => {
  await page.getByRole('button', { name: 'Add expense' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await sheet.getByRole('radio', { name: 'Whole day' }).click();
  await expect(sheet.getByLabel('Total spent this day')).toBeFocused();
  await page.keyboard.type('2000');
  await sheet.getByLabel('Food amount').fill('500');
  await sheet.getByLabel('Food note').fill('lunch');
  await sheet.getByLabel('Transport amount').fill('1000');
  await expect(sheet.getByTestId('day-sum')).toContainText('Left Rs 500');

  // Over the total is refused.
  await sheet.getByLabel('Fuel amount').fill('900');
  await expect(sheet.getByTestId('day-sum')).toContainText('Over the total by Rs 400');
  await sheet.getByRole('button', { name: /^Save/ }).click();
  await expect(sheet.getByRole('alert')).toContainText('more than the total');
  await sheet.getByLabel('Fuel amount').fill('');

  await sheet.getByRole('button', { name: 'Save Rs 2,000' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 2,000');
  await tab(page, 'Expenses').click();
  await expect(page.getByRole('button', { name: /Food\s*lunch\s*Rs 500/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Transport\s*Rs 1,000/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Unsorted\s*Rest of the day, not divided\s*Rs 500/ })).toBeVisible();

  // The sheet remembers the Whole day tab next time.
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Whole day' })).toHaveAttribute('aria-checked', 'true');
});

test('Total assets = savings in hand + owed to you; income can go straight into savings', async ({ page }) => {
  await tab(page, 'Savings').click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const s = page.getByRole('dialog', { name: 'Add savings source' });
  await s.getByLabel('Name').fill('Meezan');
  await s.getByLabel('Current value').fill('20000');
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(s).toBeHidden();

  await tab(page, 'Lent').click();
  await page.getByRole('button', { name: 'Lend' }).click();
  const lend = page.getByRole('dialog', { name: 'Lend money' });
  await lend.getByLabel('Person').fill('Ali');
  await lend.getByLabel('Amount').fill('25000');
  // Can't take more than the account holds.
  await expect(lend.getByRole('radio', { name: 'Meezan' })).toHaveAttribute('aria-checked', 'true');
  await lend.getByRole('button', { name: 'Save' }).click();
  await expect(lend.getByRole('alert')).toContainText('Meezan only has Rs 20,000');
  await lend.getByLabel('Amount').fill('5000');
  await lend.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('person-owed')).toHaveText('Rs 5,000');

  // Lending moves money out of Savings into "owed to you": Total assets stays the same.
  await tab(page, 'Savings').click();
  await expect(page.getByTestId('savings-total')).toHaveText('Rs 15,000');
  await tab(page, 'Home').click();
  await expect(page.getByTestId('assets-tile')).toContainText('Rs 20,000');
  await page.getByTestId('assets-tile').click();
  await expect(page.getByTestId('assets-total')).toHaveText('Rs 20,000');
  await expect(page.getByRole('link', { name: /Bank account\s*Rs 15,000/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Ali\s*Rs 5,000/ })).toBeVisible();

  // Ali pays back 2,000 into Meezan: Savings up, owed down, total unchanged.
  await page.getByRole('link', { name: /Ali\s*Rs 5,000/ }).click();
  await page.getByRole('button', { name: 'Record repayment' }).click();
  const rep = page.getByRole('dialog', { name: 'Ali paid back' });
  await rep.getByLabel('Amount returned').fill('2000');
  await expect(rep.getByRole('radio', { name: 'Meezan' })).toHaveAttribute('aria-checked', 'true');
  await rep.getByRole('button', { name: 'Save' }).click();
  await expect(rep).toBeHidden();
  await expect(page.getByTestId('person-owed')).toHaveText('Rs 3,000');
  await tab(page, 'Savings').click();
  await expect(page.getByTestId('savings-total')).toHaveText('Rs 17,000');
  await tab(page, 'Home').click();
  await expect(page.getByTestId('assets-tile')).toContainText('Rs 20,000');

  // Income added into Meezan raises Savings and Total assets.
  await tab(page, 'More').click();
  await page.getByRole('link', { name: /Income/ }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const inc = page.getByRole('dialog', { name: 'Add income' });
  await inc.getByLabel('Amount').fill('50000');
  await expect(inc.getByRole('radio', { name: 'Meezan' })).toHaveAttribute('aria-checked', 'true');
  await inc.getByRole('button', { name: 'Save' }).click();
  await expect(inc).toBeHidden();
  await tab(page, 'Savings').click();
  await expect(page.getByTestId('savings-total')).toHaveText('Rs 67,000');
  await page.getByRole('link', { name: /Meezan/ }).click();
  await expect(page.getByText('+50000 income (Salary)')).toBeVisible();
  await expect(page.getByText('Ali paid back')).toBeVisible();
  await expect(page.getByText('Lent to Ali')).toBeVisible();
  await tab(page, 'Home').click();
  await expect(page.getByTestId('assets-tile')).toContainText('Rs 70,000');

  // "Don't change" leaves Savings alone, and is remembered.
  await tab(page, 'More').click();
  await page.getByRole('link', { name: /Income/ }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await inc.getByLabel('Amount').fill('1000');
  await inc.getByRole('radio', { name: "Don't change" }).click();
  await inc.getByRole('button', { name: 'Save' }).click();
  await expect(inc).toBeHidden();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(inc.getByRole('radio', { name: "Don't change" })).toHaveAttribute('aria-checked', 'true');
});

test('spending comes out of savings, and an overdraw is refused', async ({ page }) => {
  await tab(page, 'Savings').click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const s = page.getByRole('dialog', { name: 'Add savings source' });
  await s.getByLabel('Name').fill('Wallet');
  await s.getByLabel('Current value').fill('3000');
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(s).toBeHidden();

  // One expense of 1,000 from Wallet.
  await tab(page, 'Home').click();
  await page.getByRole('button', { name: 'Add expense' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await sheet.getByRole('radio', { name: 'One expense' }).click();
  await sheet.getByLabel('Amount').fill('1000');
  await expect(sheet.getByRole('radio', { name: 'Wallet' })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('assets-tile')).toContainText('Rs 2,000');

  // A whole day of 5,000 is more than Wallet holds: refused, nothing saved.
  await page.getByRole('button', { name: 'Add expense' }).click();
  await sheet.getByRole('radio', { name: 'Whole day' }).click();
  await sheet.getByLabel('Food amount').fill('5000');
  await sheet.getByRole('button', { name: /^Save/ }).click();
  await expect(sheet.getByRole('alert')).toContainText('Wallet only has Rs 2,000');
  await sheet.getByLabel('Food amount').fill('1500');
  await sheet.getByRole('button', { name: 'Save Rs 1,500' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 2,500');

  await tab(page, 'Savings').click();
  await expect(page.getByTestId('savings-total')).toHaveText('Rs 500');
  await page.getByRole('link', { name: /Wallet/ }).click();
  await expect(page.getByText(/Spent: Food/)).toBeVisible();
  await expect(page.getByText(/Spent: today/)).toBeVisible();
});

test('property: address and worth, counted in Total assets but never paid from', async ({ page }) => {
  await tab(page, 'Savings').click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const s = page.getByRole('dialog', { name: 'Add savings source' });
  await s.getByLabel('Name').fill('Wallet');
  await s.getByLabel('Current value').fill('10000');
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(s).toBeHidden();

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await s.getByLabel('Name').fill('My house');
  await s.getByRole('radio', { name: 'Property' }).click();
  await s.getByLabel('Address').fill('House 12, Street 4, DHA Phase 6, Lahore');
  await s.getByLabel('Worth today').fill('9000000');
  await s.getByRole('button', { name: 'Save' }).click();
  await expect(s).toBeHidden();
  await expect(page.getByTestId('savings-total')).toHaveText('Rs 9,010,000');

  // Update its worth; the history keeps the old one.
  await page.getByRole('link', { name: /My house/ }).click();
  await expect(page.getByTestId('source-address')).toHaveText(/House 12, Street 4, DHA Phase 6, Lahore/);
  await page.getByRole('button', { name: 'Update worth' }).click();
  const u = page.getByRole('dialog', { name: 'Update My house' });
  await u.getByLabel('Worth today').fill('9500000');
  await u.getByLabel('Note').fill('dealer estimate');
  await u.getByRole('button', { name: 'Update worth' }).click();
  await expect(u).toBeHidden();
  await expect(page.getByTestId('source-value')).toHaveText('Rs 9,500,000');
  await expect(page.getByText(/dealer estimate/)).toBeVisible();

  // Home: Savings (in hand) leaves the house out; Total assets includes it.
  await tab(page, 'Home').click();
  await expect(page.getByRole('link', { name: /Savings \(in hand\)\s*Rs 10,000/ })).toBeVisible();
  await expect(page.getByTestId('assets-tile')).toContainText('Rs 9,510,000');
  await page.getByTestId('assets-tile').click();
  await expect(page.getByTestId('assets-total')).toHaveText('Rs 9,510,000');
  await expect(page.getByRole('link', { name: /My house\s*House 12.*Rs 9,500,000/ })).toBeVisible();

  // You can't pay for lunch out of a house.
  await page.goto('./');
  await page.getByRole('button', { name: 'Add expense' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await expect(sheet.getByRole('radio', { name: 'Wallet' })).toBeVisible();
  await expect(sheet.getByRole('radio', { name: 'My house' })).toHaveCount(0);
});
