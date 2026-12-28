// Pokédex par région et badges bronze / argent / or, calculés à partir de la collection.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const KEY = 'pokedex.badges.v1';
  let region = null, filling = false;

  const stored = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); return d && typeof d === 'object' ? d : null; } catch { return null; } };
  const compute = () => { const dex = Logic.pokedex(UI.collection()); return { dex, badges: Logic.badges(UI.collection(), dex) }; };

  // Retient le plus haut niveau atteint par badge. Renvoie les badges gagnés depuis la dernière fois
  // (rien si `silent` ou si c'est la première mesure : les badges déjà acquis ne font pas de fête).
  function check(silent) {
    const { badges } = compute(), before = stored();
    const best = { ...(before || {}) };
    for (const b of badges) best[b.id] = Math.max(best[b.id] || 0, b.level);
    try { localStorage.setItem(KEY, JSON.stringify(best)); } catch {}
    return silent || !before ? [] : Logic.gained(badges, before);
  }

  // Cartes d'avant le Pokédex : on récupère le numéro national de leur Pokémon une seule fois.
  async function fill() {
    const need = UI.collection().filter(c => !Array.isArray(c.dex));
    if (filling || !need.length) return;
    filling = true;
    let done = 0;
    const wait = $('#dex-wait');
    const paint = () => { wait.hidden = false; wait.textContent = 'Analyse des cartes pour le Pokédex… ' + done + ' / ' + need.length; };
    paint();
    await Api.pool(need, 5, async c => {
      try { const card = await Api.card(c.id); if (card) c.dex = Array.isArray(card.dexId) ? card.dexId.slice() : []; } catch {}
      if (++done % 8 === 0) paint();
    });
    filling = false; wait.hidden = true;
    UI.persist(); check(true); render();
  }

  const el = (...a) => UI.el(...a);
  const bar = (v, max) => { const i = el('i'); i.style.width = (max ? Math.min(100, v / max * 100) : 0) + '%'; return el('span', { className: 'progress', ariaHidden: 'true' }, i); };
  // Médaille : disque bronze, argent ou or (gris tant que le badge n'est pas gagné).
  const medal = (level, icon) => {
    const m = el('span', { className: 'medal', ariaHidden: 'true' });
    m.dataset.level = level;
    m.append(UI.svgIcon(icon || 'm12 3.500 2.700 5.600 6.100.800-4.500 4.200 1.200 6.100L12 17.200l-5.500 3 1.200-6.100-4.500-4.200 6.100-.800Z', 22));
    return m;
  };
  const tierName = l => l ? Logic.TIERS[l] : 'à débloquer';
  const ICONS = {
    cartes: 'M7 4h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM19 7v11',
    valeur: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM9.500 10.500c.5-1 1.500-1.500 2.500-1.500 1.400 0 2.500.700 2.500 1.800S13.400 12.300 12 12.500c-1.400.200-2.500.800-2.500 1.900S10.600 16 12 16c1 0 2-.500 2.500-1.500M12 7.500V9m0 7v1.500',
    rares: 'M12 3l2.500 5 5.500.8-4 3.900.9 5.500L12 15.600 7.100 18.200 8 12.700 4 8.800 9.500 8Z',
    editions: 'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5',
    complet: 'M5 12.500 10 17.500 19 7'
  };

  function renderMain() {
    $('#dex-main').hidden = false; $('#dex-region').hidden = true;
    const { dex, badges } = compute();
    const owned = dex.reduce((s, r) => s + r.owned, 0), total = dex.reduce((s, r) => s + r.total, 0);
    const won = badges.filter(b => b.level > 0).length;
    $('#dex-summary').textContent = owned + ' / ' + total + ' Pokémon · ' + won + ' badge' + (won > 1 ? 's' : '');
    $('#badges').replaceChildren(...badges.filter(b => !b.region).map(b => {
      const tile = el('div', { className: 'badge' }, medal(b.level, ICONS[b.id]),
        el('span', { className: 'b-text' }, el('strong', { textContent: b.name }),
          el('small', { textContent: b.text + ' · ' + b.value.toLocaleString('fr-FR') + b.unit + (b.next ? ' / ' + b.next.toLocaleString('fr-FR') + b.unit : '') }),
          el('small', { className: 'tier', textContent: b.level === 3 ? 'Or : niveau maximum' : 'Niveau : ' + tierName(b.level) }),
          bar(b.level === 3 ? 1 : b.value, b.level === 3 ? 1 : b.next)));
      tile.dataset.badge = b.id;
      return tile;
    }));
    $('#regions').replaceChildren(...dex.map(r => {
      const b = badges.find(x => x.id === 'region-' + r.id);
      const tile = el('button', { type: 'button', className: 'region-tile', onclick: () => { region = r.id; render(); scrollTo(0, 0); } },
        medal(b.level), el('span', { className: 'b-text' }, el('strong', { textContent: r.name }),
          el('small', { textContent: r.owned + ' / ' + r.total + ' · n° ' + r.from + ' à ' + r.to }), bar(r.owned, r.total)));
      tile.dataset.region = r.id;
      return tile;
    }));
  }

  function renderRegion() {
    $('#dex-main').hidden = true; $('#dex-region').hidden = false;
    const { dex, badges } = compute(), r = dex.find(x => x.id === region);
    if (!r) { region = null; return renderMain(); }
    const b = badges.find(x => x.id === 'region-' + r.id);
    $('#dex-head').replaceChildren(medal(b.level), el('h2', { textContent: r.name }),
      el('p', { textContent: r.owned + ' / ' + r.total + ' Pokémon' + (b.next && b.level < 3 ? ' · prochain badge à ' + b.next : '') }), bar(r.owned, r.total));
    const cells = [];
    for (let n = r.from; n <= r.to; n++) {
      const c = r.entries.get(n), num = '#' + String(n).padStart(3, '0');
      const face = el('span', { className: 'face' });
      if (c) face.append(UI.picture(c, c.name));
      else {
        const sprite = el('img', { className: 'sprite', alt: '', loading: 'lazy', src: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/' + n + '.png' });
        sprite.onerror = () => sprite.remove();
        face.append(sprite);
      }
      const cell = el('button', { type: 'button', className: 'dex-cell' + (c ? ' have' : ''),
        ariaLabel: c ? c.name + ', Pokémon n° ' + n + ', dans votre collection' : 'Pokémon n° ' + n + ', pas encore dans votre collection. Toucher pour voir ses cartes.',
        onclick: () => { if (c) UI.open(c.id); else UI.findDex(n); } }, face, el('span', { className: 'num', textContent: num }));
      cell.dataset.dex = n;
      cells.push(cell);
    }
    $('#dex-grid').replaceChildren(...cells);
  }

  function render() {
    if (region) renderRegion(); else renderMain();
    fill();
  }

  $('#dex-back').onclick = () => { region = null; render(); scrollTo(0, 0); };
  window.Dex = { render, check };
})();
