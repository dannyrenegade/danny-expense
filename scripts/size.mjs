// Prints the gzipped size of the built app (docs/) and fails above the 150 KB budget.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dir = process.argv[2] || 'docs';
const LIMIT = 150 * 1024;
let total = 0;
for (const f of fs.readdirSync(dir, { recursive: true })) {
  const p = path.join(dir, f);
  if (!fs.statSync(p).isFile() || !/\.(js|css|html|webmanifest)$/.test(f)) continue;
  const gz = zlib.gzipSync(fs.readFileSync(p)).length;
  total += gz;
  console.log(`${(gz / 1024).toFixed(1).padStart(7)} KB  ${f}`);
}
console.log(`${(total / 1024).toFixed(1).padStart(7)} KB  total gzipped code (limit ${LIMIT / 1024} KB)`);
if (total > LIMIT) process.exit(1);
