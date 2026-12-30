// Scan visuel : compare la photo de la carte à la base d'empreintes construite par la tâche GitHub.
(function () {
  'use strict';
  const ROOT = 'https://raw.githubusercontent.com/OGSmoothy/pokedex/index-data/';
  // Pokémon à la racine, les autres jeux dans un sous-dossier (lor/, op/, rift/, mtg/).
  const DIRS = { pokemon: '', lorcana: 'lor/', onepiece: 'op/', riftbound: 'rift/', mtg: 'mtg/' };
  const base = g => ROOT + (DIRS[g || 'pokemon'] || '');
  const key = (k, g) => !g || g === 'pokemon' ? k : k + ':' + g;
  const TCGDEX = 'https://assets.tcgdex.net/';
  let worker = null, seq = 0, ready = null;
  const waiting = new Map();

  function call(msg, transfer) {
    if (!worker) {
      worker = new Worker('visualworker.js');
      worker.onmessage = e => { const w = waiting.get(e.data.id); if (w) { waiting.delete(e.data.id); e.data.ok ? w.ok(e.data) : w.ko(new Error(e.data.error)); } };
    }
    return new Promise((ok, ko) => { const id = ++seq; waiting.set(id, { ok, ko }); worker.postMessage({ ...msg, id }, transfer || []); });
  }

  // État de la base sur ce téléphone : { ready, n, built }.
  async function info(game) {
    try { const r = await call({ cmd: 'info', game: game || 'pokemon' }); ready = !!r.ready; return r.ready ? { ready: true, n: r.n, built: r.built } : { ready: false }; }
    catch { return { ready: false }; }
  }

  // Dernière version disponible en ligne : { built, n } ou null.
  async function latest(game) {
    try { const r = await fetch(base(game) + 'version.json', { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; }
  }

  // Télécharge et range la base (quelques dizaines de Mo, une seule fois).
  async function install(onProgress, game) {
    game = game || 'pokemon';
    const metaRes = await fetch(base(game) + 'meta.json', { cache: 'no-store' });
    if (!metaRes.ok) throw new Error('Base visuelle pas encore disponible en ligne.');
    const meta = await metaRes.json();
    const res = await fetch(base(game) + 'cards.bin', { cache: 'no-store' });
    if (!res.ok) throw new Error('Téléchargement impossible (' + res.status + ').');
    const total = +res.headers.get('content-length') || 0, chunks = [];
    let got = 0;
    if (res.body && res.body.getReader) {
      const rd = res.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; if (onProgress) onProgress(total ? got / total : 0, got); }
    } else chunks.push(new Uint8Array(await res.arrayBuffer()));
    const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
    let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    if (String.fromCharCode(...all.subarray(0, 4)) !== 'PKV1') throw new Error('Fichier de base invalide.');
    await VStore.put(key('meta', game), meta);
    await VStore.put(key('bin', game), all.buffer);
    await call({ cmd: 'reset', game });
    return info(game);
  }

  // Dessine la carte à la taille commune (245 × 337) et renvoie ses pixels.
  function pixels(canvas) {
    const c = document.createElement('canvas'); c.width = 245; c.height = 337;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.fillStyle = '#000'; g.fillRect(0, 0, 245, 337);
    // Réduction par moitiés successives : une grande photo réduite d'un coup perd des détails (crénelage).
    let src = canvas;
    while (src.width / 2 >= 245 * 1.2 && src.height / 2 >= 337 * 1.2) {
      const h = document.createElement('canvas'); h.width = Math.round(src.width / 2); h.height = Math.round(src.height / 2);
      const hg = h.getContext('2d'); hg.imageSmoothingQuality = 'high'; hg.drawImage(src, 0, 0, h.width, h.height);
      src = h;
    }
    g.drawImage(src, 0, 0, 245, 337);
    return g.getImageData(0, 0, 245, 337).data;
  }

  // Les cartes les plus ressemblantes : [{ id, name, localId, image, lang, score }].
  async function match(canvas, game) {
    const rgba = pixels(canvas);
    const r = await call({ cmd: 'match', game: game || 'pokemon', rgba: rgba.buffer }, [rgba.buffer]);
    if (!r.ready) return null;
    return r.top.map(({ card: [id, name, localId, img], score }) => ({
      id, name, localId, score, image: img ? (/^https?:/.test(img) ? img : TCGDEX + img) : undefined,
      lang: (game && game !== 'pokemon') || (img && String(img).startsWith('en/')) ? 'en' : 'fr' }));
  }

  window.Visual = { info, latest, install, match };
})();
