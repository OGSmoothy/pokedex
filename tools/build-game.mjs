// (Un User-Agent est envoyé : certaines API, comme Riftcodex, refusent les requêtes anonymes des serveurs GitHub.)
// Base d'empreintes des autres jeux : node build-game.mjs --game lor|op|rift|mtg --out dossier [--prev dossier] [--limit N]
// Même format que la base Pokémon (cards.bin « PKV1 » + meta.json) ; les images sont des adresses complètes.
import fs from 'node:fs';
import { Descriptor, sleep, get, pool, pixels, SIZE } from './common.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const game = arg('game'), out = arg('out', 'out/' + game), prevDir = arg('prev'), limit = +arg('limit', 0), conc = +arg('conc', 16);
fs.mkdirSync(out, { recursive: true });
const json = async (u, tries = 4) => JSON.parse((await get(u, tries, 60000)).toString());

const LISTS = {
  async lor() {
    const sets = (await json('https://api.lorcast.com/v0/sets')).results || [], res = [];
    for (const s of sets) {
      const list = await json('https://api.lorcast.com/v0/sets/' + encodeURIComponent(s.code) + '/cards'); await sleep(120);
      for (const c of Array.isArray(list) ? list : list.results || []) {
        const img = ((c.image_uris || {}).digital || {}).normal;
        if (img) res.push({ id: 'lor:' + c.id, name: c.version ? c.name + ' - ' + c.version : c.name, localId: c.collector_number, url: img });
      }
    }
    return res;
  },
  async op() {
    const O = 'https://optcgapi.com/api/', res = new Map();
    const add = list => { for (const c of list || []) { const k = c.card_image_id || c.card_set_id; if (k && c.card_image && !res.has(k)) res.set(k, { id: 'op:' + k, name: c.card_name, localId: c.card_set_id, url: c.card_image }); } };
    for (const s of await json(O + 'allSets/')) { add(await json(O + 'sets/' + s.set_id + '/')); await sleep(150); }
    for (const d of await json(O + 'allDecks/')) { add(await json(O + 'decks/' + d.structure_deck_id + '/')); await sleep(150); }
    add(await json(O + 'allPromos/'));
    return [...res.values()];
  },
  async rift() {
    const R = 'https://api.riftcodex.com/', res = new Map();
    for (const s of (await json(R + 'sets')).items || []) {
      let page = 1, pages = 1;
      do {
        const d = await json(R + 'cards?set_id=' + encodeURIComponent(s.set_id) + '&size=100&page=' + page); await sleep(150);
        pages = d.pages || 1; page++;
        for (const c of d.items || []) { const u = (c.media || {}).image_url; if (u && c.riftbound_id) res.set(c.riftbound_id, { id: 'rift:' + c.riftbound_id, name: c.name, localId: String(c.collector_number), url: u }); }
      } while (page <= pages);
    }
    return [...res.values()];
  },
  async mtg() {
    const res = [];
    let url = 'https://api.scryfall.com/cards/search?unique=prints&order=set&q=' + encodeURIComponent('game:paper lang:en');
    for (let i = 0; url; i++) {
      const d = await json(url); await sleep(110);
      for (const c of d.data || []) {
        const u = (c.image_uris || (c.card_faces && c.card_faces[0] && c.card_faces[0].image_uris) || {}).small;
        if (u) res.push({ id: 'mtg:' + c.id, name: c.name, localId: c.collector_number, url: u });
      }
      url = d.has_more ? d.next_page : null;
      if (i % 20 === 0) console.log('liste', res.length);
    }
    return res;
  }
};
if (!LISTS[game]) { console.error('jeu inconnu : ' + game); process.exit(1); }

let cards = (await LISTS[game]()).sort((a, b) => a.id < b.id ? -1 : 1);
if (limit) cards = cards.filter((_, i) => i % Math.ceil(cards.length / limit) === 0);
console.log('cartes connues :', cards.length);

const prev = new Map();
if (prevDir && fs.existsSync(prevDir + '/meta.json')) {
  try {
    const m = JSON.parse(fs.readFileSync(prevDir + '/meta.json', 'utf8')), raw = fs.readFileSync(prevDir + '/cards.bin');
    m.cards.forEach((c, i) => prev.set(c[0], { url: c[3], vec: new Int8Array(raw.buffer.slice(raw.byteOffset + 12 + i * SIZE, raw.byteOffset + 12 + (i + 1) * SIZE)) }));
    console.log('déjà connues :', prev.size);
  } catch (e) { console.log('ancienne base ignorée :', e.message); }
}

const done = [], failed = [];
let count = 0;
await pool(cards, conc, async c => {
  try {
    const old = prev.get(c.id);
    if (old && old.url === c.url) { done.push({ c, vec: old.vec }); return; }
    done.push({ c, vec: Descriptor.make(await pixels(await get(c.url, 3, 40000))) });
  } catch (e) { failed.push(c.id + ' ' + c.name + ' : ' + e.message); }
  if (++count % 1000 === 0) console.log(count + ' / ' + cards.length, 'échecs', failed.length);
});

done.sort((a, b) => a.c.id < b.c.id ? -1 : 1);
const head = Buffer.alloc(12); head.write('PKV1', 0, 'latin1'); head.writeUInt32LE(done.length, 4); head.writeUInt32LE(SIZE, 8);
const body = Buffer.alloc(done.length * SIZE);
done.forEach((d, i) => Buffer.from(d.vec.buffer, d.vec.byteOffset, SIZE).copy(body, i * SIZE));
fs.writeFileSync(out + '/cards.bin', Buffer.concat([head, body]));
const built = new Date().toISOString();
fs.writeFileSync(out + '/meta.json', JSON.stringify({ v: 1, size: SIZE, n: done.length, built, game, cards: done.map(d => [d.c.id, d.c.name || '', d.c.localId || '', d.c.url]) }));
fs.writeFileSync(out + '/state.json', JSON.stringify(Object.fromEntries(done.map(d => [d.c.id, d.c.url]))));
fs.writeFileSync(out + '/version.json', JSON.stringify({ built, n: done.length, size: SIZE }));
fs.writeFileSync(out + '/echecs.txt', failed.sort().join('\n'));
console.log('indexées :', done.length, ' échecs :', failed.length, ' taille :', ((head.length + body.length) / 1e6).toFixed(1) + ' Mo');
