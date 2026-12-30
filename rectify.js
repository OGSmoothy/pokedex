// Détection des quatre bords d'une carte dans une photo et redressement (perspective).
// Pas de bibliothèque : les bords sont cherchés autour du cadre affiché à l'écran, puis des droites sont ajustées.
(function (root) {
  'use strict';
  const RATIO = 63 / 88; // largeur / hauteur d'une carte

  // Niveaux de gris (0-255) d'un canvas ramené à `width` pixels de large.
  function grayOf(canvas, width) {
    const k = Math.min(1, width / canvas.width);
    const w = Math.max(8, Math.round(canvas.width * k)), h = Math.max(8, Math.round(canvas.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, w, h);
    const p = g.getImageData(0, 0, w, h).data, planes = [0, 1, 2].map(() => new Float32Array(w * h));
    for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) planes[k][i] = p[i * 4 + k];
    return { planes, w, h, scale: w / canvas.width };
  }

  function blur(src, w, h) {
    const out = new Float32Array(src.length), tmp = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = src[y * w + Math.max(0, x - 1)], b = src[y * w + x], c = src[y * w + Math.min(w - 1, x + 1)];
      tmp[y * w + x] = (a + b + c) / 3;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = tmp[Math.max(0, y - 1) * w + x], b = tmp[y * w + x], c = tmp[Math.min(h - 1, y + 1) * w + x];
      out[y * w + x] = (a + b + c) / 3;
    }
    return out;
  }

  // Droites candidates (RANSAC successifs, moindres carrés) sur des points [u, v, force] : v = a·u + c.
  function fitLines(pts, tol, count) {
    const lines = [];
    let rest = pts.slice();
    for (let n = 0; n < count && rest.length >= 6; n++) {
      let best = null, bestScore = 0;
      for (let it = 0; it < 120; it++) {
        const p = rest[Math.floor(Math.random() * rest.length)], q = rest[Math.floor(Math.random() * rest.length)];
        if (Math.abs(p[0] - q[0]) < 1e-6) continue;
        const a = (q[1] - p[1]) / (q[0] - p[0]);
        if (Math.abs(a) > 0.5) continue;
        const c = p[1] - a * p[0];
        let sc = 0;
        for (const r of rest) if (Math.abs(r[1] - (a * r[0] + c)) <= tol) sc += r[2];
        if (sc > bestScore) { bestScore = sc; best = { a, c }; }
      }
      if (!best) break;
      for (let round = 0; round < 2; round++) {
        const inl = rest.filter(r => Math.abs(r[1] - (best.a * r[0] + best.c)) <= tol * 1.3);
        if (inl.length < 4) break;
        let su = 0, sv = 0, suu = 0, suv = 0;
        for (const r of inl) { su += r[0]; sv += r[1]; suu += r[0] * r[0]; suv += r[0] * r[1]; }
        const m = inl.length, d = m * suu - su * su;
        if (Math.abs(d) < 1e-9) break;
        const sl = (m * suv - su * sv) / d;
        best = { a: sl, c: (sv - sl * su) / m };
      }
      const inl = rest.filter(r => Math.abs(r[1] - (best.a * r[0] + best.c)) <= tol * 1.3);
      const support = inl.length;
      if (support >= 6) lines.push({ ...best, support });
      rest = rest.filter(r => Math.abs(r[1] - (best.a * r[0] + best.c)) > tol * 1.6);
    }
    return lines;
  }

  // Positions des fortes variations d'un profil, avec leur force relative (0-1).
  function edgesIn(profile) {
    let max = 0;
    for (const v of profile) if (v > max) max = v;
    if (max < 6) return [];
    const out = [];
    for (let i = 1; i < profile.length - 1; i++) {
      if (profile[i] >= max * 0.3 && profile[i] >= profile[i - 1] && profile[i] >= profile[i + 1]) out.push([i, profile[i] / max]);
    }
    return out;
  }

  // gray : {data, w, h}. guess : {x, y, width, height} (carte attendue). Renvoie {quad:[tl,tr,br,bl], score} ou null.
  function find(gray, guess) {
    const { w, h } = gray, P = gray.planes.map(pl => blur(pl, w, h));
    const px = (x, y) => Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)));
    // Écart de couleur entre deux points : une carte au bord jaune se voit même si sa luminosité égale celle du fond.
    const diff = (x1, y1, x2, y2) => { const a = px(x1, y1), b = px(x2, y2); return Math.hypot(P[0][a] - P[0][b], P[1][a] - P[1][b], P[2][a] - P[2][b]); };
    const bandY = guess.height * 0.12, bandX = guess.width * 0.12, K = 36, tol = Math.max(1.2, guess.width * 0.006);
    const cand = {};
    // Haut et bas : v = y selon u = x. Gauche et droite : v = x selon u = y.
    for (const [name, horizontal, dir] of [['top', true, -1], ['bottom', true, 1], ['left', false, -1], ['right', false, 1]]) {
      const pts = [];
      for (let k = 0; k < K; k++) {
        const t = 0.14 + 0.72 * k / (K - 1);
        const prof = [];
        let from, u;
        if (horizontal) {
          u = guess.x + guess.width * t;
          const mid = dir < 0 ? guess.y : guess.y + guess.height;
          from = Math.round(mid - bandY);
          for (let y = from; y <= Math.round(mid + bandY); y++) prof.push(diff(u, y + 2, u, y - 2));
        } else {
          u = guess.y + guess.height * t;
          const mid = dir < 0 ? guess.x : guess.x + guess.width;
          from = Math.round(mid - bandX);
          for (let x = from; x <= Math.round(mid + bandX); x++) prof.push(diff(x + 2, u, x - 2, u));
        }
        for (const [i, strength] of edgesIn(prof)) pts.push([u, from + i, strength]);
      }
      const lines = fitLines(pts, tol, 4);
      if (!lines.length) return null;
      cand[name] = lines;
    }
    const hit = (hz, vt) => { // hz : y = a·x + c ; vt : x = a'·y + c'
      const y = (hz.a * vt.c + hz.c) / (1 - hz.a * vt.a);
      return [vt.a * y + vt.c, y];
    };
    const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const nominal = guess.width * guess.height;
    let best = null;
    // Toutes les combinaisons de bords : on garde celle dont les proportions et le soutien ressemblent le plus à une carte.
    for (const T of cand.top) for (const B of cand.bottom) for (const L of cand.left) for (const R of cand.right) {
      const quad = [hit(T, L), hit(T, R), hit(B, R), hit(B, L)];
      if (quad.some(([x, y]) => !(x > -w * 0.05 && x < w * 1.05 && y > -h * 0.05 && y < h * 1.05))) continue;
      const top = d(quad[0], quad[1]), bottom = d(quad[3], quad[2]), left = d(quad[0], quad[3]), right = d(quad[1], quad[2]);
      const ratio = ((top + bottom) / 2) / ((left + right) / 2);
      if (ratio < 0.62 || ratio > 0.82) continue;
      if (Math.min(top, bottom) / Math.max(top, bottom) < 0.7 || Math.min(left, right) / Math.max(left, right) < 0.7) continue;
      const area = Math.abs(quad[0][0] * (quad[1][1] - quad[3][1]) + quad[1][0] * (quad[2][1] - quad[0][1]) + quad[2][0] * (quad[3][1] - quad[1][1]) + quad[3][0] * (quad[0][1] - quad[2][1])) / 2;
      if (area < nominal * 0.45 || area > nominal * 1.7) continue;
      const support = (T.support + B.support + L.support + R.support) / (4 * K);
      const total = support - 4 * Math.abs(ratio - RATIO) / RATIO + 0.6 * Math.min(area / nominal, 1.15);
      if (!best || total > best.total) best = { quad, total, support, width: (top + bottom) / 2, height: (left + right) / 2 };
    }
    if (!best || best.support < 0.4) return null;
    return { quad: best.quad, score: Math.min(1, best.support), width: best.width, height: best.height };
  }

  // Homographie du rectangle unité vers le quadrilatère (coins dans l'ordre haut-gauche, haut-droit, bas-droit, bas-gauche).
  function homography(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    let g, hh;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) { g = 0; hh = 0; }
    else {
      const den = dx1 * dy2 - dx2 * dy1;
      g = (dx3 * dy2 - dx2 * dy3) / den; hh = (dx1 * dy3 - dx3 * dy1) / den;
    }
    return [x1 - x0 + g * x1, x3 - x0 + hh * x3, x0, y1 - y0 + g * y1, y3 - y0 + hh * y3, y0, g, hh];
  }

  // Carte redressée, de `outWidth` pixels de large, prise dans canvas (coins en pixels de ce canvas).
  function warp(canvas, quad, outWidth) {
    const W = Math.round(outWidth), H = Math.round(outWidth / RATIO);
    const sg = canvas.getContext('2d', { willReadFrequently: true });
    const src = sg.getImageData(0, 0, canvas.width, canvas.height), sw = src.width, sh = src.height, sp = src.data;
    const [a, b, c, d, e, f, g, hh] = homography(quad);
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const og = out.getContext('2d'), img = og.createImageData(W, H), op = img.data;
    for (let y = 0; y < H; y++) {
      const v = (y + 0.5) / H;
      for (let x = 0; x < W; x++) {
        const u = (x + 0.5) / W, den = g * u + hh * v + 1;
        const sx = (a * u + b * v + c) / den - 0.5, sy = (d * u + e * v + f) / den - 0.5;
        const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
        const xa = Math.max(0, Math.min(sw - 1, x0)), xb = Math.max(0, Math.min(sw - 1, x0 + 1));
        const ya = Math.max(0, Math.min(sh - 1, y0)), yb = Math.max(0, Math.min(sh - 1, y0 + 1));
        const i00 = (ya * sw + xa) * 4, i10 = (ya * sw + xb) * 4, i01 = (yb * sw + xa) * 4, i11 = (yb * sw + xb) * 4, o = (y * W + x) * 4;
        for (let k = 0; k < 3; k++) {
          const top = sp[i00 + k] + (sp[i10 + k] - sp[i00 + k]) * fx, bot = sp[i01 + k] + (sp[i11 + k] - sp[i01 + k]) * fx;
          op[o + k] = top + (bot - top) * fy;
        }
        op[o + 3] = 255;
      }
    }
    og.putImageData(img, 0, 0);
    return out;
  }

  // Cherche la carte dans `canvas`, où elle est attendue dans `guess` (pixels du canvas). Renvoie la carte redressée ou null.
  function straighten(canvas, guess, maxWidth) {
    const gray = grayOf(canvas, 420), k = gray.scale;
    const found = find(gray, { x: guess.x * k, y: guess.y * k, width: guess.width * k, height: guess.height * k });
    if (!found) return null;
    const quad = found.quad.map(([x, y]) => [x / k, y / k]);
    const native = found.width / k;
    const out = warp(canvas, quad, Math.min(maxWidth, Math.max(240, native)));
    out.native = Math.round(native); out.rectified = true; out.score = found.score;
    return out;
  }

  const api = { find, warp, straighten, grayOf, homography, RATIO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rectify = api;
})(typeof window !== 'undefined' ? window : this);
