(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const KEY = 'classeur.collection.v1';
  const FINISH = { normal: 'Normale', holo: 'Holographique', reverse: 'Reverse' };
  // Autres jeux : la version brillante s'appelle « Foil ».
  const fin = (f, id) => Games.finishName(f, id) || FINISH[f];
  const ADJ = { en: 'anglaise', ja: 'japonaise', ko: 'coréenne', zh: 'chinoise' };
  const langTag = c => Logic.langOf(c) === 'fr' ? '' : ' · ' + Logic.langOf(c).toUpperCase();
  const euro = v => v === null || v === undefined ? '—' : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(v);

  // Crée un élément sans jamais interpréter de HTML venant de l'extérieur.
  function el(tag, props, ...children) {
    const n = document.createElement(tag);
    Object.assign(n, props || {});
    n.append(...children.filter(c => c !== null && c !== undefined && c !== false));
    return n;
  }
  const later = (source, fn) => source.wait ? setTimeout(fn, source.wait) : fn();
  // <img> qui essaie les visuels d'une carte l'un après l'autre, puis laisse la place à empty().
  function cardImage(card, props, empty, shown) {
    const list = Images.attempts(card);
    if (!list.length) return empty();
    let i = 0;
    const img = el('img', { alt: '', loading: 'lazy', ...props, src: list[0].low });
    img.onload = () => { if (shown) shown(list[i].lang); };
    img.onerror = () => { if (++i < list.length) later(list[i], () => { img.src = list[i].low; }); else img.replaceWith(empty()); };
    return img;
  }
  // Sans aucun visuel : une carte « fantôme » avec le nom et le numéro, plutôt qu'un trou.
  const ghost = (card, alt) => el('div', { className: 'noimg', role: 'img', ariaLabel: (alt || 'Carte') + ', visuel indisponible' },
    el('b', { textContent: alt || (card && card.name) || 'Carte' }),
    card && card.localId ? el('small', { textContent: 'n° ' + card.localId }) : null);
  const picture = (card, alt) => cardImage(card, { alt: alt || '' }, () => ghost(card, alt));

  // Pastille de variation de prix : ▲ vert ou ▼ rouge avec le pourcentage.
  const pct = x => Math.abs(x).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %';
  function chg(d, days) {
    if (!d) return null;
    const up = d.value > 0;
    return el('i', { className: 'chg ' + (up ? 'up' : 'down'), textContent: (up ? '▲ +' : '▼ −') + pct(d.percent),
      ariaLabel: (up ? 'Hausse' : 'Baisse') + ' de ' + pct(d.percent) + ' sur ' + (days || 7) + ' jours' });
  }
  // Petit état vide illustré : une sphère holographique, un titre, une phrase et, au besoin, un bouton.
  function emptyState(icon, title, text, label, action) {
    return el('div', { className: 'empty-state' },
      el('span', { className: 'holo-orb', ariaHidden: 'true' }, svgIcon(icon)),
      el('strong', { textContent: title }), el('p', { textContent: text }),
      label ? el('button', { type: 'button', className: 'primary', textContent: label, onclick: action }) : null);
  }
  function svgIcon(d, size) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    if (size) { svg.setAttribute('width', size); svg.setAttribute('height', size); }
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
    svg.append(p); return svg;
  }
  const ICON = {
    scan: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10',
    heart: 'M12 20s-7.500-4.600-7.500-10.300A4.200 4.200 0 0 1 12 7.200a4.200 4.200 0 0 1 7.500 2.500C19.500 15.400 12 20 12 20Z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
    trash: 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13M10 11v6m4-6v6',
    star: 'm12 3.500 2.700 5.600 6.100.800-4.500 4.200 1.200 6.100L12 17.200l-5.500 3 1.200-6.100-4.500-4.200 6.100-.800Z'
  };

  window.UI = { el, euro, picture, cardImage, chg, svgIcon, emptyState, FINISH, collection: () => collection, wish: () => wish, usd: () => usd,
    persist: () => persist(), save: () => save(), toast: (m, u) => toast(m, u), burst: b => burst(b), show: v => show(v),
    open: (id, lang) => openCard(id, lang), findDex: n => findDex(n) };
  let collection = load();
  const WISH_KEY = 'pokedex.envies.v1';
  const validWish = w => w && typeof w.id === 'string' && typeof w.name === 'string' && typeof w.setId === 'string' && fin(w.finish, w.id);
  let wish = loadWish();
  function loadWish() {
    try { const d = JSON.parse(localStorage.getItem(WISH_KEY)); return Array.isArray(d) ? d.filter(validWish) : []; } catch { return []; }
  }
  let usd = null; // taux dollar → euro, chargé à la demande
  Api.rate().then(r => { usd = r; });
  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(d) ? d : []; } catch { return []; }
  }

  const STATE_KEY = 'pokedex.suivi.v1';
  const AUTO_MS = 60 * 60 * 1000;
  let state = loadState(), refreshing = false, view = 'home';
  function loadState() {
    try {
      const d = JSON.parse(localStorage.getItem(STATE_KEY));
      if (d && History_.valid(d.history)) return { history: d.history, market: Number(d.market) || 0, lastRefresh: Number(d.lastRefresh) || 0 };
    } catch {}
    return { history: [], market: 0, lastRefresh: 0 };
  }
  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(collection));
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
      localStorage.setItem(WISH_KEY, JSON.stringify(wish));
      Sync.schedule();
      return true;
    } catch { toast('Enregistrement impossible : stockage plein ou bloqué.'); return false; }
  }
  // Ajoute un point à la courbe puis enregistre.
  function save() {
    state.history = History_.record(state.history, {
      t: Date.now(), m: state.market,
      v: collection.reduce((s, c) => s + (c.price || 0) * c.qty, 0),
      n: collection.reduce((s, c) => s + c.qty, 0),
      g: Games.valuesByGame(collection)
    });
    const ok = persist();
    renderHome(false);
    renderSettings();
    renderSaveChip();
    renderTabDot();
    renderWishCount();
    if (view === 'collection' && pane === 'wish') renderWish();
    if (view === 'collection' && pane === 'dex') Dex.render();
    if (view === 'collection' && pane === 'trade') Trade.render();
    if (view === 'tcg') TCG.refresh();
    return ok;
  }
  function renderHome(animate) {
    if (view === 'home') Home.render({ collection, history: state.history, lastRefresh: state.lastRefresh, refreshing, open: openCard }, animate);
  }
  // Seul l'écart entre deux prix connus compte comme variation du marché.
  function setPrice(c, value) {
    if (c.price !== null) state.market += (value - c.price) * c.qty;
    track(c, value);
    c.price = value; c.priceDate = new Date().toISOString();
  }
  // Historique de prix d'une carte (collection ou envie) : sert aux ▲ ▼ et à la courbe de la fiche.
  function track(item, value) {
    const now = Date.now();
    // Les cartes ajoutées avant ce suivi démarrent avec leur dernier prix connu.
    if (!item.hist && item.price > 0) item.hist = [[Date.parse(item.priceDate) || now - 86400000, item.price]];
    item.hist = Logic.recordPrice(item.hist, now, value);
  }

  let toastTimer;
  function toast(msg, undo) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    if (undo) t.append(el('button', { type: 'button', className: 'undo', textContent: 'Annuler', onclick: () => { t.hidden = true; undo(); } }));
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 6000 : 3500);
  }
  const status = msg => { $('#status').textContent = msg || ''; };

  // ---------- Navigation ----------
  const VIEWS = ['home', 'scan', 'tcg', 'collection', 'settings'];
  // La pastille de la barre glisse sous l'onglet actif (le bouton Scanner a son propre style).
  function placeMarker() {
    const tab = $('#tab-' + view), mark = $('#nav-on');
    mark.classList.toggle('off', view === 'scan');
    if (view === 'scan') return;
    mark.style.width = tab.offsetWidth + 'px';
    mark.style.transform = 'translateX(' + tab.offsetLeft + 'px)';
  }
  function show(next) {
    const changed = next !== view;
    view = next;
    VIEWS.forEach(v => {
      $('#view-' + v).hidden = v !== view;
      const tab = $('#tab-' + v);
      tab.classList.toggle('active', v === view);
      if (v === view) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    if (view !== 'scan') { stopCam(); if ($('#crop').open) $('#crop').close(); }
    if (view !== 'collection' && selecting) { selecting = false; picked.clear(); $('#select-toggle').setAttribute('aria-pressed', 'false'); $('#select-toggle').textContent = 'Sélectionner'; }
    if (view === 'collection') { renderCollection(); renderWish(); if (pane === 'dex') Dex.render(); if (pane === 'trade') Trade.render(); }
    updateSelbar();
    if (view === 'tcg') TCG.show();
    renderHome(true);
    renderSettings();
    placeMarker();
    scrollTo(0, 0);
    if (changed) Reveal.replay($('#view-' + view));
  }

  // ---------- Apparence ----------
  const THEME_COLOR = { light: '#e4f2ff', dark: '#0f1030' };
  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $('meta[name=theme-color]').content = THEME_COLOR[theme];
    $('#dark').setAttribute('aria-checked', String(theme === 'dark'));
  }
  function toggleTheme() {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    remember('pokedex.theme', theme);
    // Fondu entre les deux thèmes quand le navigateur le permet.
    if (document.startViewTransition && !calm.matches) document.startViewTransition(() => setTheme(theme));
    else setTheme(theme);
  }

  function setTextSize(size) {
    if (size === 'm') delete document.documentElement.dataset.text; else document.documentElement.dataset.text = size;
    document.querySelectorAll('#text-size button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
    requestAnimationFrame(placeMarker);
  }
  function setContrast(on) {
    if (on) document.documentElement.dataset.contrast = 'high'; else delete document.documentElement.dataset.contrast;
    $('#contrast').setAttribute('aria-checked', String(on));
  }

  // ---------- Petites joies ----------
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function burst(big) {
    try { if (navigator.vibrate) navigator.vibrate(big ? [18, 40, 28] : 12); } catch {}
    if (calm.matches) return;
    const colors = ['#63d2ff', '#7a74ff', '#c35ff0', '#ff8fc8', '#ffd59c'];
    const box = el('div', { className: 'burst', ariaHidden: 'true' });
    const n = big ? 46 : 22;
    for (let i = 0; i < n; i++) {
      const dot = el('i'), angle = i / n * Math.PI * 2, far = (big ? 90 : 70) + (i % 3) * (big ? 54 : 38);
      dot.style.setProperty('--x', Math.round(Math.cos(angle) * far * 1.5) + 'px');
      dot.style.setProperty('--y', Math.round(Math.sin(angle) * far - 60) + 'px');
      dot.style.background = colors[i % colors.length];
      box.append(dot);
    }
    document.body.append(box);
    setTimeout(() => box.remove(), 1100);
  }

  // ---------- Scan ----------
  let busy = false;
  // Zoom et objectif choisis sont retenus d'une fois sur l'autre.
  const remember = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const recall = k => { try { return localStorage.getItem(k); } catch { return null; } };
  let zoom = Number(recall('pokedex.zoom')) || 2, torchOn = false;
  function paintTorch() {
    const b = $('#torch'); b.setAttribute('aria-pressed', String(torchOn));
    b.setAttribute('aria-label', torchOn ? 'Éteindre la lampe' : 'Allumer la lampe');
  }

  const px = n => n.toLocaleString('fr-FR');
  // Définition réellement exploitée, pour savoir ce que l'appareil photo apporte.
  function quality(text) { $('#quality').textContent = text; $('#quality').hidden = !text; }
  function cardQuality(canvas) {
    if (!canvas.native) return quality('');
    const from = canvas.source === 'photo' ? 'photo pleine définition' : canvas.source === 'video' ? 'image vidéo' : 'votre photo';
    quality('Carte lue sur ' + px(canvas.native) + ' px de large (' + from + (canvas.rectified ? ', bords détectés et carte redressée' : ', bords non détectés') + ').' +
      (canvas.why ? ' Raison : ' + canvas.why + '.' : '') +
      (canvas.native < 700 ? ' C’est peu : cadrez la carte plus grande ou utilisez « Prendre une photo ».' : ''));
  }

  async function applyZoom(level) {
    zoom = level;
    document.querySelectorAll('#zooms button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.zoom) === zoom)));
    const rest = await Scanner.setZoom(zoom);
    if (zoom === level) $('#video').style.transform = rest > 1.01 ? 'scale(' + rest + ')' : '';
  }
  async function startCam(lens) {
    try {
      if (!await Scanner.startCamera($('#video'), lens || recall('pokedex.objectif'))) return;
      $('#camera').classList.add('on');
      $('#shoot').hidden = false; $('#start').hidden = true; $('#take').classList.remove('primary', 'full');
      await applyZoom(zoom);
      torchOn = false; $('#torch').hidden = !Scanner.torchSupported(); paintTorch();
      $('#lens').hidden = (await Scanner.lenses()).length < 2;
      status('Tenez la carte à environ 25 cm. Image floue ? Reculez, touchez l’écran, ou changez d’objectif.');
      const r = Scanner.resolution();
      quality(r ? 'Vidéo de la caméra : ' + px(r.width) + ' × ' + px(r.height) + ' px.' : '');
    } catch (e) {
      stopCam();
      status('Caméra non accessible. Autorisez-la dans le navigateur, ou utilisez « Prendre une photo ».');
    }
  }
  function stopCam() {
    Scanner.stopCamera();
    if ($('#camera').classList.contains('on') && !busy) quality('');
    $('#camera').classList.remove('on');
    torchOn = false; $('#torch').hidden = true; $('#lens').hidden = true;
    $('#shoot').hidden = true; $('#start').hidden = false; $('#take').classList.add('primary', 'full');
  }
  async function nextLens() {
    const list = await Scanner.lenses();
    if (list.length < 2) return;
    const next = list[(list.indexOf(Scanner.currentLens()) + 1) % list.length];
    remember('pokedex.objectif', next);
    await startCam(next);
    status('Objectif ' + (list.indexOf(next) + 1) + ' sur ' + list.length + '. Gardez celui qui reste net.');
  }
  async function fromFile(input) {
    const f = input.files[0]; input.value = '';
    if (!f) return;
    stopCam();
    try { Crop.open(await Scanner.fileToCanvas(f), c => { analyse(c); $('#status').scrollIntoView({ block: 'center' }); }); }
    catch { status('Image non lisible.'); }
  }

  // ---------- Scan visuel ----------
  const mo = n => (n / 1e6).toFixed(0) + ' Mo';
  const gname = () => Games.nameOf(Games.current());
  async function visualState() {
    const i = await Visual.info(Games.current()), box = $('#visual-box'), state = $('#visual-state');
    box.hidden = i.ready;
    $('#visual-text').textContent = 'Le scan visuel compare la photo à toutes les cartes : bien plus fiable que la lecture du numéro.';
    $('#visual-install').hidden = false;
    state.textContent = i.ready ? gname() + ' : ' + i.n + ' cartes' + (isNaN(new Date(i.built)) ? '' : ' · base du ' + new Date(i.built).toLocaleDateString('fr-FR')) + ' · Toucher pour vérifier les mises à jour.'
      : 'Base ' + gname() + ' pas encore téléchargée. Toucher pour l’installer (une seule fois).';
    return i;
  }
  let installing = false;
  async function visualInstall() {
    if (installing) return;
    installing = true;
    const bar = $('#visual-bar'), state = $('#visual-state');
    bar.hidden = false; bar.value = 0; $('#visual-install').hidden = true;
    $('#visual-text').textContent = 'Téléchargement de la base visuelle…';
    try {
      const game = Games.current(), had = await Visual.info(game), last = await Visual.latest(game);
      if (had.ready && last && last.built === had.built) { state.textContent = 'Base à jour (' + had.n + ' cartes).'; return; }
      await Visual.install((p, got) => { bar.value = p; state.textContent = 'Téléchargement… ' + mo(got); $('#visual-text').textContent = 'Téléchargement de la base visuelle… ' + mo(got); }, game);
    } catch (e) {
      state.textContent = e.message || 'Téléchargement impossible.';
      $('#visual-text').textContent = e.message || 'Téléchargement impossible.';
      $('#visual-install').hidden = false; $('#visual-install').textContent = 'Réessayer';
    } finally { installing = false; bar.hidden = true; }
    await visualState();
  }

  const SURE = { score: 0.9, margin: 0.05 };
  async function analyse(canvas) {
    if (busy) return;
    const game = Games.current();
    if (game !== 'pokemon' && !(await Visual.info(game)).ready) { status('Pour scanner des cartes ' + gname() + ', installez d’abord la base visuelle (bouton ci-dessus), ou cherchez par nom.'); await visualState(); return; }
    busy = true; $('#camera').classList.add('busy'); $('#shoot').disabled = true; $('#results').replaceChildren();
    cardQuality(canvas);
    try {
      // 1. Comparaison visuelle avec toute la base (si installée).
      let seen = null;
      if ((await Visual.info(game)).ready) {
        status('Comparaison avec toutes les cartes…');
        try { seen = await Visual.match(canvas, game); } catch (e) { console.warn(e); }
        if (seen && seen.length) {
          const first = Logic.rankVisual(seen, null).rows;
          status('Meilleure correspondance : ' + first[0].name + ' n° ' + first[0].localId + '. Je lis aussi le numéro pour confirmer…');
          await renderResults(first.slice(0, 12));
        }
      }
      // 2. Lecture du nom et du numéro : confirme, ou sert seule si la base visuelle manque.
      let ocr = { name: '', numbers: [] };
      // Les numéros lus par l'OCR suivent le format Pokémon : pour les autres jeux, l'image seule décide.
      try { if (game === 'pokemon') ocr = await Scanner.read(canvas, seen ? () => {} : status); } catch (e) { if (!seen) throw e; }
      if (seen && seen.length) {
        const { rows, margin } = Logic.rankVisual(seen, ocr);
        const top = rows[0];
        const label = ocr.numbers.length ? ' Numéro lu : ' + ocr.numbers[0].prefix + ocr.numbers[0].num + '/' + ocr.numbers[0].total + '.' : '';
        if (top.score >= SURE.score && margin >= SURE.margin && (top.numberHit || !ocr.numbers.length)) {
          status('Reconnue : ' + top.name + ' n° ' + top.localId + '.' + label);
          await renderResults(rows.slice(0, 12));
          openCard(top.id);
        } else {
          status('Plusieurs cartes possibles : touchez la bonne.' + label);
          await renderResults(rows.slice(0, 12));
        }
        return;
      }
      const { name, numbers } = ocr;
      if (!numbers.length) {
        status('Numéro illisible. Reprenez une photo nette, sans reflet, avec la carte bien dans le cadre, ou cherchez par nom ci-dessous.');
        return;
      }
      status('Recherche de la carte…');
      let list = [], used = numbers[0];
      for (const n of numbers) { list = await Api.findByNumber(n); if (list.length) { used = n; break; } }
      const label = used.prefix + used.num + '/' + used.prefix + used.total;
      $('#q-number').value = label;
      if (!list.length) { status('Numéro lu : ' + label + '. Aucune carte trouvée : vérifiez-le ci-dessous.'); return; }
      list.sort((a, b) => Logic.nameScore(b.name, name) - Logic.nameScore(a.name, name));
      status('Numéro lu : ' + label + '. Touchez la bonne carte.');
      await renderResults(list);
    } catch (e) {
      status(e.message || 'La lecture a échoué.');
    } finally {
      busy = false; $('#camera').classList.remove('busy'); $('#shoot').disabled = false;
    }
  }

  async function renderResults(list) {
    const shown = list.slice(0, 24);
    const tiles = await Api.pool(shown, 5, async c => {
      const other = Games.gameOf(c.id) !== 'pokemon';
      const setId = other ? ((c.set && c.set.name) || '') : c.id.slice(0, c.id.lastIndexOf('-'));
      const s = other ? null : await Api.set(setId).catch(() => null);
      return el('button', { className: 'tile', type: 'button', onclick: () => openCard(c.id) },
        picture(c, c.name),
        el('strong', { textContent: c.name }),
        el('span', { textContent: (s ? s.name : setId) + ' · n° ' + c.localId + (c.lang === 'en' ? ' · EN' : '') + (typeof c.visual === 'number' ? ' · ' + Math.round(Math.max(0, c.visual) * 100) + ' %' : '') }));
    });
    $('#results').replaceChildren(...tiles);
    if (list.length > shown.length) $('#results').append(el('p', { textContent: (list.length - shown.length) + ' autres résultats : ajoutez le numéro pour préciser.' }));
  }

  // Cartes d'un Pokémon du Pokédex : touchées depuis une case manquante.
  async function findDex(n) {
    show('scan'); $('#results').replaceChildren(); $('#q-name').value = ''; $('#q-number').value = '';
    status('Recherche des cartes du Pokémon n° ' + n + '…');
    try {
      const list = await Api.byDex(n);
      status(list.length ? list.length + ' carte(s) pour le Pokémon n° ' + n + '. Touchez celle qui vous manque.' : 'Aucune carte trouvée pour le Pokémon n° ' + n + '.');
      await renderResults(list);
    } catch (e) { status(e.message); }
  }

  // ---------- Fiche carte ----------
  let tilt = null, sheetToken = 0;
  function bigCard(card, shown) {
    const list = Images.attempts(card);
    const face = el('div', { className: 'card3d' });
    const empty = () => el('div', { className: 'noimg', textContent: card.name });
    if (list.length) {
      let i = 0, small = false;
      const img = el('img', { alt: card.name, draggable: false });
      // La petite image s'affiche tout de suite, la grande la recouvre dès qu'elle arrive.
      const load = () => {
        face.style.backgroundImage = 'url("' + encodeURI(list[i].low) + '")';
        small = false; img.src = list[i].high;
      };
      img.onload = () => shown(list[i].lang);
      img.onerror = () => {
        if (!small) { small = true; img.src = list[i].low; }
        else if (++i < list.length) later(list[i], load);
        else { face.style.backgroundImage = ''; img.replaceWith(empty()); }
      };
      load();
      face.append(img);
    } else face.append(empty());
    const foil = el('i', { className: 'foil' });
    face.append(foil, el('i', { className: 'glare' }));
    return { stage: el('div', { className: 'stage' }, face), foil };
  }

  function details(card) {
    const rows = [
      ['Catégorie', card.category], ['Type', (card.types || []).join(', ')], ['PV', card.hp], ['Stade', card.stage],
      ['Dresseur', card.trainerType], ['Énergie', card.energyType], ['Rareté', card.rarity], ['Illustrateur', card.illustrator],
      ...(card.extra || []), ['Texte', card.game ? card.description : '']
    ].filter(r => r[1] !== '' && r[1] !== null && r[1] !== undefined && r[1] !== 0 || (r[1] === 0 && r[0] === 'Coût'));
    return el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  }

  async function openCard(id, prefer, again) {
    const mine = ++sheetToken;

    const box = $('#sheet-body');
    if (tilt) { tilt.destroy(); tilt = null; }
    clearActions();
    box.replaceChildren(el('p', { textContent: 'Chargement du prix…' }));
    if (!$('#sheet').open) $('#sheet').showModal();
    try {
      const card = await Api.card(id, { fresh: !again });
      if (!card) throw new Error('Carte introuvable.');
      usd = await Api.rate();
      const game = Games.gameOf(card.id);
      const set = game === 'pokemon' ? await Api.set(card.set.id).catch(() => null) : null;
      if (mine !== sheetToken || !$('#sheet').open) return;
      const have = collection.filter(c => c.id === card.id);
      // Langue de la fiche : celle du catalogue pour le japonais, le coréen et le chinois ; sinon celle choisie (visuel et nom).
      const ownLang = game !== 'pokemon' ? 'en' : (Logic.splitId(card.id) || {}).code || null;
      let want = ownLang || prefer || (have.length ? Logic.langOf(have[0]) : (card.lang === 'en' ? 'en' : 'fr'));
      const faceData = !ownLang && want !== 'fr' && Logic.EUROPE.includes(want) ? await Api.face(card.id, want) : null;
      if (mine !== sheetToken || !$('#sheet').open) return;
      const shown = faceData ? { ...card, name: faceData.name || card.name, image: faceData.image || card.image, rarity: faceData.rarity || card.rarity } : card;
      const finishes = Logic.finishesOf(card);
      const select = el('select', { id: 'finish' }, ...finishes.map(f => el('option', { value: f, textContent: fin(f, card.id) })));
      if (have.length && finishes.includes(have[0].finish)) select.value = have[0].finish;
      const choices = ownLang ? Logic.LANGS.filter(l => l[0] === ownLang)
        : Logic.LANGS.filter(l => Logic.EUROPE.includes(l[0]) || l[0] === want);
      const langSel = el('select', { id: 'lang' }, ...choices.map(([k, n]) => el('option', { value: k, textContent: n })));
      langSel.value = want;
      langSel.disabled = !!ownLang;
      langSel.onchange = () => { if (Logic.EUROPE.includes(langSel.value) && langSel.value !== want) openCard(card.id, langSel.value, true); };
      const language = el('p', { className: 'note', id: 'language', hidden: true });
      const say = t => { language.textContent = t; language.hidden = !t; };
      if (card.lang === 'en' && !ownLang && want === 'fr') say('Fiche en anglais : cette carte n’existe pas en français dans la base.');
      else if (!ownLang && want !== 'fr' && Logic.EUROPE.includes(want) && !faceData) say('Pas de fiche ' + Logic.langName(want).toLowerCase() + ' dans la base : fiche française affichée.');
      const { stage, foil } = bigCard(shown, l => {
        if (ownLang || !Logic.EUROPE.includes(want)) return;
        if (l !== want && !(l === 'fr' && want === 'fr') && !(card.lang === 'en' && want === 'fr')) say('Visuel ' + Logic.langName(l).toLowerCase() + ' : pas de visuel ' + Logic.langName(want).toLowerCase() + ' disponible.');
      });
      const prices = el('div', { className: 'prices' }), markets = el('div', { className: 'markets' });
      const draw = () => {
        foil.dataset.kind = Logic.foilFor(card, select.value);
        marketsView(markets, card, select.value);
        const p = Logic.priceFor(card, select.value, usd);
        if (!p) { prices.replaceChildren(el('p', { textContent: game === 'riftbound' ? 'Pas encore de prix pour cette carte : voyez les places de marché ci-dessous.' : ownLang === 'ko' || ownLang === 'zh' ? 'Pas de prix dans la base pour les cartes coréennes et chinoises.' : 'Prix indisponible pour cette version.' })); return; }
        const row = (k, v) => el('div', {}, el('span', { textContent: k }), el('b', { textContent: euro(v) }));
        const date = p.updated ? new Date(p.updated) : null;
        const when = date && !isNaN(date) ? ', relevé du ' + date.toLocaleDateString('fr-FR') : '';
        const src = p.source === 'tcgplayer' ? 'TCGplayer (dollars convertis en euros, pas de prix Cardmarket)' : 'Cardmarket';
        // Courbe et variation : seulement pour une carte déjà suivie (collection ou envies).
        const hist = histFor(card.id, select.value);
        const trendBox = hist && hist.length > 1 ? trendView(hist, p.value) : null;
        prices.replaceChildren(...[p.trend !== null && row('Tendance', p.trend), trendBox, p.avg30 !== null && row('Moyenne 30 j', p.avg30), p.low !== null && row('Offre la plus basse', p.low)].filter(Boolean),
          el('small', { textContent: src + when + '. ' + (ownLang ? 'Prix de la version ' + (ADJ[ownLang] || '') + '. Indicatif : varie selon l’état.'
            : want !== 'fr' && Logic.EUROPE.includes(want) ? 'Cardmarket ne distingue pas les langues européennes : même prix qu’en français. Indicatif : varie selon l’état.'
            : 'Indicatif : varie selon l’état et la langue.') }));
      };
      select.onchange = draw; draw();
      const hint = el('p', { className: 'note', textContent: 'Survolez la carte ou faites glisser le pouce dessus.' });
      const gyro = el('button', { type: 'button', id: 'gyro', textContent: 'Incliner avec le téléphone', ariaPressed: 'false' });
      const setGyro = on => { gyro.ariaPressed = String(on); gyro.textContent = on ? 'Arrêter le gyroscope' : 'Incliner avec le téléphone'; };
      const startGyro = async () => {
        try {
          setGyro(true);
          await tilt.startGyro(() => { setGyro(false); hint.textContent = 'Aucun signal du gyroscope. Utilisez le pouce.'; });
        } catch (e) { setGyro(false); hint.textContent = e.message; }
      };
      gyro.onclick = () => { if (gyro.ariaPressed === 'true') { tilt.stopGyro(); setGyro(false); } else startGyro(); };
      const touch = matchMedia('(pointer: coarse)').matches;
      box.replaceChildren(...[
        el('div', { className: 'showcase' }, stage),
        language,
        touch && window.DeviceOrientationEvent ? gyro : null,
        hint,
        el('h2', { textContent: shown.name }),
        el('p', { textContent: (set ? set.name : card.set.name) + ' · ' + card.localId + '/' + ((card.set.cardCount || {}).official || '?') }),
        el('p', { className: 'pill ' + (have.length ? 'up' : ''), textContent: have.length ? 'Dans ma collection : ' + have.map(c => c.qty + ' × ' + fin(c.finish, c.id).toLowerCase()).join(', ') : 'Pas encore dans ma collection' }),
        prices,
        markets,
        el('label', {}, 'Version ', select),
        el('label', {}, 'Langue ', langSel),
        details(shown),
        ...have.map(c => el('button', { type: 'button', className: 'danger', textContent: 'Supprimer de ma collection (' + fin(c.finish, c.id).toLowerCase() + ', ' + c.qty + ' ex.)',
          onclick: () => { if (removeCard(c)) $('#sheet').close(); } })),
      ].filter(Boolean));
      showActions(shown, set, select, langSel);
      tilt = Tilt.attach(stage);
      if (touch && tilt.wanted) startGyro();
      box.scrollTop = 0;
    } catch (e) {
      if (mine === sheetToken) box.replaceChildren(el('p', { textContent: e.message }));
    }
  }

  const TCGP = { pokemon: 'pokemon', mtg: 'magic', lorcana: 'lorcana', onepiece: 'one-piece-card-game', riftbound: 'riftbound-league-of-legends-trading-card-game' };
  // Places de marché côte à côte : prix connus (Cardmarket, TCGplayer) et recherches sur les autres.
  function marketsView(box, card, finish) {
    const m = Logic.compareMarkets(card, finish, usd);
    const row = (key, name, note, p) => el('div', { className: 'mk' + (m.cheaper === key ? ' best' : '') },
      el('span', {}, el('strong', { textContent: name }), el('small', { textContent: note })),
      p ? el('b', { textContent: euro(p.value) }) : el('em', { textContent: 'pas de prix' }),
      m.cheaper === key ? el('i', { className: 'chg up', textContent: 'Le moins cher' }) : null);
    const q = encodeURIComponent(card.name), num = encodeURIComponent(card.name + ' ' + card.localId);
    const link = (t, u) => el('a', { href: u, target: '_blank', rel: 'noopener', textContent: t + ' ↗' });
    box.replaceChildren(el('h3', { textContent: 'Places de marché' }),
      row('cardmarket', 'Cardmarket', 'Euros · tendance', m.cardmarket),
      row('tcgplayer', 'TCGplayer', usd ? 'Dollars convertis · cours du marché' : 'Taux de change indisponible', m.tcgplayer),
      el('div', { className: 'mk-links' },
        link('Cardmarket', (card.links && card.links.cardmarket) || (card.links ? card.links.search : 'https://www.cardmarket.com/fr/Pokemon/Products/Search?searchString=') + q),
        link('TCGplayer', (card.links && card.links.tcgplayer) || 'https://www.tcgplayer.com/search/' + TCGP[card.game || 'pokemon'] + '/product?q=' + q),
        link('eBay · ventes terminées', 'https://www.ebay.fr/sch/i.html?_nkw=' + num + '&LH_Sold=1&LH_Complete=1')));
  }

  // Relevés de prix connus pour cette carte et cette version (collection d'abord, puis envies).
  function histFor(id, finish) {
    const it = collection.find(c => c.id === id && c.finish === finish) || wish.find(w => w.id === id && w.finish === finish);
    return it && it.hist;
  }
  // Courbe du prix de la carte et variation depuis le premier relevé.
  function trendView(hist, price) {
    const pts = hist.filter(p => p[1] > 0);
    if (pts.length < 2) return null;
    const W = 300, H = 64, P = 5, t0 = pts[0][0], t1 = pts[pts.length - 1][0], vs = pts.map(p => p[1]);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi === lo) { hi += 1; lo -= 1; }
    const x = t => P + (t1 === t0 ? 0 : (t - t0) / (t1 - t0)) * (W - 2 * P);
    const y = v => H - P - (v - lo) / (hi - lo) * (H - 2 * P);
    const NS = 'http://www.w3.org/2000/svg';
    const node = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const line = pts.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('');
    const d = Logic.deltaOf({ price, hist: pts }, Date.now(), 3650);
    const svg = node('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'spark ' + (d ? (d.value > 0 ? 'up' : 'down') : ''), role: 'img',
      'aria-label': 'Évolution du prix depuis le ' + new Date(t0).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) });
    svg.append(node('path', { class: 'area', d: line + 'L' + x(t1).toFixed(1) + ' ' + H + 'L' + x(t0).toFixed(1) + ' ' + H + 'Z' }),
      node('path', { class: 'line', d: line }),
      node('circle', { class: 'end', cx: x(t1).toFixed(1), cy: y(pts[pts.length - 1][1]).toFixed(1), r: 4 }));
    const caption = el('span', { textContent: 'Depuis le ' + new Date(t0).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' : ' });
    return el('div', { className: 'trend' }, svg, el('p', {}, caption, d ? el('b', { className: 'chg ' + (d.value > 0 ? 'up' : 'down'),
      textContent: (d.value > 0 ? '▲ +' : '▼ −') + euro(Math.abs(d.value)) + ' (' + (d.value > 0 ? '+' : '−') + pct(d.percent) + ')' }) : el('b', { textContent: 'stable' })));
  }
  function clearActions() { const a = $('#sheet-actions'); a.hidden = true; a.replaceChildren(); }
  // Boutons toujours visibles en bas de la fiche : envie et ajout.
  function showActions(card, set, select, langSel) {
    const a = $('#sheet-actions');
    const heart = el('button', { type: 'button', className: 'heart', onclick: () => {
      const on = toggleWish(card, set, select.value); paint(on); heart.classList.remove('pop'); void heart.offsetWidth; heart.classList.add('pop');
    } }, svgIcon(ICON.heart, 24));
    const paint = on => { heart.setAttribute('aria-pressed', String(on)); heart.ariaLabel = on ? 'Retirer des envies' : 'Ajouter aux envies'; };
    paint(wish.some(w => w.id === card.id));
    const mine = () => collection.filter(c => c.id === card.id);
    let star = null;
    if (mine().length) {
      const paintStar = () => { const on = mine().every(c => c.fav); star.setAttribute('aria-pressed', String(on)); star.setAttribute('aria-label', on ? 'Retirer des favoris' : 'Ajouter aux favoris'); };
      star = el('button', { type: 'button', className: 'heart star', onclick: () => {
        const on = !mine().every(c => c.fav); mine().forEach(c => { c.fav = on; });
        save(); paintStar(); toast(on ? 'Ajoutée aux favoris.' : 'Retirée des favoris.');
      } }, svgIcon(ICON.star, 24));
      paintStar();
    }
    a.replaceChildren(...[heart, star, el('button', { className: 'primary', type: 'button', textContent: 'Ajouter à ma collection', onclick: () => add(card, set, select.value, langSel.value) })].filter(Boolean));
    a.hidden = false;
  }

  function add(card, set, finish, lang) {
    lang = lang || 'fr';
    const found = collection.find(x => x.id === card.id && x.finish === finish && Logic.langOf(x) === lang);
    const p = Logic.priceFor(card, finish, usd);
    if (found) { if (p) setPrice(found, p.value); found.qty++; }
    else collection.push({
      id: card.id, finish, lang, dex: Array.isArray(card.dexId) ? card.dexId.slice() : [], qty: 1, name: card.name, localId: String(card.localId), image: card.image || null,
      rarity: card.rarity || '', setId: card.set.id, setName: (set && set.name) || card.set.name,
      setDate: (set && set.releaseDate) || '', setTotal: (card.set.cardCount || {}).official || 0,
      price: p ? p.value : null, priceDate: new Date().toISOString(), addedAt: Date.now(), hist: p ? [[Date.now(), p.value]] : []
    });
    // Une carte qu'on possède n'a plus besoin d'être dans les envies.
    const wished = wish.findIndex(w => w.id === card.id);
    if (wished >= 0) wish.splice(wished, 1);
    const rare = Logic.isRare(card.rarity);
    if (save()) {
      const won = Dex.check();
      toast((rare ? 'Carte rare ! ' : '') + card.name + ' ajoutée' + (wished >= 0 ? ' (retirée des envies)' : '') + '.' +
        (won.length ? ' Badge ' + Logic.TIERS[won[0].level] + ' : ' + won[0].name + ' !' : ''));
      $('#sheet').close(); burst(rare || won.length > 0);
    }
  }

  // ---------- Collection ----------
  const trashIcon = () => svgIcon(ICON.trash, 18);
  const openSets = new Set();
  let sortMode = ['edition', 'valeur', 'recent', 'variation'].includes(recall('pokedex.tri')) ? recall('pokedex.tri') : 'edition';
  let pane = 'cards', selecting = false, quiet = 0;
  let binder = ['all', 'fav', 'dup'].includes(recall('pokedex.classeur')) ? recall('pokedex.classeur') : 'all';
  const picked = new Set();
  let gridMode = recall('pokedex.vue') === 'grille';

  // Une ligne de carte : image, nom, prix avec sa variation, quantité. En mode sélection : case à cocher.
  function rowFor(c, flat) {
    const d = Logic.deltaOf(c, Date.now(), 7);
    const row = el('div', { className: 'row' + (selecting ? ' selecting' : '') + (picked.has(c) ? ' picked' : '') });
    row.append(
      ...(selecting ? [el('span', { className: 'check', ariaHidden: 'true' })] : []),
      picture(c, c.name),
      el('button', { type: 'button', className: 'info', onclick: () => { if (!selecting) openCard(c.id); } },
        el('strong', {}, c.fav ? el('span', { className: 'fav-star', ariaLabel: 'Favori', textContent: '★ ' }) : null, c.name),
        el('span', { textContent: (flat ? c.setName + ' · ' : '') + 'n° ' + c.localId + ' · ' + fin(c.finish, c.id) + langTag(c) }),
        el('span', { className: 'price' }, el('b', { textContent: euro(c.price) }), chg(d))),
      el('div', { className: 'qty' },
        el('button', { type: 'button', textContent: '−', ariaLabel: 'Retirer un exemplaire', onclick: () => change(c, -1) }),
        el('span', { textContent: c.qty }),
        el('button', { type: 'button', textContent: '+', ariaLabel: 'Ajouter un exemplaire', onclick: () => change(c, 1) }),
        el('button', { type: 'button', className: 'trash', ariaLabel: 'Supprimer ' + c.name + ' de la collection', onclick: () => removeCard(c) }, trashIcon())));
    bindSelect(row, c, '.qty');
    return row;
  }

  // Toucher une carte la coche en mode sélection ; un appui long démarre la sélection.
  function bindSelect(node, c, skip) {
    node.onclick = () => { if (selecting && !quiet) togglePick(c, node); };
    node.oncontextmenu = e => e.preventDefault();
    let timer = 0, x0 = 0, y0 = 0;
    const stop = () => { clearTimeout(timer); timer = 0; };
    node.addEventListener('pointerdown', e => {
      if (selecting || (skip && e.target.closest(skip))) return;
      x0 = e.clientX; y0 = e.clientY; stop();
      timer = setTimeout(() => {
        timer = 0; quiet = Date.now();
        setTimeout(() => { quiet = 0; }, 450);
        try { if (navigator.vibrate) navigator.vibrate(15); } catch {}
        picked.add(c); setSelecting(true);
      }, 500);
    });
    node.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => node.addEventListener(t, stop));
  }

  // Vue « classeur » : la carte en grand, son prix en pastille, ★ et quantité en coin.
  function tileFor(c) {
    const t = el('button', { type: 'button', className: 'tile' + (selecting ? ' selecting' : '') + (picked.has(c) ? ' picked' : ''),
      ariaLabel: c.name + ', ' + euro(c.price) + (c.qty > 1 ? ', ' + c.qty + ' exemplaires' : ''),
      onclick: () => { if (!selecting) openCard(c.id); } },
      ...(selecting ? [el('span', { className: 'check', ariaHidden: 'true' })] : []),
      el('span', { className: 'face' }, picture(c, c.name)),
      c.fav ? el('i', { className: 'tile-fav', ariaHidden: 'true', textContent: '★' }) : null,
      c.qty > 1 ? el('i', { className: 'tile-qty', textContent: '×' + c.qty }) : null,
      el('b', { className: 'tile-price', textContent: euro(c.price) }));
    t.addEventListener('click', () => { if (selecting && !quiet) togglePick(c, t); });
    t.oncontextmenu = e => e.preventDefault();
    let timer = 0;
    t.addEventListener('pointerdown', () => { if (selecting) return; clearTimeout(timer); timer = setTimeout(() => { timer = 0; quiet = Date.now(); setTimeout(() => { quiet = 0; }, 450); try { if (navigator.vibrate) navigator.vibrate(15); } catch {} picked.add(c); setSelecting(true); }, 500); });
    ['pointerup', 'pointercancel', 'pointerleave', 'pointermove'].forEach(e => t.addEventListener(e, () => { clearTimeout(timer); timer = 0; }));
    return t;
  }
  // Une barre de couleur à gauche signale le jeu de chaque carte (seulement quand plusieurs jeux sont mêlés).
  const mixed = () => Games.breakdown(collection).length > 1;
  const tag = (n, c) => { if (mixed()) { n.classList.add('gc'); n.style.setProperty('--g', Games.colorOf(c.id)); } return n; };
  const itemsFor = (list, flat) => gridMode ? [el('div', { className: 'tiles' }, ...list.map(c => tag(tileFor(c), c)))] : list.map(c => tag(rowFor(c, flat), c));

  // Sélecteur de jeu de la collection : une pastille de couleur et la valeur de chaque jeu.
  function renderGameChips() {
    const parts = Games.breakdown(collection), row = $('#col-games');
    if (parts.length < 2 && Games.getView() !== 'all') Games.setView('all');
    row.hidden = parts.length < 2;
    if (parts.length < 2) return;
    const total = parts.reduce((s, e) => s + e.value, 0);
    const chip = (id, label, color, v) => {
      const b = el('button', { type: 'button', ariaPressed: String(Games.getView() === id) }, el('i', { className: 'gdot' }), el('span', { textContent: label }), el('small', { textContent: euro(v) }));
      b.style.setProperty('--g', color); b.onclick = () => Games.setView(id);
      return b;
    };
    row.replaceChildren(chip('all', 'Tous', '#7a6cf0', total), ...parts.map(e => chip(e.id, e.name, e.color, e.value)));
  }
  Games.onView(() => { renderHome(false); if (view === 'collection') renderCollection(); });

  function renderCollection() {
    renderGameChips();
    const mine = collection.filter(Games.inView);
    const q = Logic.normName($('#filter').value);
    const items = Logic.binderFilter(mine.filter(c => !q || Logic.normName(c.name + c.setName).includes(q)), binder);
    const value = list => list.reduce((s, c) => s + (c.price || 0) * c.qty, 0);
    const count = list => list.reduce((s, c) => s + c.qty, 0);
    const missing = mine.filter(c => c.price === null).length;
    if (binder === 'dup') {
      const spare = mine.filter(c => c.qty > 1);
      $('#summary').textContent = spare.reduce((s, c) => s + Logic.spare(c), 0) + ' exemplaire(s) en double · ' + euro(spare.reduce((s, c) => s + (c.price || 0) * Logic.spare(c), 0));
    } else if (binder === 'fav') {
      const fav = mine.filter(c => c.fav);
      $('#summary').textContent = count(fav) + ' favori(s) · ' + euro(value(fav));
    } else $('#summary').textContent = count(mine) + ' carte(s)' + (Games.getView() === 'all' ? '' : ' ' + Games.nameOf(Games.getView())) + ' · valeur estimée ' + euro(value(mine)) + (missing ? ' (' + missing + ' sans prix)' : '');
    document.querySelectorAll('#binders button[data-binder]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.binder === binder)));
    $('#grid-toggle').setAttribute('aria-pressed', String(gridMode));
    $('#grid-toggle').textContent = gridMode ? 'Liste' : 'Grille';
    $('#binders').hidden = !collection.length;
    document.querySelectorAll('#sorts button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === sortMode)));
    $('#select-toggle').hidden = !collection.length;
    $('#sorts').hidden = !collection.length;
    $('#filter').hidden = !collection.length;
    if (sortMode !== 'edition') {
      const sorted = Logic.sortCards(items, sortMode, Date.now());
      const head = { valeur: 'Des plus chères aux moins chères', recent: 'Ajoutées en dernier d’abord', variation: 'Plus fortes variations sur 7 jours' }[sortMode];
      const box = el('div', { className: 'flat panel' }, el('small', { textContent: head }), ...itemsFor(sorted, true));
      box.dataset.key = 'flat';
      $('#sets').replaceChildren(items.length ? box : '');
    } else {
      const groups = new Map();
      for (const c of items) { if (!groups.has(c.setId)) groups.set(c.setId, []); groups.get(c.setId).push(c); }
      const gi = l => Games.GAMES.findIndex(x => x.id === Games.gameOf(l[0].id));
      const sorted = [...groups.values()].sort((a, b) => gi(a) - gi(b) || (b[0].setDate || '').localeCompare(a[0].setDate || '') || a[0].setName.localeCompare(b[0].setName));
      const heads = new Set();
      $('#sets').replaceChildren(...sorted.flatMap(list => {
        const gid = Games.gameOf(list[0].id), lead = [];
        if (Games.getView() === 'all' && mixed() && !heads.has(gid)) {
          heads.add(gid);
          const part = Games.breakdown(items).find(e => e.id === gid);
          const h = el('h3', { className: 'game-head' }, el('i', { className: 'gdot' }), el('span', { textContent: Games.nameOf(gid) }), el('small', { textContent: part ? euro(part.value) : '' }));
          h.style.setProperty('--g', Games.colorOf(list[0].id)); lead.push(h);
        }
        const s = list[0];
        list.sort((a, b) => a.localId.localeCompare(b.localId, 'fr', { numeric: true }));
        const owned = new Set(collection.filter(c => c.setId === s.setId).map(c => c.id)).size;
        // Les cartes ne rebondissent qu'à l'ouverture de l'édition, pas à chaque mise à jour.
        const bar = el('i'); bar.style.width = (s.setTotal ? Math.min(100, owned / s.setTotal * 100) : 0) + '%';
        const head = el('summary', { onclick: () => { d.classList.toggle('opening', !d.open); } }, el('strong', { textContent: s.setName }),
          el('span', { textContent: owned + (s.setTotal ? '/' + s.setTotal : '') + ' · ' + euro(value(list)) }),
          s.setTotal ? el('span', { className: 'bar', ariaHidden: 'true' }, bar) : null);
        const gone = s.setTotal - owned;
        const d = el('details', { className: 'set', open: openSets.has(s.setId) || !!q || selecting }, head, ...itemsFor(list, false),
          gone > 0 && !q && binder === 'all' ? el('button', { type: 'button', className: 'missing-link', textContent: gone + ' carte(s) manquante(s) · Voir ›',
            onclick: () => { show('tcg'); TCG.openMissing(s.setId); } }) : null);
        d.dataset.key = 'edition-' + s.setId;
        d.ontoggle = () => d.open ? openSets.add(s.setId) : openSets.delete(s.setId);
        return [...lead, d];
      }));
    }
    if (!items.length) {
      $('#sets').replaceChildren(collection.length && binder === 'fav'
        ? emptyState(ICON.star, 'Aucun favori', 'Ouvrez une carte de votre collection et touchez l’étoile pour la retrouver ici.')
        : collection.length && binder === 'dup'
        ? emptyState(ICON.scan, 'Aucun doublon', 'Les cartes que vous possédez en plusieurs exemplaires apparaîtront ici.')
        : collection.length
        ? emptyState(ICON.search, 'Aucun résultat', 'Aucune carte ne correspond à « ' + $('#filter').value.trim() + ' ».', 'Effacer la recherche', () => { $('#filter').value = ''; renderCollection(); })
        : emptyState(ICON.scan, 'Votre collection est vide', 'Scannez une carte pour la ranger par édition et suivre sa valeur.', 'Scanner une carte', () => show('scan')));
    }
    updateSelbar();
  }

  // ---------- Sélection multiple ----------
  function setSelecting(on) {
    selecting = on; if (!on) picked.clear();
    const t = $('#select-toggle'); t.setAttribute('aria-pressed', String(on)); t.textContent = on ? 'Terminer' : 'Sélectionner';
    renderCollection();
  }
  function togglePick(c, row) {
    if (picked.has(c)) picked.delete(c); else picked.add(c);
    row.classList.toggle('picked', picked.has(c)); updateSelbar();
  }
  function updateSelbar() {
    const on = selecting && view === 'collection' && pane === 'cards';
    $('#selbar').hidden = !on; document.body.classList.toggle('has-selbar', on);
    const n = picked.size;
    $('#sel-count').textContent = n ? n + ' sélectionnée(s)' : 'Touchez les cartes';
    $('#sel-del').disabled = !n; $('#sel-fav').disabled = !n;
  }
  // Supprime plusieurs cartes d'un coup ; « Annuler » les remet toutes à leur place.
  function removeMany(list) {
    if (!list.length) return;
    const ex = list.reduce((s, c) => s + c.qty, 0);
    if (!confirm('Supprimer ' + list.length + ' carte(s) (' + ex + ' ex.) de la collection ?')) return;
    const before = collection.slice(), gone = new Set(list);
    collection = collection.filter(c => !gone.has(c));
    selecting = false; picked.clear();
    const t = $('#select-toggle'); t.setAttribute('aria-pressed', 'false'); t.textContent = 'Sélectionner';
    save(); renderCollection();
    toast(list.length + ' carte(s) supprimée(s).', () => {
      collection = before.filter(c => collection.includes(c) || gone.has(c));
      save(); renderCollection();
    });
  }

  // ---------- Envies ----------
  function renderWishCount() { $('#wish-count').hidden = !wish.length; $('#wish-count').textContent = wish.length; }
  function renderWish() {
    const hits = wish.filter(Logic.wishHit).length;
    renderWishCount();
    $('#wish-summary').textContent = wish.length ? wish.length + ' envie(s)' + (hits ? ' · ' + hits + ' sous votre budget' : '') : 'Vos envies';
    if (!wish.length) {
      $('#wish-list').replaceChildren(emptyState(ICON.heart, 'Aucune envie pour le moment',
        'Touchez le cœur sur la fiche d’une carte pour la suivre. Fixez un budget : on vous prévient quand son prix passe dessous.',
        'Parcourir les sets', () => show('tcg')));
      return;
    }
    $('#wish-list').replaceChildren(...wish.map(w => {
      const hit = Logic.wishHit(w), d = Logic.deltaOf(w, Date.now(), 7);
      const row = el('div', { className: 'row wish' + (hit ? ' hit' : '') },
        picture(w, w.name),
        el('button', { type: 'button', className: 'info', onclick: () => openCard(w.id) },
          el('strong', { textContent: w.name }),
          el('span', { textContent: w.setName + ' · n° ' + w.localId + ' · ' + fin(w.finish, w.id) }),
          el('span', { className: 'price' }, el('b', { textContent: euro(w.price) }), hit ? el('i', { className: 'chg up', textContent: 'Sous budget' }) : chg(d))),
        el('div', { className: 'qty' },
          el('button', { type: 'button', className: 'budget', textContent: w.target ? '≤ ' + euro(w.target) : 'Budget', ariaLabel: w.target ? 'Budget maximum ' + euro(w.target) + ', modifier' : 'Fixer un budget maximum', onclick: () => askBudget(w) }),
          el('button', { type: 'button', className: 'trash', ariaLabel: 'Retirer ' + w.name + ' des envies', onclick: () => removeWish(w) }, trashIcon())));
      row.dataset.key = 'envie-' + w.id;
      return row;
    }));
  }
  function askBudget(w) {
    const v = prompt('Budget maximum en euros pour « ' + w.name + ' » (vide : aucun budget) :', w.target ? String(w.target).replace('.', ',') : '');
    if (v === null) return;
    if (!v.trim()) w.target = null;
    else {
      const n = parseFloat(v.replace(',', '.'));
      if (!(n > 0)) { toast('Montant non reconnu.'); return; }
      w.target = Math.round(n * 100) / 100;
    }
    save(); renderWish();
  }
  function removeWish(w) {
    const at = wish.indexOf(w); if (at < 0) return;
    wish.splice(at, 1); save(); renderWish();
    toast(w.name + ' retirée des envies.', () => { if (!wish.includes(w)) { wish.splice(Math.min(at, wish.length), 0, w); save(); renderWish(); } });
  }
  // Ajoute ou retire une carte des envies ; renvoie vrai si elle y est maintenant.
  function toggleWish(card, set, finish) {
    const at = wish.findIndex(w => w.id === card.id);
    if (at >= 0) { const [w] = wish.splice(at, 1); save(); renderWish(); toast('Retirée des envies.', () => { if (!wish.some(x => x.id === w.id)) { wish.splice(Math.min(at, wish.length), 0, w); save(); renderWish(); } }); return false; }
    const p = Logic.priceFor(card, finish, usd), now = Date.now();
    wish.unshift({ id: card.id, finish, name: card.name, localId: String(card.localId), image: card.image || null,
      setId: card.set.id, setName: (set && set.name) || card.set.name, price: p ? p.value : null, priceDate: new Date(now).toISOString(),
      target: null, addedAt: now, hist: p ? [[now, p.value]] : [] });
    save(); renderWish(); toast('Ajoutée aux envies. Fixez un budget depuis l’onglet Collection.');
    return true;
  }
  function renderTabDot() { $('#tab-collection').classList.toggle('dot', wish.some(Logic.wishHit)); }
  function setPane(next) {
    pane = next;
    document.querySelectorAll('#col-tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pane === pane)));
    ['cards', 'wish', 'dex', 'trade'].forEach(p => { $('#pane-' + p).hidden = p !== pane; });
    if (pane !== 'cards' && selecting) setSelecting(false);
    if (pane === 'wish') renderWish(); else if (pane === 'dex') Dex.render(); else if (pane === 'trade') Trade.render(); else renderCollection();
    updateSelbar();
  }

  // Supprime toutes les copies d'une version ; « Annuler » la remet à sa place.
  function removeCard(c) {
    if (!confirm('Supprimer « ' + c.name + ' » (' + fin(c.finish, c.id).toLowerCase() + ', ' + c.qty + ' ex.) de la collection ?')) return false;
    const at = collection.indexOf(c);
    if (at < 0) return false;
    collection.splice(at, 1);
    save(); renderCollection();
    toast(c.name + ' supprimée.', () => {
      if (collection.includes(c)) return;
      collection.splice(Math.min(at, collection.length), 0, c);
      save(); renderCollection();
    });
    return true;
  }

  function change(c, delta) {
    if (c.qty + delta <= 0) removeCard(c);
    else { c.qty += delta; save(); renderCollection(); }
  }

  let progressText = '';
  function renderSettings() {
    renderCloud();
    $('#refresh').disabled = refreshing || (!collection.length && !wish.length);
    $('#refresh').classList.toggle('spin', refreshing);
    $('#refresh-label').textContent = refreshing ? 'Actualisation…' : 'Actualiser les prix';
    $('#refresh-info').textContent = refreshing ? progressText :
      !collection.length && !wish.length ? 'Ajoutez une carte pour suivre son prix' :
      state.lastRefresh ? 'Vérifiés le ' + new Date(state.lastRefresh).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) :
      'Prix relevés au moment de chaque ajout';
    $('#csv').disabled = !collection.length;
  }

  async function refresh(manual) {
    if (refreshing || (!collection.length && !wish.length)) return;
    refreshing = true;
    progressText = 'Prix 0/' + collection.length;
    renderSettings();
    renderHome(false);
    usd = await Api.rate();
    let done = 0, updated = 0, failed = 0;
    const items = [...collection];
    await Api.pool(items, 4, async c => {
      try {
        const fresh = await Api.card(c.id, { fresh: true });
        if (fresh && fresh.image && !c.image) c.image = fresh.image;
        // Carte possédée dans une autre langue européenne : visuel et nom de cette langue (une seule fois).
        if (fresh && !c.faceOk && c.lang && c.lang !== 'fr' && Logic.EUROPE.includes(c.lang)) {
          const f = await Api.face(c.id, c.lang);
          if (f) { if (f.image) c.image = f.image; if (f.name) c.name = f.name; c.faceOk = true; }
        }
        if (fresh && !c.dex && Array.isArray(fresh.dexId)) c.dex = fresh.dexId.slice();
        const p = Logic.priceFor(fresh, c.finish, usd);
        if (!p) failed++;
        else if (collection.includes(c)) { setPrice(c, p.value); updated++; }
      } catch { failed++; }
      progressText = 'Prix ' + (++done) + '/' + items.length;
      renderSettings();
    });
    // Les envies suivent le même rythme ; on signale celles qui passent sous leur budget.
    const hitBefore = new Set(wish.filter(Logic.wishHit).map(w => w.id));
    let wishUpdated = 0;
    await Api.pool([...wish], 4, async w => {
      try {
        const fresh = await Api.card(w.id, { fresh: true });
        const p = Logic.priceFor(fresh, w.finish, usd);
        if (p && wish.includes(w)) { track(w, p.value); w.price = p.value; w.priceDate = new Date().toISOString(); wishUpdated++; }
      } catch {}
    });
    refreshing = false;
    renderSettings();
    if (updated || wishUpdated) { state.lastRefresh = Date.now(); save(); } else renderHome(false);
    if (view === 'collection') { renderCollection(); renderWish(); }
    const reached = wish.filter(w => Logic.wishHit(w) && !hitBefore.has(w.id));
    if (reached.length) { toast('Sous budget : ' + reached.map(w => w.name).slice(0, 2).join(', ') + (reached.length > 2 ? '…' : '')); return; }
    if (manual) toast(failed ? failed + ' prix non actualisé(s).' : 'Prix actualisés.');
  }
  // Actualisation automatique : à l'ouverture, au retour sur l'application, puis toutes les heures.
  let lastTry = 0;
  function autoRefresh() {
    const now = Date.now();
    if (document.hidden || now - state.lastRefresh < AUTO_MS || now - lastTry < 5 * 60 * 1000) return;
    lastTry = now; refresh(false);
  }

  function download(name, content, type) {
    const a = el('a', { href: URL.createObjectURL(new Blob([content], { type })), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportCsv() {
    const num = v => v.toFixed(2).replace('.', ',');
    const rows = [['Édition', 'Numéro', 'Nom', 'Version', 'Langue', 'Quantité', 'Prix unitaire (EUR)', 'Valeur (EUR)', 'Variation 7 j (%)', 'Rareté', 'Ajoutée le']].concat(
      collection.map(c => {
        const d = Logic.deltaOf(c, Date.now(), 7);
        return [c.setName, c.localId, c.name, fin(c.finish, c.id), Logic.langName(Logic.langOf(c)), c.qty, c.price === null ? '' : num(c.price), c.price === null ? '' : num(c.price * c.qty),
          d ? num(d.percent) : '', c.rarity || '', c.addedAt ? new Date(c.addedAt).toLocaleDateString('fr-FR') : ''];
      }));
    download('collection.csv', '﻿' + rows.map(r => r.map(Logic.csvCell).join(';')).join('\n'), 'text/csv');
  }
  // Valide puis applique une sauvegarde (fichier ou en ligne). Renvoie false si elle est refusée.
  function applyBackup(file_) {
    // Les sauvegardes de la première version ne contenaient que la liste des cartes.
    const data = Array.isArray(file_) ? file_ : file_ && file_.collection;
    const ok = Array.isArray(data) && data.every(c => c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.setId === 'string' &&
      typeof c.setName === 'string' && typeof c.localId === 'string' && fin(c.finish, c.id) && Number.isInteger(c.qty) && c.qty > 0 &&
      (c.price === null || typeof c.price === 'number'));
    if (!ok || data.some(c => c.setDate && typeof c.setDate !== 'string')) throw new Error();
    if (collection.length && !confirm('Remplacer la collection actuelle par cette sauvegarde ?')) return false;
    collection = data;
    if (Array.isArray(file_.wish)) wish = file_.wish.filter(validWish);
    state = file_.history && History_.valid(file_.history)
      ? { history: file_.history, market: Number(file_.market) || 0, lastRefresh: 0 }
      : { history: [], market: 0, lastRefresh: 0 };
    save(); renderCollection(); renderWish();
    return true;
  }
  async function restore(file) {
    try { if (applyBackup(JSON.parse(await file.text()))) toast('Sauvegarde restaurée.'); }
    catch { toast('Fichier de sauvegarde non reconnu.'); }
  }

  // ---------- Sauvegarde en ligne ----------
  function renderCloud() {
    const { key, last, error } = Sync.info();
    $('#cloud-toggle').setAttribute('aria-checked', String(!!key));
    $('#cloud-info').textContent = !key ? 'Désactivée' :
      last ? 'Activée · dernière le ' + new Date(last).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' (' + Logic.ago(Date.now() - last) + ')' :
      'Activée · envoi en cours…';
    renderSaveChip();
    $('#cloud-key').hidden = !key;
    $('#cloud-code').textContent = key ? Sync.format(key) : '';
    $('#cloud-error').hidden = !error; $('#cloud-error').textContent = error;
  }
  // Pastille sous la valeur de l'accueil : état de la sauvegarde en ligne, toujours visible.
  function renderSaveChip() {
    const chip = $('#save-chip'), { key, last, error } = Sync.info();
    chip.hidden = !collection.length && !wish.length && !key;
    let text, cls;
    if (!key) { text = 'Pas de sauvegarde en ligne · Activer'; cls = 'warn'; }
    else if (error) { text = 'Sauvegarde en échec · nouvel essai bientôt'; cls = 'bad'; }
    else if (!last) { text = 'Sauvegarde en cours…'; cls = ''; }
    else { text = 'Sauvegardé ' + Logic.ago(Date.now() - last); cls = 'ok'; }
    chip.className = 'save-chip ' + cls; chip.textContent = text;
  }
  async function toggleCloud() {
    if (Sync.info().key) {
      if (confirm('Désactiver la sauvegarde en ligne ? La copie déjà envoyée reste en ligne, mais ne sera plus mise à jour.')) Sync.disable();
    } else Sync.enable();
    renderCloud();
  }
  async function restoreCloud() {
    const key = Sync.parse(prompt('Collez votre clé de sauvegarde (32 caractères) :'));
    if (!key) { toast('Clé non reconnue.'); return; }
    try {
      const found = await Sync.fetchBackup(key);
      if (!found) { toast('Aucune sauvegarde pour cette clé.'); return; }
      if (applyBackup(found.data)) { Sync.adopt(key); renderCloud(); toast('Collection retrouvée.'); }
    } catch (e) { toast(e.message || 'Sauvegarde non reconnue.'); }
  }
  async function copyKey() {
    const { key } = Sync.info(); if (!key) return;
    try { await navigator.clipboard.writeText(Sync.format(key)); toast('Clé copiée.'); }
    catch { toast('Copie impossible : sélectionnez la clé à la main.'); }
  }

  // ---------- Branchements ----------
  $('#tab-home').onclick = () => show('home');
  $('#go-scan').onclick = () => show('scan');
  $('#sync').onclick = () => refresh(true);
  $('#tab-tcg').onclick = () => show('tcg');
  $('#sheet').addEventListener('close', () => { sheetToken++; clearActions(); if (tilt) { tilt.destroy(); tilt = null; } });
  $('#tab-scan').onclick = () => show('scan');
  $('#tab-collection').onclick = () => show('collection');
  $('#tab-settings').onclick = () => show('settings');
  $('#dark').onclick = toggleTheme;
  document.querySelectorAll('#text-size button').forEach(b => b.onclick = () => { remember('pokedex.texte', b.dataset.size); setTextSize(b.dataset.size); });
  $('#contrast').onclick = () => { const on = $('#contrast').getAttribute('aria-checked') !== 'true'; remember('pokedex.contraste', on ? '1' : '0'); setContrast(on); };
  document.querySelectorAll('#col-tabs button').forEach(b => b.onclick = () => setPane(b.dataset.pane));
  document.querySelectorAll('#sorts button').forEach(b => b.onclick = () => { sortMode = b.dataset.sort; remember('pokedex.tri', sortMode); renderCollection(); });
  $('#select-toggle').onclick = () => setSelecting(!selecting);
  $('#sel-all').onclick = () => {
    const q = Logic.normName($('#filter').value);
    const all = collection.filter(c => !q || Logic.normName(c.name + c.setName).includes(q));
    if (picked.size === all.length) picked.clear(); else all.forEach(c => picked.add(c));
    renderCollection();
  };
  $('#sel-del').onclick = () => removeMany([...picked]);
  $('#sel-fav').onclick = () => {
    const list = [...picked]; if (!list.length) return;
    const on = !list.every(c => c.fav); list.forEach(c => { c.fav = on; });
    save(); renderCollection(); toast(list.length + (on ? ' carte(s) ajoutée(s) aux favoris.' : ' carte(s) retirée(s) des favoris.'));
  };
  document.querySelectorAll('#binders button[data-binder]').forEach(b => b.onclick = () => { binder = b.dataset.binder; remember('pokedex.classeur', binder); renderCollection(); });
  $('#grid-toggle').onclick = () => { gridMode = !gridMode; remember('pokedex.vue', gridMode ? 'grille' : 'liste'); renderCollection(); };
  $('#torch').onclick = async () => {
    const next = !torchOn;
    if (await Scanner.setTorch(next)) { torchOn = next; paintTorch(); } else status('Lampe indisponible sur cet appareil.');
  };
  $('#sel-cancel').onclick = () => setSelecting(false);
  $('#save-chip').onclick = () => { show('settings'); $('#cloud').scrollIntoView({ block: 'center' }); };
  setInterval(renderSaveChip, 30000);
  $('#cloud-toggle').onclick = toggleCloud;
  $('#cloud-restore').onclick = restoreCloud;
  $('#cloud-copy').onclick = copyKey;
  addEventListener('resize', placeMarker);
  if (document.fonts) document.fonts.ready.then(placeMarker);
  // Toucher le nom de l'application relance son animation.
  $('#brand').onclick = () => {
    const b = $('#brand'); b.classList.remove('wave'); void b.offsetWidth; b.classList.add('wave');
  };
  $('#start').onclick = () => startCam();
  $('#shoot').onclick = async () => {
    if (!$('#video').videoWidth) return status('La caméra démarre, réessayez.');
    if (busy || $('#shoot').disabled) return;
    $('#shoot').disabled = true; status('Ne bougez plus…');
    let shot = null;
    try { shot = await Scanner.capture($('#video'), $('#frame')); }
    catch { status('La prise de vue a échoué, réessayez.'); }
    $('#shoot').disabled = false;
    if (shot) analyse(shot);
  };
  document.querySelectorAll('#zooms button').forEach(b => b.onclick = () => { remember('pokedex.zoom', b.dataset.zoom); applyZoom(Number(b.dataset.zoom)); });
  $('#lens').onclick = nextLens;
  $('#video').onclick = async e => {
    const r = $('#camera').getBoundingClientRect();
    if (await Scanner.refocus((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)) status('Mise au point…');
  };
  $('#photo').onchange = e => fromFile(e.target);
  $('#camera-photo').onchange = e => fromFile(e.target);
  $('#search').onsubmit = async e => {
    e.preventDefault();
    const name = $('#q-name').value.trim(), number = $('#q-number').value.trim();
    if (!name && !number) return status('Saisissez un nom ou un numéro.');
    status('Recherche…'); $('#results').replaceChildren();
    try {
      const list = await Api.search(name, number, Games.current());
      status(list.length ? list.length + ' résultat(s). Touchez la bonne carte.' : 'Aucune carte trouvée.');
      await renderResults(list);
    } catch (err) { status(err.message); }
  };
  { // Choix du jeu pour la recherche (partagé avec la galerie TCG).
    const sel = $('#q-game');
    sel.replaceChildren(...Games.GAMES.map(g => el('option', { value: g.id, textContent: g.name })));
    const sync = () => { sel.value = Games.current(); $('#q-name').placeholder = Games.current() === 'pokemon' ? 'Nom (ex. Pikachu)' : 'Nom de la carte'; };
    sel.onchange = () => Games.setCurrent(sel.value);
    Games.onChange(sync); sync();
  }
  $('#close').onclick = () => $('#sheet').close();
  Games.onChange(() => visualState());
  $('#visual-install').onclick = visualInstall;
  $('#visual-update').onclick = visualInstall;
  visualState();
  $('#filter').oninput = renderCollection;
  $('#refresh').onclick = () => refresh(true);
  $('#csv').onclick = exportCsv;
  $('#backup').onclick = () => download('pokedex-sauvegarde.json', JSON.stringify({ collection, history: state.history, market: state.market, wish }), 'application/json');
  $('#restore').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCam(); else { autoRefresh(); renderSaveChip(); } });
  setInterval(autoRefresh, 15 * 60 * 1000);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  const date = () => { $('#today').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); };
  date();
  document.addEventListener('visibilitychange', date);
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  setTextSize(document.documentElement.dataset.text || 'm');
  setContrast(document.documentElement.dataset.contrast === 'high');
  Sync.start({ payload: () => collection.length || state.history.length || wish.length ? { v: 1, collection, history: state.history, market: state.market, wish } : null, onChange: renderCloud });
  if (collection.length && !state.history.length) save();
  renderSaveChip(); renderTabDot();
  show('home');
  autoRefresh();
})();
