// Keyboard and touch input.
export function createInput({ onAny, onPause, onKey }) {
  const down = new Set();
  const touch = { left: false, right: false, boost: false, brake: false };
  const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'boost', KeyW: 'boost', ShiftLeft: 'boost', ShiftRight: 'boost', ArrowDown: 'brake', KeyS: 'brake' };

  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'KeyP') { onPause(); return; }
    if (MAP[e.code]) { down.add(e.code); onAny(); }
    onKey(e.code);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());
  addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
  addEventListener('contextmenu', (e) => e.preventDefault());

  for (const el of document.querySelectorAll('[data-touch]')) {
    const k = el.dataset.touch;
    const set = (v) => (e) => { e.preventDefault(); touch[k] = v; if (v) { el.setPointerCapture?.(e.pointerId); onAny(); } };
    el.addEventListener('pointerdown', set(true));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, set(false));
  }

  const held = (k) => touch[k] || [...down].some((c) => MAP[c] === k);
  return {
    read: () => ({ steer: (held('right') ? 1 : 0) - (held('left') ? 1 : 0), boost: held('boost'), brake: held('brake') }),
    clear() { down.clear(); Object.keys(touch).forEach((k) => { touch[k] = false; }); },
  };
}
