// Modèle CLIP (images → 512 nombres), exécuté par transformers.js. Même modèle dans l'appli (onnxruntime-web).
import sharp from 'sharp';
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage } from '@huggingface/transformers';

export const MODEL = 'Xenova/clip-vit-base-patch32', DIM = 512, SIDE = 224, SCALE = 300;
let proc, model;
export async function load() {
  proc = await AutoProcessor.from_pretrained(MODEL);
  model = await CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q8' });
}
// Carte entière écrasée en carré : même traitement pour la base et pour les photos.
export async function squash(input, raw) {
  const img = raw ? sharp(input, { raw }) : sharp(input);
  const { data } = await img.flatten({ background: '#000' }).resize(SIDE, SIDE, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return new RawImage(new Uint8ClampedArray(data), SIDE, SIDE, 3);
}
// Plusieurs images → vecteurs normalisés (Float32Array de DIM).
export async function embed(images) {
  const inputs = await proc(images);
  const { image_embeds } = await model(inputs);
  const d = image_embeds.data, out = [];
  for (let b = 0; b < images.length; b++) {
    const v = Float32Array.from(d.subarray(b * DIM, (b + 1) * DIM));
    let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1;
    for (let i = 0; i < DIM; i++) v[i] /= s;
    out.push(v);
  }
  return out;
}
export const quantize = v => Int8Array.from(v, x => Math.max(-127, Math.min(127, Math.round(x * SCALE))));
