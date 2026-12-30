// Où trouver un visuel : TCGdex en français, puis TCGdex en anglais, puis images.pokemontcg.io.
(function (root) {
  'use strict';
  const TCGDEX = 'https://assets.tcgdex.net/';
  const OTHER = 'https://images.pokemontcg.io/';
  const LIMITLESS = 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/tpci/';
  // Visuels des autres jeux (Magic, Lorcana, One Piece, Riftbound).
  const GAME_HOSTS = ['https://cards.scryfall.io/', 'https://cards.lorcast.io/', 'https://optcgapi.com/media/', 'https://cmsassets.rgpub.io/'];
  const gameUrl = u => typeof u === 'string' && GAME_HOSTS.some(h => u.startsWith(h)) ? u : null;
  const lowOf = u => u.replace('/normal/', '/small/');
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const safeUrl = u => typeof u === 'string' && (u.startsWith(TCGDEX) || u.startsWith(OTHER) || u.startsWith(LIMITLESS)) ? u : null;
  // Langue d'une adresse TCGdex (zh-tw → zh).
  const lang = u => { const m = /^https:\/\/assets\.tcgdex\.net\/([a-z-]+)\//.exec(u); const l = m ? m[1] : 'en'; return l === 'zh-tw' || l === 'zh-cn' ? 'zh' : l; };
  const EUROPE = ['fr', 'en', 'de', 'es', 'it', 'pt'];
  // L'adresse TCGdex telle quelle, puis (langues européennes seulement) son équivalent français puis anglais.
  function variants(u) {
    const l = lang(u);
    if (!EUROPE.includes(l)) return [u];
    const list = [u];
    for (const to of ['fr', 'en']) { const v = u.replace('/' + l + '/', '/' + to + '/'); if (!list.includes(v)) list.push(v); }
    return list;
  }

  // Image de secours d'une carte d'après la table générée (secours.js).
  function backup(id, table) {
    const cut = String(id).lastIndexOf('-');
    const set = String(id).slice(0, cut), local = String(id).slice(cut + 1);
    if (cut < 1 || !table || !has(table, set)) return null;
    const [folder, same, other] = table[set];
    let path = null;
    if (has(other, local)) path = other[local].includes('/') ? other[local] : folder + '/' + other[local];
    else if ((' ' + same + ' ').includes(' ' + local + ' ')) path = folder + '/' + local;
    return path ? { low: OTHER + path + '.png', high: OTHER + path + '_hires.png', lang: 'en' } : null;
  }

  // Dernier recours : limitlesstcg.com (table limitless.js), pour les promos et énergies récentes.
  function backup2(id, table) {
    const cut = String(id).lastIndexOf('-');
    const set = String(id).slice(0, cut), local = parseInt(String(id).slice(cut + 1), 10);
    if (cut < 1 || !(local > 0) || !table || !has(table, set)) return null;
    const [code, nums, names] = table[set];
    // Numéros qui ne correspondent pas (collection classique) : nom de fichier donné carte par carte.
    const file = names && has(names, local) ? names[local] : (' ' + nums + ' ').includes(' ' + local + ' ') ? String(local).padStart(3, '0') : null;
    if (!file) return null;
    const base = LIMITLESS + code + '/' + code + '_' + file + '_R_EN_';
    return { low: base + 'SM.png', high: base + 'LG.png', lang: 'en' };
  }

  // Les visuels d'une carte ({id, image}), du meilleur au dernier recours.
  function sources(card, table = root.SECOURS, table2 = root.LIMITLESS) {
    const g = gameUrl(card && card.image);
    if (g) return [{ low: lowOf(g), high: g, lang: 'en' }];
    const u = safeUrl(card && card.image);
    const list = u && u.startsWith(TCGDEX) ? variants(u).map(v => ({ low: v + '/low.webp', high: v + '/high.webp', lang: lang(v) })) : [];
    const last = backup(card && card.id, table);
    if (last) list.push(last);
    const more = backup2(card && card.id, table2);
    if (more) list.push(more);
    return list;
  }

  // Le serveur d'images TCGdex a des pannes passagères : le premier visuel a droit à un second essai.
  function attempts(card, table, table2) {
    const list = sources(card, table, table2);
    if (list.length && list[0].low.startsWith(TCGDEX)) list.splice(1, 0, { ...list[0], wait: 1500 });
    return list;
  }

  // Les logos possibles d'un set.
  function logos(id, base, table = root.SECOURS) {
    const u = safeUrl(base);
    const list = u && u.startsWith(TCGDEX) ? variants(u).map(v => v + '.webp') : [];
    if (table && has(table, id)) list.push(OTHER + table[id][0] + '/logo.png');
    return list;
  }

  // Sets sans logo sur TCGdex : leur code officiel.
  const CODES = { me06: 'DLR', '30th': '30C', '30th-c': 'CC30', mep: 'MEP', mee: 'MEE', sve: 'SVE', svp: 'SVP', cel25cc: 'CEL' };
  function emblem(id) {
    if (!has(CODES, id)) return null;
    return { code: CODES[id] };
  }

  const api = { safeUrl, backup, backup2, sources, attempts, logos, emblem };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Images = api;
})(this);
