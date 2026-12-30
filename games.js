// Autres jeux de cartes : Magic, Lorcana, One Piece, Riftbound.
// Chaque jeu est ramené à la forme TCGdex (id, localId, name, image, set, variants, pricing…) pour que la fiche,
// la collection, les envies et l'échange fonctionnent sans changement. Identifiants préfixés : « mtg: », « lor: », « op: », « rift: ».
(function (root) {
  'use strict';
  const GAMES = [
    { id: 'pokemon', name: 'Pokémon', prefix: '', color: '#e8a400' },
    { id: 'mtg', name: 'Magic', prefix: 'mtg:', color: '#8a5cf6' },
    { id: 'lorcana', name: 'Lorcana', prefix: 'lor:', color: '#2f7de1' },
    { id: 'onepiece', name: 'One Piece', prefix: 'op:', color: '#e5484d' },
    { id: 'riftbound', name: 'Riftbound', prefix: 'rift:', color: '#14b8a6' }
  ];
  const gameOf = id => { const g = GAMES.find(x => x.prefix && String(id).startsWith(x.prefix)); return g ? g.id : 'pokemon'; };
  const rawId = id => { const g = GAMES.find(x => x.prefix && String(id).startsWith(x.prefix)); return g ? String(id).slice(g.prefix.length) : String(id); };
  const colorOf = id => (GAMES.find(g => g.id === gameOf(id)) || GAMES[0]).color;
  const nameOf = id => (GAMES.find(g => g.id === id) || GAMES[0]).name;
  const NOTES = {
    pokemon: '',
    mtg: 'Magic : cartes et visuels Scryfall, prix Cardmarket (euros) et TCGplayer.',
    lorcana: 'Lorcana : cartes et visuels Lorcast, prix TCGplayer (dollars convertis).',
    onepiece: 'One Piece (version anglaise) : cartes et visuels optcgapi, prix TCGplayer (dollars convertis).',
    riftbound: 'Riftbound : cartes et visuels Riftcodex, prix TCGplayer (dollars convertis) mis à jour chaque jour.'
  };
  // Pour les autres jeux, la version « reverse » est la version brillante (foil).
  const finishName = (finish, id) => finish === 'reverse' && gameOf(id) !== 'pokemon' ? 'Foil' : null;

  const cache = new Map();
  async function get(url, { fresh = false } = {}) {
    if (!fresh && cache.has(url)) return cache.get(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('Erreur du service de cartes (' + r.status + ')');
      const data = await r.json();
      cache.set(url, data);
      return data;
    } catch (e) {
      if (e.name === 'AbortError' || e instanceof TypeError) throw new Error('Service de cartes injoignable. Vérifiez la connexion.');
      throw e;
    } finally { clearTimeout(timer); }
  }

  const num = v => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && isFinite(n) && n > 0 ? n : null; };
  const now = () => new Date().toISOString();
  const cap = s => s ? String(s).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : '';
  function pricing({ eur, eurFoil, usd, usdFoil }) {
    const out = {};
    if (num(eur) || num(eurFoil)) {
      out.cardmarket = { unit: 'EUR', updated: now() };
      if (num(eur)) out.cardmarket.trend = num(eur);
      if (num(eurFoil)) out.cardmarket['trend-holo'] = num(eurFoil);
    }
    if (num(usd) || num(usdFoil)) {
      out.tcgplayer = { unit: 'USD', updated: now() };
      if (num(usd)) out.tcgplayer.normal = { marketPrice: num(usd) };
      if (num(usdFoil)) out.tcgplayer['reverse-holofoil'] = { marketPrice: num(usdFoil) };
    }
    return out;
  }
  const extra = rows => rows.filter(r => r[1] !== null && r[1] !== undefined && r[1] !== '');

  // ---------------------------------------------------------------- Magic (Scryfall)
  const SCRY = 'https://api.scryfall.com/';
  const mtg = {
    img(c) { return (c.image_uris || (c.card_faces && c.card_faces[0] && c.card_faces[0].image_uris) || {}).normal || null; },
    brief(c, game) { return { id: 'mtg:' + c.id, localId: c.collector_number, name: c.printed_name || c.name, image: mtg.img(c), game }; },
    full(c) {
      const finishes = c.finishes || [];
      const normal = finishes.includes('nonfoil'), foil = finishes.includes('foil') || finishes.includes('etched');
      const p = c.prices || {};
      const faces = c.card_faces || [];
      return {
        game: 'mtg', id: 'mtg:' + c.id, localId: c.collector_number, name: c.name, image: mtg.img(c), rarity: cap(c.rarity), category: c.type_line,
        illustrator: c.artist, description: c.oracle_text || (faces[0] && faces[0].oracle_text) || '',
        set: { id: 'mtg:' + c.set, name: c.set_name, cardCount: { official: 0, total: 0 } },
        variants: { normal: normal || !foil, holo: false, reverse: foil },
        pricing: pricing({ eur: p.eur, eurFoil: p.eur_foil || p.eur_etched, usd: p.usd, usdFoil: p.usd_foil || p.usd_etched }),
        extra: extra([['Coût', c.mana_cost], ['Langue', c.lang && c.lang.toUpperCase()]]),
        links: { cardmarket: (c.purchase_uris || {}).cardmarket, tcgplayer: (c.purchase_uris || {}).tcgplayer, search: 'https://www.cardmarket.com/fr/Magic/Products/Search?searchString=' }
      };
    },
    async series() {
      const d = await get(SCRY + 'sets');
      const keep = (d.data || []).filter(s => !s.digital && !['token', 'memorabilia', 'minigame', 'vanguard'].includes(s.set_type) && s.card_count > 0);
      const byYear = new Map();
      for (const s of keep.sort((a, b) => String(b.released_at).localeCompare(String(a.released_at)))) {
        const y = String(s.released_at || '').slice(0, 4) || 'Autres';
        if (!byYear.has(y)) byYear.set(y, []);
        byYear.get(y).push({ id: 'mtg:' + s.code, name: s.name, releaseDate: s.released_at, cardCount: { official: s.card_count, total: s.card_count }, logo: null, icon: s.icon_svg_uri });
      }
      return [...byYear].map(([y, sets]) => ({ id: 'mtg-' + y, name: y, sets }));
    },
    async set(code) {
      const sets = await mtg.series(), s = sets.flatMap(x => x.sets).find(x => x.id === 'mtg:' + code) || { id: 'mtg:' + code, name: code.toUpperCase() };
      let url = SCRY + 'cards/search?order=set&unique=prints&q=' + encodeURIComponent('e:' + code), cards = [];
      for (let i = 0; url && i < 8; i++) { const d = await get(url); cards = cards.concat(d.data || []); url = d.has_more ? d.next_page : null; }
      return { ...s, cards: cards.map(c => mtg.brief(c)) };
    },
    async card(id, o) { const c = await get(SCRY + 'cards/' + encodeURIComponent(id), o); return c && mtg.full(c); },
    async search(name, number) {
      const q = [name ? name : '', number ? 'cn:' + number : ''].filter(Boolean).join(' ');
      if (!q) return [];
      const d = await get(SCRY + 'cards/search?unique=prints&order=released&dir=desc&q=' + encodeURIComponent(q));
      return ((d && d.data) || []).slice(0, 60).map(c => ({ ...mtg.brief(c), set: { name: c.set_name } }));
    }
  };

  // ---------------------------------------------------------------- Lorcana (Lorcast)
  const LOR = 'https://api.lorcast.com/v0/';
  const lor = {
    img(c) { return ((c.image_uris || {}).digital || {}).normal || null; },
    title(c) { return c.version ? c.name + ' - ' + c.version : c.name; },
    full(c) {
      const p = c.prices || {};
      return {
        game: 'lorcana', id: 'lor:' + c.id, localId: c.collector_number, name: lor.title(c), image: lor.img(c), rarity: cap(c.rarity),
        category: (c.type || []).join(', '), illustrator: (c.illustrators || [])[0], description: c.text || '',
        set: { id: 'lor:' + (c.set || {}).code, name: (c.set || {}).name, cardCount: { official: 0, total: 0 } },
        variants: { normal: p.usd !== null && p.usd !== undefined || p.usd_foil === undefined, holo: false, reverse: num(p.usd_foil) !== null },
        pricing: pricing({ usd: p.usd, usdFoil: p.usd_foil }),
        extra: extra([['Encre', c.ink], ['Coût', c.cost], ['Force', c.strength], ['Volonté', c.willpower], ['Lore', c.lore]]),
        links: { tcgplayer: (c.purchase_uris || {}).tcgplayer, search: 'https://www.cardmarket.com/fr/Lorcana/Products/Search?searchString=' }
      };
    },
    async series() {
      const d = await get(LOR + 'sets');
      const sets = ((d && d.results) || []).slice().sort((a, b) => String(b.released_at).localeCompare(String(a.released_at)))
        .map(s => ({ id: 'lor:' + s.code, name: s.name, releaseDate: s.released_at, cardCount: { official: 0, total: 0 } }));
      return [{ id: 'lor', name: 'Disney Lorcana', sets }];
    },
    async set(code) {
      const s = (await lor.series())[0].sets.find(x => x.id === 'lor:' + code) || { id: 'lor:' + code, name: code };
      const list = await get(LOR + 'sets/' + encodeURIComponent(code) + '/cards');
      const cards = (Array.isArray(list) ? list : (list && list.results) || []).map(c => ({ id: 'lor:' + c.id, localId: c.collector_number, name: lor.title(c), image: lor.img(c) }));
      return { ...s, cardCount: { official: cards.length, total: cards.length }, cards };
    },
    async card(id, o) { const c = await get(LOR + 'cards/' + encodeURIComponent(id), o); return c && lor.full(c); },
    async search(name, number) {
      const q = [name, number ? 'number:' + number : ''].filter(Boolean).join(' ');
      if (!q) return [];
      const d = await get(LOR + 'cards/search?q=' + encodeURIComponent(q));
      return ((d && d.results) || []).slice(0, 60).map(c => ({ id: 'lor:' + c.id, localId: c.collector_number, name: lor.title(c), image: lor.img(c), set: { name: (c.set || {}).name } }));
    }
  };

  // ---------------------------------------------------------------- One Piece (optcgapi)
  const OPT = 'https://optcgapi.com/api/';
  const op = {
    id: c => c.card_image_id || c.card_set_id,
    brief: c => ({ id: 'op:' + op.id(c), localId: c.card_set_id, name: c.card_name, image: c.card_image }),
    full(c) {
      return {
        game: 'onepiece', id: 'op:' + op.id(c), localId: c.card_set_id, name: c.card_name, image: c.card_image, rarity: c.rarity, category: c.card_type,
        description: c.card_text || '',
        set: { id: 'op:' + c.set_id, name: c.set_name, cardCount: { official: 0, total: 0 } },
        variants: { normal: true, holo: false, reverse: false },
        pricing: pricing({ usd: c.market_price }),
        extra: extra([['Couleur', c.card_color], ['Coût', c.card_cost], ['Puissance', c.card_power], ['Vie', c.life], ['Attribut', c.attribute], ['Famille', c.sub_types]]),
        links: { search: 'https://www.cardmarket.com/fr/OnePiece/Products/Search?searchString=' }
      };
    },
    async series() {
      const [sets, decks] = await Promise.all([get(OPT + 'allSets/'), get(OPT + 'allDecks/')]);
      const list = (sets || []).map(s => ({ id: 'op:' + s.set_id, name: s.set_name + ' [' + s.set_id + ']', cardCount: { official: 0, total: 0 } })).reverse();
      const sd = (decks || []).map(d => ({ id: 'op:' + d.structure_deck_id, name: d.structure_deck_name, cardCount: { official: 0, total: 0 } })).reverse();
      return [{ id: 'op-sets', name: 'Boosters et extensions', sets: list }, { id: 'op-st', name: 'Decks de départ', sets: sd },
        { id: 'op-promo', name: 'Promotions', sets: [{ id: 'op:promo', name: 'Cartes promotionnelles', cardCount: { official: 0, total: 0 } }] }];
    },
    async set(code) {
      const url = code === 'promo' ? OPT + 'allPromos/' : /^ST-/.test(code) ? OPT + 'decks/' + code + '/' : OPT + 'sets/' + code + '/';
      const list = (await get(url)) || [];
      const s = (await op.series()).flatMap(x => x.sets).find(x => x.id === 'op:' + code) || { id: 'op:' + code, name: code };
      const seen = new Set(), cards = [];
      for (const c of list) { const k = op.id(c); if (!seen.has(k)) { seen.add(k); cards.push(op.brief(c)); } }
      return { ...s, cardCount: { official: cards.length, total: cards.length }, cards };
    },
    async card(id, o) {
      const base = String(id).split('_')[0];
      const list = await get(OPT + 'sets/card/' + encodeURIComponent(base) + '/', o);
      const c = (list || []).find(x => op.id(x) === id) || (list || [])[0];
      return c && op.full(c);
    },
    async search(name, number) {
      const all = (await get(OPT + 'allSetCards/')) || [];
      const n = String(name || '').toLowerCase().trim(), k = String(number || '').toLowerCase().replace(/\s/g, '');
      return all.filter(c => (!n || String(c.card_name).toLowerCase().includes(n)) && (!k || String(c.card_set_id).toLowerCase().replace('-', '').includes(k.replace('-', ''))))
        .slice(0, 60).map(c => ({ ...op.brief(c), set: { name: c.set_name } }));
    }
  };

  // ---------------------------------------------------------------- Riftbound (Riftcodex)
  const RIFT = 'https://api.riftcodex.com/';
  // Prix TCGplayer de Riftbound : fichier mis à jour chaque jour par une tâche GitHub (branche prix-data).
  const RIFT_PRICES = 'https://raw.githubusercontent.com/OGSmoothy/pokedex/prix-data/rift-prix.json';
  let riftPrices = null;
  const loadRiftPrices = () => riftPrices || (riftPrices = fetch(RIFT_PRICES, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null));
  const rift = {
    full(c, prices) {
      const cl = c.classification || {}, a = c.attributes || {}, m = c.media || {}, s = c.set || {};
      return {
        game: 'riftbound', id: 'rift:' + c.riftbound_id, localId: String(c.collector_number), name: c.name, image: m.image_url || null, rarity: cl.rarity, category: [cl.supertype, cl.type].filter(Boolean).join(' '),
        illustrator: m.artist, description: (c.text || {}).plain || '',
        set: { id: 'rift:' + String(s.set_id || '').toLowerCase(), name: s.label, cardCount: { official: 0, total: 0 } },
        variants: { normal: true, holo: false, reverse: false }, pricing: {},
        extra: extra([['Domaine', (cl.domain || []).join(', ')], ['Énergie', a.energy], ['Puissance', a.power], ['Might', a.might]]),
        links: { tcgplayer: c.tcgplayer_id ? 'https://www.tcgplayer.com/product/' + c.tcgplayer_id : null, search: 'https://www.cardmarket.com/fr/Riftbound/Products/Search?searchString=' }
      };
    },
    brief: c => ({ id: 'rift:' + c.riftbound_id, localId: String(c.collector_number), name: c.name, image: (c.media || {}).image_url || null }),
    async series() {
      const d = await get(RIFT + 'sets');
      const sets = ((d && d.items) || []).slice().sort((a, b) => String(b.published_on).localeCompare(String(a.published_on)))
        .map(s => ({ id: 'rift:' + s.set_id.toLowerCase(), name: s.name, releaseDate: s.published_on, cardCount: { official: s.card_count, total: s.card_count } }));
      return [{ id: 'rift', name: 'Riftbound', sets }];
    },
    async set(code) {
      const s = (await rift.series())[0].sets.find(x => x.id === 'rift:' + code) || { id: 'rift:' + code, name: code };
      let cards = [], page = 1, pages = 1;
      do { const d = await get(RIFT + 'cards?set_id=' + encodeURIComponent(code) + '&size=100&page=' + page); cards = cards.concat((d && d.items) || []); pages = (d && d.pages) || 1; page++; } while (page <= pages && page < 8);
      return { ...s, cards: cards.map(rift.brief) };
    },
    async card(id, o) {
      const d = await get(RIFT + 'cards/riftbound/' + encodeURIComponent(id), o);
      const list = (Array.isArray(d) ? d : d && d.items ? d.items : d ? [d] : []).filter(x => x && x.riftbound_id);
      const c = list.find(x => String(x.riftbound_id).toLowerCase() === String(id).toLowerCase()) || list[0];
      if (!c) return null;
      const full = rift.full(c), pr = await loadRiftPrices(), e = pr && pr.p && pr.p[c.tcgplayer_id];
      if (e) {
        full.pricing = pricing({ usd: e[0], usdFoil: e[1] });
        full.variants = { normal: num(e[0]) !== null || num(e[1]) === null, holo: false, reverse: num(e[1]) !== null };
        if (full.pricing.tcgplayer) full.pricing.tcgplayer.updated = pr.updated;
      }
      return full;
    },
    async search(name, number) {
      if (!name) return [];
      const d = await get(RIFT + 'cards/name?fuzzy=' + encodeURIComponent(name));
      return ((d && d.items) || []).slice(0, 60).filter(c => !number || String(c.collector_number) === String(number)).map(c => ({ ...rift.brief(c), set: { name: (c.set || {}).label } }));
    }
  };

  const ADAPTERS = { mtg, lorcana: lor, onepiece: op, riftbound: rift };
  const adapter = game => ADAPTERS[game] || null;

  // Jeu choisi (partagé entre la galerie TCG et la recherche).
  let cur = 'pokemon'; const listeners = [];
  try { const v = localStorage.getItem('classeur.game.v1'); if (GAMES.some(g => g.id === v)) cur = v; } catch {}
  const current = () => cur;
  function setCurrent(id) {
    if (!GAMES.some(g => g.id === id) || id === cur) return;
    cur = id; try { localStorage.setItem('classeur.game.v1', id); } catch {}
    listeners.forEach(f => f(id));
  }
  const onChange = f => listeners.push(f);

  // Filtre d'affichage des « mes cartes » (accueil et collection) : 'all' ou un jeu.
  let view = 'all'; const viewListeners = [];
  try { const v = localStorage.getItem('classeur.vuejeu.v1'); if (GAMES.some(g => g.id === v)) view = v; } catch {}
  const getView = () => view;
  function setView(id) {
    if (id !== 'all' && !GAMES.some(g => g.id === id)) return;
    if (id === view) return;
    view = id; try { localStorage.setItem('classeur.vuejeu.v1', id); } catch {}
    viewListeners.forEach(f => f(id));
  }
  const onView = f => viewListeners.push(f);
  const inView = c => view === 'all' || gameOf(c.id) === view;
  // Valeur et nombre de cartes par jeu (seuls les jeux présents), du plus précieux au moins précieux.
  function breakdown(list) {
    const m = new Map();
    for (const c of list) {
      const id = gameOf(c.id), e = m.get(id) || { id, name: nameOf(id), color: colorOf(c.id), value: 0, count: 0, unique: 0 };
      e.value += (c.price || 0) * c.qty; e.count += c.qty; e.unique++; m.set(id, e);
    }
    const out = [...m.values()].sort((a, b) => b.value - a.value || GAMES.findIndex(x => x.id === a.id) - GAMES.findIndex(x => x.id === b.id));
    const total = out.reduce((s, e) => s + e.value, 0);
    out.forEach(e => { e.share = total > 0 ? e.value / total : 0; });
    return out;
  }
  // Valeur par jeu, pour l'historique : { pokemon: 12.5, mtg: 3 }.
  function valuesByGame(list) {
    const o = {};
    for (const e of breakdown(list)) o[e.id] = Math.round(e.value * 100) / 100;
    return o;
  }

  const api = {
    current, setCurrent, onChange, getView, setView, onView, inView, breakdown, valuesByGame, colorOf,
    GAMES, NOTES, gameOf, rawId, nameOf, finishName, adapter,
    series: game => ADAPTERS[game].series(),
    set: id => ADAPTERS[gameOf(id)].set(rawId(id)),
    card: (id, o) => ADAPTERS[gameOf(id)].card(rawId(id), o),
    search: (game, name, number) => ADAPTERS[game].search(name, number)
  };
  root.Games = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
