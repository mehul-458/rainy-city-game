// Where things stand. Both the LEVEL 0 scene and the upgraded city read this,
// so upgrades never move anything.
import { PERIOD, FACADE_X, SEED } from './config.js';
import { rng } from './rng.js';

export function makeLayout() {
  const r = rng(SEED);
  const buildings = [];
  for (const side of [-1, 1]) {
    let z = 0;
    while (z > -PERIOD + 0.01) {
      let width = r.range(11, 19);
      let gap = r() < 0.18 ? r.range(2.5, 4) : 0.25;
      if (z - width - gap < -PERIOD + 11) { width = z + PERIOD - 0.25; gap = 0.25; }
      const height = 4 + r.int(3, 10) * 3.2;
      buildings.push({
        side, z: z - width / 2, width, height,
        front: FACADE_X + (r() < 0.3 ? r.range(0.4, 1.4) : 0),
        depth: r.range(9, 14),
        style: r() < 0.55 ? 'brick' : 'concrete',
        tone: r(), seed: Math.floor(r() * 1e9),
      });
      z -= width + gap;
    }
  }
  const lamps = [];
  for (let z = -12; z > -PERIOD; z -= 24) {
    lamps.push({ x: -8.2, z, side: -1 }, { x: 8.2, z, side: 1 });
  }
  return { buildings, lamps };
}
