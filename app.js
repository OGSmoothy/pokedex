(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const KEY = 'classeur.collection.v1';
  const FINISH = { normal: 'Normale', holo: 'Holographique', reverse: 'Reverse' };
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
  const picture = (card, alt) => cardImage(card, { alt: alt || '' },
    () => el('div', { className: 'noimg', textContent: alt || 'Sans image' }));

  window.UI = { el, euro, picture, cardImage, collection: () => collection, open: id => openCard(id) };
  let collection = load();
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
      Sync.schedule();
      return true;
    } catch { toast('Enregistrement impossible : stockage plein ou bloqué.'); return false; }
  }
  // Ajoute un point à la courbe puis enregistre.
  function save() {
    state.history = History_.record(state.history, {
      t: Date.now(), m: state.market,
      v: collection.reduce((s, c) => s + (c.price || 0) * c.qty, 0),
      n: collection.reduce((s, c) => s + c.qty, 0)
    });
    const ok = persist();
    renderHome(false);
    renderSettings();
    if (view === 'tcg') TCG.refresh();
    return ok;
  }
  function renderHome(animate) {
    if (view === 'home') Home.render({ collection, history: state.history, lastRefresh: state.lastRefresh, refreshing, open: openCard }, animate);
  }
  // Seul l'écart entre deux prix connus compte comme variation du marché.
  function setPrice(c, value) {
    if (c.price !== null) state.market += (value - c.price) * c.qty;
    c.price = value; c.priceDate = new Date().toISOString();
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
    if (view === 'collection') renderCollection();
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

  // ---------- Petites joies ----------
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function burst() {
    if (calm.matches) return;
    const colors = ['#63d2ff', '#7a74ff', '#c35ff0', '#ff8fc8', '#ffd59c'];
    const box = el('div', { className: 'burst', ariaHidden: 'true' });
    for (let i = 0; i < 22; i++) {
      const dot = el('i'), angle = i / 22 * Math.PI * 2, far = 70 + (i % 3) * 38;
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
  let zoom = Number(recall('pokedex.zoom')) || 2;

  const px = n => n.toLocaleString('fr-FR');
  // Définition réellement exploitée, pour savoir ce que l'appareil photo apporte.
  function quality(text) { $('#quality').textContent = text; $('#quality').hidden = !text; }
  function cardQuality(canvas) {
    if (!canvas.native) return quality('');
    const from = canvas.source === 'photo' ? 'photo pleine définition' : canvas.source === 'video' ? 'image vidéo' : 'votre photo';
    quality('Carte lue sur ' + px(canvas.native) + ' px de large (' + from + ').' +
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

  async function analyse(canvas) {
    if (busy) return;
    busy = true; $('#camera').classList.add('busy'); $('#shoot').disabled = true; $('#results').replaceChildren();
    cardQuality(canvas);
    try {
      const { name, numbers } = await Scanner.read(canvas, status);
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
      const setId = c.id.slice(0, c.id.lastIndexOf('-'));
      const s = await Api.set(setId).catch(() => null);
      return el('button', { className: 'tile', type: 'button', onclick: () => openCard(c.id) },
        picture(c, c.name),
        el('strong', { textContent: c.name }),
        el('span', { textContent: (s ? s.name : setId) + ' · n° ' + c.localId + (c.lang === 'en' ? ' · EN' : '') }));
    });
    $('#results').replaceChildren(...tiles);
    if (list.length > shown.length) $('#results').append(el('p', { textContent: (list.length - shown.length) + ' autres résultats : ajoutez le numéro pour préciser.' }));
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
      ['Dresseur', card.trainerType], ['Énergie', card.energyType], ['Rareté', card.rarity], ['Illustrateur', card.illustrator]
    ].filter(r => r[1]);
    return el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  }

  async function openCard(id) {
    const mine = ++sheetToken;

    const box = $('#sheet-body');
    if (tilt) { tilt.destroy(); tilt = null; }
    box.replaceChildren(el('p', { textContent: 'Chargement du prix…' }));
    if (!$('#sheet').open) $('#sheet').showModal();
    try {
      const card = await Api.card(id, { fresh: true });
      if (!card) throw new Error('Carte introuvable.');
      usd = await Api.rate();
      const set = await Api.set(card.set.id).catch(() => null);
      if (mine !== sheetToken || !$('#sheet').open) return;
      const have = collection.filter(c => c.id === card.id);
      const finishes = Logic.finishesOf(card);
      const select = el('select', { id: 'finish' }, ...finishes.map(f => el('option', { value: f, textContent: FINISH[f] })));
      if (have.length && finishes.includes(have[0].finish)) select.value = have[0].finish;
      const language = el('p', { className: 'note', id: 'language', hidden: card.lang !== 'en',
        textContent: 'Fiche en anglais : cette carte n’existe pas en français dans la base.' });
      const { stage, foil } = bigCard(card, lang => {
        if (lang !== 'fr' && card.lang !== 'en') { language.textContent = 'Visuel anglais : pas de visuel français disponible.'; language.hidden = false; }
      });
      const prices = el('div', { className: 'prices' });
      const draw = () => {
        foil.dataset.kind = Logic.foilFor(card, select.value);
        const p = Logic.priceFor(card, select.value, usd);
        if (!p) { prices.replaceChildren(el('p', { textContent: 'Prix indisponible pour cette version.' })); return; }
        const row = (k, v) => el('div', {}, el('span', { textContent: k }), el('b', { textContent: euro(v) }));
        const date = p.updated ? new Date(p.updated) : null;
        const when = date && !isNaN(date) ? ', relevé du ' + date.toLocaleDateString('fr-FR') : '';
        const src = p.source === 'tcgplayer' ? 'TCGplayer (dollars convertis en euros, pas de prix Cardmarket)' : 'Cardmarket';
        prices.replaceChildren(...[p.trend !== null && row('Tendance', p.trend), p.avg30 !== null && row('Moyenne 30 j', p.avg30), p.low !== null && row('Offre la plus basse', p.low)].filter(Boolean),
          el('small', { textContent: src + when + '. Indicatif : varie selon l’état et la langue.' }));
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
        el('h2', { textContent: card.name }),
        el('p', { textContent: (set ? set.name : card.set.name) + ' · ' + card.localId + '/' + ((card.set.cardCount || {}).official || '?') }),
        el('p', { className: 'pill ' + (have.length ? 'up' : ''), textContent: have.length ? 'Dans ma collection : ' + have.map(c => c.qty + ' × ' + FINISH[c.finish].toLowerCase()).join(', ') : 'Pas encore dans ma collection' }),
        el('label', {}, 'Version ', select),
        prices,
        details(card),
        el('button', { className: 'primary', type: 'button', textContent: 'Ajouter à ma collection', onclick: () => add(card, set, select.value) }),
        ...have.map(c => el('button', { type: 'button', className: 'danger', textContent: 'Supprimer de ma collection (' + FINISH[c.finish].toLowerCase() + ', ' + c.qty + ' ex.)',
          onclick: () => { if (removeCard(c)) $('#sheet').close(); } })),
        el('a', { href: 'https://www.cardmarket.com/fr/Pokemon/Products/Search?searchString=' + encodeURIComponent(card.name), target: '_blank', rel: 'noopener', textContent: 'Vérifier sur Cardmarket' })
      ].filter(Boolean));
      tilt = Tilt.attach(stage);
      if (touch && tilt.wanted) startGyro();
      box.scrollTop = 0;
    } catch (e) {
      if (mine === sheetToken) box.replaceChildren(el('p', { textContent: e.message }));
    }
  }

  function add(card, set, finish) {
    const found = collection.find(x => x.id === card.id && x.finish === finish);
    const p = Logic.priceFor(card, finish, usd);
    if (found) { if (p) setPrice(found, p.value); found.qty++; }
    else collection.push({
      id: card.id, finish, qty: 1, name: card.name, localId: String(card.localId), image: card.image || null,
      rarity: card.rarity || '', setId: card.set.id, setName: (set && set.name) || card.set.name,
      setDate: (set && set.releaseDate) || '', setTotal: (card.set.cardCount || {}).official || 0,
      price: p ? p.value : null, priceDate: new Date().toISOString()
    });
    if (save()) { toast(card.name + ' ajoutée.'); $('#sheet').close(); burst(); }
  }

  // ---------- Collection ----------
  const trashIcon = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '18'); svg.setAttribute('height', '18'); svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13M10 11v6m4-6v6');
    p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
    svg.append(p); return svg;
  };
  const openSets = new Set();
  function renderCollection() {
    const q = Logic.normName($('#filter').value);
    const items = collection.filter(c => !q || Logic.normName(c.name + c.setName).includes(q));
    const value = list => list.reduce((s, c) => s + (c.price || 0) * c.qty, 0);
    const count = list => list.reduce((s, c) => s + c.qty, 0);
    const missing = collection.filter(c => c.price === null).length;
    $('#summary').textContent = count(collection) + ' carte(s) · valeur estimée ' + euro(value(collection)) + (missing ? ' (' + missing + ' sans prix)' : '');
    const groups = new Map();
    for (const c of items) { if (!groups.has(c.setId)) groups.set(c.setId, []); groups.get(c.setId).push(c); }
    const sorted = [...groups.values()].sort((a, b) => (b[0].setDate || '').localeCompare(a[0].setDate || '') || a[0].setName.localeCompare(b[0].setName));
    $('#sets').replaceChildren(...sorted.map(list => {
      const s = list[0];
      list.sort((a, b) => a.localId.localeCompare(b.localId, 'fr', { numeric: true }));
      const owned = new Set(collection.filter(c => c.setId === s.setId).map(c => c.id)).size;
      // Les cartes ne rebondissent qu'à l'ouverture de l'édition, pas à chaque mise à jour.
      const head = el('summary', { onclick: () => d.classList.toggle('opening', !d.open) }, el('strong', { textContent: s.setName }),
        el('span', { textContent: owned + (s.setTotal ? '/' + s.setTotal : '') + ' · ' + euro(value(list)) }));
      const d = el('details', { className: 'set', open: openSets.has(s.setId) || !!q },
        head,
        ...list.map(c => el('div', { className: 'row' },
          picture(c, c.name),
          el('button', { type: 'button', className: 'info', onclick: () => openCard(c.id) },
            el('strong', { textContent: c.name }),
            el('span', { textContent: 'n° ' + c.localId + ' · ' + FINISH[c.finish] }),
            el('b', { textContent: euro(c.price) })),
          el('div', { className: 'qty' },
            el('button', { type: 'button', textContent: '−', ariaLabel: 'Retirer un exemplaire', onclick: () => change(c, -1) }),
            el('span', { textContent: c.qty }),
            el('button', { type: 'button', textContent: '+', ariaLabel: 'Ajouter un exemplaire', onclick: () => change(c, 1) }),
            el('button', { type: 'button', className: 'trash', ariaLabel: 'Supprimer ' + c.name + ' de la collection', onclick: () => removeCard(c) }, trashIcon())))));
      d.dataset.key = 'edition-' + s.setId;
      d.ontoggle = () => d.open ? openSets.add(s.setId) : openSets.delete(s.setId);
      return d;
    }));
    if (!items.length) $('#sets').append(el('p', { textContent: collection.length ? 'Aucun résultat.' : 'Votre collection est vide. Scannez une première carte.' }));
  }

  // Supprime toutes les copies d'une version ; « Annuler » la remet à sa place.
  function removeCard(c) {
    if (!confirm('Supprimer « ' + c.name + ' » (' + FINISH[c.finish].toLowerCase() + ', ' + c.qty + ' ex.) de la collection ?')) return false;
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
    $('#refresh').disabled = refreshing || !collection.length;
    $('#refresh').classList.toggle('spin', refreshing);
    $('#refresh-label').textContent = refreshing ? 'Actualisation…' : 'Actualiser les prix';
    $('#refresh-info').textContent = refreshing ? progressText :
      !collection.length ? 'Ajoutez une carte pour suivre son prix' :
      state.lastRefresh ? 'Vérifiés le ' + new Date(state.lastRefresh).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) :
      'Prix relevés au moment de chaque ajout';
    $('#csv').disabled = !collection.length;
  }

  async function refresh(manual) {
    if (refreshing || !collection.length) return;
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
        const p = Logic.priceFor(fresh, c.finish, usd);
        if (!p) failed++;
        else if (collection.includes(c)) { setPrice(c, p.value); updated++; }
      } catch { failed++; }
      progressText = 'Prix ' + (++done) + '/' + items.length;
      renderSettings();
    });
    refreshing = false;
    renderSettings();
    if (updated) { state.lastRefresh = Date.now(); save(); } else renderHome(false);
    if (view === 'collection') renderCollection();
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
    const rows = [['Édition', 'Numéro', 'Nom', 'Version', 'Quantité', 'Prix unitaire (EUR)']].concat(
      collection.map(c => [c.setName, c.localId, c.name, FINISH[c.finish], c.qty, c.price === null ? '' : c.price.toFixed(2).replace('.', ',')]));
    download('collection.csv', '﻿' + rows.map(r => r.map(Logic.csvCell).join(';')).join('\n'), 'text/csv');
  }
  // Valide puis applique une sauvegarde (fichier ou en ligne). Renvoie false si elle est refusée.
  function applyBackup(file_) {
    // Les sauvegardes de la première version ne contenaient que la liste des cartes.
    const data = Array.isArray(file_) ? file_ : file_ && file_.collection;
    const ok = Array.isArray(data) && data.every(c => c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.setId === 'string' &&
      typeof c.setName === 'string' && typeof c.localId === 'string' && FINISH[c.finish] && Number.isInteger(c.qty) && c.qty > 0 &&
      (c.price === null || typeof c.price === 'number'));
    if (!ok || data.some(c => c.setDate && typeof c.setDate !== 'string')) throw new Error();
    if (collection.length && !confirm('Remplacer la collection actuelle par cette sauvegarde ?')) return false;
    collection = data;
    state = file_.history && History_.valid(file_.history)
      ? { history: file_.history, market: Number(file_.market) || 0, lastRefresh: 0 }
      : { history: [], market: 0, lastRefresh: 0 };
    save(); renderCollection();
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
      last ? 'Activée · dernière le ' + new Date(last).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) :
      'Activée · envoi en cours…';
    $('#cloud-key').hidden = !key;
    $('#cloud-code').textContent = key ? Sync.format(key) : '';
    $('#cloud-error').hidden = !error; $('#cloud-error').textContent = error;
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
  $('#sheet').addEventListener('close', () => { sheetToken++; if (tilt) { tilt.destroy(); tilt = null; } });
  $('#tab-scan').onclick = () => show('scan');
  $('#tab-collection').onclick = () => show('collection');
  $('#tab-settings').onclick = () => show('settings');
  $('#dark').onclick = toggleTheme;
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
      const list = await Api.search(name, number);
      status(list.length ? list.length + ' résultat(s). Touchez la bonne carte.' : 'Aucune carte trouvée.');
      await renderResults(list);
    } catch (err) { status(err.message); }
  };
  $('#close').onclick = () => $('#sheet').close();
  $('#filter').oninput = renderCollection;
  $('#refresh').onclick = () => refresh(true);
  $('#csv').onclick = exportCsv;
  $('#backup').onclick = () => download('pokedex-sauvegarde.json', JSON.stringify({ collection, history: state.history, market: state.market }), 'application/json');
  $('#restore').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCam(); else autoRefresh(); });
  setInterval(autoRefresh, 15 * 60 * 1000);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  const date = () => { $('#today').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); };
  date();
  document.addEventListener('visibilitychange', date);
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  Sync.start({ payload: () => collection.length || state.history.length ? { v: 1, collection, history: state.history, market: state.market } : null, onChange: renderCloud });
  if (collection.length && !state.history.length) save();
  show('home');
  autoRefresh();
})();
