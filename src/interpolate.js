// The game logic ticks 60 times a second, but screens refresh at 60, 90, 120 or
// 144 Hz. Drawing a blend of the last two ticks removes the stutter.
import { PERIOD } from './config.js';

export function createInterpolator() {
  const prev = { x: 0, z: 0, time: 0, lagX: 0, lagZ: 0, vx: 0, wraps: 0, traffic: [] };
  const view = { cam: { lagX: 0, lagZ: 0 }, traffic: [] };
  const mix = (a, b, t) => a + (b - a) * t;

  return {
    remember(sim) {
      prev.x = sim.x; prev.z = sim.z; prev.vx = sim.vx; prev.time = sim.time; prev.wraps = sim.wraps;
      prev.lagX = sim.cam.lagX; prev.lagZ = sim.cam.lagZ;
      prev.gap = sim.gap; prev.policeX = sim.policeX; prev.policeBack = sim.policeBack;
      sim.traffic.forEach((c, i) => {
        const p = prev.traffic[i] || (prev.traffic[i] = {});
        p.z = c.z; p.active = c.active;
      });
    },
    blend(sim, t) {
      // after a wrap the old positions belong one period further on; after a reset, snap
      const shift = (sim.wraps - prev.wraps) * PERIOD;
      const snap = Math.abs(sim.z - (prev.z + shift)) > 5;
      const k = snap ? 1 : t;
      for (const key in sim) if (key !== 'cam' && key !== 'traffic') view[key] = sim[key];
      view.x = mix(prev.x, sim.x, k);
      view.vx = mix(prev.vx, sim.vx, k);
      view.z = mix(prev.z + shift, sim.z, k);
      view.time = mix(prev.time, sim.time, k);
      view.gap = mix(prev.gap, sim.gap, k);
      view.policeX = mix(prev.policeX, sim.policeX, k);
      view.policeBack = mix(prev.policeBack, sim.policeBack, k);
      view.cam.lagX = mix(prev.lagX, sim.cam.lagX, k);
      view.cam.lagZ = mix(prev.lagZ + shift, sim.cam.lagZ, k);
      sim.traffic.forEach((c, i) => {
        const v = view.traffic[i] || (view.traffic[i] = {});
        const p = prev.traffic[i];
        v.active = c.active; v.x = c.x; v.kind = c.kind; v.color = c.color; v.dir = c.dir; v.hl = c.hl; v.hw = c.hw;
        v.z = !snap && p?.active && c.active ? mix(p.z + shift, c.z, t) : c.z;
      });
      return view;
    },
  };
}
