// Recadrage d'une photo : on déplace et zoome l'image jusqu'à ce que la carte remplisse le cadre.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const dialog = $('#crop'), area = $('#crop-area'), frame = $('#crop-frame'), slider = $('#crop-zoom');
  const pointers = new Map();
  let image = null, done = null, s = 1, base = 1, x = 0, y = 0;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function draw() {
    // Le centre du cadre reste toujours sur la photo.
    const cx = area.clientWidth / 2, cy = area.clientHeight / 2;
    x = clamp(x, cx - image.width * s, cx);
    y = clamp(y, cy - image.height * s, cy);
    image.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
    slider.value = Math.log(s / base);
  }
  // Zoome en gardant fixe le point (px, py) de la zone.
  function zoomTo(next, px, py) {
    next = clamp(next, base * Math.exp(slider.min), base * Math.exp(slider.max));
    x = px - (px - x) * next / s; y = py - (py - y) * next / s; s = next;
    draw();
  }
  function place(canvas) {
    if (image) image.remove();
    image = canvas;
    area.prepend(image);
    base = Math.max(area.clientWidth / image.width, area.clientHeight / image.height);
    // Une image déjà découpée aux proportions d'une carte remplit directement le cadre.
    const card = Math.abs(image.width / image.height - 63 / 88) < 0.015;
    s = card ? frame.offsetHeight / image.height : base;
    x = (area.clientWidth - image.width * s) / 2;
    y = (area.clientHeight - image.height * s) / 2;
    draw();
  }

  function rotated(src) {
    const c = document.createElement('canvas');
    c.width = src.height; c.height = src.width;
    const g = c.getContext('2d');
    g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0);
    return c;
  }

  // Ce qui se trouve dans le cadre, à la résolution de la photo.
  function result() {
    const a = area.getBoundingClientRect(), f = frame.getBoundingClientRect();
    const fx = f.left - a.left, fy = f.top - a.top;
    const c = document.createElement('canvas');
    c.width = Math.round(clamp(f.width / s, 600, 2400));
    c.height = Math.round(c.width * f.height / f.width);
    const k = c.width / (f.width / s);
    c.native = Math.round(f.width / s);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.setTransform(k, 0, 0, k, -(fx - x) / s * k, -(fy - y) / s * k);
    g.drawImage(image, 0, 0);
    return c;
  }

  const local = e => { const a = area.getBoundingClientRect(); return { x: e.clientX - a.left, y: e.clientY - a.top }; };
  area.addEventListener('pointerdown', e => { try { area.setPointerCapture(e.pointerId); } catch {} pointers.set(e.pointerId, local(e)); });
  area.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const before = [...pointers.values()];
    const old = pointers.get(e.pointerId), now = local(e);
    pointers.set(e.pointerId, now);
    if (pointers.size === 1) { x += now.x - old.x; y += now.y - old.y; return draw(); }
    const after = [...pointers.values()];
    const mid = p => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 });
    const gap = p => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1;
    const m0 = mid(before), m1 = mid(after);
    x += m1.x - m0.x; y += m1.y - m0.y;
    zoomTo(s * gap(after) / gap(before), m1.x, m1.y);
  });
  const lift = e => pointers.delete(e.pointerId);
  area.addEventListener('pointerup', lift);
  area.addEventListener('pointercancel', lift);
  area.addEventListener('wheel', e => { e.preventDefault(); const p = local(e); zoomTo(s * Math.exp(-e.deltaY / 500), p.x, p.y); }, { passive: false });
  slider.oninput = () => zoomTo(base * Math.exp(Number(slider.value)), area.clientWidth / 2, area.clientHeight / 2);

  $('#crop-rotate').onclick = () => place(rotated(image));
  $('#crop-cancel').onclick = () => dialog.close();
  $('#crop-ok').onclick = () => { const c = result(), next = done; dialog.close(); if (next) next(c); };
  dialog.addEventListener('close', () => { pointers.clear(); done = null; if (image) { image.remove(); image = null; } });

  window.Crop = {
    open(canvas, onDone) {
      done = onDone;
      if (!dialog.open) dialog.showModal();
      place(canvas);
    }
  };
})();
