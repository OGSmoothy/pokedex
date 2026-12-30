// Mesure la précision sur des photos simulées : node bench.mjs --index dossier --out rapport.json [--n 300]
import fs from 'node:fs';
import { Descriptor, get, pool, pixels, loadIndex, SIZE } from './common.mjs';
import { rnd, LEVELS, distort } from './distort.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const dir = arg('index', 'out'), outFile = arg('out', 'rapport.json'), N = +arg('n', 300), mode = arg('mode', 'full');
const { meta, bin, n } = loadIndex(dir);
const state = JSON.parse(fs.readFileSync(dir + '/state.json', 'utf8'));
// Cartes testées : au hasard, parmi celles dont l'image vient de TCGdex.
const pick = [];
while (pick.length < N) { const i = Math.floor(rnd() * n); if (!pick.includes(i)) pick.push(i); }
const originals = new Map();
await pool(pick, 16, async i => { try { originals.set(i, await pixels(await get(state[meta.cards[i][0]]))); } catch {} });

const report = { built: meta.built, cartes: n, tirage: originals.size, mode, niveaux: {} };
for (const [name, L] of Object.entries(LEVELS)) {
  let t1 = 0, t5 = 0, t10 = 0, n1 = 0, n5 = 0, tot = 0; const bad = [];
  for (const [i, rgba] of originals) {
    const dist = await distort(rgba, L);
    const top = mode === 'full' ? Descriptor.find(bin, n, dist, 10) : Descriptor.search(bin, n, Descriptor.queries(dist, Descriptor.FAST), 10);
    const id = meta.cards[i][0], nm = meta.cards[i][1];
    const rank = top.findIndex(t => meta.cards[t.i][0] === id);
    const nrank = top.findIndex(t => meta.cards[t.i][1] === nm);
    tot++; if (rank === 0) t1++; if (rank >= 0 && rank < 5) t5++; if (rank >= 0) t10++;
    if (nrank === 0) n1++; if (nrank >= 0 && nrank < 5) n5++;
    if (rank !== 0 && bad.length < 12) bad.push(id + ' ' + nm + ' → ' + top.slice(0, 3).map(t => meta.cards[t.i][0] + ' ' + t.score.toFixed(3)).join(' | '));
  }
  report.niveaux[name] = { exact_top1: +(t1 / tot).toFixed(4), exact_top5: +(t5 / tot).toFixed(4), exact_top10: +(t10 / tot).toFixed(4),
    meme_nom_top1: +(n1 / tot).toFixed(4), meme_nom_top5: +(n5 / tot).toFixed(4), exemples_rates: bad };
  console.log(name, JSON.stringify({ ...report.niveaux[name], exemples_rates: undefined }));
}

// Cartes qu'on ne peut pas distinguer par l'image : voisin le plus proche (sans déformation).
let twins = 0, close = 0, checked = 0;
for (const [i] of originals) {
  if (checked >= 150) break; checked++;
  const q = bin.subarray(i * SIZE, (i + 1) * SIZE);
  const top = Descriptor.search(bin, n, [Int8Array.from(q)], 3).filter(t => t.i !== i)[0];
  if (top.score > 0.985) twins++; else if (top.score > 0.95) close++;
}
report.jumelles = { echantillon: checked, quasi_identiques: twins, tres_proches: close };
console.log('jumelles', JSON.stringify(report.jumelles));
fs.writeFileSync(outFile, JSON.stringify(report, null, 1));
