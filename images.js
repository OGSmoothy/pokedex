// Où trouver un visuel : TCGdex en français, puis TCGdex en anglais, puis images.pokemontcg.io.
(function (root) {
  'use strict';
  const TCGDEX = 'https://assets.tcgdex.net/';
  const OTHER = 'https://images.pokemontcg.io/';
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const safeUrl = u => typeof u === 'string' && (u.startsWith(TCGDEX) || u.startsWith(OTHER)) ? u : null;
  const lang = u => u.startsWith(TCGDEX + 'fr/') ? 'fr' : 'en';
  // L'adresse TCGdex telle quelle, puis son équivalent anglais.
  const variants = u => lang(u) === 'fr' ? [u, u.replace('/fr/', '/en/')] : [u];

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

  // Les visuels d'une carte ({id, image}), du meilleur au dernier recours.
  function sources(card, table = root.SECOURS) {
    const u = safeUrl(card && card.image);
    const list = u && u.startsWith(TCGDEX) ? variants(u).map(v => ({ low: v + '/low.webp', high: v + '/high.webp', lang: lang(v) })) : [];
    const last = backup(card && card.id, table);
    if (last) list.push(last);
    return list;
  }

  // Le serveur d'images TCGdex a des pannes passagères : le premier visuel a droit à un second essai.
  function attempts(card, table) {
    const list = sources(card, table);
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

  const api = { safeUrl, backup, sources, attempts, logos };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Images = api;
})(this);
