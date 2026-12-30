// Photos simulées (cadrage, rotation, couleurs, reflet, flou, bruit, JPEG), partagées par les mesures de précision.
import sharp from 'sharp';
import { Descriptor, pixels, W, H } from './common.mjs';

let seed = 12345; export const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
export const between = (a, b) => a + (b - a) * rnd();
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

// Homographie qui envoie un carré de sortie sur 4 coins décalés de l'entrée (résolution 8×8).
function homography(dst, src) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = dst[i], [u, v] = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  return [...b.map((v, i) => v / A[i][i]), 1];
}

export const LEVELS = {
  facile:  { jit: 0.02, rot: 1, gain: 0.08, gam: [0.9, 1.1], glare: 0.15, blur: 0.5, noise: 3, q: 75 },
  moyen:   { jit: 0.04, rot: 3, gain: 0.18, gam: [0.8, 1.25], glare: 0.3, blur: 1.1, noise: 6, q: 55 },
  difficile: { jit: 0.07, rot: 6, gain: 0.3, gam: [0.65, 1.5], glare: 0.5, blur: 1.8, noise: 10, q: 35 },
};

export async function distort(rgba, L) {
  const j = () => between(-L.jit, L.jit);
  const a = between(-L.rot, L.rot) * Math.PI / 180, s = between(0.93, 1.07), cx = W / 2, cy = H / 2;
  const corner = (x, y) => { const dx = (x - cx) * s, dy = (y - cy) * s; return [cx + dx * Math.cos(a) - dy * Math.sin(a) + j() * W, cy + dx * Math.sin(a) + dy * Math.cos(a) + j() * H]; };
  const M = homography([[0, 0], [W, 0], [W, H], [0, H]], [corner(0, 0), corner(W, 0), corner(W, H), corner(0, H)]);
  const px = Descriptor.warp(rgba, M);
  const gam = between(...L.gam), gains = [1, 1, 1].map(() => 1 + between(-L.gain, L.gain)), g0 = 1 + between(-L.gain, L.gain);
  const gl = { x: between(0, W), y: between(0, H), r: between(40, 130), a: between(0, L.glare) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, d = Math.hypot(x - gl.x, y - gl.y) / gl.r, gv = Math.max(0, 1 - d * d) * gl.a;
    for (let k = 0; k < 3; k++) {
      let v = 255 * Math.pow(px[o + k] / 255, gam) * gains[k] * g0;
      v = v * (1 - gv) + 255 * gv + gauss() * L.noise;
      px[o + k] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  let img = sharp(Buffer.from(px.buffer), { raw: { width: W, height: H, channels: 4 } });
  if (L.blur > 0.3) img = img.blur(Math.max(0.3, between(L.blur * 0.4, L.blur)));
  const jpg = await img.removeAlpha().jpeg({ quality: Math.round(between(L.q - 10, L.q + 10)) }).toBuffer();
  return pixels(jpg);
}

