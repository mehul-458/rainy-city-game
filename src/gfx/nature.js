// Scenery for the desert, forest and snow roads. The same road, the same
// endless block, different things beside it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PERIOD, ROAD_HALF, SEED } from '../config.js';
import { rng } from '../rng.js';
import { createKit } from './kit.js';
import { patch } from './materials.js';
import { PLACE_LOOK } from './places.js';

const at = (g, x, y, z) => { g.translate(x, y, z); return g; };
const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
const cyl = (r, h, s = 8) => new THREE.CylinderGeometry(r, r, h, s);
const cone = (r, h, s = 8) => new THREE.ConeGeometry(r, h, s);

// every shape stands on y = 0 so that scaling keeps it on the ground
function geometries() {
  const tiers = [[1.0, 0.95], [0.78, 1.6], [0.54, 2.2]];
  return {
    cube: at(new THREE.BoxGeometry(1, 1, 1), 0, 0.5, 0),
    trunk: at(cyl(0.16, 1, 6), 0, 0.5, 0),
    pine: merge(tiers.map(([r, y]) => at(cone(r, 1.2), 0, y, 0))),
    cap: merge(tiers.map(([r, y]) => at(cone(r * 0.6, 0.72), 0, y + 0.26, 0))),
    rock: at(new THREE.DodecahedronGeometry(1, 0), 0, 0.45, 0),
    bush: at(new THREE.IcosahedronGeometry(0.7, 0), 0, 0.42, 0),
    cactus: merge([
      at(cyl(0.26, 3), 0, 1.5, 0), at(new THREE.SphereGeometry(0.26, 8, 5), 0, 3, 0),
      at(cyl(0.15, 0.7).rotateZ(Math.PI / 2), 0.5, 1.45, 0), at(cyl(0.15, 1.1), 0.82, 1.9, 0), at(new THREE.SphereGeometry(0.15, 8, 5), 0.82, 2.45, 0),
      at(cyl(0.14, 0.6).rotateZ(Math.PI / 2), -0.45, 1.05, 0), at(cyl(0.14, 0.8), -0.72, 1.4, 0), at(new THREE.SphereGeometry(0.14, 8, 5), -0.72, 1.8, 0),
    ]),
    mesa: at(new THREE.CylinderGeometry(0.34, 0.55, 1, 9), 0, 0.5, 0),
    hill: at(cone(0.6, 1, 7), 0, 0.5, 0),
    peak: at(cone(0.2, 0.34, 7), 0, 0.84, 0),
    roof: at(cone(0.78, 1, 4).rotateY(Math.PI / 4), 0, 0.5, 0),
    pole: merge([at(cyl(0.11, 6.4, 6), 0, 3.2, 0), at(new THREE.BoxGeometry(1.7, 0.1, 0.1), 0, 6.1, 0)]),
    wire: cyl(0.02, 1, 4),
    pane: new THREE.PlaneGeometry(1, 1),
  };
}

export function buildNature(kind, atlas, noShadow) {
  const geo = geometries();
  const look = PLACE_LOOK[kind];
  const lambert = (opts = {}, extra = {}) => patch(new THREE.MeshLambertMaterial({ color: 0xffffff, ...extra }), opts);
  const std = (opts = {}, extra = {}) => patch(new THREE.MeshStandardMaterial({ roughness: 0.95, ...extra }), opts);
  const flat = lambert(), full = std();
  const solid = (g, cast = true) => [g, flat, full, cast];
  const parts = {
    trunk: solid(geo.trunk), pine: solid(geo.pine), cap: solid(geo.cap, false), rock: solid(geo.rock), bush: solid(geo.bush),
    cactus: solid(geo.cactus), cube: solid(geo.cube), roof: solid(geo.roof), pole: solid(geo.pole), wire: solid(geo.wire, false),
    glow: [geo.pane, lambert({ emit: true }), std({ emit: true }), false],
    sign: [geo.pane, lambert({ emit: true, atlas: true }, { map: atlas }), std({ emit: true, atlas: true }, { map: atlas }), false],
  };

  const kit = createKit();
  const { put } = kit;
  const r = rng(SEED + 7 + kind.length);
  const col = (hex, k = 0.2) => new THREE.Color(hex).multiplyScalar(1 + (r() - 0.5) * k);
  const sides = [-1, 1];
  // scatter along one side: every "step" metres, between x0 and x1 metres from the middle
  const scatter = (side, step, x0, x1, fn) => {
    for (let z = -r() * step; z > -PERIOD; z -= step * (0.6 + r() * 0.8)) fn(side * r.range(x0, x1), z);
  };
  const rock = (x, z, s, hex) => put('rock', [x, -s * 0.15, z], [s * r.range(0.8, 1.5), s * r.range(0.5, 1), s * r.range(0.8, 1.4)], r() * 6, col(hex, 0.3));
  const tree = (x, z, s, leaf, snow) => {
    put('trunk', [x, 0, z], [s, s * 0.9, s], 0, col(0x4a3526, 0.3));
    put('pine', [x, s * 0.45, z], [s, s * r.range(0.9, 1.25), s], r() * 6, col(leaf, 0.35));
    if (snow) put('cap', [x, s * 0.45, z], [s * 1.04, s * 1.03, s * 1.04], r() * 6, col(0xf0f4fa, 0.06));
  };
  const billboard = (side, z) => {
    const x = side * r.range(10.5, 13), yaw = -side * 0.45;
    for (const dx of [-1.6, 1.6]) put('cube', [x + dx * Math.cos(yaw), 0, z - dx * Math.sin(yaw)], [0.16, 2.6, 0.16], yaw, col(0x4a4a4e));
    put('cube', [x, 2.4, z - 0.06], [4.6, 1.5, 0.1], yaw, col(0x26282e));
    const i = r.int(0, 7);
    put('sign', [x, 3.15, z + 0.02], [4.3, 1.25, 1], yaw, new THREE.Color(0xffffff), undefined, [1, 0.62, 0.25], [(i % 2) * 0.5, 0.75 - Math.floor(i / 2) * 0.25]);
  };
  const poles = (side, x) => {
    for (let z = -10; z > -PERIOD; z -= 30) {
      put('pole', [side * x, 0, z], null, 0, col(0x5a4632, 0.2));
      for (const dx of [-0.7, 0.7]) put('wire', [side * x + dx, 6.05, z - 15], [1, 30, 1], [Math.PI / 2, 0, 0], new THREE.Color(0x151515));
    }
  };

  if (kind === 'desert') {
    for (const side of sides) {
      scatter(side, 11, 9.5, 30, (x, z) => put('cactus', [x, 0, z], [1, r.range(0.7, 1.35), 1], r() * 6, col(0x3f6b36, 0.3)));
      scatter(side, 26, 34, 70, (x, z) => put('cactus', [x, 0, z], [1.3, r.range(1, 1.6), 1.3], r() * 6, col(0x3f6b36, 0.3)));
      scatter(side, 3.5, 8.2, 26, (x, z) => rock(x, z, r.range(0.12, 0.45), 0x9c6a44));
      scatter(side, 17, 14, 48, (x, z) => rock(x, z, r.range(0.9, 2.6), 0x9a5b3a));
      scatter(side, 4, 8.4, 34, (x, z) => put('bush', [x, -0.1, z], [r.range(0.4, 0.8), r.range(0.3, 0.6), r.range(0.4, 0.8)], r() * 6, col(0x8a7a3c, 0.4)));
    }
    for (let z = -40; z > -PERIOD; z -= 80) billboard(r() < 0.5 ? -1 : 1, z);
    poles(1, 9.4);
  } else {
    const snow = kind === 'snow';
    const leaf = snow ? 0x2f4a44 : 0x1f4a26;
    for (const side of sides) {
      scatter(side, 4.2, 9.6, 16, (x, z) => tree(x, z, r.range(1.1, 2.2), leaf, snow));
      scatter(side, 2.8, 16, 34, (x, z) => tree(x, z, r.range(1.8, 3.2), leaf, snow));
      scatter(side, 3.2, 34, 58, (x, z) => tree(x, z, r.range(2.4, 4), leaf, snow));
      scatter(side, 3, 8.2, 20, (x, z) => put('bush', [x, -0.1, z], [r.range(0.35, 0.9), r.range(0.3, 0.8), r.range(0.35, 0.9)], r() * 6, col(snow ? 0xdfe6ee : 0x2f5a24, snow ? 0.08 : 0.5)));
      scatter(side, 13, 8.4, 24, (x, z) => rock(x, z, r.range(0.3, 1.1), snow ? 0xa9b2bf : 0x6d6a62));
      // marker posts along the road edge
      for (let z = -4; z > -PERIOD; z -= 8) {
        put('cube', [side * 7.75, 0, z], [0.09, snow ? 1.3 : 0.8, 0.09], 0, col(snow ? 0x262a30 : 0xd8d6cc, 0.1));
        put('cube', [side * 7.75, snow ? 1.3 : 0.8, z], [0.11, 0.14, 0.11], 0, col(0xc8321e, 0.1));
      }
    }
    // a few cabins with warm windows
    for (let z = -30; z > -PERIOD; z -= 60) {
      const side = r() < 0.5 ? -1 : 1, x = side * r.range(17, 22);
      const wall = col(r.pick([0x6b4329, 0x7a3b2a, 0x59452f]), 0.15);
      put('cube', [x, 0, z], [5, 3, 6], 0, wall);
      put('roof', [x, 3, z], [5.6, 2.2, 6.6], 0, col(snow ? 0xe9eef5 : 0x35292a, 0.08));
      for (const dz of [-1.6, 1.6]) put('glow', [x - side * 2.53, 1.5, z + dz], [1.1, 1.0, 1], -side * Math.PI / 2, new THREE.Color(0x3a2a14), undefined, [1.0, 0.58, 0.2]);
      put('glow', [x, 1.5, z + 3.02], [1.1, 1.0, 1], 0, new THREE.Color(0x3a2a14), undefined, [1.0, 0.58, 0.2]);
    }
    if (snow) poles(1, 9);
    else for (let z = -100; z > -PERIOD; z -= 120) billboard(-1, z);
  }
  kit.finish(parts, noShadow);

  // far skyline
  const far = rng(SEED + 9);
  const shapes = [];
  for (const side of sides) {
    for (let z = -20; z > -PERIOD; z -= far.range(34, 60)) {
      if (kind === 'desert') shapes.push({ x: side * far.range(75, 130), y: 0, z, h: far.range(14, 34), d: far.range(30, 60), w: far.range(24, 55), ry: far() * 3 });
      else shapes.push({ x: side * far.range(95, 150), y: 0, z, h: far.range(kind === 'snow' ? 40 : 20, kind === 'snow' ? 75 : 38), d: far.range(60, 100), w: far.range(60, 100), ry: far() * 3 });
    }
  }
  const farFlat = lambert(), farFull = std();
  if (kind === 'desert') kit.layer(geo.mesa, shapes, 0xa85d3a, 0x6e3218, farFlat, farFull);
  else {
    kit.layer(geo.hill, shapes, kind === 'snow' ? 0x7d8899 : 0x33503a, kind === 'snow' ? 0x39435a : 0x13261c, farFlat, farFull);
    if (kind === 'snow') kit.layer(geo.peak, shapes, 0xf2f6fc, 0xc9d3e2, farFlat, farFull);
  }

  // ground: road, then open land on both sides
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, PERIOD * 4).rotateX(-Math.PI / 2));
  road.position.z = -PERIOD;
  const asphalt = atlas.userData.asphalt;
  kit.addGround(road, lambert({ ground: 'road' }, { color: 0x4a4d52 }),
    patch(new THREE.MeshStandardMaterial({ map: asphalt.map, normalMap: asphalt.normalMap, roughnessMap: asphalt.orm, aoMap: asphalt.orm, roughness: 1, color: kind === 'snow' ? 0xcfd4da : 0xffffff }), { uv: asphalt.tile, ground: 'road' }));
  const landFlat = lambert({ soil: true }, { color: look.flatGround });
  const landFull = std({ soil: true }, { color: look.ground });
  for (const s of sides) {
    const land = new THREE.Mesh(new THREE.PlaneGeometry(190, PERIOD * 4).rotateX(-Math.PI / 2));
    land.position.set(s * (ROAD_HALF + 95), -0.005, -PERIOD);
    kit.addGround(land, landFlat, landFull);
  }

  kit.small = ['bush', 'cube', 'glow', 'wire'];
  kit.lights = [];
  return kit;
}
