// Sauvegarde en ligne (Supabase). Pas de compte : une clé secrète aléatoire reste sur le téléphone.
// Le serveur ne connaît que l'empreinte SHA-256 de la clé et n'expose que deux fonctions (écrire, lire).
(function (root) {
  'use strict';
  const URL = 'https://vuqgzjuavptpatxfpwdi.supabase.co/rest/v1/rpc/';
  const PUBLISHABLE = 'sb_publishable_S9LVWWI59VbhCG5E_i9S-A_Q-TcmVcQ'; // clé publique par conception
  const LS = 'classeur.sync.v1';
  const DELAY = 4000;

  const read = () => { try { const d = JSON.parse(localStorage.getItem(LS)); return d && /^[0-9a-f]{32}$/.test(d.key) ? d : null; } catch { return null; } };
  const write = d => { try { d ? localStorage.setItem(LS, JSON.stringify(d)) : localStorage.removeItem(LS); return true; } catch { return false; } };

  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const newKey = () => hex(crypto.getRandomValues(new Uint8Array(16)));
  const format = key => key.match(/.{4}/g).join('-');
  // Accepte la clé avec tirets, espaces ou majuscules.
  const parse = text => { const k = String(text || '').toLowerCase().replace(/[^0-9a-f]/g, ''); return k.length === 32 ? k : null; };
  const idOf = async key => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pokedex:' + key)));

  async function rpc(name, body, keepalive) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(URL + name, {
        method: 'POST', signal: ctrl.signal, keepalive: !!keepalive,
        headers: { apikey: PUBLISHABLE, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      if (!r.ok) throw new Error('Service de sauvegarde indisponible (' + r.status + ')');
      return await r.json();
    } catch (e) {
      if (e.name === 'AbortError' || e instanceof TypeError) throw new Error('Service de sauvegarde injoignable.');
      throw e;
    } finally { clearTimeout(timer); }
  }

  let listener = () => {}, timer = null, pending = false, getPayload = null, running = false, again = false, error = '';

  const info = () => { const d = read(); return { key: d ? d.key : null, last: d ? d.last || 0 : 0, error }; };

  async function push(keepalive) {
    pending = false;
    const d = read();
    if (!d || !getPayload) return;
    const payload = getPayload();
    if (!payload) return;
    if (running) { again = true; return; }
    running = true;
    try {
      await rpc('pokedex_enregistrer', { p_id: await idOf(d.key), p_data: payload }, keepalive);
      write({ ...(read() || d), last: Date.now() }); error = '';
    } catch (e) { error = e.message; }
    running = false; listener();
    if (again) { again = false; schedule(); }
  }

  function schedule() {
    if (!read()) return;
    pending = true; clearTimeout(timer); timer = setTimeout(() => push(false), DELAY);
  }

  function enable() { const key = newKey(); write({ key, last: 0 }); error = ''; push(false); return key; }
  function disable() { clearTimeout(timer); pending = false; write(null); error = ''; listener(); }
  // Reprend la clé d'une autre installation : renvoie la sauvegarde trouvée, sans rien activer.
  async function fetchBackup(key) {
    const rows = await rpc('pokedex_lire', { p_id: await idOf(key) });
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  }
  function adopt(key) { write({ key, last: Date.now() }); error = ''; listener(); }

  function start(options) {
    getPayload = options.payload; listener = options.onChange || listener;
    document.addEventListener('visibilitychange', () => { if (document.hidden && read() && pending) { clearTimeout(timer); push(true); } });
    addEventListener('online', () => { if (read() && error) schedule(); });
    if (read()) schedule();
  }

  root.Sync = { start, schedule, info, enable, disable, fetchBackup, adopt, parse, format };
  if (typeof module !== 'undefined' && module.exports) module.exports = { parse, format };
})(this);
