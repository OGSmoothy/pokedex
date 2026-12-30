// Caméra et lecture du texte (OCR exécuté sur le téléphone, la photo n'est pas envoyée).
(function () {
  'use strict';
  const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
  let workerPromise = null, stream = null, session = 0, zoomed = 1, stillFailed = false;
  // Plus grand côté conservé d'une photo (limite des images sur iPhone) et largeur maximale d'une carte à lire.
  const PHOTO_SIDE = 6144, CARD_WIDTH = 2400;
  let stillMisses = 0, stillWhy = '';

  function canvasOf(width, height, options) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width)); c.height = Math.max(1, Math.round(height));
    const g = c.getContext('2d', options);
    g.imageSmoothingQuality = 'high';
    return [c, g];
  }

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
    // La meilleure définition vidéo proposée par l'appareil, jusqu'à la 4K.
    const size = { width: { ideal: 3840 }, height: { ideal: 2160 } };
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
    zoomed = 1;
    stillFailed = false; stillMisses = 0;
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
    if (!await apply({ zoom: target })) return level;
    zoomed = target / unit;
    return Math.max(1, level * unit / target);
  }

  // Lampe de l'appareil (torche), quand le capteur la propose.
  const torchSupported = () => !!capabilities().torch;
  const setTorch = async on => torchSupported() && apply({ torch: !!on });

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
  async function captureSharpest(video, frame, count = 5) {
    let best = null, score = -1;
    for (let i = 0; i < count && stream; i++) {
      const c = captureFrame(video, frame), v = sharpness(c);
      if (v > score) { best = c; score = v; }
      await new Promise(r => setTimeout(r, 130));
    }
    if (!best) return null;
    const out = straight(best.wide, best);
    out.plain = best;
    return out;
  }

  // Zone du cadre affiché à l'écran, en pixels de la vidéo (affichée en "object-fit: cover").
  function frameRect(video, frame) {
    const v = video.getBoundingClientRect(), f = frame.getBoundingClientRect();
    const scale = Math.max(v.width / video.videoWidth, v.height / video.videoHeight);
    const offX = (video.videoWidth * scale - v.width) / 2;
    const offY = (video.videoHeight * scale - v.height) / 2;
    return { x: (f.left - v.left + offX) / scale, y: (f.top - v.top + offY) / scale, width: f.width / scale, height: f.height / scale };
  }

  function cut(src, r, maxWidth) {
    const k = Math.min(1, maxWidth / r.width);
    const [c, g] = canvasOf(r.width * k, r.height * k);
    g.drawImage(src, r.x, r.y, r.width, r.height, 0, 0, c.width, c.height);
    c.native = Math.round(r.width);
    return c;
  }
  // Zone agrandie autour du cadre (la carte peut en déborder un peu), découpée dans src. Renvoie aussi où se trouve le cadre dedans.
  function widen(src, r, maxWidth) {
    const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, m = 0.12;
    const x0 = Math.max(0, r.x - r.width * m), y0 = Math.max(0, r.y - r.height * m);
    const x1 = Math.min(sw, r.x + r.width * (1 + m)), y1 = Math.min(sh, r.y + r.height * (1 + m));
    const E = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    const wide = cut(src, E, maxWidth * (E.width / r.width));
    const k = wide.width / E.width;
    wide.guess = { x: (r.x - E.x) * k, y: (r.y - E.y) * k, width: r.width * k, height: r.height * k };
    return wide;
  }
  // La carte détectée et redressée dans cette zone, sinon le simple cadre.
  function straight(wide, fallback) {
    try {
      if (window.Rectify) { const c = Rectify.straighten(wide, wide.guess, CARD_WIDTH); if (c) return c; }
    } catch (e) { console.warn(e); }
    return fallback;
  }
  function captureFrame(video, frame) {
    const r = frameRect(video, frame), wide = widen(video, r, CARD_WIDTH), plain = cut(video, r, CARD_WIDTH);
    plain.wide = wide;
    return plain;
  }

  const within = (promise, ms) => Promise.race([promise, new Promise((_, ko) => setTimeout(() => ko(new Error('délai')), ms))]);

  // Vraie photo à la définition du capteur, quand le navigateur le permet. Sinon null.
  async function takeStill() {
    const t = track();
    if (!t) { stillWhy = 'pas de caméra'; return null; }
    if (!window.ImageCapture) { stillWhy = 'prise de photo non prise en charge par ce navigateur'; return null; }
    if (stillFailed) { stillWhy = 'prise de photo en échec, voir « Prendre une photo »'; return null; }
    try {
      const shooter = new ImageCapture(t);
      const options = {};
      const caps = shooter.getPhotoCapabilities ? await within(shooter.getPhotoCapabilities(), 1500).catch(() => null) : null;
      if (caps && caps.imageWidth && caps.imageHeight && caps.imageWidth.max && caps.imageHeight.max) {
        const k = Math.min(1, PHOTO_SIDE / Math.max(caps.imageWidth.max, caps.imageHeight.max));
        options.imageWidth = Math.round(caps.imageWidth.max * k);
        options.imageHeight = Math.round(caps.imageHeight.max * k);
      }
      // Le flash ferait des reflets sur les cartes brillantes.
      if (caps && caps.fillLightMode && caps.fillLightMode.includes('off')) options.fillLightMode = 'off';
      // Une photo de 50 Mpx peut mettre plusieurs secondes à sortir.
      const blob = await within(shooter.takePhoto(options), 15000)
        .catch(e => (e.message === 'délai' ? Promise.reject(e) : within(shooter.takePhoto(), 15000)));
      const still = await fileToSource(blob);
      stillMisses = 0;
      return still;
    } catch (e) {
      stillWhy = 'prise de photo refusée (' + ((e && e.message) || 'erreur') + ')';
      // Deux échecs de suite : inutile de faire attendre à chaque carte, la vidéo suffira jusqu'à la prochaine ouverture.
      if (++stillMisses >= 2) stillFailed = true;
      return null;
    }
  }

  function thumbnail(src) {
    const [c, g] = canvasOf(48, 67, { willReadFrequently: true });
    g.drawImage(src, 0, 0, c.width, c.height);
    const p = g.getImageData(0, 0, c.width, c.height).data, gray = new Float32Array(c.width * c.height);
    for (let i = 0; i < gray.length; i++) gray[i] = p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11;
    return gray;
  }

  // La carte telle que cadrée à l'écran : découpée dans la photo si elle correspond et apporte plus de détails,
  // sinon dans la meilleure image de la vidéo.
  async function capture(video, frame) {
    const mine = session;
    const rect = frameRect(video, frame);
    const size = { width: video.videoWidth, height: video.videoHeight };
    const seen = await captureSharpest(video, frame);
    if (!seen) return null;
    const photo = await takeStill();
    // Caméra fermée ou relancée pendant la prise de vue.
    if (mine !== session) { if (photo && photo.close) photo.close(); return null; }
    try {
    if (photo) {
      const reference = thumbnail(seen.plain || seen);
      let best = null, score = 0.45, top = 0;
      // Le cadrage de la photo n'est pas toujours celui de la vidéo : on cherche le meilleur recalage (échelle et décalage).
      const scales = [1, 0.92, 1.08, 0.85, 1.16];
      if (zoomed > 1.01) scales.push(zoomed);
      const shifts = [0, -0.05, 0.05];
      for (const wider of scales) for (const dx of shifts) for (const dy of shifts) {
        const r = Logic.mapToPhoto(rect, size, photo, wider);
        r.x += dx * r.width; r.y += dy * r.height;
        if (r.x < 0 || r.y < 0 || r.x + r.width > photo.width || r.y + r.height > photo.height) continue;
        const c = cut(photo, r, 600), v = Logic.correlation(reference, thumbnail(c));
        top = Math.max(top, v);
        if (v > score) { best = { r }; score = v; }
      }
      if (best) {
        const plain = cut(photo, best.r, CARD_WIDTH), c = straight(widen(photo, best.r, 3000), plain);
        if (c.native > seen.native * 1.1) { c.source = 'photo'; return c; }
        seen.why = 'photo pas plus grande (' + c.native + ' px)';
      } else seen.why = 'photo non reconnue dans le cadre (ressemblance ' + Math.round(top * 100) + ' %)';
    } else seen.why = stillWhy;
    seen.source = 'video';
    return seen;
    } finally { if (photo && photo.close) photo.close(); }
  }

  const resolution = () => { const s = track() ? track().getSettings() : {}; return s.width ? { width: s.width, height: s.height } : null; };

  // Photo à pleine définition sans passer par un énorme canvas (limité sur certains téléphones) : on découpe dedans.
  async function fileToSource(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file); } catch { /* repli ci-dessous */ }
    }
    return fileToCanvas(file);
  }

  async function fileToCanvas(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const [c, g] = canvasOf(img.naturalWidth * k, img.naturalHeight * k);
      g.drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Zone en proportions de la carte, agrandie, en gris contrasté (inversable pour texte clair).
  function region(src, [x, y, w, h], invert) {
    const sw = src.width * w, sh = src.height * h;
    const [c, g] = canvasOf(1400, 1400 * sh / sw, { willReadFrequently: true });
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

  window.Scanner = { fileToSource, torchSupported, setTorch, startCamera, stopCamera, capture, captureSharpest, resolution, sharpness, lenses, currentLens, setZoom, refocus, fileToCanvas, read };
})();
