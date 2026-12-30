// Tableau de bord : valeur, courbe, tuiles.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  let range = 30, shown = 0, anim = 0, last = null;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + UI.euro(Math.abs(v));
  const day = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const moment = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function countTo(target) {
    cancelAnimationFrame(anim);
    const node = $('#total'), from = shown, start = performance.now();
    const set = v => { shown = v; node.textContent = UI.euro(v); };
    node.setAttribute('aria-label', UI.euro(target));
    if (still() || from === target) return set(target);
    const step = now => {
      const k = Math.max(0, Math.min(1, (now - start) / 900));
      set(k === 1 ? target : from + (target - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }

  function svg(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.append(n);
    return n;
  }

  // Historique du jeu affiché : les relevés d'avant le suivi par jeu ne contenaient que du Pokémon.
  function historyFor(h) {
    const v = Games.getView();
    if (v === 'all') return h;
    return h.map(p => { const val = p.g ? (p.g[v] || 0) : (v === 'pokemon' ? p.v : 0); return { t: p.t, v: val, n: p.n, m: val }; });
  }

  // Sélecteur de jeu et répartition de la valeur (seulement quand la collection mêle plusieurs jeux).
  function drawGames(all) {
    const parts = Games.breakdown(all), multi = parts.length > 1;
    if (!multi && Games.getView() !== 'all') Games.setView('all');
    const row = $('#home-games');
    row.hidden = !multi; $('#by-game').hidden = !multi;
    $('.hero small').textContent = Games.getView() === 'all' ? 'Ma collection vaut' : 'Mes cartes ' + Games.nameOf(Games.getView()) + ' valent';
    $('#key-line').hidden = Games.getView() !== 'all';
    if (!multi) return;
    const total = parts.reduce((s, e) => s + e.value, 0);
    const chip = (id, label, color, v) => {
      const b = UI.el('button', { type: 'button', ariaPressed: String(Games.getView() === id) },
        UI.el('i', { className: 'gdot' }), UI.el('span', { textContent: label }), UI.el('small', { textContent: UI.euro(v) }));
      b.style.setProperty('--g', color); b.onclick = () => Games.setView(id);
      return b;
    };
    row.replaceChildren(chip('all', 'Tous', '#7a6cf0', total), ...parts.map(e => chip(e.id, e.name, e.color, e.value)));
    const bar = $('#game-bar');
    bar.replaceChildren(...parts.filter(e => e.share > 0).map(e => { const s = UI.el('i'); s.style.flex = String(e.share); s.style.background = e.color; return s; }));
    $('#game-list').replaceChildren(...parts.map(e => {
      const li = UI.el('li', {}, UI.el('button', { type: 'button', onclick: () => Games.setView(e.id) },
        UI.el('i', { className: 'gdot' }), UI.el('strong', { textContent: e.name }),
        UI.el('span', { textContent: e.count + ' carte(s) · ' + Math.round(e.share * 100) + ' %' }), UI.el('b', { textContent: UI.euro(e.value) })));
      li.style.setProperty('--g', e.color);
      return li;
    }));
  }
  Games.onView(() => { if (last) render(last, true); });

  function drawChart(animate) {
    if (!last) return;
    const box = $('#chart');
    const points = History_.slice(historyFor(last.history), range, Date.now());
    const delta = History_.change(points);
    const d = $('#delta');
    d.className = 'pill ' + (!delta || !delta.value ? '' : delta.value > 0 ? 'up' : 'down');
    d.textContent = !delta ? 'Suivi en cours' :
      (delta.value > 0 ? '▲ ' : delta.value < 0 ? '▼ ' : '') + signed(delta.value) +
      (delta.percent === null ? '' : ' (' + delta.percent.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %)');
    drawSplit(Games.getView() === 'all' ? delta : null);

    $('#table').replaceChildren(...points.slice().reverse().map(p => UI.el('tr', {},
      UI.el('td', { textContent: moment(p.t) }), UI.el('td', { textContent: p.n }), UI.el('td', { textContent: UI.euro(p.v) }))));

    if (points.length < 2) {
      box.replaceChildren(UI.el('p', { className: 'empty', textContent: last.history.length ? 'Le graphique se dessinera au fil des prochains relevés de prix et ajouts de cartes.' : 'Scannez une première carte pour lancer le suivi.' }));
      return;
    }
    drawLine(box, points, animate);
  }

  // Ce qui a fait bouger la valeur : les prix du marché d'un côté, les cartes ajoutées ou retirées de l'autre.
  function drawSplit(delta) {
    const box = $('#split');
    if (!delta) { box.replaceChildren(); return; }
    const adds = Math.round((delta.value - delta.market) * 100) / 100;
    const cell = (label, v, hint) => UI.el('div', { className: 'split-cell ' + (v > 0 ? 'up' : v < 0 ? 'down' : '') },
      UI.el('small', { textContent: label }), UI.el('b', { textContent: signed(v) }), UI.el('span', { textContent: hint }));
    box.replaceChildren(
      cell('Prix du marché', delta.market, 'même cartes, prix qui bougent'),
      cell('Cartes ajoutées', adds, adds ? 'achats, scans, retraits' : 'aucun ajout sur la période'));
  }

  const short = v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString('fr-FR') + ' €' : UI.euro(v);

  // Courbe de la valeur (trait plein) et de la valeur « à cartes constantes » (pointillés) :
  // l'écart entre les deux, c'est ce que vous avez ajouté vous-même.
  function drawLine(box, points, animate) {
    const W = Math.max(240, box.clientWidth), H = 196, L = 6, R = 6, T = 14, B = 26;
    const t0 = points[0].t, t1 = points[points.length - 1].t, m0 = points[0].m;
    const base = points[0].v;
    const price = points.map(p => Math.round((base + p.m - m0) * 100) / 100);
    const all = points.map(p => p.v).concat(price);
    let lo = Math.min(...all), hi = Math.max(...all);
    if (hi - lo < 0.01) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.12; lo = Math.max(0, lo - pad); hi += pad;
    const x = t => L + (t1 === t0 ? 0 : (t - t0) / (t1 - t0)) * (W - L - R);
    const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const line = (vals) => points.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(vals[i]).toFixed(1)).join('');
    // La dernière valeur connue reste valable jusqu'au relevé suivant : on trace en escalier.
    const step = (vals) => points.map((p, i) => (i ? 'L' + x(p.t).toFixed(1) + ' ' + y(vals[i - 1]).toFixed(1) + 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(vals[i]).toFixed(1)).join('');
    const vals = points.map(p => p.v);
    const root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img',
      'aria-label': 'Évolution de la valeur de la collection, de ' + UI.euro(base) + ' à ' + UI.euro(vals[vals.length - 1]) });
    const defs = svg('defs', {}, root), grad = svg('linearGradient', { id: 'area-grad', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    svg('stop', { offset: '0%', class: 'area-a' }, grad); svg('stop', { offset: '100%', class: 'area-b' }, grad);
    // Repères horizontaux : plus haut, milieu, plus bas.
    for (const v of [hi - pad * 0.5, (hi + lo) / 2]) {
      svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }, root);
      svg('text', { x: L, y: y(v) - 4, class: 'axis' }, root).textContent = short(v);
    }
    const g = svg('g', { class: animate ? 'draw' : '' }, root);
    svg('path', { d: step(vals) + 'L' + x(t1) + ' ' + (H - B) + 'L' + x(t0) + ' ' + (H - B) + 'Z', class: 'area' }, g);
    svg('path', { d: step(price), class: 'ln2', pathLength: 1 }, g);
    svg('path', { d: step(vals), class: 'ln', pathLength: 1 }, g);
    // Cartes ajoutées : un petit trait sous la courbe.
    points.forEach((p, i) => { if (i && p.n !== points[i - 1].n) svg('line', { x1: x(p.t), x2: x(p.t), y1: H - B - 7, y2: H - B, class: p.n > points[i - 1].n ? 'add' : 'sub' }, root); });
    if (points.length <= 14) points.forEach((p, i) => svg('circle', { cx: x(p.t), cy: y(p.v), r: 2.6, class: 'pt' }, root));
    const dot = svg('circle', { cx: x(t1), cy: y(vals[vals.length - 1]), r: 5, class: 'now' }, root);
    const cursor = svg('line', { y1: T, y2: H - B, class: 'cursor', visibility: 'hidden' }, root);
    const mark = svg('circle', { r: 5.5, class: 'now', visibility: 'hidden' }, root);
    svg('text', { x: L, y: H - 6, class: 'axis' }, root).textContent = t1 - t0 < 86400000 ? moment(t0) : day(t0);
    svg('text', { x: W - R, y: H - 6, class: 'axis', 'text-anchor': 'end' }, root).textContent = t1 - t0 < 86400000 ? moment(t1) : day(t1);
    const tip = UI.el('div', { className: 'tip', hidden: true });
    const move = e => {
      const px = e.clientX - root.getBoundingClientRect().left;
      let best = 0;
      points.forEach((p, i) => { if (Math.abs(x(p.t) - px) < Math.abs(x(points[best].t) - px)) best = i; });
      const p = points[best], cx = x(p.t);
      cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx); cursor.setAttribute('visibility', 'visible');
      mark.setAttribute('cx', cx); mark.setAttribute('cy', y(p.v)); mark.setAttribute('visibility', 'visible'); dot.setAttribute('visibility', 'hidden');
      box.classList.add('hovering'); tip.hidden = false;
      const d = Math.round((p.v - base) * 100) / 100;
      tip.replaceChildren(UI.el('b', { textContent: UI.euro(p.v) + (best ? ' (' + signed(d) + ')' : '') }), UI.el('span', { textContent: moment(p.t) + ' · ' + p.n + ' carte(s)' }));
      tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, cx - tip.offsetWidth / 2)) + 'px';
    };
    const leave = () => { box.classList.remove('hovering'); tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); mark.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'visible'); };
    root.addEventListener('pointerdown', move);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerleave', leave);
    root.addEventListener('pointercancel', leave);
    box.classList.remove('hovering');
    box.replaceChildren(root, tip);
  }

  function render(data, animate) {
    last = data;
    const all = data.collection;
    const list = all.filter(Games.inView);
    drawGames(all);
    const value = l => l.reduce((s, c) => s + (c.price || 0) * c.qty, 0);
    countTo(value(list));
    const missing = list.filter(c => c.price === null).length;
    $('#updated').textContent = data.refreshing ? 'Actualisation des prix…' :
      (data.lastRefresh ? 'Prix vérifiés le ' + moment(data.lastRefresh) : 'Prix relevés au moment de chaque ajout') +
      (missing ? ' · ' + missing + ' sans prix' : '');
    $('#sync').classList.toggle('spin', data.refreshing);
    $('#sync').disabled = data.refreshing || !list.length;
    $('#count').textContent = list.reduce((s, c) => s + c.qty, 0);
    $('#unique').textContent = new Set(list.map(c => c.id)).size + ' différente(s)';
    const sets = new Map();
    for (const c of list) { if (!sets.has(c.setId)) sets.set(c.setId, []); sets.get(c.setId).push(c); }
    $('#editions').textContent = sets.size;

    // Les trois cartes les plus chères (une seule fois par carte, quelle que soit la version).
    const seen = new Set(), best = [];
    for (const c of list.filter(c => c.price !== null).sort((a, b) => b.price - a.price)) {
      if (!seen.has(c.id)) { seen.add(c.id); best.push(c); }
      if (best.length === 3) break;
    }
    $('#best-list').replaceChildren(...(best.length ? best.map((c, i) => UI.el('li', {},
      UI.el('button', { type: 'button', className: 'top-card', ariaLabel: (i + 1) + 'e : ' + c.name + ', ' + UI.euro(c.price), onclick: () => data.open(c.id) },
        UI.el('span', { className: 'rank', ariaHidden: 'true', textContent: i + 1 }),
        UI.el('span', { className: 'holo' }, UI.picture(c, c.name)),
        UI.el('strong', { textContent: c.name }),
        UI.el('b', { textContent: UI.euro(c.price) })))) :
      [UI.el('li', { className: 'none' }, UI.el('span', { textContent: 'Vos cartes les plus précieuses apparaîtront ici.' }))]));

    const top = [...sets.values()].map(l => ({ name: l[0].setName, value: value(l) })).sort((a, b) => b.value - a.value).slice(0, 4);
    const max = top.length ? top[0].value || 1 : 1;
    $('#top-sets').replaceChildren(...(top.length ? top.map(s => {
      const bar = UI.el('i'); bar.style.width = Math.max(3, s.value / max * 100) + '%';
      return UI.el('li', {}, UI.el('div', {}, UI.el('span', { textContent: s.name }), UI.el('b', { textContent: UI.euro(s.value) })), UI.el('span', { className: 'meter', ariaHidden: 'true' }, bar));
    }) : [UI.el('li', {}, UI.el('span', { textContent: 'Vos éditions apparaîtront ici.' }))]));
    drawMovers(list, data.open);
    drawChart(animate);
  }

  // Les plus fortes hausses et baisses des 7 derniers jours, avec le visuel de la carte.
  function drawMovers(list, open) {
    const box = $('#movers-list');
    const m = Logic.movers(list, Date.now(), 7, 3);
    if (!m.up.length && !m.down.length) {
      box.replaceChildren(UI.el('p', { className: 'note', textContent: list.length
        ? 'Pas encore de variation : les prix sont comparés à ceux d’il y a 7 jours et se mettent à jour automatiquement.'
        : 'Vos hausses et baisses de la semaine apparaîtront ici.' }));
      return;
    }
    const item = x => UI.el('li', {}, UI.el('button', { type: 'button', className: 'mover', onclick: () => open(x.card.id) },
      UI.el('span', { className: 'thumb' }, UI.picture(x.card, x.card.name)),
      UI.el('span', { className: 'who' }, UI.el('strong', { textContent: x.card.name }), UI.el('small', { textContent: x.card.setName })),
      UI.el('span', { className: 'now' }, UI.el('b', { textContent: UI.euro(x.card.price) }), UI.chg(x))));
    const group = (title, cls, rows) => rows.length ? UI.el('section', { className: 'movers ' + cls },
      UI.el('h3', { textContent: title }), UI.el('ul', {}, ...rows.map(item))) : null;
    const total = UI.el('p', { className: 'pill ' + (m.total > 0 ? 'up' : m.total < 0 ? 'down' : ''),
      textContent: 'Impact sur la collection : ' + signed(m.total) });
    box.replaceChildren(...[total, group('En hausse', 'up', m.up), group('En baisse', 'down', m.down)].filter(Boolean));
  }

  document.querySelectorAll('#ranges button').forEach(b => b.onclick = () => {
    range = Number(b.dataset.days);
    document.querySelectorAll('#ranges button').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
    drawChart(true);
  });
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; drawChart(false); } });

  window.Home = { render };
})();
