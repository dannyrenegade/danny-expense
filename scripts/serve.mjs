// Tiny static server that serves a build under a subfolder, like GitHub Pages does:
//   node scripts/serve.mjs <dir> [port]   ->  http://localhost:<port>/danny-expense/
// Test-only extra: GET /__use?dir=<dir> switches the folder being served, so the
// e2e tests can "deploy" a new version without restarting the server.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const BASE = '/danny-expense/';
let root = path.resolve(process.argv[2] || 'docs');
const port = Number(process.argv[3] || process.env.PORT || 4173);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/__use') {
      root = path.resolve(url.searchParams.get('dir'));
      res.end('serving ' + root);
      return;
    }
    if (url.pathname === '/' || url.pathname === BASE.slice(0, -1)) {
      res.writeHead(302, { location: BASE }).end();
      return;
    }
    if (!url.pathname.startsWith(BASE)) {
      res.writeHead(404).end('not found');
      return;
    }
    let rel = decodeURIComponent(url.pathname.slice(BASE.length)) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end('not found');
      return;
    }
    // GitHub Pages sends max-age=600 for everything; mimic it so caching bugs show up here too.
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, () => console.log(`Serving ${root} at http://localhost:${port}${BASE}`));
