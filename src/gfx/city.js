// LEVEL 1: the avenue built from small instanced parts (three layers of depth).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PERIOD, CHUNK, COPIES, ROAD_HALF, FACADE_X, SEED } from '../config.js';
import { rng } from '../rng.js';
import { patch } from './materials.js';

export const LIGHT_COLORS = { amber: [1.0, 0.56, 0.2], red: [1.0, 0.1, 0.06], cyan: [0.25, 0.8, 1.0] };

const rbox = (w, h, d, r = 0.03, seg = 1) => new RoundedBoxGeometry(w, h, d, seg, r);
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };
const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));

function geometries() {
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const bar = (w, h, x, y) => at(box(w, h, 0.14), x, y, 0.02);
  const rail = [at(box(2.1, 0.14, 0.9), 0, 0, 0.45), at(box(2.1, 0.05, 0.05), 0, 1.0, 0.88)];
  for (let i = 0; i <= 8; i++) rail.push(at(new THREE.BoxGeometry(0.035, 0.96, 0.035), -1.02 + i * 0.255, 0.52, 0.88));
  const cyl = (r, h, s = 10) => new THREE.CylinderGeometry(r, r, h, s);
  const post = [at(cyl(0.09, 6.1, 8), 0, 3.05, 0), at(cyl(0.2, 0.5, 10), 0, 0.25, 0), at(rbox(1.2, 0.09, 0.09), 0.55, 6.05, 0), at(rbox(0.75, 0.16, 0.4, 0.07, 2), 1.0, 6.05, 0)];
  return {
    cube: new THREE.BoxGeometry(1, 1, 1),
    frame: merge([bar(1.44, 0.11, 0, 0.93), bar(1.44, 0.11, 0, -0.93), bar(0.11, 1.8, -0.66, 0), bar(0.11, 1.8, 0.66, 0), bar(0.05, 1.8, 0, 0)]),
    pane: new THREE.PlaneGeometry(1, 1),
    ledge: box(1, 1, 1),
    door: rbox(1, 1, 1, 0.06),
    balcony: merge(rail),
    pipe: cyl(0.08, 1, 8),
    ac: merge([rbox(0.75, 0.48, 0.34, 0.05, 2), at(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 14).rotateX(Math.PI / 2), -0.12, 0, 0.175)]),
    awning: merge([at(rbox(1, 0.07, 1.1).rotateX(0.32), 0, 0, 0.5), at(rbox(1, 0.22, 0.05, 0.02), 0, -0.24, 1.02)]),
    signBody: rbox(1, 1, 0.16, 0.05, 2),
    post: merge(post),
    lampGlass: at(rbox(0.6, 0.07, 0.3, 0.03), 1.0, 5.94, 0),
    tank: merge([at(cyl(1.1, 1.8, 14), 0, 1.4, 0), at(new THREE.ConeGeometry(1.2, 0.6, 14), 0, 2.6, 0), at(cyl(0.08, 1, 6), -0.7, 0.4, 0.5), at(cyl(0.08, 1, 6), 0.7, 0.4, -0.5)]),
    bollard: merge([at(cyl(0.09, 0.8, 10), 0, 0.4, 0), at(new THREE.SphereGeometry(0.11, 10, 6), 0, 0.82, 0)]),
    hydrant: merge([at(cyl(0.17, 0.6, 12), 0, 0.3, 0), at(new THREE.SphereGeometry(0.18, 12, 8), 0, 0.62, 0), at(cyl(0.08, 0.48, 8).rotateZ(Math.PI / 2), 0, 0.42, 0)]),
    bin: merge([at(cyl(0.3, 0.95, 12), 0, 0.48, 0), at(cyl(0.34, 0.08, 12), 0, 0.98, 0)]),
  };
}

export function buildCity(layout, tex, atlas, noShadow) {
  const geo = geometries();
  const lambert = (opts, extra = {}) => patch(new THREE.MeshLambertMaterial({ color: 0xffffff, ...extra }), opts);
  const pbr = (set, opts = {}, extra = {}) => patch(new THREE.MeshStandardMaterial({
    map: set.map, normalMap: set.normalMap, roughnessMap: set.orm, metalnessMap: set.orm, aoMap: set.orm,
    roughness: 1, metalness: 1, ...extra,
  }), { uv: set.tile, ...opts });

  // name: [geometry, flat material, pbr material, casts a shadow]
  const parts = {
    brick: [geo.cube, lambert({}), pbr(tex.brick, { wear: true }), true],
    concrete: [geo.cube, lambert({}), pbr(tex.concrete, { wear: true }), true],
    frame: [geo.frame, lambert({}), pbr(tex.metal, { wear: true }), false],
    glass: [geo.pane, lambert({ emit: true, window: true }), pbr(tex.glass, { emit: true, window: true }), false],
    shop: [geo.pane, lambert({ emit: true, shop: true }), pbr(tex.glass, { emit: true, shop: true }), false],
    ledge: [geo.ledge, lambert({}), pbr(tex.concrete, { wear: true }), true],
    balcony: [geo.balcony, lambert({}), pbr(tex.metal, { wear: true, rust: true }), true],
    pipe: [geo.pipe, lambert({}), pbr(tex.metal, { rust: true, wear: true }), false],
    ac: [geo.ac, lambert({}), pbr(tex.metal, { rust: true, wear: true }), false],
    door: [geo.door, lambert({}), pbr(tex.metal, { rust: true, wear: true }), false],
    awning: [geo.awning, lambert({}), pbr(tex.metal, { wear: true }), true],
    sign: [geo.pane, lambert({ emit: true, atlas: true }, { map: atlas }), patch(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.35 }), { emit: true, atlas: true }), false],
    signBody: [geo.signBody, lambert({}), pbr(tex.metal, { rust: true }), false],
    post: [geo.post, lambert({}), pbr(tex.metal, { rust: true, wear: true }), true],
    lamp: [geo.lampGlass, lambert({ emit: true }), patch(new THREE.MeshStandardMaterial({ roughness: 0.3 }), { emit: true }), false],
    wire: [geo.pipe, lambert({}), patch(new THREE.MeshStandardMaterial({ roughness: 0.6 }), {}), false],
    tank: [geo.tank, lambert({}), pbr(tex.metal, { rust: true, wear: true }), true],
    bollard: [geo.bollard, lambert({}), pbr(tex.metal, { rust: true, wear: true }), true],
    hydrant: [geo.hydrant, lambert({}), pbr(tex.metal, { rust: true, wear: true }), true],
    bin: [geo.bin, lambert({}), pbr(tex.metal, { rust: true, wear: true }), true],
  };

  const buckets = new Map();
  const dummy = new THREE.Object3D();
  // add one copy of a part: position, scale, yaw, flat colour, pbr tint, emission
  function put(name, p, s, ry, color, tint = color, emit, uv) {
    const c = Math.min(PERIOD / CHUNK - 1, Math.max(0, Math.floor(-p[2] / CHUNK)));
    const key = `${name}|${c}`;
    if (!buckets.has(key)) buckets.set(key, []);
    dummy.position.set(...p);
    dummy.scale.set(...(s || [1, 1, 1]));
    if (Array.isArray(ry)) dummy.rotation.set(...ry); else dummy.rotation.set(0, ry || 0, 0);
    dummy.updateMatrix();
    buckets.get(key).push({ m: dummy.matrix.clone(), color, tint, emit, uv });
  }

  const r = rng(SEED + 1);
  const shopLights = [];
  const vary = (hex, k) => new THREE.Color(hex).multiplyScalar(1 + (r() - 0.5) * k);
  const flatWall = { brick: [0x9c5b47, 0xa8694f, 0x8a5448], concrete: [0x9a968c, 0x86888c, 0xaaa296] };
  const lit = () => {
    if (r() < 0.55) return [0, 0, 0];
    const t = r();
    const c = t < 0.82 ? LIGHT_COLORS.amber : t < 0.91 ? LIGHT_COLORS.cyan : LIGHT_COLORS.red;
    const k = 1.2 + r() * 1.3;
    return [c[0] * k, c[1] * k, c[2] * k];
  };

  const bySide = { '-1': null, 1: null };
  for (const b of layout.buildings) {
    const { side, z, width, height, front, depth, style } = b;
    const yaw = -side * Math.PI / 2;
    const face = side * front;                   // street face plane
    const out = (d) => face - side * d;          // d metres out from the wall
    const tone = Math.floor(b.tone * 3);
    put(style, [face + side * depth / 2, height / 2, z], [depth, height, width], 0,
      new THREE.Color(flatWall[style][tone]),
      style === 'brick' ? [new THREE.Color(1, 0.95, 0.92), new THREE.Color(1.12, 1.0, 0.85), new THREE.Color(0.8, 0.78, 0.82)][tone]
        : [new THREE.Color(1.05, 1.02, 0.96), new THREE.Color(0.78, 0.82, 0.9), new THREE.Color(1.15, 1.05, 0.92)][tone]);

    const frameTint = vary(r.pick([0x2f3136, 0xc9c2b4, 0x4a3a30, 0x35534c]), 0.2);
    const stone = vary(0xbdb6a8, 0.15);
    const usable = width - 1.6;
    const cols = Math.max(2, Math.floor(usable / r.range(2.2, 2.9)));
    const sp = usable / cols;
    const wh = r.range(0.9, 1.05), ww = Math.min(1, (sp - 0.4) / 1.44);
    const balconyCol = r() < 0.55 ? r.int(0, cols - 1) : -1;
    for (let fy = 4.0, floor = 0; fy + 3.1 < height; fy += 3.2, floor++) {
      for (let i = 0; i < cols; i++) {
        const wz = z - usable / 2 + sp * (i + 0.5);
        const y = fy + 1.65;
        put('frame', [out(0.06), y, wz], [ww, wh, 1], yaw, frameTint);
        put('glass', [out(0.03), y, wz], [1.3 * ww, 1.8 * wh, 1], yaw, vary(0x35414d, 0.3), new THREE.Color(1, 1, 1), lit());
        put('ledge', [out(0.14), y - 0.98 * wh - 0.05, wz], [0.3, 0.13, 1.62 * ww], 0, stone);
        if (i === balconyCol && floor > 0) put('balcony', [out(0), fy + 0.35, wz], [ww, 1, 1], yaw, vary(0x25282c, 0.3));
        else if (r() < 0.09) put('ac', [out(0.19), fy + 0.33, wz + 0.3], null, yaw, vary(0xb9bdbf, 0.25));
      }
      if (floor % 3 === 2) put('ledge', [out(0.1), fy + 3.2, z], [0.22, 0.16, width], 0, stone);
    }
    put('ledge', [out(0.18), 3.9, z], [0.42, 0.32, width + 0.05], 0, stone);
    put('ledge', [out(0.22), height + 0.1, z], [0.55, 0.42, width + 0.1], 0, stone);
    for (const end of [-1, 1]) {
      put('pipe', [out(0.16), height / 2, z + end * (width / 2 - 0.3)], [1, height, 1], 0, vary(0x52585c, 0.4));
    }
    // side wall that faces the driver, above the neighbour
    const prev = bySide[side];
    const above = prev ? prev.height + 0.6 : 4;
    for (let fy = 4.0; fy + 3.1 < height; fy += 3.2) {
      if (fy < above) continue;
      for (let i = 0; i < 3; i++) {
        const wx = face + side * (2 + i * 3);
        put('frame', [wx, fy + 1.65, z + width / 2 + 0.06], [0.85, 0.9, 1], 0, frameTint);
        put('glass', [wx, fy + 1.65, z + width / 2 + 0.03], [1.1, 1.6, 1], 0, vary(0x35414d, 0.3), new THREE.Color(1, 1, 1), lit());
      }
    }
    bySide[side] = b;

    // ground floor: door, shop window, awning, signs
    const doorZ = z + width / 2 - 1.6;
    put('door', [out(0.05), 1.15, doorZ], [0.14, 2.3, 1.15], 0, vary(r.pick([0x6b2f28, 0x274a5e, 0x33383b]), 0.2));
    const shopW = width - 4.2, shopZ = z - 1.1;
    const shopCol = r() < 0.75 ? LIGHT_COLORS.amber : LIGHT_COLORS.cyan;
    const open = r() < 0.75;
    put('shop', [out(0.04), 1.7, shopZ], [shopW, 2.4, 1], yaw, vary(0x4d6676, 0.2), new THREE.Color(1, 1, 1),
      open ? shopCol.map((v) => v * 1.7) : [0, 0, 0]);
    for (let q = 0; q <= Math.ceil(shopW / 2); q++) {
      put('door', [out(0.09), 1.7, shopZ - shopW / 2 + q * (shopW / Math.ceil(shopW / 2))], [0.1, 2.5, 0.09], 0, vary(0x26282b, 0.2));
    }
    put('door', [out(0.09), 0.38, shopZ], [0.16, 0.36, shopW], 0, vary(0x3a3d40, 0.2));
    if (open) shopLights.push({ x: out(1.4), y: 2.4, z: shopZ, color: shopCol, intensity: 14 });
    if (r() < 0.6) put('awning', [out(0.05), 3.15, shopZ], [shopW * 0.9, 1, 1], [0, yaw, 0], vary(r.pick([0x8d2f2a, 0x1f5f5a, 0x2f3b6b, 0x8a6a22]), 0.2));

    const signColor = r.pick([LIGHT_COLORS.amber, LIGHT_COLORS.red, LIGHT_COLORS.cyan]);
    const idx = r.int(0, 7);
    const uv = [(idx % 2) * 0.5, 0.75 - Math.floor(idx / 2) * 0.25];
    put('signBody', [out(0.1), 3.45, doorZ - 0.5], [2.5, 0.68, 1], yaw, vary(0x1b1b1e, 0.2));
    put('sign', [out(0.19), 3.45, doorZ - 0.5], [2.36, 0.59, 1], yaw, new THREE.Color(0xffffff).multiplyScalar(0.8), undefined, signColor.map((v) => v * 1.7), uv);
    shopLights.push({ x: out(1.0), y: 3.4, z: doorZ - 0.5, color: signColor, intensity: 7 });
    if (r() < 0.55 && height > 12) {
      const bz = z - width / 2 + 0.9, by = r.range(5.8, Math.min(9, height - 3)), bi = r.int(0, 7);
      const buv = [(bi % 2) * 0.5, 0.75 - Math.floor(bi / 2) * 0.25];
      const c2 = r.pick([LIGHT_COLORS.amber, LIGHT_COLORS.red, LIGHT_COLORS.cyan]);
      put('signBody', [out(0.85), by, bz], [1.15, 3.4, 1], 0, vary(0x1b1b1e, 0.2));
      put('sign', [out(0.85), by, bz + 0.09], [3.2, 0.95, 1], [0, 0, -Math.PI / 2], new THREE.Color(0xffffff).multiplyScalar(0.8), undefined, c2.map((v) => v * 1.7), buv);
      shopLights.push({ x: out(1.6), y: by, z: bz + 0.5, color: c2, intensity: 9 });
    }
    if (r() < 0.45) put('tank', [face + side * r.range(3, 7), height, z + r.range(-2, 2)], null, 0, vary(0x6b5444, 0.3));
    for (let k = 0; k < 3; k++) put('ac', [face + side * r.range(1, 6), height + 0.4, z + r.range(-width / 2 + 1, width / 2 - 1)], [1.6, 1.5, 2], r() * 3, vary(0x90959a, 0.3));
  }

  // street furniture: lamps in a line, small props along the kerb
  for (const l of layout.lamps) {
    put('post', [l.x, 0.1, l.z], null, l.side > 0 ? Math.PI : 0, new THREE.Color(0x33363a), vary(0x3c4246, 0.2));
    put('lamp', [l.x, 0.1, l.z], null, l.side > 0 ? Math.PI : 0, new THREE.Color(0xf3e2a8), new THREE.Color(0xfff0cf), LIGHT_COLORS.amber.map((v) => v * 10));
  }
  for (const side of [-1, 1]) {
    for (let z = -2.4; z > -PERIOD; z -= 2.4) {
      const t = r();
      if (Math.abs(((-z - 12) % 24)) < 1.5) continue;
      if (t < 0.22) put('bollard', [side * 7.65, 0.15, z], null, 0, vary(0x2b2e31, 0.2));
      else if (t < 0.245) put('hydrant', [side * 7.9, 0.15, z], null, r() * 3, vary(0xa5362b, 0.2));
      else if (t < 0.29) put('bin', [side * r.range(11.4, 12.2), 0.15, z], null, 0, vary(r.pick([0x2c4a3a, 0x3a3f45]), 0.2));
    }
    // meter-high cabinets and planters give the pavement some clutter
    for (let z = -7; z > -PERIOD; z -= r.range(14, 26)) put('door', [side * 12.3, 0.75, z], [0.5, 1.2, r.range(0.6, 1.4)], 0, vary(0x4c5358, 0.4));
  }
  // wires across the street, sagging in three pieces
  for (let z = -18; z > -PERIOD; z -= 30) {
    const y = r.range(8.2, 11), dz = r.range(-2, 2);
    for (let k = 0; k < 2; k++) {
      const yy = y + k * 0.7;
      const pts = [[-FACADE_X, yy], [-4.5, yy - 0.55], [4.5, yy - 0.55], [FACADE_X, yy]];
      for (let i = 0; i < 3; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
        const len = Math.hypot(x1 - x0, y1 - y0);
        put('wire', [(x0 + x1) / 2, (y0 + y1) / 2, z + dz + k], [0.22, len, 0.22], [0, 0, Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2], new THREE.Color(0x141414));
      }
    }
  }

  // build one set of meshes per part and chunk, then share it between copies
  const group = new THREE.Group();
  const templates = [];
  let total = 0;
  for (const [key, list] of buckets) {
    const name = key.split('|')[0];
    const [g, flat, full, cast] = parts[name];
    let geom = g;
    if (list[0].emit || list[0].uv) {
      geom = g.clone();
      geom.setAttribute('aEmit', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((i) => i.emit || [0, 0, 0])), 3));
      if (list[0].uv) geom.setAttribute('aUv', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((i) => i.uv)), 2));
    }
    const mesh = new THREE.InstancedMesh(geom, flat, list.length);
    const tint = new Float32Array(list.length * 3);
    list.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m);
      mesh.setColorAt(i, it.color);
      it.tint.toArray(tint, i * 3);
    });
    mesh.computeBoundingSphere();
    const c = Number(key.split('|')[1]);
    templates.push({ name, zMin: -(c + 1) * CHUNK, zMax: -c * CHUNK, mesh, flat, full, cast: cast && !noShadow, color: mesh.instanceColor, tint: new THREE.InstancedBufferAttribute(tint, 3) });
  }
  const meshes = [];
  for (const k of COPIES) {
    for (const t of templates) {
      const m = new THREE.InstancedMesh(t.mesh.geometry, t.flat, t.mesh.count);
      m.instanceMatrix = t.mesh.instanceMatrix;
      m.instanceColor = t.color;
      m.boundingSphere = t.mesh.boundingSphere;
      m.position.z = k * PERIOD;
      m.userData = t;
      group.add(m);
      meshes.push(m);
      total += t.mesh.count;
    }
  }

  // ground
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, PERIOD * 4).rotateX(-Math.PI / 2), null);
  road.position.z = -PERIOD;
  const roadFlat = lambert({ ground: 'road' }, { color: 0x4a4d52 });
  const roadFull = pbr(tex.asphalt, { ground: 'road' }, { metalness: 0, metalnessMap: null });
  road.userData = { flat: roadFlat, full: roadFull };
  const walkFlat = lambert({ ground: 'walk' }, { color: 0x8b8a86 });
  const walkFull = pbr(tex.paving, { ground: 'walk' }, { metalness: 0, metalnessMap: null });
  const ground = [road];
  for (const s of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(14, 0.15, PERIOD * 4), null);
    walk.position.set(s * (ROAD_HALF + 7), 0.075, -PERIOD);
    walk.userData = { flat: walkFlat, full: walkFull };
    ground.push(walk);
  }
  for (const m of ground) { m.material = m.userData.flat; m.receiveShadow = true; group.add(m); }

  // second layer: simpler blocks with lit grids; third layer: silhouettes
  const backMat = patch(new THREE.MeshStandardMaterial({ roughness: 0.9 }), { emit: true, window: false, back: true });
  const prevCompile = backMat.onBeforeCompile;
  backMat.onBeforeCompile = (s, rr) => {
    prevCompile(s, rr);
    s.fragmentShader = s.fragmentShader.replace('totalEmissiveRadiance += e;', `
      vec2 g = vec2(abs(vWNrm.x) > 0.5 ? vWPos.z : vWPos.x, vWPos.y) / vec2(2.4, 3.2);
      vec2 f = fract(g);
      float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.8) * step(abs(vWNrm.y), 0.5);
      float on = step(0.68, h21(mod(floor(g), 100.0)));
      totalEmissiveRadiance += e * win * on;
      diffuseColor.rgb *= 1.0 - win * 0.5;`);
  };
  const backFlat = lambert({});
  const layers = [
    { n: 2, x: 31, xr: 10, h: [22, 62], w: [14, 24], color: 0x8a8f96, tint: 0x3b3d44, emit: true },
    { n: 2, x: 68, xr: 55, h: [35, 120], w: [16, 34], color: 0x8fa3b5, tint: 0x0a0e18, emit: false },
  ];
  const far = rng(SEED + 2);
  layers.forEach((L, li) => {
    const list = [];
    for (const side of [-1, 1]) {
      for (let z = -8; z > -PERIOD; z -= far.range(...L.w) + 2) {
        list.push({ x: side * (L.x + far() * L.xr), z, h: far.range(...L.h), w: far.range(...L.w), d: far.range(10, 18) });
      }
    }
    const flat = li ? patch(new THREE.MeshBasicMaterial(), {}) : backFlat;
    const full = li ? flat : backMat;
    const g = geo.cube.clone();
    if (L.emit) g.setAttribute('aEmit', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(() => LIGHT_COLORS.amber.map((v) => v * 1.3))), 3));
    for (const k of COPIES) {
      const mesh = new THREE.InstancedMesh(g, flat, list.length);
      list.forEach((b, i) => {
        dummy.position.set(b.x, b.h / 2, b.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(b.d, b.h, b.w); dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, new THREE.Color(L.color));
      });
      mesh.computeBoundingSphere();
      mesh.position.z = k * PERIOD;
      const tint = new Float32Array(list.length * 3);
      const tc = new THREE.Color(L.tint);
      list.forEach((_, i) => tc.toArray(tint, i * 3));
      mesh.userData = { name: 'layer', zMin: -PERIOD, zMax: 0, flat, full, cast: false, color: mesh.instanceColor, tint: new THREE.InstancedBufferAttribute(tint, 3) };
      group.add(mesh);
      meshes.push(mesh);
      total += list.length;
    }
  });

  // Depth layers: small parts are drawn near the car, big shapes much further.
  const SMALL = new Set(['frame', 'balcony', 'ac', 'door', 'bollard', 'hydrant', 'bin', 'pipe', 'wire', 'signBody', 'awning']);
  function cull(camZ, reach = 340) {
    for (const m of meshes) {
      const u = m.userData;
      const far = SMALL.has(u.name) ? Math.min(150, reach) : reach;
      m.visible = m.position.z + u.zMax > camZ - far && m.position.z + u.zMin < camZ + 45;
    }
  }

  function setLevel(level) {
    for (const m of meshes) {
      const u = m.userData;
      m.material = level >= 2 ? u.full : u.flat;
      m.instanceColor = level >= 2 ? u.tint : u.color;
      m.castShadow = level >= 3 && u.cast;
      m.receiveShadow = true;
    }
    for (const m of ground) m.material = level >= 2 ? m.userData.full : m.userData.flat;
  }

  // lamp lights for the point-light pool (one period; the pool wraps them)
  const lights = layout.lamps.map((l) => ({ x: l.x - l.side * 1.0, y: 5.6, z: l.z, color: LIGHT_COLORS.amber, intensity: 75 }))
    .concat(shopLights);

  return { group, ground, setLevel, cull, lights, copies: total };
}
