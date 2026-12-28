// Calculateur d'échange : ce que je donne, ce que je reçois, et l'écart de valeur.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const el = (...a) => UI.el(...a);
  let give = [], get = [], mode = 'give', timer = 0, searchToken = 0;

  const priceOfGet = g => { const p = Logic.priceFor(g.card, g.finish, UI.usd()); return p ? p.value : 0; };
  const sum = list => list.reduce((s, x) => s + x.unit() * x.n, 0);
  const giveEntry = (c, n) => ({ kind: 'give', c, n, unit: () => c.price || 0 });
  const getEntry = (card, finish) => ({ kind: 'get', card, finish, n: 1, unit() { return priceOfGet(this); } });

  const thumb = x => x.kind === 'give' ? UI.picture(x.c, x.c.name) : UI.picture({ id: x.card.id, image: x.card.image }, x.card.name);
  const nameOf = x => x.kind === 'give' ? x.c.name : x.card.name;
  const noteOf = x => x.kind === 'give'
    ? 'n° ' + x.c.localId + ' · ' + UI.FINISH[x.c.finish] + ' · ' + x.c.qty + ' en stock'
    : 'n° ' + x.card.localId + ' · ' + (x.card.set ? x.card.set.name : '');

  function sideRow(list, x) {
    const max = x.kind === 'give' ? x.c.qty : 99;
    const info = el('div', { className: 'info' }, el('strong', { textContent: nameOf(x) }), el('span', { textContent: noteOf(x) }));
    if (x.kind === 'get') {
      const finishes = Logic.finishesOf(x.card);
      if (finishes.length > 1) {
        const sel = el('select', { ariaLabel: 'Version', className: 'mini' }, ...finishes.map(f => el('option', { value: f, textContent: UI.FINISH[f] })));
        sel.value = x.finish; sel.onchange = () => { x.finish = sel.value; render(); };
        info.append(sel);
      }
    }
    info.append(el('span', { className: 'price' }, el('b', { textContent: UI.euro(x.unit()) }), x.n > 1 ? el('small', { textContent: ' × ' + x.n + ' = ' + UI.euro(x.unit() * x.n) }) : null));
    return el('div', { className: 'row' }, thumb(x), info,
      el('div', { className: 'qty' },
        el('button', { type: 'button', textContent: '−', ariaLabel: 'Retirer un exemplaire', onclick: () => { if (--x.n <= 0) list.splice(list.indexOf(x), 1); render(); } }),
        el('span', { textContent: x.n }),
        el('button', { type: 'button', textContent: '+', ariaLabel: 'Ajouter un exemplaire', disabled: x.n >= max, onclick: () => { x.n++; render(); } })));
  }

  function side(box, title, list, kind) {
    const total = sum(list);
    box.replaceChildren(...[
      el('div', { className: 'head' }, el('h2', { textContent: title }), el('b', { textContent: UI.euro(total) })),
      ...list.map(x => sideRow(list, x)),
      list.length ? null : el('p', { className: 'note', textContent: kind === 'give' ? 'Choisissez dans votre collection les cartes que vous cédez.' : 'Cherchez une carte, ou reprenez-en une de vos envies.' }),
      el('button', { type: 'button', className: 'add', textContent: '+ Ajouter une carte', onclick: () => openPicker(kind) })].filter(Boolean));
  }

  function render() {
    // Une carte supprimée de la collection quitte l'échange.
    const mine = new Set(UI.collection());
    give = give.filter(g => mine.has(g.c));
    for (const g of give) g.n = Math.min(g.n, g.c.qty);
    const a = sum(give), b = sum(get), gap = Logic.tradeGap(a, b);
    const box = $('#trade-gap');
    if (!give.length && !get.length) box.replaceChildren(el('strong', { textContent: 'Composez un échange' }), el('p', { textContent: 'Ajoutez vos cartes d’un côté, celles que vous visez de l’autre : l’écart de valeur s’affiche ici.' }));
    else {
      const txt = gap.verdict === 'fair' ? 'Échange équilibré' : gap.verdict === 'win' ? 'En votre faveur' : 'En votre défaveur';
      box.replaceChildren(el('small', { textContent: txt }),
        el('strong', { id: 'trade-diff', className: 'big ' + gap.verdict, textContent: (gap.diff > 0 ? '+' : gap.diff < 0 ? '−' : '') + UI.euro(Math.abs(gap.diff)) }),
        el('p', { textContent: 'Vous donnez ' + UI.euro(a) + ' · vous recevez ' + UI.euro(b) + (gap.verdict === 'fair' ? '' : ' · écart de ' + gap.percent.toFixed(0) + ' %') }),
        el('small', { textContent: 'Prix indicatifs (Cardmarket) : l’état et la langue des cartes les font varier.' }));
    }
    side($('#trade-give'), 'Je donne', give, 'give');
    side($('#trade-get'), 'Je reçois', get, 'get');
    $('#trade-reset').hidden = !give.length && !get.length;
  }

  // ---------- Choix d'une carte ----------
  const dlg = () => $('#picker');
  function openPicker(kind) {
    mode = kind;
    $('#picker-title').textContent = kind === 'give' ? 'Cartes que je donne' : 'Cartes que je reçois';
    $('#picker-q').value = ''; $('#picker-q').placeholder = kind === 'give' ? 'Filtrer ma collection' : 'Nom d’un Pokémon (ex. Pikachu)';
    if (!dlg().open) dlg().showModal();
    list();
  }
  const pickRow = (img, name, note, price, onpick, count) => {
    const b = el('button', { type: 'button', className: 'pick', onclick: onpick }, img,
      el('span', { className: 'info' }, el('strong', { textContent: name }), el('small', { textContent: note })),
      price === undefined ? null : el('b', { textContent: price }), count ? el('i', { className: 'chg up', textContent: '× ' + count }) : null);
    return b;
  };

  function list() {
    const out = $('#picker-list'), st = $('#picker-status'), q = Logic.normName($('#picker-q').value);
    searchToken++;
    if (mode === 'give') {
      const items = UI.collection().filter(c => !q || Logic.normName(c.name + c.setName).includes(q));
      st.textContent = UI.collection().length ? items.length + ' carte(s)' : 'Votre collection est vide.';
      out.replaceChildren(...items.slice(0, 80).map(c => {
        const have = give.find(g => g.c === c);
        return pickRow(UI.picture(c, c.name), c.name, c.setName + ' · n° ' + c.localId + ' · ' + UI.FINISH[c.finish] + ' · ' + c.qty + ' ex.', UI.euro(c.price),
          () => { if (have) have.n = Math.min(c.qty, have.n + 1); else give.push(giveEntry(c, 1)); render(); list(); }, have ? have.n : 0);
      }));
      return;
    }
    // Reçoit : les envies d'abord, puis la recherche par nom.
    if (q.length < 2) {
      const wishes = UI.wish().filter(w => !q || Logic.normName(w.name).includes(q));
      st.textContent = wishes.length ? 'Mes envies. Tapez un nom pour chercher d’autres cartes.' : 'Tapez au moins 2 lettres pour chercher une carte.';
      out.replaceChildren(...wishes.map(w => pickRow(UI.picture(w, w.name), w.name, w.setName + ' · n° ' + w.localId, UI.euro(w.price), () => choose(w.id), got(w.id))));
      return;
    }
    clearTimeout(timer);
    st.textContent = 'Recherche…';
    const mine = searchToken;
    timer = setTimeout(async () => {
      try {
        const found = await Api.search($('#picker-q').value.trim(), '');
        if (mine !== searchToken) return;
        st.textContent = found.length ? found.length + ' résultat(s)' + (found.length > 30 ? ' · les 30 premiers' : '') : 'Aucune carte trouvée.';
        out.replaceChildren(...found.slice(0, 30).map(c => pickRow(UI.picture(c, c.name), c.name, 'n° ' + c.localId + (c.lang === 'en' ? ' · EN' : ''), undefined, () => choose(c.id), got(c.id))));
      } catch (e) { if (mine === searchToken) st.textContent = e.message; }
    }, 350);
  }
  const got = id => { const g = get.find(x => x.card.id === id); return g ? g.n : 0; };

  async function choose(id) {
    const have = get.find(x => x.card.id === id);
    if (have) { have.n++; render(); list(); return; }
    $('#picker-status').textContent = 'Chargement du prix…';
    try {
      const [card] = await Promise.all([Api.card(id), Api.rate().then(() => 0)]);
      if (!card) throw new Error('Carte introuvable.');
      get.push(getEntry(card, Logic.finishesOf(card)[0]));
      render(); list();
    } catch (e) { $('#picker-status').textContent = e.message || 'Chargement impossible.'; }
  }

  $('#picker-q').oninput = list;
  $('#picker-close').onclick = () => dlg().close();
  $('#trade-reset').onclick = () => { give = []; get = []; render(); };
  window.Trade = { render };
})();
