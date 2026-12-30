// Calcule le vecteur CLIP de chaque carte de la base visuelle : node clip-index.mjs --index dossier --out dossier
import fs from 'node:fs';
import { get, pool } from './common.mjs';
import { load, embed, squash, quantize, DIM, SCALE, MODEL } from './clip-lib.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const dir = arg('index', 'out'), outDir = arg('out', 'out');
const meta = JSON.parse(fs.readFileSync(dir + '/meta.json', 'utf8')), state = JSON.parse(fs.readFileSync(dir + '/state.json', 'utf8'));
const n = meta.cards.length, out = new Int8Array(n * DIM), ok = new Uint8Array(n);
await load();
console.log('modèle chargé', MODEL, n, 'cartes');
const BATCH = 16, groups = [];
for (let i = 0; i < n; i += BATCH) groups.push(i);
let done = 0, fail = 0;
// Les téléchargements se font en parallèle ; le calcul, groupe par groupe.
let chain = Promise.resolve();
await pool(groups, 6, async start => {
  const imgs = [], idx = [];
  await Promise.all(Array.from({ length: Math.min(BATCH, n - start) }, async (_, k) => {
    const i = start + k, url = state[meta.cards[i][0]];
    if (!url) return;
    try { imgs.push(await squash(await get(url))); idx.push(i); } catch { fail++; }
  }));
  chain = chain.then(async () => {
    if (!imgs.length) return;
    const vecs = await embed(imgs);
    vecs.forEach((v, k) => { out.set(quantize(v), idx[k] * DIM); ok[idx[k]] = 1; });
    done += imgs.length;
    if (done % 800 < BATCH) console.log(done + ' / ' + n + ' échecs ' + fail);
  });
  await chain;
});
await chain;
const head = Buffer.alloc(16); head.write('PKC1', 0, 'latin1'); head.writeUInt32LE(n, 4); head.writeUInt32LE(DIM, 8); head.writeUInt32LE(SCALE, 12);
fs.writeFileSync(outDir + '/clip.bin', Buffer.concat([head, Buffer.from(out.buffer)]));
fs.writeFileSync(outDir + '/clip.json', JSON.stringify({ model: MODEL, dim: DIM, scale: SCALE, n, ok: done, built: new Date().toISOString() }));
console.log('terminé', done, 'vecteurs,', fail, 'échecs');
