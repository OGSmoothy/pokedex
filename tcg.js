// Galerie TCG : toutes les séries et tous les sets, en français quand la base les connaît.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  let series = null, current = null, filter = 'all', token = 0, loading = false, listScroll = 0;
  // Langue des cartes affichées. Français : sets français complétés par l'anglais ; autres langues : leurs sets seulement.
  let lang = 'fr';
  try { lang = localStorage.getItem('classeur.tcglang.v1') || 'fr'; } catch {}
  const LANGS = [['fr', 'FR'], ['en', 'EN'], ['de', 'DE'], ['es', 'ES'], ['it', 'IT'], ['pt', 'PT'], ['ja', 'JA'], ['ko', 'KO'], ['zh', 'ZH']];
  const NOTES = {
    fr: 'En français quand c’est possible. « EN » signale une version anglaise.',
    en: 'Sets disponibles en anglais. Les prix Cardmarket sont les mêmes que pour la version française.',
    de: 'Sets disponibles en allemand. Prix Cardmarket identiques à ceux de la version française.',
    es: 'Sets disponibles en espagnol. Prix Cardmarket identiques à ceux de la version française.',
    it: 'Sets disponibles en italien. Prix Cardmarket identiques à ceux de la version française.',
    pt: 'Sets disponibles en portugais. Prix Cardmarket identiques à ceux de la version française.',
    ja: 'Catalogue japonais : extensions et cartes à part, avec leurs propres prix Cardmarket.',
    ko: 'Catalogue coréen : extensions à part, souvent incomplètes dans la base. Pas de prix.',
    zh: 'Catalogue chinois (traditionnel) : extensions à part, certaines cartes sans visuel. Pas de prix.'
  };

  const owned = () => new Set(UI.collection().map(c => c.id));
  function ownedBySet() {
    const m = new Map();
    for (const c of UI.collection()) { if (!m.has(c.setId)) m.set(c.setId, new Set()); m.get(c.setId).add(c.id); }
    return m;
  }

  function logo(set) {
    const name = set.name, list = Images.logos(set.id, set.logo);
    // Sans logo disponible : le code officiel du set, sinon ses initiales.
    const em = Images.emblem(set.id);
    const text = () => em ? UI.el('span', { className: 'logo-emblem', ariaHidden: 'true' },
        UI.el('b', { textContent: em.code }))
      : UI.el('span', { className: 'logo-text', ariaHidden: 'true', textContent: (/^[A-Za-z0-9.-]{1,4}$/.test(set.id) ? set.id : /[\s-]/.test(name) ? name.split(/[\s-]+/).map(w => w[0]).join('') : name).slice(0, 3).toUpperCase() });
    if (!list.length) return text();
    let i = 0;
    const img = UI.el('img', { src: list[0], alt: '', loading: 'lazy' });
    img.onerror = () => { if (++i < list.length) img.src = list[i]; else img.replaceWith(text()); };
    return img;
  }
  function progress(have, total) {
    const bar = UI.el('i'); bar.style.width = (total ? Math.min(100, have / total * 100) : 0) + '%';
    return UI.el('span', { className: 'progress', ariaHidden: 'true' }, bar);
  }
  const retry = (message, fn) => UI.el('div', { className: 'retry' }, UI.el('p', { textContent: message }),
    UI.el('button', { type: 'button', textContent: 'Réessayer', onclick: fn }));

  // ---------- Liste des sets ----------
  async function loadSeries() {
    if (loading) return;
    const wanted = lang + '|' + Games.current();
    loading = true;
    series = null;
    $('#tcg-series').replaceChildren(UI.el('p', { className: 'wait', textContent: 'Chargement des sets…' }));
    try {
      const list = await Api.series(lang, Games.current());
      if (wanted === lang + '|' + Games.current()) { series = list; renderList(); }
    } catch (e) {
      if (wanted === lang + '|' + Games.current()) $('#tcg-series').replaceChildren(retry(e.message, loadSeries));
    } finally { loading = false; if (wanted !== lang + '|' + Games.current()) loadSeries(); }
  }

  function gameBar() {
    $('#tcg-game').replaceChildren(...Games.GAMES.map(g => {
      const b = UI.el('button', { type: 'button', textContent: g.name, ariaPressed: String(g.id === Games.current()) });
      b.style.setProperty('--g', g.color); b.onclick = () => Games.setCurrent(g.id);
      return b;
    }));
    $('#tcg-lang').hidden = Games.current() !== 'pokemon';
    $('#tcg-note').textContent = Games.current() === 'pokemon' ? NOTES[lang] : Games.NOTES[Games.current()];
  }
  Games.onChange(() => {
    current = null; series = null; token++;
    $('#tcg-set').hidden = true; $('#tcg-list').hidden = false;
    gameBar();
    if (!$('#view-tcg').hidden) loadSeries();
  });

  function langBar() {
    $('#tcg-lang').replaceChildren(...LANGS.map(([k, n]) => {
      const b = UI.el('button', { type: 'button', textContent: n, ariaPressed: String(k === lang) });
      b.onclick = () => {
        if (k === lang) return;
        lang = k; try { localStorage.setItem('classeur.tcglang.v1', k); } catch {}
        current = null; $('#tcg-set').hidden = true; $('#tcg-list').hidden = false;
        gameBar(); langBar(); loadSeries();
      };
      return b;
    }));
  }

  function renderList() {
    if (!series) return;
    const q = Logic.normName($('#tcg-filter').value), have = ownedBySet();
    const blocks = series.map(serie => {
      const sets = serie.sets.filter(s => !q || Logic.normName(s.name + serie.name).includes(q));
      if (!sets.length) return null;
      return UI.el('section', { className: 'serie' }, UI.el('h2', { textContent: serie.name }),
        UI.el('div', { className: 'set-grid' }, ...sets.map(s => {
          const total = (s.cardCount || {}).total || 0, n = (have.get(s.id) || new Set()).size;
          const b = UI.el('button', { type: 'button', className: 'set-tile' + (n ? ' mine' : ''), onclick: () => openSet(s.id) },
            UI.el('span', { className: 'logo' }, logo(s)),
            UI.el('strong', { textContent: s.name }),
            UI.el('span', { textContent: (total ? n + ' / ' + total + ' cartes' : n + ' carte(s) possédée(s)') + (s.lang && s.lang !== 'fr' && s.lang !== lang ? ' · ' + s.lang.toUpperCase() : '') }),
            progress(n, total));
          b.dataset.set = s.id;
          return b;
        })));
    }).filter(Boolean);
    $('#tcg-series').replaceChildren(...(blocks.length ? blocks : [UI.el('p', { className: 'wait', textContent: 'Aucun set ne correspond.' })]));
  }

  // ---------- Un set ----------
  function showList() {
    token++; current = null;
    $('#tcg-set').hidden = true; $('#tcg-list').hidden = false;
    renderList();
    scrollTo(0, listScroll);
  }

  async function openSet(id, fromHistory) {
    const mine = ++token;
    if (!fromHistory) { listScroll = scrollY; history.pushState({ set: id }, ''); }
    current = null;
    $('#tcg-list').hidden = true; $('#tcg-set').hidden = false;
    $('#set-head').replaceChildren(); $('#set-cards').replaceChildren(UI.el('p', { className: 'wait', textContent: 'Chargement des cartes…' }));
    scrollTo(0, 0);
    try {
      const set = await Api.set(id, lang);
      if (mine !== token) return;
      if (!set) throw new Error('Set introuvable.');
      current = set;
      renderSet();
    } catch (e) {
      if (mine === token) $('#set-cards').replaceChildren(retry(e.message, () => openSet(id, true)));
    }
  }

  function renderSet() {
    const cards = (current.cards || []).slice().sort((a, b) => String(a.localId).localeCompare(String(b.localId), 'fr', { numeric: true }));
    const date = current.releaseDate ? new Date(current.releaseDate) : null;
    $('#set-head').replaceChildren(
      UI.el('span', { className: 'logo' }, logo(current)),
      UI.el('h2', { textContent: current.name }),
      UI.el('p', { textContent: [(current.serie || {}).name, date && !isNaN(date) ? 'sortie le ' + date.toLocaleDateString('fr-FR') : ''].filter(Boolean).join(' · ') }),
      current.lang === 'en' && lang === 'fr' ? UI.el('p', { textContent: 'Set disponible en anglais seulement dans la base.' }) : '',
      UI.el('p', { id: 'set-count' }),
      UI.el('div', { id: 'set-progress' }));
    $('#set-cards').replaceChildren(...cards.map(c => {
      const b = UI.el('button', { type: 'button', className: 'card-cell', onclick: () => UI.open(c.id, lang) });
      b.dataset.id = c.id; b.dataset.name = c.name;
      const face = UI.el('span', { className: 'face' });
      const empty = () => { face.classList.remove('foreign'); return UI.el('span', { className: 'noimg', textContent: c.name }); };
      // Repère les visuels et les fiches qui ne sont pas dans la langue choisie.
      const flag = l => { face.classList.toggle('foreign', l !== lang && !(lang === 'fr' && l === 'fr')); face.dataset.lang = String(l).toUpperCase(); };
      face.append(UI.cardImage(c, { width: 245, height: 337 }, empty, flag));
      if (c.lang === 'en' && lang === 'fr') { face.classList.add('foreign'); face.dataset.lang = 'EN'; }
      b.append(face, UI.el('span', { className: 'num', textContent: c.localId }),
        UI.el('b', { className: 'tile-price', hidden: true }), UI.el('i', { className: 'tile-missing', textContent: 'Manquante', hidden: true }));
      return b;
    }));
    if (!cards.length) $('#set-cards').append(UI.el('p', { className: 'wait', textContent: 'Les cartes de ce set ne sont pas encore disponibles.' }));
    mark();
  }

  // Met à jour couleurs, compteurs et filtre sans recharger les images.
  function mark() {
    if (!current) return;
    const have = owned(), cells = [...document.querySelectorAll('.card-cell')];
    let n = 0;
    for (const b of cells) {
      const yes = have.has(b.dataset.id); if (yes) n++;
      b.classList.toggle('missing', !yes);
      const mine = yes ? UI.collection().filter(x => x.id === b.dataset.id) : [];
      const best = mine.reduce((m, x) => Math.max(m, x.price || 0), 0);
      const pill = b.querySelector('.tile-price'); pill.hidden = !(yes && best > 0); if (!pill.hidden) pill.textContent = UI.euro(best);
      b.querySelector('.tile-missing').hidden = yes;
      b.setAttribute('aria-label', b.dataset.name + (yes ? ', dans votre collection' : ', manquante'));
      b.hidden = filter === 'owned' ? !yes : filter === 'missing' ? yes : false;
    }
    const value = UI.collection().filter(c => c.setId === current.id).reduce((s, c) => s + (c.price || 0) * c.qty, 0);
    $('#set-count').textContent = n + ' / ' + cells.length + ' cartes · ' + UI.euro(value);
    $('#set-progress').replaceChildren(progress(n, cells.length));
    $('#set-empty').hidden = !cells.length || cells.some(b => !b.hidden);
  }

  function setFilter(next) {
    filter = next;
    document.querySelectorAll('#set-filters button').forEach(o => o.setAttribute('aria-pressed', String(o.dataset.filter === next)));
  }

  $('#tcg-filter').oninput = renderList;
  $('#set-back').onclick = () => { if (history.state && history.state.set) history.back(); else showList(); };
  document.querySelectorAll('#set-filters button').forEach(b => b.onclick = () => { setFilter(b.dataset.filter); mark(); });
  addEventListener('popstate', e => {
    if (e.state && e.state.set) openSet(e.state.set, true);
    else if (!$('#tcg-set').hidden) showList();
  });
  Tilt.hover($('#set-cards'), '.card-cell');

  window.TCG = {
    show() { gameBar(); langBar(); $('#tcg-note').textContent = NOTES[lang]; if (series) { if (!current) renderList(); else mark(); } else loadSeries(); },
    refresh() { if (current) mark(); else renderList(); },
    // Ouvre un set directement sur ses cartes manquantes.
    openMissing(id) { setFilter('missing'); openSet(id); }
  };
})();
