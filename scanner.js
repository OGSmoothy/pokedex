// Caméra et lecture du texte (OCR exécuté sur le téléphone, la photo n'est pas envoyée).
(function () {
  'use strict';
  const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
  let workerPromise = null, stream = null;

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

  async function startCamera(video) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Caméra indisponible ici.');
    stopCamera();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    });
    video.srcObject = stream;
    await video.play();
  }

  function stopCamera() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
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
      const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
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
    const zones = [[0, 0.89, 0.55, 0.11], [0.45, 0.89, 0.55, 0.11], [0, 0.82, 1, 0.18]];
    let bottom = '';
    for (const invert of [false, true]) {
      for (const z of zones) {
        bottom += '\n' + await text(region(canvas, z, invert), '11');
        if (Logic.parseNumbers(bottom).length) return { name, numbers: Logic.parseNumbers(bottom) };
      }
    }
    return { name, numbers: [] };
  }

  window.Scanner = { startCamera, stopCamera, captureFrame, fileToCanvas, read };
})();
