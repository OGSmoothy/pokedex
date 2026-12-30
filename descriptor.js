// Empreinte visuelle d'une carte : même code sur le téléphone et dans la tâche GitHub qui construit la base.
// Entrée : une image RGBA de 245 × 337 pixels (la carte seule, de face). Sortie : 528 octets.
(function (root) {
  'use strict';
  const W = 245, H = 337;
  // Zone gardée (on écarte la bordure de la carte et un éventuel bout de table).
  const X0 = 0.07, X1 = 0.93, Y0 = 0.05, Y1 = 0.95;
  const LW = 16, LH = 22, CW = 8, CH = 11;
  const NL = LW * LH, NC = CW * CH * 2, SIZE = NL + NC;
  const WL = 0.7, WC = 0.3;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // Moyenne par cases de la zone gardée : luminance (LW×LH) et deux canaux de couleur (CW×CH).
  function grids(rgba) {
    const x0 = Math.round(W * X0), x1 = Math.round(W * X1), y0 = Math.round(H * Y0), y1 = Math.round(H * Y1);
    const lw = x1 - x0, lh = y1 - y0;
    const L = new Float64Array(NL), Ln = new Float64Array(NL);
    const A = new Float64Array(CW * CH), B = new Float64Array(CW * CH), Cn = new Float64Array(CW * CH);
    for (let y = y0; y < y1; y++) {
      const ly = Math.min(LH - 1, ((y - y0) * LH / lh) | 0), cy = Math.min(CH - 1, ((y - y0) * CH / lh) | 0);
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4, r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const li = ly * LW + Math.min(LW - 1, ((x - x0) * LW / lw) | 0);
        L[li] += lum; Ln[li]++;
        const ci = cy * CW + Math.min(CW - 1, ((x - x0) * CW / lw) | 0);
        A[ci] += b - lum; B[ci] += r - lum; Cn[ci]++;
      }
    }
    for (let i = 0; i < NL; i++) L[i] /= Ln[i] || 1;
    for (let i = 0; i < A.length; i++) { A[i] /= Cn[i] || 1; B[i] /= Cn[i] || 1; }
    return { L, A, B };
  }

  // Centre et réduit : insensible à la luminosité et au contraste de la photo.
  function normal(v, floor) {
    let m = 0; for (let i = 0; i < v.length; i++) m += v[i]; m /= v.length;
    let s = 0; for (let i = 0; i < v.length; i++) s += (v[i] - m) * (v[i] - m);
    return { m, s: Math.max(Math.sqrt(s / v.length), floor) };
  }

  function make(rgba) {
    const { L, A, B } = grids(rgba);
    const out = new Int8Array(SIZE);
    const nl = normal(L, 2);
    for (let i = 0; i < NL; i++) out[i] = clamp(Math.round((L[i] - nl.m) / nl.s * 32), -127, 127);
    // Chroma : on retire la dominante de couleur de l'éclairage, et on plafonne l'amplification des cartes presque grises.
    const meanA = A.reduce((a, b) => a + b, 0) / A.length, meanB = B.reduce((a, b) => a + b, 0) / B.length;
    let s = 0; for (let i = 0; i < A.length; i++) s += (A[i] - meanA) ** 2 + (B[i] - meanB) ** 2;
    const sc = Math.max(Math.sqrt(s / (2 * A.length)), 6);
    for (let i = 0; i < A.length; i++) {
      out[NL + i] = clamp(Math.round((A[i] - meanA) / sc * 32), -127, 127);
      out[NL + A.length + i] = clamp(Math.round((B[i] - meanB) / sc * 32), -127, 127);
    }
    return out;
  }

  function norms(d) {
    let l = 0, c = 0;
    for (let i = 0; i < NL; i++) l += d[i] * d[i];
    for (let i = NL; i < SIZE; i++) c += d[i] * d[i];
    return [Math.sqrt(l) || 1, Math.sqrt(c) || 1];
  }

  // Similarité entre une requête et toute la base (bin = Int8Array de n × SIZE). Meilleur résultat parmi les variantes.
  // Renvoie les k meilleures : [{i, score}] triées, sans doublon de carte.
  function search(bin, n, queries, k = 10, subset = null) {
    const qs = queries.map(q => ({ q, n: norms(q) }));
    const best = new Float32Array(n).fill(-2);
    const count = subset ? subset.length : n;
    for (let s = 0; s < count; s++) {
      const c = subset ? subset[s] : s, o = c * SIZE;
      let cl = 0, cc = 0;
      for (let i = 0; i < NL; i++) cl += bin[o + i] * bin[o + i];
      for (let i = NL; i < SIZE; i++) cc += bin[o + i] * bin[o + i];
      cl = Math.sqrt(cl) || 1; cc = Math.sqrt(cc) || 1;
      let top = -2;
      for (let v = 0; v < qs.length; v++) {
        const q = qs[v].q;
        let dl = 0, dc = 0;
        for (let i = 0; i < NL; i++) dl += q[i] * bin[o + i];
        for (let i = NL; i < SIZE; i++) dc += q[i] * bin[o + i];
        const s = WL * dl / (qs[v].n[0] * cl) + WC * dc / (qs[v].n[1] * cc);
        if (s > top) top = s;
      }
      best[c] = top;
    }
    const idx = (subset ? Array.from(subset) : Array.from(best.keys())).sort((a, b) => best[b] - best[a]).slice(0, k);
    return idx.map(i => ({ i, score: best[i] }));
  }

  // Déformation en perspective (matrice 3×3 de sortie → entrée), interpolation bilinéaire, bords noirs.
  function warp(src, M, fill = 20) {
    const out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = M[6] * x + M[7] * y + M[8];
      const sx = (M[0] * x + M[1] * y + M[2]) / d, sy = (M[3] * x + M[4] * y + M[5]) / d;
      const o = (y * W + x) * 4;
      if (sx < 0 || sy < 0 || sx > W - 1 || sy > H - 1) { out[o] = out[o + 1] = out[o + 2] = fill; out[o + 3] = 255; continue; }
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy;
      const a = (iy * W + ix) * 4, b = a + (ix < W - 1 ? 4 : 0), c = a + (iy < H - 1 ? W * 4 : 0), e = c + (ix < W - 1 ? 4 : 0);
      for (let k = 0; k < 3; k++) out[o + k] = (src[a + k] * (1 - fx) + src[b + k] * fx) * (1 - fy) + (src[c + k] * (1 - fx) + src[e + k] * fx) * fy;
      out[o + 3] = 255;
    }
    return out;
  }

  // Matrice (sortie → entrée) : zoom autour du centre, décalage (en fraction de la carte) et rotation en degrés.
  function transform(scale, dx, dy, deg) {
    const cx = W / 2, cy = H / 2, a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    // sortie (x,y) → centré → rotation → zoom inverse → décalage → entrée
    const k = 1 / scale;
    return [k * cos, -k * sin, cx - k * cos * cx + k * sin * cy + dx * W,
            k * sin, k * cos, cy - k * sin * cx - k * cos * cy + dy * H,
            0, 0, 1];
  }

  // Variantes de cadrage de la photo : la carte n'est jamais parfaitement dans le cadre.
  const VARIANTS = (() => {
    const v = [];
    for (const s of [0.93, 1, 1.07]) for (const dx of [-0.03, 0, 0.03]) for (const dy of [-0.03, 0, 0.03]) v.push([s, dx, dy, 0]);
    v.push([1, 0, 0, -3], [1, 0, 0, 3], [1, 0, 0, 180]);
    return v;
  })();
  const FAST = [[1, 0, 0, 0], [0.95, 0, 0, 0], [1.05, 0, 0, 0], [1, 0.02, 0, 0], [1, -0.02, 0, 0], [1, 0, 0.02, 0], [1, 0, -0.02, 0]];

  function queries(rgba, list = VARIANTS) {
    return list.map(p => make(p[0] === 1 && !p[1] && !p[2] && !p[3] ? rgba : warp(rgba, transform(...p))));
  }

  // Recherche en deux temps : cadrages rapides sur toute la base, puis tous les cadrages sur les 300 meilleures.
  function find(bin, n, rgba, k = 30) {
    const first = search(bin, n, queries(rgba, FAST), Math.min(300, n));
    return search(bin, n, queries(rgba, VARIANTS), k, first.map(t => t.i));
  }

  const api = { W, H, SIZE, NL, NC, make, search, find, warp, transform, queries, VARIANTS, FAST, norms };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Descriptor = api;
})(this);
