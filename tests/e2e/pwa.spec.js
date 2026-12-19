import fs from 'node:fs';
import path from 'node:path';
import { test, expect, addExpense, waitForServiceWorker, tab } from './fixtures.js';
import { ORIGIN } from '../../playwright.config.js';

const BASE = `${ORIGIN}/danny-expense/`;

test('served from a subfolder: manifest, service worker and icons all load', async ({ page, request }) => {
  const seen = [];
  page.on('response', (r) => seen.push([new URL(r.url()).pathname, r.status()]));
  await page.goto('./');
  await waitForServiceWorker(page);

  const manifestHref = await page.locator('link[rel=manifest]').evaluate((l) => l.href);
  expect(manifestHref).toBe(BASE + 'manifest.webmanifest');
  const manifest = await (await request.get(manifestHref)).json();
  expect(new URL(manifest.start_url, manifestHref).href).toBe(BASE);
  expect(new URL(manifest.scope, manifestHref).href).toBe(BASE);
  for (const icon of manifest.icons) {
    const res = await request.get(new URL(icon.src, manifestHref).href);
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()['content-type']).toBe('image/png');
  }
  const touch = await page.locator('link[rel=apple-touch-icon]').evaluate((l) => l.href);
  expect((await request.get(touch)).status()).toBe(200);

  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(BASE);
  // Nothing was requested from the site root.
  for (const [p, status] of seen) {
    expect(p.startsWith('/danny-expense/'), p).toBe(true);
    expect(status, p).toBeLessThan(400);
  }
});

test('after one online load the app works with the network off', async ({ page, context }) => {
  await page.goto('./');
  await waitForServiceWorker(page);
  await addExpense(page, { amount: 500, category: 'Food' });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 500');
  await addExpense(page, { amount: 250, category: 'Transport' });
  await expect(page.getByTestId('month-spent')).toHaveText('Rs 750');
  await tab(page, 'Expenses').click();
  await expect(page.locator('.row-title', { hasText: 'Transport' })).toBeVisible();

  // A deep link also opens offline.
  await page.goto('./#/more');
  await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();
  await context.setOffline(false);
});

test('a new build shows the update banner and reloading runs the new version', async ({ page, request }) => {
  await request.get(`${ORIGIN}/__use?dir=.e2e/v1`);
  try {
    await page.goto('./#/about');
    await waitForServiceWorker(page);
    await expect(page.getByTestId('app-version')).toHaveText('e2e-1');
    await expect(page.getByText('New version available')).toHaveCount(0);

    // "Deploy" v2, then let the app check for updates (it also does this when it comes to the front).
    await request.get(`${ORIGIN}/__use?dir=.e2e/v2`);
    await page.evaluate(() => window.__swRegistration.update());
    await expect(page.getByText('New version available')).toBeVisible({ timeout: 15_000 });

    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reload' }).click()]);
    await expect(page.getByTestId('app-version')).toHaveText('e2e-2');
    await expect(page.getByText('New version available')).toHaveCount(0);

    // A fresh launch after an update without tapping Reload still ends on the new version.
    const cached = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('danny-expense-')));
    expect(cached).toEqual(['danny-expense-e2e-2']);
  } finally {
    await request.get(`${ORIGIN}/__use?dir=.e2e/v1`);
  }
});

test('export, erase, import gives back identical data; a broken file changes nothing', async ({ page }, info) => {
  await page.goto('./');
  await addExpense(page, { amount: 1200, category: 'Food', note: 'lunch' });
  await tab(page, 'Lent').click();
  await page.getByRole('button', { name: 'Lend' }).click();
  const s = page.getByRole('dialog', { name: 'Lend money' });
  await s.getByLabel('Person').fill('Sara');
  await s.getByLabel('Amount').fill('3000');
  await s.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Record repayment' }).click();
  const r = page.getByRole('dialog', { name: 'Sara paid back' });
  await r.getByLabel('Amount returned').fill('1000');
  await r.getByRole('button', { name: 'Save' }).click();

  await page.goto('./#/backup');
  await expect(page.getByTestId('last-backup')).toHaveText('Never');
  const exportOnce = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/^danny-expense-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const file = info.outputPath(dl.suggestedFilename());
    await dl.saveAs(file);
    return file;
  };
  const file = await exportOnce();
  await expect(page.getByTestId('last-backup')).toHaveText('Today');
  const first = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(first.format).toBe('danny-expense-backup');
  expect(first.data.expenses).toHaveLength(1);
  expect(first.data.repayments).toHaveLength(1);

  // A broken file is rejected and nothing changes.
  const bad = info.outputPath('bad.json');
  fs.writeFileSync(bad, JSON.stringify({ ...first, data: { ...first.data, loans: [] } }));
  await page.getByTestId('import-file').setInputFiles(bad);
  await expect(page.getByRole('alert')).toContainText('Not imported');
  await expect(page.locator('.counts')).toContainText('1 expenses');

  await page.getByRole('button', { name: 'Erase all data…' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Erase everything' }).click();
  await expect(page.locator('.counts')).not.toContainText('expenses');

  await page.getByTestId('import-file').setInputFiles(file);
  const confirm = page.getByRole('alertdialog', { name: 'Replace all data?' });
  await expect(confirm).toContainText('1 expenses');
  await confirm.getByRole('button', { name: 'Replace' }).click();
  await expect(page.locator('.counts')).toContainText('1 expenses');

  const second = JSON.parse(fs.readFileSync(await exportOnce(), 'utf8'));
  expect(second.data).toEqual(first.data);

  await tab(page, 'Lent').click();
  await expect(page.getByTestId('owed-total')).toHaveText('Rs 2,000');
  expect(path.basename(file)).toContain('danny-expense-backup');
});
