// Compare l'empreinte actuelle, CLIP seul et l'association des deux, sur les mêmes photos simulées.
import fs from 'node:fs';
import { Descriptor, get, pool, pixels, loadIndex, W, H } from './common.mjs';
import { rnd, LEVELS, distort } from './distort.mjs';
import { load, embed, squash, DIM, SCALE } from './clip-lib.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const dir = arg('index', 'out'), clipDir = arg('clip', dir), outFile = arg('out', 'clip-rapport.json'), N = +arg('n', 300);
const { meta, bin, n } = loadIndex(dir);
const state = JSON.parse(fs.readFileSync(dir + '/state.json', 'utf8'));
const raw = fs.readFileSync(clipDir + '/clip.bin');
if (raw.toString('latin1', 0, 4) !== 'PKC1' || raw.readUInt32LE(4) !== n) throw new Error('clip.bin ne correspond pas');
const cb = new Int8Array(raw.buffer, raw.byteOffset + 16, n * DIM);
await load();

const clipScores = q => { // produit scalaire avec toutes les cartes (q normalisé)
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) { let a = 0; const o = i * DIM; for (let k = 0; k < DIM; k++) a += q[k] * cb[o + k]; s[i] = a / SCALE; }
  return s;
};
const topOf = (s, k) => Array.from(s.keys()).sort((a, b) => s[b] - s[a]).slice(0, k);

const pick = [];
while (pick.length < N) { const i = Math.floor(rnd() * n); if (!pick.includes(i)) pick.push(i); }
const originals = new Map();
await pool(pick, 16, async i => { try { originals.set(i, await pixels(await get(state[meta.cards[i][0]]))); } catch {} });

const WEIGHTS = { empreinte: [1, 0], clip: [0, 1], mixte_50_50: [0.5, 0.5], mixte_70_30: [0.7, 0.3], mixte_30_70: [0.3, 0.7] };
const report = { cartes: n, tirage: originals.size, niveaux: {} };
for (const [name, L] of Object.entries(LEVELS)) {
  const hit = {}; for (const k of Object.keys(WEIGHTS)) hit[k] = [0, 0, 0]; let tot = 0;
  for (const [i, rgba] of originals) {
    const dist = await distort(rgba, L);
    const [q] = await embed([await squash(Buffer.from(dist.buffer), { width: W, height: H, channels: 4 })]);
    const cs = clipScores(q);
    const dTop = Descriptor.find(bin, n, dist, 40), cTop = topOf(cs, 40);
    const cand = Array.from(new Set([...dTop.map(t => t.i), ...cTop]));
    const ds = new Map(Descriptor.search(bin, n, Descriptor.queries(dist, Descriptor.VARIANTS), cand.length, cand).map(t => [t.i, t.score]));
    tot++;
    for (const [k, [wd, wc]] of Object.entries(WEIGHTS)) {
      const ranked = cand.map(c => [c, wd * (ds.get(c) ?? 0) + wc * cs[c]]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
      const r = ranked.indexOf(i);
      if (r === 0) hit[k][0]++; if (r >= 0 && r < 5) hit[k][1]++; if (r >= 0 && r < 10) hit[k][2]++;
    }
  }
  report.niveaux[name] = Object.fromEntries(Object.entries(hit).map(([k, v]) => [k, { top1: +(v[0] / tot).toFixed(4), top5: +(v[1] / tot).toFixed(4), top10: +(v[2] / tot).toFixed(4) }]));
  console.log(name, JSON.stringify(report.niveaux[name]));
}
fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
