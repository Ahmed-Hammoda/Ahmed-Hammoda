// Draws every profile card (light + dark) into profile/cards/ and writes README.md.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const require = createRequire(import.meta.url);
const here = new URL('.', import.meta.url);
const root = new URL('..', here);
const config = JSON.parse(await readFile(new URL('config.json', here), 'utf8'));

// ---------- data ----------
const dataFile = new URL('data/github.json', here);
const real = existsSync(dataFile) ? JSON.parse(await readFile(dataFile, 'utf8')) : null;
const data = real ?? sampleData();
const isSample = !real;
// Use each project's current repo name and link (picked up by fetch.mjs if a repo is renamed).
config.projects = config.projects.map((p) => ({ ...p, ...(real?.projects?.[p.link] ?? {}) }));

function sampleData() {
  // Clearly labelled "Sample data" on every card that uses it.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const days = [];
  const end = new Date(Date.UTC(2026, 11, 16));
  for (let i = 364; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86400000);
    const r = rnd();
    const count = i > 160 && i < 182 ? 1 + Math.floor(r * 6) : r < 0.45 ? 0 : Math.floor(r * 9);
    days.push({ date: d.toISOString().slice(0, 10), count });
  }
  return {
    stats: { commits: 420, prs: 18, issues: 9, stars: 12, repos: 9, followers: 10 },
    languages: [
      { name: 'Python', size: 620 }, { name: 'Jupyter Notebook', size: 240 }, { name: 'C++', size: 70 },
      { name: 'C', size: 40 }, { name: 'Shell', size: 30 },
    ],
    calendar: { total: days.reduce((s, d) => s + d.count, 0), days },
  };
}

// ---------- helpers ----------
const T = 12; // seconds per loop
const MAX_DELAY = 3; // every build fits in the first 3 s of the loop
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = (n) => Math.round(n * 10) / 10;
const anim = (name, delay) => `animation:${name} ${T}s ${r1(Math.min(delay, MAX_DELAY) - T)}s infinite both`;
const shortHash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 7);
const fmtNum = (n) => (n >= 10000 ? `${r1(n / 1000)}k` : String(n));
const fmtDate = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

function seeded(seedText) {
  let h = parseInt(shortHash(seedText), 16) || 1;
  return () => ((h = (h * 16807) % 2147483647) / 2147483647);
}

function wrap(text, maxChars) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > maxChars) { lines.push(line.trim()); line = word; } else line += ' ' + word;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

// Fonts: JetBrains Mono, cut down per card to the letters it uses.
const fontDir = require.resolve('@fontsource/jetbrains-mono/package.json').replace(/package\.json$/, 'files/');
const fontRegular = await readFile(fontDir + 'jetbrains-mono-latin-400-normal.woff2');
const fontBold = await readFile(fontDir + 'jetbrains-mono-latin-700-normal.woff2');

async function fontFaces(text) {
  const chars = [...new Set(text + ' ')].join('');
  const reg = await subsetFont(fontRegular, chars, { targetFormat: 'woff2' });
  const bold = await subsetFont(fontBold, chars, { targetFormat: 'woff2' });
  return `@font-face{font-family:JBM;font-weight:400;src:url(data:font/woff2;base64,${reg.toString('base64')}) format('woff2')}` +
    `@font-face{font-family:JBM;font-weight:700;src:url(data:font/woff2;base64,${bold.toString('base64')}) format('woff2')}`;
}

// Icons: simple-icons, or a simple line icon when it has none.
const lineIcons = {
  matlab: '<path d="M2 18 L8 14 L11 6 L14 11 L17 9 L22 18" fill="none" stroke-width="1.8" stroke-linejoin="round"/>',
  pcb: '<rect x="5" y="5" width="14" height="14" rx="2" fill="none" stroke-width="1.8"/><rect x="9" y="9" width="6" height="6" fill="none" stroke-width="1.5"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" stroke-width="1.5"/>',
  linkedin: '<rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="none" stroke-width="1.8"/><path d="M7.5 10.5v6M7.5 7.3v.2M11.5 16.5v-6M11.5 13c0-1.6 1-2.6 2.4-2.6s2.4 1 2.4 2.6v3.5" fill="none" stroke-width="1.8" stroke-linecap="round"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5" fill="none" stroke-width="1.8"/>',
};
function icon(slug, x, y, size, color) {
  const key = 'si' + slug[0].toUpperCase() + slug.slice(1);
  const s = size / 24;
  const si = simpleIcons[key];
  if (si) return `<g transform="translate(${x} ${y}) scale(${s})"><path d="${si.path}" fill="${color}"/></g>`;
  const line = lineIcons[slug] || lineIcons.code;
  return `<g transform="translate(${x} ${y}) scale(${s})" stroke="${color}" fill="none">${line}</g>`;
}

const KEYFRAMES = `
@keyframes pop{0%{opacity:0;transform:scale(.2)}2.5%{opacity:1;transform:scale(1.15)}4%{transform:scale(1)}72%{opacity:1;transform:scale(1)}74.5%{opacity:0;transform:scale(.2)}100%{opacity:0;transform:scale(.2)}}
@keyframes fade{0%{opacity:0}3%{opacity:1}72%{opacity:1}74.5%{opacity:0}100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-60px)}3.5%{opacity:1;transform:translateY(0)}72%{opacity:1;transform:translateY(0)}74.5%{opacity:0;transform:translateY(0)}100%{opacity:0;transform:translateY(-60px)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}3.5%{opacity:1;transform:scaleX(1)}72%{opacity:1;transform:scaleX(1)}74.5%{opacity:0;transform:scaleX(0)}100%{opacity:0;transform:scaleX(0)}}
@keyframes draw{0%{stroke-dashoffset:var(--len)}20%{stroke-dashoffset:0}72%{stroke-dashoffset:0;opacity:1}74.5%{opacity:0}100%{stroke-dashoffset:var(--len);opacity:0}}
@keyframes sweep{0%{transform:translateX(-300px)}22%{transform:translateX(-300px)}36%{transform:translateX(1100px)}100%{transform:translateX(1100px)}}
.a{transform-box:fill-box;transform-origin:center}
.b{transform-box:fill-box;transform-origin:center bottom}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.sw{display:none}}`;

async function svg(width, height, theme, title, body) {
  const text = body.replace(/<[^>]+>/g, ' ');
  const c = theme;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<style>${await fontFaces(text)}
text{font-family:JBM,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;fill:${c.text}}
.m{fill:${c.muted}}${KEYFRAMES}</style>
<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>
${body}
</svg>`;
}

const sampleLabel = (w, c) => isSample
  ? `<rect x="${w - 140}" y="20" width="116" height="24" rx="6" fill="none" stroke="${c.border}" stroke-width="1.5"/><text x="${w - 82}" y="37" font-size="12" text-anchor="middle" class="m">Sample data</text>`
  : '';

const cardTitle = (x, y, label, c) =>
  `<rect x="${x}" y="${y - 13}" width="14" height="14" rx="3" fill="${c.squares[3]}"/><text x="${x + 24}" y="${y}" font-size="20" font-weight="700">${esc(label)}</text>`;

// ---------- 5x7 pixel font ----------
const FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'], D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'], H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'], J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'], V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'], X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// ---------- photo ----------
async function facePixels() {
  const { left, top, size } = config.photoCrop;
  const N = 40;
  const { data: px } = await sharp(new URL('avatar.jpg', here).pathname)
    .extract({ left, top, width: size, height: size }).resize(N, N).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => { const i = (y * N + x) * 3; return [px[i], px[i + 1], px[i + 2]]; };
  // Background = pixels with the same hue as the top-left corner (works for a plain or a coloured backdrop).
  const ref = at(0, 0);
  const hue = (c) => { const [r, g, b] = c.map((v) => v + 8); return [r / (r + g + b), g / (r + g + b)]; };
  const [hr, hg] = hue(ref);
  const near = (c) => { const [r, g] = hue(c); return (Math.hypot(r - hr, g - hg) < 0.12 || (r >= hr - 0.06 && g <= hg + 0.05)) && Math.max(...c) > 25; };
  // Flood fill from the edges so only the real background becomes empty.
  const bg = new Uint8Array(N * N);
  const stack = [];
  for (let i = 0; i < N; i++) stack.push([i, 0], [0, i], [N - 1, i]);
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x >= N || y >= N || bg[y * N + x] || !near(at(x, y))) continue;
    bg[y * N + x] = 1;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  const lum = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const [r, g, b] = at(x, y);
    lum.push(bg[y * N + x] ? null : (0.299 * r + 0.587 * g + 0.114 * b) / 255);
  }
  const vals = lum.filter((v) => v !== null).sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.03)], hi = vals[Math.floor(vals.length * 0.97)];
  return lum.map((v) => (v === null ? null : Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)))));
}

function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function sevenShades(sq) {
  // 7 shades from the first filled square to the last, through the palette.
  const stops = sq.slice(1);
  return Array.from({ length: 7 }, (_, i) => {
    const t = (i / 6) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(t));
    return mix(stops[k], stops[k + 1], t - k);
  });
}

// ---------- cards ----------
async function header(c, mode, face) {
  const W = 1280, H = 420;
  const shades = sevenShades(c.squares);
  let out = '';
  // Photo: 40x40 squares.
  const N = 40, pitch = 8.5, sz = 7.3, ox = 40, oy = 40;
  out += `<g>`;
  face.forEach((v, i) => {
    const x = i % N, y = Math.floor(i / N);
    let fill;
    if (v === null) fill = c.squares[0];
    else {
      const level = mode === 'light' ? 1 - v : v; // flip so it always reads as a face
      fill = shades[Math.min(6, Math.round(level * 6))];
    }
    const d = (x + y) * 0.03;
    out += `<rect class="a" x="${r1(ox + x * pitch)}" y="${r1(oy + y * pitch)}" width="${sz}" height="${sz}" rx="1.6" fill="${fill}" style="${anim('pop', d)}"/>`;
  });
  out += `</g>`;

  // Name: 5x7 pixel font on a contribution-graph grid.
  const name = config.name.toUpperCase().slice(0, 8);
  const cols = Math.max(53, name.length * 6 + 4), rows = 11;
  const pitchN = Math.min(14, 800 / cols), szN = pitchN - 2.5;
  const gx = 440, gy = 56;
  const textCols = name.length * 6 - 1;
  const startCol = Math.floor((cols - textCols) / 2), startRow = 2;
  const on = new Set();
  [...name].forEach((ch, li) => (FONT[ch] || FONT[' ']).forEach((row, ry) => [...row].forEach((b, rx) => {
    if (b === '1') on.add(`${startCol + li * 6 + rx},${startRow + ry}`);
  })));
  const rnd = seeded(config.username + mode);
  let grid = '', lit = '', clip = '';
  for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
    const px = r1(gx + x * pitchN), py = r1(gy + y * pitchN);
    const r = rnd();
    const lvl = r < 0.5 ? 0 : r < 0.75 ? 1 : r < 0.92 ? 2 : 3;
    grid += `<rect x="${px}" y="${py}" width="${r1(szN)}" height="${r1(szN)}" rx="2" fill="${c.squares[Math.min(lvl, mode === 'light' ? 1 : 2)]}" opacity="${lvl > 1 && mode === 'dark' ? 0.6 : 1}"/>`;
    if (on.has(`${x},${y}`)) {
      lit += `<rect class="a" x="${px}" y="${py}" width="${r1(szN)}" height="${r1(szN)}" rx="2" fill="${c.squares[mode === 'light' ? 4 : 4]}" style="${anim('pop', 0.6 + (x - startCol) * 0.06)}"/>`;
      clip += `<rect x="${px}" y="${py}" width="${r1(szN)}" height="${r1(szN)}" rx="2"/>`;
    }
  }
  out += `<g>${grid}</g><g>${lit}</g>`;
  out += `<defs><clipPath id="nm">${clip}</clipPath><linearGradient id="lg" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`;
  out += `<g clip-path="url(#nm)"><rect class="sw" x="${gx}" y="${gy}" width="160" height="${rows * pitchN}" fill="url(#lg)" transform="translate(-300 0)" style="animation:sweep ${T}s 0s infinite"/></g>`;

  const ty = gy + rows * pitchN + 62;
  out += `<text x="${gx}" y="${ty}" font-size="34" font-weight="700" style="${anim('fade', 1.6)}">${esc(config.role)}</text>`;
  out += `<g style="${anim('fade', 1.9)}"><rect x="${gx}" y="${ty + 28}" width="14" height="14" rx="3" fill="${c.squares[3]}"/><text x="${gx + 26}" y="${ty + 41}" font-size="22" class="m">${esc(config.location)}  ·  ${esc(config.fullName)}</text></g>`;
  out += `<text x="${gx}" y="${ty + 92}" font-size="16" class="m" style="${anim('fade', 2.1)}">github.com/${esc(config.username)}</text>`;
  return svg(W, H, c, `${config.fullName}: ${config.role}, ${config.location}`, out);
}

async function about(c) {
  const W = 1280, lineH = 58, top = 104;
  const items = config.about;
  const H = top + items.length * lineH + 28;
  let out = cardTitle(40, 52, 'About', c);
  out += `<text x="210" y="52" font-size="18" class="m">$ git log --graph --oneline</text>`;
  const bx = 64;
  const len = (items.length - 1) * lineH + 10;
  out += `<line x1="${bx}" y1="${top - 8}" x2="${bx}" y2="${top - 8 + len}" stroke="${c.squares[3]}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${len}" style="--len:${len};${anim('draw', 0)}"/>`;
  items.forEach((it, i) => {
    const y = top + i * lineH;
    const d = 0.2 + i * 0.45;
    const hash = shortHash(it.message + it.date);
    out += `<rect class="a" x="${bx - 10}" y="${y - 15}" width="20" height="20" rx="4" fill="${i === 0 ? c.squares[3] : c.card}" stroke="${c.squares[3]}" stroke-width="3" style="${anim('pop', d)}"/>`;
    let t = `<tspan fill="${c.squares[3]}" font-weight="700">${hash}</tspan> `;
    if (i === 0) t += `<tspan fill="${c.squares[4]}" font-weight="700">(HEAD -&gt; main)</tspan> `;
    t += esc(it.message);
    out += `<g style="${anim('fade', d + 0.1)}"><text x="${bx + 34}" y="${y + 1}" font-size="21">${t}</text>`;
    out += `<text x="${W - 40}" y="${y + 1}" font-size="18" text-anchor="end" class="m">${esc(it.date)}</text></g>`;
  });
  return svg(W, H, c, `About ${config.fullName}: ` + items.map((i) => i.message).join('; '), out);
}

async function stack(c) {
  const W = 1280, perRow = 8, tile = 136, gap = 15;
  const rows = Math.ceil(config.stack.length / perRow);
  const ox = (W - (perRow * tile + (perRow - 1) * gap)) / 2, oy = 84;
  const H = oy + rows * (tile + gap) + 25;
  let out = cardTitle(40, 52, 'Stack', c);
  config.stack.forEach((t, i) => {
    const x = ox + (i % perRow) * (tile + gap), y = oy + Math.floor(i / perRow) * (tile + gap);
    out += `<g class="a" style="${anim('flip', 0.15 + i * 0.15)}">`;
    out += `<rect x="${r1(x)}" y="${y}" width="${tile}" height="${tile}" rx="12" fill="${c.squares[0]}" stroke="${c.border}" stroke-width="2"/>`;
    out += `<rect x="${r1(x + 12)}" y="${y + 12}" width="10" height="10" rx="2" fill="${c.squares[3]}"/>`;
    out += icon(t.icon, r1(x + tile / 2 - 26), y + 26, 52, c.text);
    out += `<text x="${r1(x + tile / 2)}" y="${y + tile - 20}" font-size="${t.name.length > 10 ? 14 : 16}" text-anchor="middle" font-weight="700">${esc(t.name)}</text></g>`;
  });
  return svg(W, H, c, 'Tech stack: ' + config.stack.map((t) => t.name).join(', '), out);
}

async function stats(c) {
  const W = 630, H = 430;
  const s = data.stats;
  const items = [['Commits', s.commits], ['PRs', s.prs], ['Issues', s.issues], ['Stars', s.stars], ['Repos', s.repos]];
  let out = cardTitle(32, 52, 'Stats', c) + sampleLabel(W, c);
  const base = 370, bw = 72, bh = 18, gap = 4;
  const colW = (W - 64) / items.length;
  items.forEach(([label, n], i) => {
    const blocks = n > 0 ? Math.min(12, Math.max(1, Math.round(Math.log2(n + 1) * 1.4))) : 0;
    const cx = 32 + colW * i + colW / 2;
    for (let b = 0; b < blocks; b++) {
      const lvl = b < blocks / 3 ? 4 : b < (2 * blocks) / 3 ? 3 : 2;
      out += `<rect x="${r1(cx - bw / 2)}" y="${base - (b + 1) * (bh + gap)}" width="${bw}" height="${bh}" rx="3" fill="${c.squares[lvl]}" style="${anim('drop', i * 0.3 + b * 0.09)}"/>`;
    }
    const topY = base - blocks * (bh + gap) - 14;
    out += `<text x="${r1(cx)}" y="${topY}" font-size="24" font-weight="700" text-anchor="middle" style="${anim('fade', i * 0.3 + blocks * 0.09 + 0.1)}">${fmtNum(n)}</text>`;
    out += `<text x="${r1(cx)}" y="${base + 30}" font-size="16" text-anchor="middle" class="m">${label}</text>`;
  });
  out += `<rect x="32" y="${base + 2}" width="${W - 64}" height="3" rx="1.5" fill="${c.border}"/>`;
  return svg(W, H, c, `GitHub stats${isSample ? ' (sample data)' : ''}: ` + items.map(([l, n]) => `${n} ${l}`).join(', '), out);
}

async function languages(c) {
  const W = 630, H = 430;
  const langs = data.languages.slice();
  const total = langs.reduce((s, l) => s + l.size, 0) || 1;
  let top = langs.slice(0, 4).map((l) => ({ name: l.name, pct: (l.size / total) * 100 }));
  const rest = 100 - top.reduce((s, l) => s + l.pct, 0);
  if (rest > 0.5) top.push({ name: 'Other', pct: rest });
  // Whole squares that add up to 100.
  let squares = top.map((l) => Math.floor(l.pct));
  let left = 100 - squares.reduce((a, b) => a + b, 0);
  top.map((l, i) => [l.pct - Math.floor(l.pct), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left-- > 0) squares[i]++; });
  const palette = [c.squares[4], c.squares[3], c.squares[2], c.squares[1], c.muted];
  const cells = [];
  squares.forEach((n, i) => { for (let k = 0; k < n; k++) cells.push(i); });
  let out = cardTitle(32, 52, 'Languages', c) + sampleLabel(W, c);
  const ox = 36, oy = 90, p = 28, s = 24;
  cells.forEach((li, k) => {
    const x = k % 10, y = Math.floor(k / 10);
    out += `<rect class="a" x="${ox + x * p}" y="${oy + y * p}" width="${s}" height="${s}" rx="4" fill="${palette[li]}" style="${anim('pop', k * 0.025)}"/>`;
  });
  top.forEach((l, i) => {
    const y = 120 + i * 52;
    out += `<g style="${anim('fade', 0.4 + i * 0.3)}"><rect x="340" y="${y - 16}" width="18" height="18" rx="4" fill="${palette[i]}"/>`;
    out += `<text x="370" y="${y}" font-size="17" font-weight="700">${esc(l.name.length > 16 ? l.name.slice(0, 15) + '…' : l.name)}</text>`;
    out += `<text x="370" y="${y + 22}" font-size="15" class="m">${squares[i]}%</text></g>`;
  });
  out += `<text x="36" y="${oy + 10 * p + 24}" font-size="13" class="m">1 square = 1% of my code</text>`;
  return svg(W, H, c, `Languages${isSample ? ' (sample data)' : ''}: ` + top.map((l, i) => `${l.name} ${squares[i]}%`).join(', '), out);
}

function streaks(days) {
  let longest = { len: 0, start: null, end: null }, run = 0, runStart = null;
  days.forEach((d) => {
    if (d.count > 0) { if (!run) runStart = d.date; run++; if (run > longest.len) longest = { len: run, start: runStart, end: d.date }; } else run = 0;
  });
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--; // today may not have a contribution yet
  let cur = 0, curEnd = days[i]?.date, curStart = null;
  while (i >= 0 && days[i].count > 0) { cur++; curStart = days[i].date; i--; }
  return { longest, current: { len: cur, start: curStart, end: cur ? curEnd : null } };
}

async function streak(c) {
  const W = 1280, H = 300;
  const days = data.calendar.days;
  const { longest, current } = streaks(days);
  const max = Math.max(1, ...days.map((d) => d.count));
  const level = (n) => (n === 0 ? 0 : Math.min(4, 1 + Math.floor((n / max) * 3.999)));
  const first = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const ox = 40, oy = 92, p = 15, s = 12;
  let out = cardTitle(40, 52, 'Streak', c) + sampleLabel(W, c);
  let hi = '';
  const lStart = longest.start, lEnd = longest.end;
  let k = 0;
  days.forEach((d, i) => {
    const idx = i + first, x = Math.floor(idx / 7), y = idx % 7;
    const px = ox + x * p, py = oy + y * p;
    out += `<rect class="a" x="${px}" y="${py}" width="${s}" height="${s}" rx="2.5" fill="${c.squares[level(d.count)]}" style="${anim('pop', x * 0.02)}"/>`;
    if (lStart && d.date >= lStart && d.date <= lEnd) {
      const step = Math.min(0.12, 1.6 / Math.max(1, longest.len));
      hi += `<rect class="a" x="${px - 1}" y="${py - 1}" width="${s + 2}" height="${s + 2}" rx="3" fill="${c.squares[4]}" stroke="${c.text}" stroke-width="1.5" style="${anim('pop', 1.3 + k++ * step)}"/>`;
    }
  });
  out += hi;
  const sx = 880;
  const stat = (y, big, label, sub, d) => `<g style="${anim('fade', d)}"><text x="${sx}" y="${y}" font-size="30" font-weight="700">${big}</text><text x="${sx + 130}" y="${y - 8}" font-size="16" font-weight="700">${label}</text><text x="${sx + 130}" y="${y + 12}" font-size="13" class="m">${sub}</text></g>`;
  out += stat(110, fmtNum(data.calendar.total), 'Contributions', 'in the last year', 0.4);
  out += stat(176, `${current.len}d`, 'Current streak', current.len ? `${fmtDate(current.start)} - ${fmtDate(current.end)}` : 'no streak right now', 0.7);
  out += stat(242, `${longest.len}d`, 'Longest streak', longest.len ? `${fmtDate(longest.start)} - ${fmtDate(longest.end)}` : '-', 1.0);
  out += `<line x1="${sx - 30}" y1="80" x2="${sx - 30}" y2="260" stroke="${c.border}" stroke-width="2"/>`;
  return svg(W, H, c, `Contributions${isSample ? ' (sample data)' : ''}: ${data.calendar.total} in the last year, current streak ${current.len} days, longest streak ${longest.len} days`, out);
}

async function projectsHead(c) {
  const W = 1280, H = 96;
  let out = cardTitle(40, 56, 'Projects', c);
  out += `<text x="240" y="56" font-size="18" class="m" style="${anim('fade', 0.2)}">$ ls ~/projects   ·   click a card to open the repo</text>`;
  return svg(W, H, c, 'Projects', out);
}

async function project(c, p, i) {
  const W = 630, H = 210;
  let out = '';
  out += `<rect class="a" x="28" y="30" width="22" height="22" rx="5" fill="${c.squares[3]}" style="${anim('pop', 0.1)}"/>`;
  out += `<text x="64" y="48" font-size="${p.name.length > 24 ? 19 : 22}" font-weight="700" style="${anim('fade', 0.2)}">${esc(p.name)}</text>`;
  out += `<g style="${anim('fade', 0.4)}">`;
  wrap(p.description, 52).slice(0, 2).forEach((l, k) => { out += `<text x="28" y="${88 + k * 24}" font-size="16" class="m">${esc(l)}</text>`; });
  out += `</g>`;
  let tx = 28;
  out += `<g style="${anim('fade', 0.6)}"><rect x="${tx}" y="152" width="14" height="14" rx="3" fill="${c.squares[4]}"/><text x="${tx + 22}" y="164" font-size="15">${esc(p.language)}</text></g>`;
  tx += 22 + p.language.length * 9 + 22;
  p.tags.forEach((t, k) => {
    const w = t.length * 8.6 + 22;
    out += `<g class="a" style="${anim('pop', 0.8 + k * 0.15)}"><rect x="${r1(tx)}" y="146" width="${r1(w)}" height="26" rx="6" fill="${c.squares[0]}" stroke="${c.border}" stroke-width="1.5"/><text x="${r1(tx + w / 2)}" y="164" font-size="14" text-anchor="middle">${esc(t)}</text></g>`;
    tx += w + 10;
  });
  return svg(W, H, c, `${p.name}: ${p.description}`, out);
}

async function linkButton(c, l, i) {
  const W = 300, H = 84;
  let out = `<g class="a" style="${anim('pop', 0.1 + i * 0.2)}">`;
  out += icon(l.icon, 34, 24, 36, c.squares[mode(c) === 'light' ? 3 : 4]);
  out += `<text x="88" y="51" font-size="22" font-weight="700">${esc(l.name)}</text></g>`;
  out += `<text x="${W - 30}" y="51" font-size="22" text-anchor="end" class="m">→</text>`;
  return svg(W, H, c, `${l.name}`, out);
}
const mode = (c) => (c === config.colors.light ? 'light' : 'dark');

async function footer(c) {
  const W = 1280, H = 170;
  let out = `<text x="40" y="58" font-size="20" style="${anim('fade', 0)}"><tspan fill="${c.squares[3]}" font-weight="700">$</tspan> git push origin main</text>`;
  const n = 48, p = 24.5, s = 20;
  for (let i = 0; i < n; i++) {
    out += `<rect x="${40 + i * p}" y="82" width="${s}" height="${s}" rx="4" fill="${c.squares[0]}"/>`;
    out += `<rect class="a" x="${40 + i * p}" y="82" width="${s}" height="${s}" rx="4" fill="${c.squares[i < n * 0.25 ? 2 : i < n * 0.7 ? 3 : 4]}" style="${anim('pop', 0.4 + i * 0.04)}"/>`;
  }
  out += `<text x="40" y="140" font-size="18" class="m" style="${anim('fade', 2.5)}">Everything up-to-date</text>`;
  out += `<text x="${W - 40}" y="140" font-size="14" text-anchor="end" class="m" style="${anim('fade', 2.7)}">${isSample ? 'sample data' : 'updated ' + fmtDate(data.fetchedAt?.slice(0, 10))}</text>`;
  return svg(W, H, c, 'git push origin main: Everything up-to-date', out);
}

// ---------- write ----------
const cardsDir = new URL('cards/', here);
await rm(cardsDir, { recursive: true, force: true });
await mkdir(cardsDir, { recursive: true });
const face = await facePixels();
const cards = [];
const versions = {}; // short content hash per file, so GitHub's image cache loads new versions
async function make(name, build, alt) {
  for (const m of ['light', 'dark']) {
    const out = await build(config.colors[m], m);
    versions[`${name}-${m}`] = shortHash(out);
    await writeFile(new URL(`${name}-${m}.svg`, cardsDir), out);
  }
  cards.push({ name, alt });
}

await make('header', (c, m) => header(c, m, face), `${config.fullName}: ${config.role}`);
await make('about', (c) => about(c), 'About me as a git log');
await make('stack', (c) => stack(c), 'Tech stack');
await make('stats', (c) => stats(c), 'GitHub stats');
await make('languages', (c) => languages(c), 'Languages');
await make('streak', (c) => streak(c), 'Contribution streak');
await make('projects', (c) => projectsHead(c), 'Projects');
for (const [i, p] of config.projects.entries()) await make(`project-${i + 1}`, (c) => project(c, p, i), p.name);
for (const [i, l] of config.links.entries()) await make(`link-${i + 1}`, (c) => linkButton(c, l, i), l.name);
await make('footer', (c) => footer(c), 'git push origin main');

// ---------- README ----------
// CARDS_REF is the commit that holds these cards (set by the workflow). A commit link never changes,
// so GitHub can't show an old cached picture. Without it, fall back to main + a content version.
const ref = process.env.CARDS_REF || 'main';
const src = (name, m) => `https://raw.githubusercontent.com/${config.username}/${config.username}/${ref}/profile/cards/${name}-${m}.svg?v=${versions[`${name}-${m}`]}`;
const pic = (name, alt, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="${src(name, 'dark')}"><source media="(prefers-color-scheme: light)" srcset="${src(name, 'light')}"><img src="${src(name, 'light')}" alt="${esc(alt)}" width="${width}"></picture>`;
const link = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;
const alt = (n) => cards.find((c) => c.name === n).alt;

let md = `<!-- Made by profile/render.mjs. Edit profile/config.json, not this file. -->\n<div align="center">\n\n`;
md += pic('header', alt('header'), '100%') + '\n\n';
md += pic('about', alt('about'), '100%') + '\n\n';
md += pic('stack', alt('stack'), '100%') + '\n\n';
md += pic('stats', alt('stats'), '49%') + ' ' + pic('languages', alt('languages'), '49%') + '\n\n';
md += pic('streak', alt('streak'), '100%') + '\n\n';
md += pic('projects', alt('projects'), '100%') + '\n\n';
for (let i = 0; i < config.projects.length; i += 2) {
  md += config.projects.slice(i, i + 2).map((p, k) => link(p.link, pic(`project-${i + k + 1}`, p.name, '49%'))).join(' ') + '\n\n';
}
md += config.links.map((l, i) => link(l.url, pic(`link-${i + 1}`, l.name, '23%'))).join(' ') + '\n\n';
md += pic('footer', alt('footer'), '100%') + '\n\n</div>\n';
await writeFile(new URL('README.md', root), md);
console.log(`Rendered ${cards.length} cards x 2 themes${isSample ? ' (sample data)' : ''}.`);
