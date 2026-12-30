// Prix TCGplayer de Riftbound (via tcgcsv.com) : { updated, p: { productId: [normal, foil] } } (dollars).
import { writeFileSync, mkdirSync } from 'node:fs';
const get = async u => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: { 'User-Agent': 'pokedex-prix/1.0 (+https://github.com/OGSmoothy/pokedex)', Accept: 'application/json' } }); if (r.ok) return r.json(); console.error(r.status, u); } catch (e) { console.error(String(e), u); } await new Promise(r => setTimeout(r, 1500 * (i + 1))); } return null; };
const out = process.argv[2] || 'out';
const cats = await get('https://tcgcsv.com/tcgplayer/categories');
const cat = ((cats && cats.results) || []).find(c => /riftbound/i.test(c.name) || /riftbound/i.test(c.displayName || ''));
if (!cat) { console.error('Catégorie Riftbound introuvable'); process.exit(1); }
const groups = ((await get(`https://tcgcsv.com/tcgplayer/${cat.categoryId}/groups`)) || {}).results || [];
const p = {}; let n = 0;
for (const g of groups) {
  const d = await get(`https://tcgcsv.com/tcgplayer/${cat.categoryId}/${g.groupId}/prices`);
  for (const x of (d && d.results) || []) {
    const v = x.marketPrice ?? x.midPrice; if (!(v > 0)) continue;
    const e = p[x.productId] || (p[x.productId] = [null, null]);
    if (/foil/i.test(x.subTypeName || '')) e[1] = v; else e[0] = v;
    n++;
  }
}
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/rift-prix.json`, JSON.stringify({ updated: new Date().toISOString(), category: cat.categoryId, p }));
console.log('groupes', groups.length, 'prix', n);
