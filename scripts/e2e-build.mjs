// Builds two versions of the app for the e2e tests: .e2e/v1 and .e2e/v2.
// The update test serves v1, then switches the server to v2 and expects the banner.
import { execFileSync } from 'node:child_process';

for (const v of ['1', '2']) {
  execFileSync('npx', ['vite', 'build', '--logLevel', 'warn'], {
    stdio: 'inherit',
    env: { ...process.env, OUT_DIR: `.e2e/v${v}`, APP_VERSION: `e2e-${v}` },
  });
}
console.log('e2e builds ready');
