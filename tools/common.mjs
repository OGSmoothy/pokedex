import { createRequire } from 'node:module';
import fs from 'node:fs';
import sharp from 'sharp';
const require = createRequire(import.meta.url);
const win = {};
globalThis.window = win;
for (const f of ['../secours.js', '../limitless.js']) new Function('window', fs.readFileSync(new URL(f, import.meta.url), 'utf8'))(win);
export const Descriptor = require('../descriptor.js');
export const Images = require('../images.js');
export const SECOURS = win.SECOURS, LIMITLESS = win.LIMITLESS;
export const TCGDEX = 'https://assets.tcgdex.net/';
export const { W, H, SIZE } = Descriptor;

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function get(url, tries = 3, timeout = 25000) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': 'pokedex-index-bot (github.com/OGSmoothy/pokedex)', Accept: '*/*' } });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      last = new Error(r.status + ' ' + url);
      if (r.status === 404) break;
    } catch (e) { last = e; }
    await sleep(400 * (i + 1));
  }
  throw last;
}
export async function pool(items, size, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}
// Image → pixels RGBA de la taille commune.
export async function pixels(buf) {
  const { data } = await sharp(buf).flatten({ background: '#000' }).resize(W, H, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
}
export function loadIndex(dir) {
  const meta = JSON.parse(fs.readFileSync(dir + '/meta.json', 'utf8'));
  const raw = fs.readFileSync(dir + '/cards.bin');
  const n = raw.readUInt32LE(4), size = raw.readUInt32LE(8);
  if (raw.toString('latin1', 0, 4) !== 'PKV1' || size !== SIZE || n !== meta.cards.length) throw new Error('index illisible');
  const bin = new Int8Array(raw.buffer, raw.byteOffset + 12, n * size);
  return { meta, bin, n };
}
