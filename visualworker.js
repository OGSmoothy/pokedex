// Recherche visuelle hors du fil principal : compare la photo à toute la base.
importScripts('descriptor.js', 'vstore.js');
const indexes = {};
const key = (k, g) => !g || g === 'pokemon' ? k : k + ':' + g;
async function load(game) {
  game = game || 'pokemon';
  if (indexes[game]) return indexes[game];
  const [buf, meta] = await Promise.all([VStore.get(key('bin', game)), VStore.get(key('meta', game))]);
  if (!buf || !meta) return null;
  const head = new DataView(buf);
  const n = head.getUint32(4, true), size = head.getUint32(8, true);
  if (size !== Descriptor.SIZE || n !== meta.cards.length) return null;
  return (indexes[game] = { meta, bin: new Int8Array(buf, 12, n * size), n });
}
onmessage = async e => {
  const { id, cmd, rgba, game } = e.data;
  try {
    if (cmd === 'reset') { delete indexes[game || 'pokemon']; postMessage({ id, ok: true }); return; }
    const ix = await load(game);
    if (!ix) { postMessage({ id, ok: true, ready: false }); return; }
    if (cmd === 'info') { postMessage({ id, ok: true, ready: true, n: ix.n, built: ix.meta.built }); return; }
    const top = Descriptor.find(ix.bin, ix.n, new Uint8ClampedArray(rgba), 40);
    postMessage({ id, ok: true, ready: true, top: top.map(t => ({ card: ix.meta.cards[t.i], score: t.score })) });
  } catch (err) { postMessage({ id, ok: false, error: String(err && err.message || err) }); }
};
