import { defineConfig } from '@playwright/test';

export const PORT = 4321;
export const ORIGIN = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'tests/e2e',
  // One worker: the update test switches what the shared server serves.
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  timeout: 30_000,
  use: {
    baseURL: `${ORIGIN}/danny-expense/`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'allow',
    acceptDownloads: true,
    locale: 'en-GB',
  },
  projects: [{ name: 'iphone-chromium', use: { browserName: 'chromium' } }],
  webServer: {
    // Build v1 and v2, then serve v1 under /danny-expense/ like GitHub Pages.
    command: `node scripts/e2e-build.mjs && node scripts/serve.mjs .e2e/v1 ${PORT}`,
    url: `${ORIGIN}/danny-expense/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
