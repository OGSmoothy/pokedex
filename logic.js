// Logique pure : lecture du numéro, comparaison des noms, prix. Testable sans navigateur.
(function (root) {
  'use strict';

  // Confusions fréquentes de l'OCR, appliquées uniquement aux zones censées être des chiffres.
  const fixDigits = s => s.replace(/[OoQD]/g, '0').replace(/[Il|!i]/g, '1').replace(/[Zz]/g, '2').replace(/S/g, '5').replace(/B/g, '8');
  const D = '[0-9OoQDIl|!iZzSB]';
  const NUMBER_RE = new RegExp('(?:(TG|GG|SV|RC|SH)\\s?)?(' + D + '{1,3})\\s*[\\/⁄]\\s*(?:(TG|GG|SV|RC|SH)\\s?)?(' + D + '{2,3})(?![0-9])', 'g');

  function parseNumbers(text) {
    const out = [];
    for (const m of String(text || '').matchAll(NUMBER_RE)) {
      // Au moins un vrai chiffre de chaque côté, sinon c'est un mot.
      if (!/\d/.test(m[2]) || !/\d/.test(m[4])) continue;
      const prefix = m[1] || m[3] || '';
      const num = fixDigits(m[2]);
      const total = parseInt(fixDigits(m[4]), 10);
      if (!/^\d+$/.test(num) || !total || !parseInt(num, 10)) continue;
      if (!out.some(o => o.prefix === prefix && o.num === num && o.total === total)) out.push({ prefix, num, total });
    }
    return out;
  }

  // "025" et "25" désignent la même carte ; "TG05" et "TG5" aussi.
  const normId = id => String(id).toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');

  const normName = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // Meilleure ressemblance (0 à 1) entre le nom et n'importe quel passage du texte lu.
  function nameScore(name, text) {
    const n = normName(name), t = normName(text);
    if (!n || !t) return 0;
    let prev = new Array(t.length + 1).fill(0);
    for (let i = 1; i <= n.length; i++) {
      const cur = [i];
      for (let j = 1; j <= t.length; j++) {
        cur[j] = Math.min(prev[j - 1] + (n[i - 1] === t[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
      }
      prev = cur;
    }
    return Math.max(0, 1 - Math.min(...prev) / n.length);
  }

  const positive = v => (typeof v === 'number' && v > 0 ? v : null);

  // finish : 'normal', 'holo' ou 'reverse'. Les champs "-holo" servent à la reverse.
  // Pour une carte qui n'existe qu'en holo, le prix principal s'applique.
  // Prix Cardmarket : fiche principale, sinon version sans tampon (ex. sans « 1re édition »).
  function cardmarketOf(card) {
    const top = card.pricing && card.pricing.cardmarket;
    if (top) return top;
    const v = (card.variants_detailed || []).find(x => !x.stamp && x.pricing && x.pricing.cardmarket);
    return v ? v.pricing.cardmarket : null;
  }

  // Dernier recours : TCGplayer (dollars), converti en euros avec le taux fourni.
  function tcgplayerPrice(card, finish, rate) {
    const tp = card.pricing && card.pricing.tcgplayer;
    if (!tp || !(rate > 0)) return null;
    const wanted = { normal: ['normal', 'unlimited'], holo: ['holofoil', 'unlimited-holofoil'], reverse: ['reverse-holofoil'] }[finish] || [];
    const keys = Object.keys(tp).filter(k => tp[k] && typeof tp[k] === 'object' && !k.startsWith('1st-edition'));
    const k = wanted.find(w => keys.includes(w)) || (finish === 'reverse' ? null : keys[0]);
    const e = k && tp[k];
    const market = e && (positive(e.marketPrice) || positive(e.midPrice));
    if (!market) return null;
    const eur = x => { const n = positive(x); return n === null ? null : Math.round(n * rate * 100) / 100; };
    return { value: eur(market), trend: eur(market), low: eur(e.lowPrice), avg30: null, updated: tp.updated || null, source: 'tcgplayer' };
  }

  // Prix Cardmarket seul, sans repli : { value, trend, low, avg30, updated, source } ou null.
  function cardmarketPrice(card, finish) {
    const cm = card && cardmarketOf(card);
    if (!cm) return null;
    const pick = suffix => ({
      trend: positive(cm['trend' + suffix]),
      low: positive(cm['low' + suffix]),
      avg30: positive(cm['avg30' + suffix])
    });
    let p = pick(finish === 'reverse' ? '-holo' : '');
    const empty = x => x.trend === null && x.low === null && x.avg30 === null;
    if (empty(p) && finish === 'holo') p = pick('-holo');
    if (empty(p)) return null;
    const value = p.trend !== null ? p.trend : (p.avg30 !== null ? p.avg30 : p.low);
    return { value, trend: p.trend, low: p.low, avg30: p.avg30, updated: cm.updated || null, source: 'cardmarket' };
  }

  // rate : taux dollar → euro (facultatif, sert seulement quand Cardmarket n'a rien).
  function priceFor(card, finish, rate) {
    if (!card) return null;
    return cardmarketPrice(card, finish) || tcgplayerPrice(card, finish, rate);
  }

  // Les deux places de marché connues de la base, côte à côte (euros).
  // gap : écart en % du prix TCGplayer par rapport à Cardmarket, quand les deux existent.
  function compareMarkets(card, finish, rate) {
    const cardmarket = cardmarketPrice(card, finish), tcgplayer = card ? tcgplayerPrice(card, finish, rate) : null;
    let cheaper = null;
    if (cardmarket && tcgplayer) {
      const a = cardmarket.value, b = tcgplayer.value;
      if (Math.abs(a - b) > Math.max(0.05, Math.min(a, b) * 0.02)) cheaper = a < b ? 'cardmarket' : 'tcgplayer';
    }
    return { cardmarket, tcgplayer, cheaper };
  }

  function finishesOf(card) {
    const v = (card && card.variants) || {};
    const list = ['normal', 'holo', 'reverse'].filter(k => v[k]);
    return list.length ? list : ['normal'];
  }

  // Zone de brillance d'une version : 'none', 'art' (illustration), 'reverse' (tout sauf l'illustration) ou 'full'.
  // C'est une approximation : la base de cartes ne fournit pas le motif exact de chaque impression.
  function foilFor(card, finish) {
    const r = normName(card && card.rarity);
    if (finish === 'reverse') return 'reverse';
    if (/ultra|illustration|secr|hyper|double|magnifique|chromatique|shiny|arcenciel|radieu|amazing|incroyable|vmax|vstar|holorarev|fullart|megaattack|legende/.test(r)) return 'full';
    if (finish === 'holo') return card && card.category === 'Dresseur' ? 'full' : 'art';
    return 'none';
  }

  function csvCell(v) {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // évite l'exécution de formules dans un tableur
    return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  // La vidéo est un recadrage centré de la photo : place une zone de la vidéo sur la photo.
  // "wider" > 1 quand la photo couvre un champ plus large que la vidéo (zoom ignoré par la prise de vue).
  function mapToPhoto(rect, video, photo, wider = 1) {
    const k = Math.min(photo.width / video.width, photo.height / video.height) / wider;
    return {
      x: (photo.width - video.width * k) / 2 + rect.x * k,
      y: (photo.height - video.height * k) / 2 + rect.y * k,
      width: rect.width * k,
      height: rect.height * k
    };
  }

  // Ressemblance de deux images en niveaux de gris (1 = identiques), insensible à la luminosité.
  function correlation(a, b) {
    const n = Math.min(a.length, b.length);
    let ma = 0, mb = 0;
    for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
  }

  // Le jeu mobile "Pocket" : des cartes numériques, absentes d'une collection réelle.
  const isPocket = id => /^([AB]\d[a-z]?|P-[AB])(-|$)/.test(String(id));

  // Complète une liste française avec les éléments qui n'existent qu'en anglais (marqués lang: 'en'),
  // chacun placé après son voisin pour garder l'ordre chronologique.
  function mergeLists(fr, en, keep) {
    const out = (fr || []).slice(), seen = new Set(out.map(x => x.id));
    let after = null;
    for (const e of en || []) {
      if (seen.has(e.id)) { after = e.id; continue; }
      if (keep && !keep(e, seen)) continue;
      out.splice(after === null ? 0 : out.findIndex(x => x.id === after) + 1, 0, { ...e, lang: 'en' });
      seen.add(e.id); after = e.id;
    }
    return out;
  }

  // Ce qui manque à la fiche française d'un set ou d'une série et que l'anglaise possède.
  function completed(fr, en) {
    const out = { ...fr };
    if (en.logo && !out.logo) out.logo = en.logo;
    const a = fr.cardCount, b = en.cardCount;
    if (a && b && b.total > a.total) out.cardCount = { ...a, total: b.total };
    return out;
  }

  function mergeSet(fr, en) {
    if (!fr) return en ? { ...en, lang: 'en', cards: (en.cards || []).map(c => ({ ...c, lang: 'en' })) } : null;
    if (!en) return fr;
    const other = new Map((en.cards || []).map(c => [c.id, c]));
    const cards = mergeLists(fr.cards, en.cards).map(c => {
      const e = other.get(c.id);
      return !c.image && e && e.image ? { ...c, image: e.image } : c;
    });
    const out = completed(fr, en);
    out.cards = cards;
    if (out.cardCount && cards.length > out.cardCount.total) out.cardCount = { ...out.cardCount, total: cards.length };
    return out;
  }

  // Sets d'une série. Un set anglais est ignoré quand sa version propre à la France existe ("2018sm-fr").
  function mergeSets(fr, en) {
    const other = new Map((en || []).map(s => [s.id, s]));
    const list = (fr || []).map(s => other.has(s.id) ? completed(s, other.get(s.id)) : s);
    return mergeLists(list, en, (s, seen) => !seen.has(s.id + '-fr') && !isPocket(s.id));
  }

  // ---------- Suivi des prix, tris, envies ----------
  const DAY = 86400000;
  const round2 = x => Math.round(x * 100) / 100;

  // Historique d'une carte : [[date, prix], …]. Un point seulement si le prix change
  // ou si le dernier a plus de 20 h ; 90 points au plus.
  function recordPrice(hist, t, v) {
    const h = Array.isArray(hist) ? hist.slice() : [];
    if (!(v > 0)) return h;
    const last = h[h.length - 1];
    if (last && last[1] === v && t - last[0] < 20 * 3600000) return h;
    h.push([t, v]);
    return h.length > 90 ? h.slice(h.length - 90) : h;
  }

  // Variation du prix d'une carte sur `days` jours : { value, percent } ou null.
  function deltaOf(c, now, days) {
    const h = c && c.hist;
    if (!h || h.length < 2 || !(c.price > 0)) return null;
    const limit = now - (days || 7) * DAY;
    let base = null;
    for (const p of h) if (p[0] <= limit) base = p;
    // Historique plus court que la période : on part du premier relevé, s'il date d'au moins une heure.
    if (!base) base = h[0][0] < now - 3600000 ? h[0] : null;
    if (!base || !(base[1] > 0)) return null;
    const value = round2(c.price - base[1]);
    if (Math.abs(value) < 0.005) return null;
    return { value, percent: value / base[1] * 100, from: base[0] };
  }

  // Plus fortes hausses et baisses (par impact en euros, quantité comprise).
  function movers(list, now, days, size) {
    const items = [];
    for (const c of list) { const d = deltaOf(c, now, days); if (d) items.push({ card: c, ...d, impact: d.value * (c.qty || 1) }); }
    const n = size || 3;
    return {
      up: items.filter(x => x.value > 0).sort((a, b) => b.impact - a.impact).slice(0, n),
      down: items.filter(x => x.value < 0).sort((a, b) => a.impact - b.impact).slice(0, n),
      total: round2(items.reduce((s, x) => s + x.impact, 0))
    };
  }

  // Tri à plat de la collection : 'valeur', 'recent' ou 'variation'.
  function sortCards(list, mode, now) {
    const out = list.slice();
    const worth = c => (c.price || 0) * c.qty;
    if (mode === 'valeur') out.sort((a, b) => worth(b) - worth(a) || a.name.localeCompare(b.name, 'fr'));
    else if (mode === 'recent') out.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0) || a.name.localeCompare(b.name, 'fr'));
    else if (mode === 'variation') {
      const move = c => { const d = deltaOf(c, now, 7); return d ? Math.abs(d.value) * c.qty : -1; };
      out.sort((a, b) => move(b) - move(a) || a.name.localeCompare(b.name, 'fr'));
    }
    return out;
  }

  // Raretés qui méritent une petite fête à l'ajout.
  const isRare = rarity => /ultra|illustration|secr|hyper|double|magnifique|chromatique|shiny|arcenciel|radieu|amazing|incroyable|vmax|vstar|fullart|legende/.test(normName(rarity));

  // Une envie est « atteinte » quand son prix passe sous le budget fixé.
  const wishHit = w => !!w && typeof w.target === 'number' && w.target > 0 && typeof w.price === 'number' && w.price <= w.target;

  // « il y a 2 min », « il y a 3 h »…
  function ago(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 45) return 'à l’instant';
    if (s < 3600) return 'il y a ' + Math.max(1, Math.round(s / 60)) + ' min';
    if (s < 86400) return 'il y a ' + Math.round(s / 3600) + ' h';
    return 'il y a ' + Math.round(s / 86400) + ' j';
  }


  // ---------- Langues, Pokédex par région, badges, échange ----------
  const LANGS = [['fr', 'Français'], ['en', 'Anglais'], ['ja', 'Japonais'], ['de', 'Allemand'], ['es', 'Espagnol'], ['it', 'Italien'], ['pt', 'Portugais'], ['ko', 'Coréen'], ['zh', 'Chinois']];
  // Langues européennes : mêmes cartes (mêmes identifiants) que le français. Japonais, coréen, chinois : catalogues à part,
  // dont les identifiants portent un préfixe (« ja:SV1S-001 »).
  const EUROPE = ['fr', 'en', 'de', 'es', 'it', 'pt'];
  const OWN = { ja: 'ja', ko: 'ko', zh: 'zh-tw' };
  const ownCatalog = lang => OWN[lang] || null;
  const splitId = id => { const m = /^(ja|ko|zh):(.+)$/.exec(String(id)); return m ? { code: m[1], lang: OWN[m[1]], raw: m[2] } : null; };
  const langOf = c => (c && c.lang) || 'fr';
  const langName = code => (LANGS.find(l => l[0] === code) || LANGS[0])[1];

  // Numéros du Pokédex national par région.
  const REGIONS = [
    { id: 'kanto', name: 'Kanto', from: 1, to: 151 }, { id: 'johto', name: 'Johto', from: 152, to: 251 },
    { id: 'hoenn', name: 'Hoenn', from: 252, to: 386 }, { id: 'sinnoh', name: 'Sinnoh', from: 387, to: 493 },
    { id: 'unys', name: 'Unys', from: 494, to: 649 }, { id: 'kalos', name: 'Kalos', from: 650, to: 721 },
    { id: 'alola', name: 'Alola', from: 722, to: 809 }, { id: 'galar', name: 'Galar', from: 810, to: 905 },
    { id: 'paldea', name: 'Paldea', from: 906, to: 1025 }
  ];

  // Pour chaque région : les Pokémon possédés (numéro → meilleure carte) et le total.
  function pokedex(list) {
    const best = new Map();
    for (const c of list || []) for (const n of c.dex || []) {
      const cur = best.get(n);
      if (!cur || (c.price || 0) > (cur.price || 0)) best.set(n, c);
    }
    return REGIONS.map(r => {
      const total = r.to - r.from + 1, entries = new Map();
      for (const [n, c] of best) if (n >= r.from && n <= r.to) entries.set(n, c);
      return { ...r, total, owned: entries.size, entries };
    });
  }

  const TIERS = ['', 'bronze', 'argent', 'or'];
  const tierOf = (value, steps) => steps.filter(t => value >= t).length;

  // Badges bronze / argent / or. Chaque badge : niveau (0 à 3), valeur actuelle, paliers.
  function badges(list, regions) {
    const items = list || [];
    const ids = new Set(items.map(c => c.id));
    const sets = new Map();
    for (const c of items) { if (!sets.has(c.setId)) sets.set(c.setId, { total: c.setTotal || 0, ids: new Set() }); sets.get(c.setId).ids.add(c.id); }
    const rares = new Set(items.filter(c => isRare(c.rarity)).map(c => c.id));
    const value = items.reduce((s, c) => s + (c.price || 0) * c.qty, 0);
    const complete = [...sets.values()].filter(s => s.total > 0 && s.ids.size >= s.total).length;
    const mk = (id, name, text, v, steps, unit) => ({ id, name, text, value: v, steps, level: tierOf(v, steps), next: steps[tierOf(v, steps)] || null, unit: unit || '' });
    const out = [
      mk('cartes', 'Dresseur', 'Cartes différentes', ids.size, [25, 100, 300]),
      mk('valeur', 'Trésor', 'Valeur de la collection', Math.floor(value), [50, 250, 1000], ' €'),
      mk('rares', 'Chasseur de raretés', 'Cartes rares différentes', rares.size, [3, 10, 25]),
      mk('editions', 'Globe-trotter', 'Éditions représentées', sets.size, [3, 10, 25]),
      mk('complet', 'Collectionneur', 'Éditions complètes', complete, [1, 3, 8])
    ];
    for (const r of regions || []) {
      out.push({ ...mk('region-' + r.id, r.name, 'Pokémon de ' + r.name, r.owned, [Math.ceil(r.total * 0.2), Math.ceil(r.total * 0.5), r.total]), region: true });
    }
    return out;
  }
  // Badges dont le niveau a augmenté depuis `before` ({ id: niveau }).
  const gained = (list, before) => list.filter(b => b.level > (before[b.id] || 0));

  // Échange : écart entre ce que je reçois et ce que je donne.
  function tradeGap(give, get) {
    const diff = Math.round((get - give) * 100) / 100;
    const base = Math.max(give, get);
    return { diff, percent: base > 0 ? Math.abs(diff) / base * 100 : 0, verdict: Math.abs(diff) < 0.5 ? 'fair' : diff > 0 ? 'win' : 'lose' };
  }

  // Cartes en double : exemplaires au-delà du premier.
  const spare = c => Math.max(0, (c.qty || 0) - 1);
  // Vue « classeur » de la collection : tout, favoris ou doublons.
  const binderFilter = (list, mode) => mode === 'fav' ? list.filter(c => c.fav) : mode === 'dup' ? list.filter(c => c.qty > 1) : list;

  // Classe les cartes proposées par la recherche visuelle ; la lecture du nom et du numéro (facultative) départage
  // les cartes presque identiques à l'image (rééditions).
  function rankVisual(cands, ocr) {
    const nums = ((ocr && ocr.numbers) || []).map(n => parseInt(n.num, 10)).filter(n => n > 0);
    const rows = cands.map(c => {
      let s = c.score;
      const local = parseInt(c.localId, 10);
      const numberHit = nums.length > 0 && nums.includes(local);
      if (numberHit) s += 0.06;
      if (ocr && ocr.name) s += 0.04 * nameScore(c.name, ocr.name);
      return { ...c, visual: c.score, score: s, numberHit };
    });
    rows.sort((a, b) => b.score - a.score);
    // Avance sur la deuxième carte réellement différente (même nom ET même numéro = même carte dans une autre langue).
    const second = rows.find(r => r.id !== rows[0].id && !(r.name === rows[0].name && r.localId === rows[0].localId));
    return { rows, margin: rows.length && second ? rows[0].score - second.score : 1 };
  }

  const api = { EUROPE, OWN, ownCatalog, splitId, rankVisual, cardmarketPrice, compareMarkets, LANGS, langOf, langName, REGIONS, pokedex, TIERS, badges, gained, tradeGap, spare, binderFilter, recordPrice, deltaOf, movers, sortCards, isRare, wishHit, ago, isPocket, mergeLists, mergeSet, mergeSets, mapToPhoto, correlation, parseNumbers, normId, normName, nameScore, priceFor, finishesOf, foilFor, csvCell };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(this);
