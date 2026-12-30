// Construit la base d'empreintes : node build-index.mjs --out dossier [--prev dossier] [--limit N]
import fs from 'node:fs';
import { Descriptor, Images, SECOURS, LIMITLESS, TCGDEX, SIZE, get, pool, pixels } from './common.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'out'), prevDir = arg('prev'), limit = +arg('limit', 0), conc = +arg('conc', 24);
fs.mkdirSync(out, { recursive: true });

const list = async lang => JSON.parse((await get('https://api.tcgdex.net/v2/' + lang + '/cards', 4, 120000)).toString());
const [fr, en] = await Promise.all([list('fr'), list('en')]);
const all = new Map();
for (const c of en) all.set(c.id, { ...c, en: true });
for (const c of fr) { const e = all.get(c.id) || {}; all.set(c.id, { ...e, ...c, image: c.image || e.image }); }
let cards = [...all.values()].sort((a, b) => a.id < b.id ? -1 : 1);
if (limit) cards = cards.filter((_, i) => i % Math.ceil(cards.length / limit) === 0);
console.log('cartes connues :', cards.length);

// Réutilise les empreintes déjà calculées si l'image n'a pas changé.
const prev = new Map();
if (prevDir && fs.existsSync(prevDir + '/meta.json')) {
  try {
    const m = JSON.parse(fs.readFileSync(prevDir + '/meta.json', 'utf8')), st = JSON.parse(fs.readFileSync(prevDir + '/state.json', 'utf8'));
    const raw = fs.readFileSync(prevDir + '/cards.bin');
    m.cards.forEach((c, i) => prev.set(c[0], { url: st[c[0]], vec: new Int8Array(raw.buffer.slice(raw.byteOffset + 12 + i * SIZE, raw.byteOffset + 12 + (i + 1) * SIZE)) }));
    console.log('déjà connues :', prev.size);
  } catch (e) { console.log('ancienne base ignorée :', e.message); }
}

const done = [], failed = [];
let count = 0;
await pool(cards, conc, async c => {
  const urls = Images.sources({ id: c.id, image: c.image }, SECOURS, LIMITLESS).map(s => s.low);
  try {
    if (!urls.length) throw new Error('aucun visuel');
    const old = prev.get(c.id);
    if (old && old.url === urls[0]) { done.push({ c, url: urls[0], vec: old.vec }); return; }
    let vec = null, url = null, last;
    for (const u of urls) {
      try { vec = Descriptor.make(await pixels(await get(u))); url = u; break; } catch (e) { last = e; }
    }
    if (!vec) throw last;
    done.push({ c, url, vec });
  } catch (e) { failed.push(c.id + ' ' + (c.name || '') + ' : ' + e.message); }
  if (++count % 1000 === 0) console.log(count + ' / ' + cards.length, 'échecs', failed.length);
});

done.sort((a, b) => a.c.id < b.c.id ? -1 : 1);
const head = Buffer.alloc(12); head.write('PKV1', 0, 'latin1'); head.writeUInt32LE(done.length, 4); head.writeUInt32LE(SIZE, 8);
const body = Buffer.alloc(done.length * SIZE);
done.forEach((d, i) => Buffer.from(d.vec.buffer, d.vec.byteOffset, SIZE).copy(body, i * SIZE));
fs.writeFileSync(out + '/cards.bin', Buffer.concat([head, body]));
const rel = u => (u.startsWith(TCGDEX) ? u.slice(TCGDEX.length).replace(/\/(low|high)\.webp$/, '') : 0);
fs.writeFileSync(out + '/meta.json', JSON.stringify({ v: 1, size: SIZE, n: done.length, built: new Date().toISOString(),
  cards: done.map(d => [d.c.id, d.c.name || '', d.c.localId || '', rel(d.url)]) }));
fs.writeFileSync(out + '/state.json', JSON.stringify(Object.fromEntries(done.map(d => [d.c.id, d.url]))));
fs.writeFileSync(out + '/version.json', JSON.stringify({ built: new Date().toISOString(), n: done.length, size: SIZE }));
fs.writeFileSync(out + '/echecs.txt', failed.sort().join('\n'));
console.log('indexées :', done.length, ' échecs :', failed.length, ' taille :', ((head.length + body.length) / 1e6).toFixed(1) + ' Mo');
