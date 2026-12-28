// LEVEL 0: the original flat-colour game.
import * as THREE from 'three';
import { PERIOD, COPIES, ROAD_HALF } from './config.js';
import { baseCar } from './cars.js';
import { CAR_COLORS } from './sim.js';

export function buildBaseScene(layout) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fb6c8);
  scene.fog = new THREE.Fog(0x9fb6c8, 120, 380);
  scene.add(new THREE.HemisphereLight(0xdde8ff, 0x55504a, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-4, 10, 6);
  scene.add(sun);

  const block = new THREE.Group();
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
  const add = (w, h, d, m, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    block.add(mesh);
  };
  add(ROAD_HALF * 2, 0.1, PERIOD, mat(0x4a4d52), 0, -0.05, -PERIOD / 2);
  for (const s of [-1, 1]) add(13, 0.15, PERIOD, mat(0x8b8a86), s * (ROAD_HALF + 6.5), 0.075, -PERIOD / 2);
  for (let z = -4; z > -PERIOD; z -= 8) for (const x of [-3.5, 0, 3.5]) add(0.15, 0.02, 3, mat(0xe8e8e0), x, 0.01, z);
  const wall = { brick: [0x9c5b47, 0xa8694f, 0x8a5448], concrete: [0x9a968c, 0x86888c, 0xaaa296] };
  for (const b of layout.buildings) {
    add(b.depth, b.height, b.width, mat(wall[b.style][Math.floor(b.tone * 3)]), b.side * (b.front + b.depth / 2), b.height / 2, b.z);
  }
  for (const l of layout.lamps) {
    add(0.18, 6, 0.18, mat(0x33363a), l.x, 3, l.z);
    add(0.7, 0.2, 0.35, mat(0xf3e2a8), l.x - l.side * 0.5, 6, l.z);
  }
  for (const k of COPIES) {
    const c = block.clone();
    c.position.z = k * PERIOD;
    scene.add(c);
  }

  const player = baseCar(0xc8312b);
  scene.add(player);
  const traffic = [], cache = new Map();
  return {
    scene, player,
    sync(sim) {
      player.position.set(sim.x, 0, sim.z);
      player.rotation.y = -sim.vx * 0.018;
      sim.traffic.forEach((c, i) => {
        const key = `${c.truck}-${c.color}`;
        if (!traffic[i] || traffic[i].key !== key) {
          if (traffic[i]) traffic[i].mesh.visible = false;
          const cacheKey = `${i}-${key}`;
          if (!cache.has(cacheKey)) { const mesh = baseCar(c.color, c.truck); scene.add(mesh); cache.set(cacheKey, mesh); }
          traffic[i] = { key, mesh: cache.get(cacheKey) };
        }
        traffic[i].mesh.visible = c.active;
        traffic[i].mesh.position.set(c.x, 0, c.z);
      });
    },
  };
}
export { CAR_COLORS };
