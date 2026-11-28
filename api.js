// Accès à TCGdex (base de cartes libre, sans clé, prix Cardmarket inclus).
(function () {
  'use strict';
  const BASE = 'https://api.tcgdex.net/v2/fr';
  const cache = new Map();

  async function get(path, { fresh = false } = {}) {
    if (!fresh && cache.has(path)) return cache.get(path);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await fetch(BASE + path, { signal: ctrl.signal, cache: fresh ? 'no-cache' : 'default' });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('Erreur du service de cartes (' + r.status + ')');
      const data = await r.json();
      cache.set(path, data);
      return data;
    } catch (e) {
      if (e.name === 'AbortError' || e instanceof TypeError) throw new Error('Service de cartes injoignable. Vérifiez la connexion.');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async function pool(items, size, fn) {
    const out = []; let i = 0;
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
    }));
    return out;
  }

  const card = (id, opts) => get('/cards/' + encodeURIComponent(id), opts);
  const set = id => get('/sets/' + encodeURIComponent(id));

  // Candidats pour un numéro lu : toutes les éditions dont le total officiel correspond.
  async function findByNumber({ prefix, num, total }) {
    const wanted = Logic.normId(prefix + num);
    if (prefix) {
      const list = (await get('/cards?localId=' + encodeURIComponent(prefix + num))) || [];
      return list.filter(c => Logic.normId(c.localId) === wanted);
    }
    const sets = ((await get('/sets')) || []).filter(s => s.cardCount && s.cardCount.official === total);
    const found = await pool(sets, 5, async s => {
      const full = await set(s.id);
      return ((full && full.cards) || []).filter(c => Logic.normId(c.localId) === wanted);
    });
    return found.flat();
  }

  async function search(name, number) {
    const parsed = Logic.parseNumbers(number)[0];
    if (parsed) {
      const list = await findByNumber(parsed);
      return name ? list.filter(c => Logic.nameScore(name, c.name) >= 0.6) : list;
    }
    const q = [];
    if (name) q.push('name=' + encodeURIComponent(name));
    if (number) q.push('localId=' + encodeURIComponent(number));
    if (!q.length) return [];
    const list = (await get('/cards?' + q.join('&'))) || [];
    return number ? list.filter(c => Logic.normId(c.localId) === Logic.normId(number)) : list;
  }

  // Séries et leurs sets, du plus récent au plus ancien. Le jeu mobile "Pocket" (cartes numériques) est écarté.
  let seriesCache = null;
  async function series() {
    if (seriesCache) return seriesCache;
    const list = ((await get('/series')) || []).filter(s => s.id !== 'tcgp');
    const full = await pool(list, 5, s => get('/series/' + encodeURIComponent(s.id)));
    const out = full.filter(s => s && s.sets && s.sets.length).reverse().map(s => ({ ...s, sets: s.sets.slice().reverse() }));
    if (!out.length) throw new Error('Aucun set reçu du service de cartes.');
    return (seriesCache = out);
  }

  window.Api = { card, set, series, findByNumber, search, pool };
})();
