// Carte en 3D : suit la souris, le doigt ou l'inclinaison du téléphone.
(function () {
  'use strict';
  const MAX = 18; // degrés
  const clamp = v => Math.max(-1, Math.min(1, v));
  let gyroWanted = false;

  // x et y entre -1 et 1, depuis le centre de la carte.
  function apply(node, x, y) {
    node.style.setProperty('--rx', (-y * MAX).toFixed(2) + 'deg');
    node.style.setProperty('--ry', (x * MAX).toFixed(2) + 'deg');
    node.style.setProperty('--px', ((x + 1) * 50).toFixed(1) + '%');
    node.style.setProperty('--py', ((y + 1) * 50).toFixed(1) + '%');
    node.style.setProperty('--power', Math.min(1, Math.hypot(x, y)).toFixed(3));
  }
  function fromPointer(node, e) {
    const r = node.getBoundingClientRect();
    apply(node, clamp((e.clientX - r.left) / r.width * 2 - 1), clamp((e.clientY - r.top) / r.height * 2 - 1));
    node.classList.add('live');
  }
  function rest(node) { node.classList.remove('live'); apply(node, 0, 0); }

  // Grande carte de la fiche. "stage" reste immobile et reçoit les gestes ; la carte à l'intérieur hérite des variables et tourne.
  function attach(stage) {
    let pressed = false, base = null, listening = false, received = false, destroyed = false, timer;
    const down = e => { pressed = true; try { stage.setPointerCapture(e.pointerId); } catch {} fromPointer(stage, e); };
    const move = e => { if (e.pointerType === 'mouse' || pressed) { fromPointer(stage, e); } };
    const up = e => { pressed = false; base = null; if (e.pointerType !== 'mouse') release(); };
    const leave = () => { if (!pressed) release(); };
    const release = () => rest(stage);
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('pointerleave', leave);

    const orient = e => {
      if (e.beta === null || e.gamma === null) return;
      received = true;
      if (pressed) return;
      // La position de départ du téléphone devient la position "à plat".
      if (!base) base = { beta: e.beta, gamma: e.gamma };
      apply(stage, clamp((e.gamma - base.gamma) / 22), clamp((e.beta - base.beta) / 22));
      stage.classList.add('live');
    };
    function stopGyro() {
      if (!listening) return;
      removeEventListener('deviceorientation', orient);
      listening = false; base = null; clearTimeout(timer); release();
    }
    // À appeler depuis un toucher : iOS exige une autorisation explicite.
    async function startGyro(onMissing) {
      const D = window.DeviceOrientationEvent;
      if (!D) throw new Error('Gyroscope indisponible sur cet appareil.');
      if (typeof D.requestPermission === 'function') {
        const answer = await D.requestPermission().catch(() => 'denied');
        if (answer !== 'granted') throw new Error('Accès au gyroscope refusé.');
      }
      if (destroyed) return;
      received = false; base = null; listening = true; gyroWanted = true;
      addEventListener('deviceorientation', orient);
      timer = setTimeout(() => { if (!received) { stopGyro(); gyroWanted = false; onMissing(); } }, 1500);
    }
    release();
    return {
      startGyro,
      stopGyro() { gyroWanted = false; stopGyro(); },
      destroy() { destroyed = true; stopGyro(); },
      get wanted() { return gyroWanted; }
    };
  }

  // Léger relief au survol des cartes d'une galerie (souris uniquement).
  function hover(container, selector) {
    container.addEventListener('pointermove', e => {
      const cell = e.pointerType === 'mouse' && e.target.closest(selector);
      if (cell) fromPointer(cell, e);
    });
    container.addEventListener('pointerout', e => {
      const cell = e.target.closest(selector);
      if (cell && !cell.contains(e.relatedTarget)) rest(cell);
    });
  }

  window.Tilt = { attach, hover };
})();
