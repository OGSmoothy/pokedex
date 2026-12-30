// Historique de la valeur de la collection (logique pure).
// Un point : t = date, v = valeur, n = nombre de cartes, m = cumul dû aux seuls changements de prix.
(function (root) {
  'use strict';
  const MIN = 60000, DAY = 86400000;
  const same = (a, b) => a.v === b.v && a.n === b.n && a.m === b.m;
  const round = x => Math.round(x * 100) / 100;

  function record(history, point) {
    const h = history.slice();
    const p = { t: point.t, v: round(point.v), n: point.n, m: round(point.m) };
    if (point.g) p.g = point.g;
    const last = h[h.length - 1];
    if (!last) return [p];
    // Plusieurs scans rapprochés forment un seul point ; un palier plat ne garde que ses extrémités.
    if (h.length > 1 && (p.t - last.t < 5 * MIN || (same(p, last) && same(last, h[h.length - 2])))) h.pop();
    h.push(p);
    // Au-delà de 30 jours : un point par jour. Le tout premier point est conservé.
    return h.filter((x, i) => i === 0 || i === h.length - 1 || p.t - x.t < 30 * DAY ||
      new Date(x.t).toDateString() !== new Date(h[i + 1].t).toDateString());
  }

  // days = 0 : tout l'historique. Le dernier point antérieur sert de départ à la période.
  function slice(history, days, now) {
    if (!days) return history.slice();
    const from = now - days * DAY;
    const inside = history.filter(p => p.t >= from);
    const before = history.filter(p => p.t < from).pop();
    return before ? [{ ...before, t: from }, ...inside] : inside;
  }

  function change(points) {
    if (points.length < 2) return null;
    const a = points[0], b = points[points.length - 1];
    return { value: round(b.v - a.v), market: round(b.m - a.m), percent: a.v > 0 ? (b.v - a.v) / a.v * 100 : null };
  }

  const valid = h => Array.isArray(h) && h.every(p => p && [p.t, p.v, p.n, p.m].every(Number.isFinite));

  const api = { record, slice, change, valid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.History_ = api;
})(this);
