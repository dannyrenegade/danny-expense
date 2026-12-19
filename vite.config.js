import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
// Every build gets a unique version. It is baked into the app and into sw.js, so a new
// deploy always changes sw.js, which is what makes the phone notice the update.
const version =
  process.env.APP_VERSION || `${pkg.version}+${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;

// Writes sw.js with the exact list of files in this build, so the app can run offline.
function serviceWorker() {
  return {
    name: 'danny-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const pub = fs
        .readdirSync('public', { recursive: true })
        .filter((f) => fs.statSync(path.join('public', f)).isFile())
        .map((f) => f.split(path.sep).join('/'));
      const files = ['./', ...new Set([...built, ...pub])].map((f) => (f === './' ? f : './' + f));
      if (!files.includes('./index.html')) this.error('index.html missing from precache list');
      const source = fs
        .readFileSync('src/sw-template.js', 'utf8')
        .replace("'__VERSION__'", JSON.stringify(version))
        .replace("'__FILES__'", JSON.stringify(files, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preact(), serviceWorker()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    outDir: process.env.OUT_DIR || 'docs',
    emptyOutDir: true,
    target: 'safari15',
  },
  test: {
    include: ['tests/unit/**/*.test.js'],
  },
});
