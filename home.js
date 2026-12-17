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

  function drawChart(animate) {
    if (!last) return;
    const box = $('#chart');
    const points = History_.slice(last.history, range, Date.now());
    const delta = History_.change(points);
    const d = $('#delta');
    d.className = 'pill ' + (!delta || !delta.value ? '' : delta.value > 0 ? 'up' : 'down');
    d.textContent = !delta ? 'Suivi en cours' :
      (delta.value > 0 ? '▲ ' : delta.value < 0 ? '▼ ' : '') + signed(delta.value) +
      (delta.percent === null ? '' : ' (' + delta.percent.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %)');
    $('#market').textContent = delta ? 'Dont évolution des prix : ' + signed(delta.market) + '. Le reste vient des cartes ajoutées ou retirées.' : '';

    $('#table').replaceChildren(...points.slice().reverse().map(p => UI.el('tr', {},
      UI.el('td', { textContent: moment(p.t) }), UI.el('td', { textContent: p.n }), UI.el('td', { textContent: UI.euro(p.v) }))));

    if (points.length < 2) {
      box.replaceChildren(UI.el('p', { className: 'empty', textContent: last.history.length ? 'Le graphique se dessinera au fil des prochains relevés de prix et ajouts de cartes.' : 'Scannez une première carte pour lancer le suivi.' }));
      return;
    }
    drawDots(box, points, animate);
  }

  // Une barre arrondie par instant : sa hauteur est l'écart avec la valeur du début de période.
  function drawDots(box, points, animate) {
    const W = Math.max(240, box.clientWidth), STEP = 9, ROWS = 12, T = 20, B = 22;
    const cols = Math.floor(W / STEP), left = (W - cols * STEP) / 2 + STEP / 2;
    const t0 = points[0].t, t1 = points[points.length - 1].t, start = points[0].v;
    // La dernière valeur connue reste valable jusqu'au relevé suivant.
    let k = 0;
    const columns = Array.from({ length: cols }, (_, i) => {
      const t = i === cols - 1 ? t1 : t0 + (t1 - t0) * i / (cols - 1);
      while (k < points.length - 1 && points[k + 1].t <= t) k++;
      return { t, p: points[k], d: Math.round((points[k].v - start) * 100) / 100 };
    });
    const high = Math.max(0, ...points.map(p => p.v - start)), low = Math.max(0, ...points.map(p => start - p.v));
    const span = high + low;
    // Même échelle au-dessus et au-dessous de zéro.
    const above = span ? Math.round(ROWS * high / span) : ROWS / 2;
    const unit = span / ROWS || 1;
    const zero = T + above * STEP + STEP / 2;
    const H = T + (ROWS + 1) * STEP + B;
    const end = points[points.length - 1].v;
    const root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': 'Évolution de la valeur de la collection, de ' + UI.euro(start) + ' à ' + UI.euro(end) });
    const groups = columns.map((c, i) => {
      const x = left + i * STEP;
      const g = svg('g', { class: 'col' + (animate ? ' grow' : '') }, root);
      g.style.transformOrigin = '0 ' + zero + 'px';
      g.style.animationDelay = (i * 12) + 'ms';
      svg('circle', { cx: x, cy: zero, r: 1.8, class: 'base' }, g);
      const n = c.d ? Math.max(1, Math.round(Math.abs(c.d) / unit)) : 0;
      if (n) svg('rect', { x: x - 3, y: c.d > 0 ? zero - n * STEP - 3 : zero + 4, width: 6, height: n * STEP - 1, rx: 3, class: c.d > 0 ? 'rise' : 'fall' }, g);
      return g;
    });
    if (high) svg('text', { x: 0, y: 11, class: 'axis' }, root).textContent = 'Plus haut : +' + UI.euro(high);
    if (low) svg('text', { x: W, y: 11, class: 'axis', 'text-anchor': 'end' }, root).textContent = 'Plus bas : −' + UI.euro(low);
    svg('text', { x: 0, y: H - 5, class: 'axis' }, root).textContent = t1 - t0 < 86400000 ? moment(t0) : day(t0);
    svg('text', { x: W, y: H - 5, class: 'axis', 'text-anchor': 'end' }, root).textContent = t1 - t0 < 86400000 ? moment(t1) : day(t1);
    const tip = UI.el('div', { className: 'tip', hidden: true });
    const move = e => {
      const px = e.clientX - root.getBoundingClientRect().left;
      const i = Math.max(0, Math.min(cols - 1, Math.round((px - left) / STEP)));
      const c = columns[i];
      groups.forEach((g, j) => g.classList.toggle('on', j === i));
      box.classList.add('hovering'); tip.hidden = false;
      tip.replaceChildren(UI.el('b', { textContent: UI.euro(c.p.v) + ' (' + signed(c.d) + ')' }), UI.el('span', { textContent: moment(c.t) + ' · ' + c.p.n + ' carte(s)' }));
      tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, left + i * STEP - tip.offsetWidth / 2)) + 'px';
    };
    const leave = () => { box.classList.remove('hovering'); tip.hidden = true; };
    root.addEventListener('pointerdown', move);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerleave', leave);
    root.addEventListener('pointercancel', leave);
    box.classList.remove('hovering');
    box.replaceChildren(root, tip);
  }

  function render(data, animate) {
    last = data;
    const list = data.collection;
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
