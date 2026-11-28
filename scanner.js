// Caméra et lecture du texte (OCR exécuté sur le téléphone, la photo n'est pas envoyée).
(function () {
  'use strict';
  const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
  let workerPromise = null, stream = null, session = 0;

  function loadScript(src) {
    return new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok;
      s.onerror = () => { s.remove(); ko(new Error('Module de lecture non chargé. Vérifiez la connexion.')); };
      document.head.appendChild(s);
    });
  }

  function worker() {
    if (!workerPromise) {
      workerPromise = (async () => {
        if (!window.Tesseract) await loadScript(TESSERACT_URL);
        return window.Tesseract.createWorker('fra');
      })().catch(e => { workerPromise = null; throw e; });
    }
    return workerPromise;
  }

  const track = () => stream && stream.getVideoTracks()[0];
  const capabilities = () => { const t = track(); return t && t.getCapabilities ? t.getCapabilities() : {}; };
  async function apply(setting) {
    try { await track().applyConstraints({ advanced: [setting] }); return true; } catch { return false; }
  }
  const focusModes = () => capabilities().focusMode || [];

  async function startCamera(video, deviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Caméra indisponible ici.');
    stopCamera();
    const mine = ++session;
    const size = { width: { ideal: 2560 }, height: { ideal: 1440 } };
    const open = which => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...which, ...size } });
    let next;
    try { next = await open(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }); }
    catch (e) {
      if (!deviceId || e.name === 'NotAllowedError') throw e;
      next = await open({ facingMode: { ideal: 'environment' } });
    }
    // La caméra a été fermée ou relancée pendant l'ouverture.
    if (mine !== session) { next.getTracks().forEach(t => t.stop()); return false; }
    stream = next;
    video.srcObject = stream;
    await video.play();
    if (focusModes().includes('continuous')) await apply({ focusMode: 'continuous' });
    return true;
  }

  function stopCamera() {
    session++;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
  }

  // Objectifs arrière disponibles (les noms ne sont connus qu'après autorisation).
  async function lenses() {
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    return all.filter(d => d.kind === 'videoinput' && d.deviceId && !/front|avant|user|selfie|facetime/i.test(d.label)).map(d => d.deviceId);
  }
  const currentLens = () => { const t = track(); return t ? t.getSettings().deviceId : null; };

  // Zoom du capteur si possible. Renvoie le grossissement restant à faire à l'écran.
  async function setZoom(level) {
    const z = capabilities().zoom;
    if (!z) return level;
    // Certains appareils comptent à partir de 1, d'autres ont une autre échelle.
    const unit = z.min > 1 ? z.min : 1;
    const target = Math.min(z.max, Math.max(z.min, level * unit));
    return await apply({ zoom: target }) ? Math.max(1, level * unit / target) : level;
  }

  // Relance la mise au point sur le point touché, quand l'appareil le permet.
  let refocusTimer;
  async function refocus(x, y) {
    const modes = focusModes();
    const mode = modes.includes('single-shot') ? 'single-shot' : null;
    if (!mode) return false;
    const point = capabilities().pointsOfInterest !== undefined ? { pointsOfInterest: [{ x, y }] } : {};
    const ok = await apply({ focusMode: mode, ...point });
    clearTimeout(refocusTimer);
    if (modes.includes('continuous')) refocusTimer = setTimeout(() => { if (stream) apply({ focusMode: 'continuous' }); }, 2500);
    return ok;
  }

  // Netteté d'une image : plus les contours sont marqués, plus la valeur est élevée.
  function sharpness(src) {
    const c = document.createElement('canvas');
    c.width = 360; c.height = Math.max(3, Math.round(360 * src.height / src.width));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, c.width, c.height);
    const p = g.getImageData(0, 0, c.width, c.height).data, W = c.width;
    const l = i => p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11;
    let sum = 0, square = 0, n = 0;
    for (let y = 1; y < c.height - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, v = 4 * l(i) - l(i - 1) - l(i + 1) - l(i - W) - l(i + W);
      sum += v; square += v * v; n++;
    }
    return square / n - (sum / n) ** 2;
  }

  // Prend plusieurs images rapprochées et garde la plus nette.
  async function captureSharpest(video, frame, count = 7) {
    let best = null, score = -1;
    for (let i = 0; i < count && stream; i++) {
      const c = captureFrame(video, frame), v = sharpness(c);
      if (v > score) { best = c; score = v; }
      await new Promise(r => setTimeout(r, 130));
    }
    return best;
  }

  // Découpe exactement ce qui se trouve dans le cadre affiché à l'écran (vidéo en "object-fit: cover").
  function captureFrame(video, frame) {
    const v = video.getBoundingClientRect(), f = frame.getBoundingClientRect();
    const scale = Math.max(v.width / video.videoWidth, v.height / video.videoHeight);
    const offX = (video.videoWidth * scale - v.width) / 2;
    const offY = (video.videoHeight * scale - v.height) / 2;
    const c = document.createElement('canvas');
    c.width = Math.round(f.width / scale); c.height = Math.round(f.height / scale);
    c.getContext('2d').drawImage(video, (f.left - v.left + offX) / scale, (f.top - v.top + offY) / scale,
      c.width, c.height, 0, 0, c.width, c.height);
    return c;
  }

  async function fileToCanvas(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, 3000 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Zone en proportions de la carte, agrandie, en gris contrasté (inversable pour texte clair).
  function region(src, [x, y, w, h], invert) {
    const sw = src.width * w, sh = src.height * h;
    const c = document.createElement('canvas');
    c.width = 1400; c.height = Math.max(1, Math.round(1400 * sh / sw));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, src.width * x, src.height * y, sw, sh, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    let min = 255, max = 0;
    for (let i = 0; i < p.length; i += 4) {
      const l = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0;
      p[i] = l; if (l < min) min = l; if (l > max) max = l;
    }
    const span = Math.max(1, max - min);
    for (let i = 0; i < p.length; i += 4) {
      let l = (p[i] - min) * 255 / span;
      if (invert) l = 255 - l;
      p[i] = p[i + 1] = p[i + 2] = l;
    }
    g.putImageData(d, 0, 0);
    return c;
  }

  async function read(canvas, onStep) {
    onStep('Préparation de la lecture (plus long la première fois)…');
    const w = await worker();
    const text = async (img, mode) => {
      await w.setParameters({ tessedit_pageseg_mode: mode });
      return (await w.recognize(img)).data.text;
    };
    onStep('Lecture du nom…');
    const name = await text(region(canvas, [0.02, 0.02, 0.78, 0.13], false), '11');
    onStep('Lecture du numéro…');
    // Le numéro est en bas à gauche (cartes récentes) ou à droite (anciennes).
    const zones = [[0, 0.89, 0.55, 0.11], [0.45, 0.89, 0.55, 0.11], [0, 0.82, 1, 0.18], [0, 0.76, 1, 0.24]];
    let bottom = '';
    for (const invert of [false, true]) {
      for (const z of zones) {
        bottom += '\n' + await text(region(canvas, z, invert), '11');
        if (Logic.parseNumbers(bottom).length) return { name, numbers: Logic.parseNumbers(bottom) };
      }
    }
    return { name, numbers: [] };
  }

  window.Scanner = { startCamera, stopCamera, captureSharpest, sharpness, lenses, currentLens, setZoom, refocus, fileToCanvas, read };
})();
