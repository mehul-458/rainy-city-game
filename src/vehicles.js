// Detailed models of the player's cars and the traffic. Each model is one mesh
// per material, built once and then cloned. Front points to -z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 1, r);

// extrude a side profile: points are [distance toward the front, height]
function profile(points, width, bevel = 0.12) {
  const shape = new THREE.Shape();
  points.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
    bevelOffset: -bevel, bevelSegments: 2, curveSegments: 6,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

function builder() {
  const lists = new Map();
  const add = (geometry, part, x = 0, y = 0, z = 0, rx = 0) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    if (!lists.has(part)) lists.set(part, []);
    lists.get(part).push(g);
  };
  const wheel = (x, z, radius = 0.4, width = 0.26) => {
    const tyre = new THREE.CylinderGeometry(radius, radius, width, 18);
    tyre.rotateZ(Math.PI / 2);
    add(tyre, 'tyre', x, radius, z);
    const rim = new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width + 0.02, 12);
    rim.rotateZ(Math.PI / 2);
    add(rim, 'rim', x, radius, z);
    add(rbox(width + 0.05, radius * 0.95, 0.07, 0.02), 'tyre', x, radius, z);
  };
  const tails = (y, z, x, w = 0.55, h = 0.11) => { for (const side of [-x, x]) add(rbox(w, h, 0.06, 0.02), 'tail', side, y, z); };
  const heads = (y, z, x, w = 0.4) => { for (const side of [-x, x]) add(rbox(w, 0.13, 0.06, 0.02), 'head', side, y, z); };
  const build = () => {
    const group = new THREE.Group();
    for (const [part, geos] of lists) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), null);
      mesh.userData.part = part;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  };
  return { add, wheel, tails, heads, build };
}

// body and glass profiles for the car family
const SHAPES = {
  sedan: {
    len: 2.25, width: 1.92, wheelZ: 1.42, wheelR: 0.4,
    body: [[-2.2, 0.38], [2.15, 0.38], [2.25, 0.62], [2.12, 0.82], [1.0, 0.98], [-1.55, 1.04], [-2.18, 0.98], [-2.25, 0.6]],
    glass: [[-1.5, 0.98], [0.95, 0.96], [0.2, 1.46], [-0.75, 1.5]], roof: [1.51, 0.95, 0.28], tail: 0.86,
  },
  hatch: {
    len: 1.9, width: 1.84, wheelZ: 1.2, wheelR: 0.38,
    body: [[-1.85, 0.38], [1.82, 0.38], [1.9, 0.66], [1.75, 0.86], [0.95, 1.0], [-1.86, 1.08], [-1.9, 0.6]],
    glass: [[-1.82, 1.02], [0.9, 0.98], [0.25, 1.6], [-1.55, 1.62]], roof: [1.63, 1.75, 0.65], tail: 0.9,
  },
  suv: {
    len: 2.35, width: 2.04, wheelZ: 1.5, wheelR: 0.48,
    body: [[-2.3, 0.5], [2.25, 0.5], [2.35, 0.85], [2.2, 1.14], [1.1, 1.28], [-2.33, 1.32], [-2.35, 0.7]],
    glass: [[-2.22, 1.26], [1.05, 1.24], [0.5, 1.92], [-2.15, 1.96]], roof: [1.98, 2.55, 0.8], tail: 1.14,
  },
  muscle: {
    len: 2.4, width: 2.04, wheelZ: 1.55, wheelR: 0.43,
    body: [[-2.34, 0.36], [2.32, 0.36], [2.4, 0.62], [2.3, 0.84], [0.55, 0.98], [-1.7, 1.06], [-2.36, 0.98], [-2.4, 0.6]],
    glass: [[-1.65, 1.0], [0.5, 0.96], [-0.2, 1.38], [-1.0, 1.4]], roof: [1.41, 0.75, 0.62], tail: 0.84, scoop: true, spoiler: 1.16,
  },
  sports: {
    len: 2.25, width: 2.0, wheelZ: 1.45, wheelR: 0.41,
    body: [[-2.2, 0.32], [2.18, 0.32], [2.25, 0.5], [1.9, 0.66], [0.8, 0.86], [-1.5, 0.98], [-2.22, 0.94], [-2.25, 0.55]],
    glass: [[-1.45, 0.92], [0.85, 0.82], [0.0, 1.26], [-0.6, 1.28]], roof: [1.29, 0.6, 0.3], tail: 0.8, nose: 0.47, arch: 0.62, spoiler: 1.14,
  },
  super: {
    len: 2.3, width: 2.08, wheelZ: 1.48, wheelR: 0.41,
    body: [[-2.24, 0.3], [2.26, 0.3], [2.3, 0.42], [1.5, 0.66], [0.6, 0.78], [-1.4, 1.0], [-2.28, 0.96], [-2.3, 0.5]],
    glass: [[-1.2, 0.92], [0.75, 0.74], [-0.05, 1.18], [-0.55, 1.2]], roof: [1.2, 0.5, 0.3], tail: 0.78, nose: 0.42, arch: 0.56, spoiler: 1.24, fins: true,
  },
};

function carModel(shape, extra = {}) {
  const S = SHAPES[shape], b = builder();
  const half = S.width / 2;
  b.add(profile(S.body, S.width, 0.14), 'paint');
  b.add(profile(S.glass, S.width - 0.26, 0.08), 'glass');
  b.add(rbox(S.width - 0.42, 0.07, S.roof[1], 0.03), 'paint', 0, S.roof[0], S.roof[2]);
  for (const x of [-1, 1]) b.add(rbox(0.22, 0.14, 0.28, 0.05), 'paint', x * (half + 0.08), S.tail + 0.26, -S.len * 0.32);
  for (const x of [-0.93, 0.93]) for (const z of [-S.wheelZ, S.wheelZ]) {
    b.wheel(x * half / 0.96, z, S.wheelR);
    b.add(rbox(0.1, 0.1, S.wheelR * 2.4, 0.03), 'trim', x * half / 0.93, Math.min(S.wheelR * 2.08, S.arch || 9), z);
  }
  b.add(rbox(S.width - 0.06, 0.2, 0.16, 0.05), 'trim', 0, 0.46, S.len - 0.06);
  b.add(rbox(S.width - 0.2, 0.14, 0.14, 0.04), 'trim', 0, 0.45, -S.len + 0.05);
  for (const x of [-0.55, 0.55]) b.add(new THREE.CylinderGeometry(0.085, 0.085, 0.2, 10), 'trim', x, 0.44, S.len + 0.02, Math.PI / 2);
  b.tails(S.tail, S.len - 0.02, half - 0.36);
  b.add(rbox(half * 0.62, 0.035, 0.05, 0.012), 'tail', 0, S.tail, S.len - 0.025);
  b.heads(S.nose || S.tail - 0.14, -S.len + 0.01, half - 0.3);
  b.add(rbox(0.56, 0.17, 0.03, 0.01), 'plate', 0, S.tail - 0.22, S.len + 0.02);
  if (S.spoiler) {
    b.add(rbox(S.width - 0.2, 0.07, 0.36, 0.03), 'paint', 0, S.spoiler + 0.08, S.len - 0.27);
    for (const x of [-0.65, 0.65]) b.add(rbox(0.09, 0.18, 0.14, 0.02), 'trim', x, S.spoiler - 0.04, S.len - 0.27);
  }
  if (S.scoop) b.add(rbox(0.6, 0.14, 0.9, 0.05), 'trim', 0, 1.0, -1.25);
  if (S.fins) for (const x of [-1, 1]) b.add(rbox(0.1, 0.26, 0.9, 0.04), 'trim', x * (half - 0.08), 0.94, 1.5);
  if (shape === 'suv') for (const x of [-0.7, 0.7]) b.add(rbox(0.07, 0.07, 2.2, 0.02), 'trim', x, 2.08, 0.8);
  if (extra.police) {
    b.add(rbox(1.2, 0.08, 0.34, 0.03), 'trim', 0, 1.58, 0.28);
    b.add(rbox(0.5, 0.15, 0.28, 0.05), 'red', -0.32, 1.67, 0.28);
    b.add(rbox(0.5, 0.15, 0.28, 0.05), 'blue', 0.32, 1.67, 0.28);
    for (const x of [-1, 1]) b.add(rbox(0.04, 0.4, 1.5, 0.01), 'white', x * (half + 0.005), 0.72, 0);
  }
  return b.build();
}

function vanModel() {
  const b = builder();
  b.add(profile([[-2.5, 0.45], [2.5, 0.45], [2.55, 0.95], [2.0, 1.35], [-2.52, 1.4]], 2.1, 0.14), 'paint');
  b.add(profile([[-2.5, 1.36], [1.95, 1.32], [1.4, 2.25], [-2.46, 2.3]], 2.06, 0.14), 'paint');
  b.add(profile([[1.0, 1.42], [1.95, 1.4], [1.5, 2.05], [1.0, 2.07]], 2.1, 0.04), 'glass');
  b.add(rbox(1.5, 0.55, 0.04), 'glass', 0, 1.85, 2.52);
  for (const x of [-0.98, 0.98]) for (const z of [-1.65, 1.65]) b.wheel(x, z, 0.42);
  b.tails(1.1, 2.53, 0.86, 0.18, 0.5); b.heads(0.85, -2.56, 0.7);
  b.add(rbox(2.04, 0.22, 0.14), 'trim', 0, 0.55, 2.52);
  b.add(rbox(0.56, 0.17, 0.03, 0.01), 'plate', 0, 0.85, 2.55);
  return b.build();
}

// three-wheeled auto-rickshaw: yellow hood over a green body
function autoModel() {
  const b = builder();
  b.add(profile([[-1.3, 0.42], [1.0, 0.42], [1.38, 0.7], [1.2, 1.0], [0.55, 1.05], [-1.35, 1.1]], 1.42, 0.14), 'green');
  b.add(profile([[-1.36, 1.72], [-0.95, 2.0], [0.55, 1.98], [0.9, 1.7], [0.5, 1.78], [-1.3, 1.76]], 1.44, 0.1), 'yellow');
  b.add(rbox(1.42, 0.68, 0.16, 0.07), 'yellow', 0, 1.42, 1.28);
  b.add(rbox(0.8, 0.3, 0.04), 'glass', 0, 1.52, 1.38);
  for (const x of [-0.64, 0.64]) {
    b.add(rbox(0.07, 0.75, 0.07, 0.02), 'trim', x, 1.42, -0.85);
    b.add(rbox(0.07, 0.7, 0.07, 0.02), 'trim', x, 1.42, 0.2);
    b.wheel(x, 0.85, 0.3, 0.18);
  }
  b.wheel(0, -1.05, 0.3, 0.16);
  b.add(rbox(0.7, 0.5, 0.3), 'trim', 0, 1.2, 0.55);
  b.tails(0.82, 1.4, 0.52, 0.2, 0.14); b.heads(0.95, -1.3, 0.001, 0.22);
  b.add(rbox(0.42, 0.2, 0.03, 0.01), 'plate', 0, 0.62, 1.34);
  return b.build();
}

function busModel() {
  const b = builder();
  b.add(rbox(2.44, 2.5, 10.4, 0.28), 'paint', 0, 1.85, 0);
  b.add(rbox(2.48, 0.85, 9.0, 0.03), 'glass', 0, 2.28, 0.1);
  for (let z = -3.4; z <= 4.4; z += 1.3) b.add(rbox(2.5, 0.87, 0.09, 0.02), 'trim', 0, 2.28, z);
  b.add(rbox(2.2, 1.25, 0.06), 'glass', 0, 2.15, -5.2);
  b.add(rbox(1.9, 0.75, 0.05), 'glass', 0, 2.3, 5.21);
  b.add(rbox(2.46, 0.2, 10.42, 0.04), 'white', 0, 1.52, 0);
  b.add(rbox(1.3, 0.24, 0.05), 'head', 0, 2.98, 5.21);          // route board
  for (const x of [-1.1, 1.1]) for (const z of [-3.6, 3.2]) b.wheel(x, z, 0.52, 0.34);
  b.tails(1.05, 5.21, 0.98, 0.22, 0.4); b.heads(0.95, -5.21, 0.85, 0.4);
  b.add(rbox(2.36, 0.3, 0.16), 'trim', 0, 0.72, 5.2);
  b.add(rbox(0.6, 0.18, 0.03, 0.01), 'plate', 0, 1.05, 5.23);
  return b.build();
}

function truckModel() {
  const b = builder();
  b.add(rbox(2.3, 2.0, 2.1, 0.35), 'paint', 0, 1.75, -2.95);
  b.add(rbox(2.05, 0.8, 0.08), 'glass', 0, 2.2, -4.02);
  b.add(rbox(2.34, 0.7, 0.9, 0.04), 'glass', 0, 2.2, -3.3);
  b.add(rbox(2.44, 2.35, 5.6, 0.1), 'cargo', 0, 2.25, 1.2);
  for (let z = -1.3; z <= 3.7; z += 0.62) b.add(rbox(2.48, 2.2, 0.06, 0.02), 'cargo', 0, 2.25, z);
  b.add(rbox(1.9, 0.3, 7.9, 0.05), 'trim', 0, 0.85, 0);
  b.add(rbox(2.3, 0.14, 0.14), 'trim', 0, 0.6, 4.05);
  for (const x of [-1.05, 1.05]) for (const z of [-3.0, 1.7, 3.0]) b.wheel(x, z, 0.5, 0.34);
  b.tails(0.95, 4.06, 0.9, 0.34, 0.18); b.heads(1.0, -4.03, 0.8);
  b.add(rbox(0.6, 0.2, 0.03, 0.01), 'plate', 0, 0.95, 4.08);
  return b.build();
}

export function buildModel(kind) {
  if (kind === 'van') return vanModel();
  if (kind === 'auto') return autoModel();
  if (kind === 'bus') return busModel();
  if (kind === 'truck') return truckModel();
  if (kind === 'police') return carModel('sedan', { police: true });
  return carModel(kind === 'street' ? 'sedan' : kind);
}

// flat colour used for each part before the PBR upgrade
export const PART_COLORS = {
  glass: 0x2a3138, trim: 0x1c1c1e, tyre: 0x141414, rim: 0x8d9196, head: 0xf5f0dc, tail: 0xaa2222,
  plate: 0xd8d8d0, green: 0x1f7a3d, yellow: 0xf0c318, white: 0xe6e6e0, cargo: 0x8d8f93, red: 0xd01818, blue: 0x1840d0,
};
