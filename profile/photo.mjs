// Turns the GitHub profile photo into the squares used on the header card.
import { readFile, readdir } from 'node:fs/promises';
import sharp from 'sharp';

const dir = new URL('pictures/', import.meta.url);
const N = 76; // squares per side

// A tiny grey copy of a picture, used to see if two pictures are the same.
export async function fingerprint(image) {
  return [...await sharp(image).flatten({ background: '#000' }).resize(16, 16, { fit: 'cover' }).greyscale().raw().toBuffer()];
}

export async function photoToPicture(image) {
  // 1. A picture from profile/pictures: use its own drawing, which is sharper and can blink.
  const print = await fingerprint(image);
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.json')).sort()) {
    const known = JSON.parse(await readFile(new URL(file, dir), 'utf8')).print;
    if (!known) continue;
    const diff = known.reduce((sum, v, i) => sum + Math.abs(v - print[i]), 0) / known.length;
    if (diff < 5) return { name: file.replace('.json', '') };
  }

  // 2. Any other photo: 76x76 squares in 8 shades, cut to a circle.
  const px = await sharp(image).rotate().flatten({ background: '#000' }).resize(N, N, { fit: 'cover' }).greyscale().raw().toBuffer();
  const inside = (x, y) => Math.hypot(x - (N - 1) / 2, y - (N - 1) / 2) <= N / 2;
  const values = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (inside(x, y)) values.push(px[y * N + x]);
  values.sort((a, b) => a - b);
  const low = values[Math.floor(values.length * 0.03)], high = values[Math.floor(values.length * 0.97)];
  const shade = (v) => Math.max(0, Math.min(7, Math.round(((v - low) / (high - low || 1)) * 7)));
  const rows = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => (inside(x, y) ? shade(px[y * N + x]) : '.')).join(''));
  return { rows };
}
