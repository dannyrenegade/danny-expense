// Generates the app icons in public/ from one SVG. Needs ImageMagick (`magick`).
// Run: npm run icons
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GREEN = '#0f6b5c';
const art = (scale) => `
  <g transform="translate(512 512) scale(${scale}) translate(-512 -512)">
    <path d="M300 352 L636 236 Q676 222 690 262 L716 352 Z" fill="#9fdcc8"/>
    <rect x="232" y="340" width="560" height="420" rx="76" fill="#ffffff"/>
    <rect x="600" y="490" width="192" height="120" rx="60" fill="${GREEN}"/>
    <circle cx="660" cy="550" r="26" fill="#ffffff"/>
    <rect x="300" y="420" width="200" height="28" rx="14" fill="#cfe9e0"/>
  </g>`;
const svg = ({ rounded, scale }) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" ${rounded ? 'rx="228"' : ''} fill="${GREEN}"/>${art(scale)}
</svg>`;

const out = path.resolve('public');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'icons-'));
const jobs = [
  { file: 'icon-192.png', size: 192, rounded: true, scale: 1 },
  { file: 'icon-512.png', size: 512, rounded: true, scale: 1 },
  { file: 'icon-maskable-512.png', size: 512, rounded: false, scale: 0.78 },
  { file: 'apple-touch-icon.png', size: 180, rounded: false, scale: 0.92 },
];
for (const j of jobs) {
  const src = path.join(tmp, j.file + '.svg');
  fs.writeFileSync(src, svg(j));
  const args = ['-background', 'none', '-density', '96', src, '-resize', `${j.size}x${j.size}`];
  if (!j.rounded) args.push('-background', GREEN, '-alpha', 'remove', '-alpha', 'off');
  args.push('-depth', '8', '-strip');
  execFileSync('magick', [...args, path.join(out, j.file)]);
  console.log('wrote public/' + j.file);
}
fs.rmSync(tmp, { recursive: true });
