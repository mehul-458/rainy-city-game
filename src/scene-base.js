// LEVEL 0: the original flat-colour game (the "Classic" graphics setting).
import * as THREE from 'three';
import { PERIOD, COPIES, ROAD_HALF, SEED } from './config.js';
import { rng } from './rng.js';
import { CARS } from './catalog.js';
import { PLACE_LOOK } from './gfx/places.js';
import { createCockpit, createFlames } from './rig.js';

const box = (w, h, d, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};

// plain boxes, sized like the detailed vehicles
export function baseCar(color, kind, hl, hw) {
  const g = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
  const tall = { bus: 2.5, truck: 2.4, van: 1.8, auto: 1.4 }[kind];
  if (tall) g.add(box(hw * 2, tall, hl * 2, paint, 0, tall / 2 + 0.4, 0));
  else g.add(box(hw * 2, 0.7, hl * 2 - 0.2, paint, 0, 0.7, 0), box(hw * 1.75, 0.6, hl, dark, 0, 1.35, 0.3));
  for (const x of [-hw, hw]) for (const z of [-hl + 0.8, hl - 0.8]) g.add(box(0.3, 0.7, 0.7, dark, x, 0.35, z));
  const red = new THREE.MeshBasicMaterial({ color: 0xaa2222 });
  for (const x of [-hw * 0.65, hw * 0.65]) g.add(box(0.35, 0.15, 0.05, red, x, 0.8, hl + 0.02));
  return g;
}

// flat shapes beside the road for the places outside the city
function natureBlock(kind) {
  const r = rng(SEED + kind.length);
  const block = new THREE.Group();
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
  const dummy = new THREE.Object3D();
  const many = (geometry, color, list) => {
    const m = new THREE.InstancedMesh(geometry, mat(color), list.length);
    list.forEach(([x, y, z, sx, sy, sz], i) => {
      dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    block.add(m);
  };
  const spots = [];
  for (const side of [-1, 1]) {
    for (let z = -2; z > -PERIOD; z -= r.range(1.5, 4.5)) spots.push([side * r.range(9.5, 40), z, r.range(0.8, 1.8)]);
  }
  const ground = { desert: 0xd2a866, forest: 0x4a6638, snow: 0xe6eaf0 }[kind];
  many(new THREE.BoxGeometry(1, 1, 1), ground, [-1, 1].map((s) => [s * (ROAD_HALF + 95), -0.05, -PERIOD / 2, 190, 0.08, PERIOD]));
  if (kind === 'desert') {
    many(new THREE.BoxGeometry(1, 1, 1), 0x3f6b36, spots.filter((_, i) => i % 2).map(([x, z, s]) => [x, 1.4 * s, z, 0.5, 2.8 * s, 0.5]));
    many(new THREE.BoxGeometry(1, 1, 1), 0x9a5b3a, spots.filter((_, i) => i % 3 === 0).map(([x, z, s]) => [x, 0.3 * s, z + 1, s, 0.7 * s, s]));
  } else {
    const snow = kind === 'snow';
    many(new THREE.ConeGeometry(1, 3, 6), snow ? 0x3b5a54 : 0x2a5a30, spots.map(([x, z, s]) => [x, 1.8 * s, z, s, s, s]));
    if (snow) many(new THREE.ConeGeometry(0.5, 1.1, 6), 0xf2f6fc, spots.map(([x, z, s]) => [x, 2.9 * s, z, s * 1.05, s * 1.05, s * 1.05]));
  }
  return block;
}

export function buildBaseScene(layout) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fb6c8);
  scene.fog = new THREE.Fog(0x9fb6c8, 120, 380);
  scene.add(new THREE.HemisphereLight(0xdde8ff, 0x55504a, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-4, 10, 6);
  scene.add(sun);
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c });

  // the road itself is the same everywhere
  const road = new THREE.Group();
  road.add(box(ROAD_HALF * 2, 0.1, PERIOD, mat(0x4a4d52), 0, -0.05, -PERIOD / 2));
  const white = mat(0xe8e8e0), yellow = mat(0xd9a010);
  const middle = new THREE.Group(), double = new THREE.Group();
  for (let z = -4; z > -PERIOD; z -= 8) {
    for (const x of [-3.5, 3.5]) road.add(box(0.15, 0.02, 3, white, x, 0.01, z));
    middle.add(box(0.15, 0.02, 3, white, 0, 0.01, z));
  }
  for (const x of [-0.17, 0.17]) double.add(box(0.13, 0.02, PERIOD, yellow, x, 0.01, -PERIOD / 2));

  const city = new THREE.Group();
  for (const s of [-1, 1]) city.add(box(13, 0.15, PERIOD, mat(0x8b8a86), s * (ROAD_HALF + 6.5), 0.075, -PERIOD / 2));
  const wall = { brick: [0x9c5b47, 0xa8694f, 0x8a5448], concrete: [0x9a968c, 0x86888c, 0xaaa296] };
  for (const b of layout.buildings) {
    city.add(box(b.depth, b.height, b.width, mat(wall[b.style][Math.floor(b.tone * 3)]), b.side * (b.front + b.depth / 2), b.height / 2, b.z));
  }
  for (const l of layout.lamps) {
    city.add(box(0.18, 6, 0.18, mat(0x33363a), l.x, 3, l.z), box(0.7, 0.2, 0.35, mat(0xf3e2a8), l.x - l.side * 0.5, 6, l.z));
  }

  const copies = (block) => {
    const all = new THREE.Group();
    for (const k of COPIES) {
      const c = block.clone();
      c.position.z = k * PERIOD;
      all.add(c);
    }
    scene.add(all);
    return all;
  };
  copies(road);
  const centre = copies(middle), oncoming = copies(double);
  const lands = new Map([['city', copies(city)]]);
  function setPlace(place) {
    const look = PLACE_LOOK[place];
    if (!lands.has(look.scenery)) lands.set(look.scenery, copies(natureBlock(look.scenery)));
    for (const [name, g] of lands) g.visible = name === look.scenery;
    scene.background.set(look.flatSky);
    scene.fog.color.set(look.flatSky);
  }

  // vehicles are cached per traffic slot and look, so nothing is rebuilt twice
  const cache = new Map();
  const get = (key, make) => {
    if (!cache.has(key)) { const g = make(); scene.add(g); cache.set(key, g); }
    return cache.get(key);
  };
  const cockpit = createCockpit(), flames = createFlames();
  scene.add(cockpit.group, flames.group);
  setPlace('rain');

  return {
    scene,
    setPlace,
    sync(sim, info = {}) {
      centre.visible = sim.mode !== 'twoway';
      oncoming.visible = sim.mode === 'twoway';
      for (const g of cache.values()) g.visible = false;
      const player = get(`p-${sim.car}`, () => baseCar(CARS[sim.car].color, sim.car, sim.hl, sim.hw));
      player.visible = info.view !== 'cockpit';
      player.position.set(sim.x, 0, sim.z);
      player.rotation.y = -sim.vx * 0.018;
      cockpit.group.visible = info.view === 'cockpit';
      cockpit.update(sim);
      flames.update(sim, info.rush || 0);
      sim.traffic.forEach((c, i) => {
        if (!c.active) return;
        const g = get(`${i}-${c.kind}-${c.color}`, () => baseCar(c.color, c.kind, c.hl, c.hw));
        g.visible = true;
        g.position.set(c.x, 0, c.z);
        g.rotation.y = c.dir < 0 ? Math.PI : 0;
      });
      if (sim.mode === 'police') {
        const p = get('police', () => baseCar(0x1b2a55, 'police', 2.25, 0.96));
        p.visible = true;
        p.position.set(sim.policeX, 0, sim.z + sim.policeBack);
      }
    },
  };
}
