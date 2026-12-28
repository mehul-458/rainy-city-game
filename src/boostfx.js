// Speed streaks that rush past the edges of the screen while boosting.
export function createStreaks(canvas) {
  const x = canvas.getContext('2d');
  let drawn = false, w = 0, h = 0;
  const lines = Array.from({ length: 56 }, (_, i) => ({ angle: (i / 56) * Math.PI * 2 + Math.random() * 0.1, at: Math.random(), speed: 1.4 + Math.random() * 1.8 }));
  const resize = () => { w = canvas.width = Math.ceil(innerWidth / 2); h = canvas.height = Math.ceil(innerHeight / 2); };
  addEventListener('resize', resize);
  resize();

  return function draw(rush, elapsed) {
    if (rush <= 0.02) {
      if (drawn) { x.clearRect(0, 0, w, h); drawn = false; }
      return;
    }
    drawn = true;
    x.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h * 0.45, reach = Math.hypot(w, h) / 2;
    x.lineCap = 'round';
    for (const l of lines) {
      l.at += l.speed * elapsed;
      if (l.at > 1) { l.at -= 1; l.angle += 0.4; }
      const from = reach * (0.42 + l.at * 0.6), to = from + reach * (0.06 + l.at * 0.16);
      const cos = Math.cos(l.angle), sin = Math.sin(l.angle);
      x.strokeStyle = `rgba(215, 232, 255, ${(rush * 0.55 * Math.min(1, l.at * 2)).toFixed(3)})`;
      x.lineWidth = 0.6 + l.at * 2;
      x.beginPath();
      x.moveTo(cx + cos * from, cy + sin * from);
      x.lineTo(cx + cos * to, cy + sin * to);
      x.stroke();
    }
  };
}
