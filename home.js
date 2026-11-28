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
      box.replaceChildren(UI.el('p', { className: 'empty', textContent: last.history.length ? 'La courbe se dessinera au fil des prochains relevés de prix et ajouts de cartes.' : 'Scannez une première carte pour lancer le suivi.' }));
      return;
    }
    const W = Math.max(260, box.clientWidth), H = 190, L = 4, R = 8, T = 18, B = 24;
    const values = points.map(p => p.v);
    let lo = Math.min(...values), hi = Math.max(...values);
    const pad = (hi - lo) * 0.15 || Math.max(1, hi * 0.05);
    lo = Math.max(0, lo - pad); hi += pad;
    const t0 = points[0].t, t1 = points[points.length - 1].t;
    const x = t => L + (t - t0) / Math.max(1, t1 - t0) * (W - L - R);
    const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

    const root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': 'Courbe de la valeur de la collection, de ' + UI.euro(values[0]) + ' à ' + UI.euro(values[values.length - 1]) });
    for (const v of [hi, (hi + lo) / 2, lo]) {
      svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }, root);
      svg('text', { x: L, y: y(v) - 4, class: 'axis' }, root).textContent = UI.euro(v);
    }
    svg('text', { x: L, y: H - 6, class: 'axis' }, root).textContent = t1 - t0 < 86400000 ? moment(t0) : day(t0);
    svg('text', { x: W - R, y: H - 6, class: 'axis', 'text-anchor': 'end' }, root).textContent = t1 - t0 < 86400000 ? moment(t1) : day(t1);
    const path = points.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
    svg('path', { d: path, class: 'line' + (animate ? ' draw' : ''), pathLength: 1 }, root);
    const end = points[points.length - 1];
    svg('circle', { cx: x(end.t), cy: y(end.v), r: 5, class: 'dot' }, root);
    const cross = svg('line', { y1: T, y2: H - B, class: 'cross' }, root);
    const mark = svg('circle', { r: 6, class: 'dot hover' }, root);
    const tip = UI.el('div', { className: 'tip', hidden: true });
    const move = e => {
      const px = e.clientX - root.getBoundingClientRect().left;
      const p = points.reduce((a, b) => Math.abs(x(b.t) - px) < Math.abs(x(a.t) - px) ? b : a);
      cross.setAttribute('x1', x(p.t)); cross.setAttribute('x2', x(p.t));
      mark.setAttribute('cx', x(p.t)); mark.setAttribute('cy', y(p.v));
      box.classList.add('hovering'); tip.hidden = false;
      tip.replaceChildren(UI.el('b', { textContent: UI.euro(p.v) }), UI.el('span', { textContent: moment(p.t) + ' · ' + p.n + ' carte(s)' }));
      tip.style.left = Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, x(p.t) - tip.offsetWidth / 2)) + 'px';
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

    const best = list.filter(c => c.price !== null).sort((a, b) => b.price - a.price)[0];
    const star = $('#best');
    star.disabled = !best;
    star.onclick = best ? () => data.open(best.id) : null;
    star.replaceChildren(UI.el('small', { textContent: 'Carte la plus cotée' }),
      ...(best ? [UI.el('div', { className: 'holo' }, UI.picture(best.image, best.name)), UI.el('strong', { textContent: best.name }), UI.el('b', { textContent: UI.euro(best.price) })]
        : [UI.el('div', { className: 'holo' }, UI.el('div', { className: 'noimg', textContent: '?' })), UI.el('span', { textContent: 'Aucune pour le moment' })]));

    const top = [...sets.values()].map(l => ({ name: l[0].setName, value: value(l) })).sort((a, b) => b.value - a.value).slice(0, 4);
    const max = top.length ? top[0].value || 1 : 1;
    $('#top-sets').replaceChildren(...(top.length ? top.map(s => {
      const bar = UI.el('i'); bar.style.width = Math.max(2, s.value / max * 100) + '%';
      return UI.el('li', {}, UI.el('div', {}, UI.el('span', { textContent: s.name }), UI.el('b', { textContent: UI.euro(s.value) })), bar);
    }) : [UI.el('li', {}, UI.el('span', { textContent: 'Vos éditions apparaîtront ici.' }))]));
    drawChart(animate);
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
