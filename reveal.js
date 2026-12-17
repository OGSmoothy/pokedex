// Les éléments apparaissent en rebondissant au fil du défilement.
(function () {
  'use strict';
  const TARGETS = '.title, .bento > .panel, #tcg-filter, .serie > h2, .set-tile, #set-head, #set-filters, .card-cell, #summary, #filter, #sets > *, #results > *, .group, #wish-summary, #wish-list > *';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  if (!('IntersectionObserver' in window)) { window.Reveal = { replay() {} }; return; }
  // Éléments déjà montrés : un nouvel affichage de la même liste ne les fait pas rejouer.
  const seen = new Set();
  const key = n => n.dataset.set || n.dataset.key || '';

  // Pas plus de neuf rebonds à la fois : en défilant très vite, le reste s'affiche directement.
  const MAX = 9;
  let running = [];
  const watcher = new IntersectionObserver(entries => {
    const now = performance.now();
    running = running.filter(end => end > now);
    let order = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const n = e.target;
      watcher.unobserve(n);
      if (!n.classList.contains('rv')) continue;
      if (key(n)) seen.add(key(n));
      if (running.length >= MAX) { n.classList.remove('rv'); continue; }
      const delay = Math.min(order++, 8);
      running.push(now + delay * 55 + 450);
      n.style.setProperty('--i', delay);
      n.classList.replace('rv', 'in');
    }
  }, { rootMargin: '0px 0px -5% 0px' });

  function arm(n) {
    if (calm.matches || n.classList.contains('rv') || n.classList.contains('in') || (key(n) && seen.has(key(n)))) return;
    n.classList.add('rv');
    watcher.observe(n);
  }
  const each = (root, fn) => {
    if (root.matches(TARGETS)) fn(root);
    root.querySelectorAll(TARGETS).forEach(fn);
  };

  const main = document.querySelector('main');
  // Une fois l'animation finie, l'élément retrouve son état normal.
  main.addEventListener('animationend', e => { if (e.animationName === 'reveal') e.target.classList.remove('in'); });
  // Les contenus chargés plus tard (sets, cartes, résultats) sont pris en charge à leur arrivée.
  new MutationObserver(changes => {
    for (const c of changes) {
      for (const n of c.removedNodes) if (n.nodeType === 1) each(n, x => watcher.unobserve(x));
      for (const n of c.addedNodes) if (n.nodeType === 1) each(n, arm);
    }
  }).observe(main, { childList: true, subtree: true });
  each(main, arm);

  // Pendant le défilement (et quand une fiche ou la caméra est ouverte), le décor animé se met en pause.
  const root = document.documentElement;
  let idle = 0;
  addEventListener('scroll', () => {
    if (!idle) root.classList.add('scrolling');
    clearTimeout(idle);
    idle = setTimeout(() => { idle = 0; root.classList.remove('scrolling'); }, 180);
  }, { passive: true });
  const overlay = new MutationObserver(() => root.classList.toggle('busy-screen', !!document.querySelector('dialog[open], #camera.on')));
  document.querySelectorAll('dialog, #camera').forEach(n => overlay.observe(n, { attributes: true, attributeFilter: ['open', 'class'] }));

  window.Reveal = {
    // Rejoue l'entrée d'un écran quand on change d'onglet.
    replay(view) {
      seen.clear();
      each(view, n => { watcher.unobserve(n); n.classList.remove('rv', 'in'); arm(n); });
    }
  };
})();
