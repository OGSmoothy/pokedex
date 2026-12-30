// Stockage local de la base visuelle (IndexedDB), partagé par la page et son worker.
(function (root) {
  'use strict';
  function open() {
    return new Promise((ok, ko) => {
      const r = indexedDB.open('pokedex-visuel', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('k');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  }
  async function run(mode, fn) {
    const db = await open();
    try {
      return await new Promise((ok, ko) => {
        const t = db.transaction('k', mode), s = t.objectStore('k');
        let res;
        const q = fn(s); if (q) q.onsuccess = () => { res = q.result; };
        t.oncomplete = () => ok(res); t.onerror = () => ko(t.error); t.onabort = () => ko(t.error);
      });
    } finally { db.close(); }
  }
  root.VStore = {
    get: k => run('readonly', s => s.get(k)),
    put: (k, v) => run('readwrite', s => s.put(v, k)),
    clear: () => run('readwrite', s => s.clear()),
  };
})(this);
