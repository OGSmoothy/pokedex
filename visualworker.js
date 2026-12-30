// Recherche visuelle hors du fil principal : compare la photo à toute la base.
importScripts('descriptor.js', 'vstore.js');
let index = null;
async function load() {
  if (index) return index;
  const [buf, meta] = await Promise.all([VStore.get('bin'), VStore.get('meta')]);
  if (!buf || !meta) return null;
  const head = new DataView(buf);
  const n = head.getUint32(4, true), size = head.getUint32(8, true);
  if (size !== Descriptor.SIZE || n !== meta.cards.length) return null;
  index = { meta, bin: new Int8Array(buf, 12, n * size), n };
  return index;
}
onmessage = async e => {
  const { id, cmd, rgba } = e.data;
  try {
    if (cmd === 'reset') { index = null; postMessage({ id, ok: true }); return; }
    const ix = await load();
    if (!ix) { postMessage({ id, ok: true, ready: false }); return; }
    if (cmd === 'info') { postMessage({ id, ok: true, ready: true, n: ix.n, built: ix.meta.built }); return; }
    const top = Descriptor.find(ix.bin, ix.n, new Uint8ClampedArray(rgba), 40);
    postMessage({ id, ok: true, ready: true, top: top.map(t => ({ card: ix.meta.cards[t.i], score: t.score })) });
  } catch (err) { postMessage({ id, ok: false, error: String(err && err.message || err) }); }
};
