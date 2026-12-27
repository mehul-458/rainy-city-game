// Two looks for the same cars: plain boxes (LEVEL 0) and a detailed model.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const box = (w, h, d, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};

export function baseCar(color, truck = false) {
  const g = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
  if (truck) {
    g.add(box(2.3, 2.6, 4.6, paint, 0, 1.8, 0.9), box(2.2, 1.8, 1.8, dark, 0, 1.35, -2.5));
  } else {
    g.add(box(1.9, 0.7, 4.3, paint, 0, 0.7, 0), box(1.7, 0.6, 2.1, dark, 0, 1.35, 0.3));
  }
  for (const x of [-0.95, 0.95]) for (const z of truck ? [-2.4, 1.2, 2.5] : [-1.4, 1.4]) g.add(box(0.3, 0.7, 0.7, dark, x, 0.35, z));
  for (const x of [-0.65, 0.65]) g.add(box(0.4, 0.15, 0.05, new THREE.MeshBasicMaterial({ color: 0xaa2222 }), x, 0.8, truck ? 3.21 : 2.16));
  return g;
}

// Extrude a side profile (z along the car, y up) into a rounded body.
function profile(points, width, bevel) {
  const shape = new THREE.Shape();
  points.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
    bevelOffset: -bevel, bevelSegments: 3, curveSegments: 8,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.rotateY(Math.PI / 2); // shape x -> -z (car front points to -z)
  return geo;
}

// mats: { paint, glass, trim, tyre, rim, head, tail, plate }
export function detailedCar(mats, truck = false) {
  const g = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (name) m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 2, r);

  if (truck) {
    add(rbox(2.35, 2.5, 4.7, 0.12), mats.paint, 0, 1.9, 0.9);
    add(rbox(2.25, 1.9, 1.9, 0.3), mats.paint, 0, 1.45, -2.5);
    add(rbox(2.0, 0.75, 0.1), mats.glass, 0, 1.9, -3.44);
    add(rbox(2.2, 0.25, 6.6), mats.trim, 0, 0.6, -0.1);
  } else {
    // profile x is "distance toward the front"
    add(profile([[-2.2, 0.38], [2.15, 0.38], [2.25, 0.62], [2.12, 0.82], [1.0, 0.98], [-1.55, 1.04], [-2.18, 0.98], [-2.25, 0.6]], 1.92, 0.14), mats.paint);
    add(profile([[-1.5, 0.98], [0.95, 0.96], [0.2, 1.46], [-0.75, 1.5]], 1.66, 0.09), mats.glass);
    add(rbox(1.5, 0.07, 0.95, 0.03), mats.paint, 0, 1.51, 0.28);
    for (const x of [-0.8, 0.8]) add(rbox(0.07, 0.5, 0.12, 0.03), mats.paint, x, 1.22, 0.42);
    add(rbox(1.75, 0.07, 0.34, 0.03), mats.paint, 0, 1.2, 1.98);                // spoiler
    for (const x of [-0.65, 0.65]) add(rbox(0.09, 0.17, 0.14, 0.02), mats.trim, x, 1.09, 1.98);
    for (const x of [-1.04, 1.04]) add(rbox(0.22, 0.14, 0.3, 0.06), mats.paint, x, 1.1, -0.72); // mirrors
    add(rbox(1.86, 0.2, 0.16, 0.05), mats.trim, 0, 0.45, 2.19);                  // diffuser
    add(rbox(1.7, 0.14, 0.14, 0.04), mats.trim, 0, 0.45, -2.2);
    for (const x of [-0.55, 0.55]) {
      const pipe = new THREE.CylinderGeometry(0.085, 0.085, 0.2, 14);
      pipe.rotateX(Math.PI / 2);
      add(pipe, mats.trim, x, 0.44, 2.27);
    }
  }

  const rear = truck ? 3.27 : 2.23;
  const front = truck ? -3.46 : -2.24;
  if (truck) {
    for (const x of [-0.95, 0.95]) add(rbox(0.22, 0.5, 0.06, 0.02), mats.tail, x, 1.1, rear, 'tail');
  } else {
    for (const x of [-0.6, 0.6]) add(rbox(0.6, 0.11, 0.06, 0.025), mats.tail, x, 0.86, rear, 'tail');
    add(rbox(0.6, 0.035, 0.05, 0.012), mats.tail, 0, 0.86, rear - 0.005, 'tail');
  }
  for (const x of [-0.65, 0.65]) add(rbox(0.42, 0.12, 0.06, 0.025), mats.head, x, truck ? 0.95 : 0.7, front, 'head');
  add(rbox(0.56, 0.17, 0.03, 0.01), mats.plate, 0, truck ? 0.85 : 0.64, rear + 0.01);

  const tyre = new THREE.TorusGeometry(0.27, 0.13, 10, 24);
  tyre.rotateY(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.2, 0.2, 0.2, 20);
  rim.rotateZ(Math.PI / 2);
  const spoke = new THREE.BoxGeometry(0.22, 0.05, 0.34);
  const wheelZ = truck ? [-2.4, 1.3, 2.5] : [-1.42, 1.42];
  for (const x of [-0.93, 0.93]) {
    for (const z of wheelZ) {
      add(tyre, mats.tyre, x, 0.4, z);
      add(rim, mats.rim, x, 0.4, z);
      for (let k = 0; k < 3; k++) add(spoke, mats.tyre, x, 0.4, z).rotation.x = (k / 3) * Math.PI;
      if (!truck) add(rbox(0.12, 0.1, 1.0, 0.04), mats.trim, x * 1.02, 0.84, z);  // arch lip
    }
  }
  return mergeByMaterial(g);
}

// One mesh per material keeps the draw calls low. Geometry ends up in car space.
function mergeByMaterial(group) {
  const lists = new Map();
  for (const m of group.children) {
    m.updateMatrix();
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.applyMatrix4(m.matrix);
    if (!lists.has(m.material)) lists.set(m.material, []);
    lists.get(m.material).push(geo);
  }
  const merged = new THREE.Group();
  for (const [material, geos] of lists) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    merged.add(mesh);
  }
  return merged;
}
