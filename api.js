// Accès à TCGdex (base de cartes libre, sans clé, prix Cardmarket inclus).
// Le français d'abord ; l'anglais complète ce qui manque (sets, cartes, visuels).
(function () {
  'use strict';
  const BASE = 'https://api.tcgdex.net/v2/';
  const cache = new Map();

  async function get(path, { fresh = false, lang = 'fr' } = {}) {
    const key = lang + path;
    if (!fresh && cache.has(key)) return cache.get(key);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await fetch(BASE + lang + path, { signal: ctrl.signal, cache: fresh ? 'no-cache' : 'default' });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('Erreur du service de cartes (' + r.status + ')');
      const data = await r.json();
      cache.set(key, data);
      return data;
    } catch (e) {
      if (e.name === 'AbortError' || e instanceof TypeError) throw new Error('Service de cartes injoignable. Vérifiez la connexion.');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  // L'anglais est un complément : son échec ne doit jamais bloquer le français.
  const english = (path, opts) => get(path, { ...opts, lang: 'en' }).catch(() => undefined);
  // [français, anglais]. L'anglais vaut undefined s'il n'a pas pu être chargé.
  async function both(path, opts) {
    const en = english(path, opts);
    return [await get(path, opts), await en];
  }

  async function pool(items, size, fn) {
    const out = []; let i = 0;
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
    }));
    return out;
  }

  async function card(id, opts) {
    const path = '/cards/' + encodeURIComponent(id);
    const fr = await get(path, opts);
    if (fr && fr.image) return fr;
    const en = await english(path, opts);
    if (!fr) return en ? { ...en, lang: 'en' } : null;
    return en && en.image ? { ...fr, image: en.image } : fr;
  }

  const set = async id => Logic.mergeSet(...await both('/sets/' + encodeURIComponent(id)));

  const physical = list => list.filter(x => !Logic.isPocket(x.id));
  // Cartes répondant à une requête, dans les deux langues.
  const cards = async query => physical(Logic.mergeLists(...await both('/cards?' + query)));

  // Toutes les cartes d'un Pokémon du Pokédex national (numéro exact).
  const byDex = n => cards('dexId=eq:' + encodeURIComponent(n));

  // Candidats pour un numéro lu : toutes les éditions dont le total officiel correspond.
  async function findByNumber({ prefix, num, total }) {
    const wanted = Logic.normId(prefix + num);
    const same = c => Logic.normId(c.localId) === wanted;
    if (prefix) return (await cards('localId=' + encodeURIComponent(prefix + num))).filter(same);
    const [fr, en] = await both('/sets');
    const sets = Logic.mergeSets(fr, en).filter(s => !Logic.isPocket(s.id) && s.cardCount && s.cardCount.official === total);
    const found = await pool(sets, 5, async s => {
      const full = await set(s.id);
      return ((full && full.cards) || []).filter(same);
    });
    return found.flat();
  }

  async function search(name, number) {
    const parsed = Logic.parseNumbers(number)[0];
    if (parsed) {
      const list = await findByNumber(parsed);
      if (!name) return list;
      const named = list.filter(c => Logic.nameScore(name, c.name) >= 0.6);
      // Les cartes sans fiche française portent un nom anglais : on les propose si rien d'autre ne correspond.
      return named.length ? named : list.filter(c => c.lang === 'en');
    }
    const q = [];
    if (name) q.push('name=' + encodeURIComponent(name));
    if (number) q.push('localId=' + encodeURIComponent(number));
    if (!q.length) return [];
    const query = q.join('&');
    let list = name ? physical((await get('/cards?' + query)) || []) : await cards(query);
    // Aucun nom français : on essaie le nom anglais.
    if (name && !list.length) list = await cards(query);
    return number ? list.filter(c => Logic.normId(c.localId) === Logic.normId(number)) : list;
  }

  // Séries et leurs sets, du plus récent au plus ancien, sans le jeu mobile "Pocket".
  let seriesCache = null;
  async function series() {
    if (seriesCache) return seriesCache;
    const [fr, en] = await both('/series');
    let complete = en !== undefined;
    const list = Logic.mergeLists(fr, en).filter(s => s.id !== 'tcgp');
    const full = await pool(list, 5, async s => {
      const [a, b] = await both('/series/' + encodeURIComponent(s.id));
      if (b === undefined) complete = false;
      const base = a || b;
      return base && { ...base, sets: Logic.mergeSets(a && a.sets, b && b.sets) };
    });
    const out = full.filter(s => s && s.sets.length).reverse().map(s => ({ ...s, sets: s.sets.reverse() }));
    if (!out.length) throw new Error('Aucun set reçu du service de cartes.');
    // Une liste incomplète n'est pas gardée : elle sera redemandée à la prochaine ouverture.
    if (complete) seriesCache = out;
    return out;
  }

  // Taux dollar → euro (BCE via Frankfurter, sans clé). Sert seulement aux prix TCGplayer ; échec = pas de conversion.
  let rateCache = null;
  function rate() {
    if (!rateCache) {
      rateCache = (async () => {
        try {
          const saved = JSON.parse(localStorage.getItem('classeur.usd.v1'));
          if (saved && Date.now() - saved.t < 6 * 3600 * 1000) return saved.r;
        } catch {}
        try {
          const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 8000);
          const r = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR', { signal: ctrl.signal });
          const v = r.ok && (await r.json()).rates.EUR;
          if (!(v > 0)) return null;
          try { localStorage.setItem('classeur.usd.v1', JSON.stringify({ t: Date.now(), r: v })); } catch {}
          return v;
        } catch { return null; }
      })();
      rateCache.then(v => { if (v === null) rateCache = null; });
    }
    return rateCache;
  }

  window.Api = { byDex, card, set, series, findByNumber, search, pool, rate };
})();
