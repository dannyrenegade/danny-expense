import { test as base, expect } from '@playwright/test';
import { ORIGIN } from '../../playwright.config.js';

// Every test fails if the app talks to any other host, or throws a page error.
export const test = base.extend({
  guard: [
    async ({ context }, use) => {
      const foreign = [];
      const errors = [];
      context.on('request', (req) => {
        const url = req.url();
        if (url.startsWith('data:') || url.startsWith('blob:')) return;
        if (new URL(url).origin !== ORIGIN) foreign.push(url);
      });
      context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)));
      await use({ foreign, errors });
      expect(foreign, 'requests to other origins').toEqual([]);
      expect(errors, 'uncaught page errors').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function addExpense(page, { amount, category, note }) {
  await page.getByRole('button', { name: 'Add expense' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await sheet.getByLabel('Amount').fill(String(amount));
  if (category) await sheet.getByRole('radio', { name: category, exact: true }).click();
  if (note) await sheet.getByLabel('Note').fill(note);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
}

export async function waitForServiceWorker(page) {
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller !== null, null, { timeout: 15_000 });
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const tab = (page, name) => page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name, exact: true });
