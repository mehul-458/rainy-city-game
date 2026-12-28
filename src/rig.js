// What travels with the player: the camera for each view, the cockpit for the
// first-person view and the exhaust flames of the boost.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CARS } from './catalog.js';

const HOOD_Y = { street: 1.36, hatch: 1.42, suv: 1.74, muscle: 1.38, sports: 1.26, super: 1.22 };
const DRIVER_X = -0.35;

// rush: 0..1, how hard the boost is pulling
export function placeCamera(camera, s, view, lagged, rush, portrait) {
  const x = lagged ? s.cam.lagX : s.x, z = lagged ? s.cam.lagZ : s.z;
  let fov = portrait ? 82 : 62;
  const shake = rush * 0.025 * Math.sin(s.time * 71), shakeY = rush * 0.018 * Math.sin(s.time * 93);
  if (view === 'cockpit') {
    fov += portrait ? 2 : 6;
    camera.position.set(s.x + DRIVER_X + shake * 0.4, 1.32 + shakeY * 0.4, s.z + 0.25);
    camera.lookAt(s.x + DRIVER_X + s.vx * 0.22, 1.04, s.z - 10);
  } else if (view === 'hood') {
    fov += 6;
    const y = HOOD_Y[s.car];
    camera.position.set(s.x + shake * 0.5, y + shakeY * 0.5, s.z - s.hl * 0.4);
    camera.lookAt(s.x + s.vx * 0.3, y - 0.5, s.z - 18);
  } else if (view === 'far') {
    camera.position.set(x * 0.55 + shake, 6.7 - rush * 0.4 + shakeY, z + 14 + rush * 1.5);
    camera.lookAt(x * 0.4, 0.5, z - 13);
  } else {
    // a chase is watched from a little further back, to keep the police in sight
    const police = s.mode === 'police';
    camera.position.set(x * 0.7 + shake, (police ? 5.4 : 4.3) - rush * 0.35 + shakeY, z + (police ? 13 : 9.2) + rush * 1.3);
    camera.lookAt(x * 0.5, 1.1, z - 11);
  }
  fov += rush * 13;
  const near = view === 'cockpit' ? 0.12 : 0.3;
  if (Math.abs(camera.fov - fov) > 0.05 || camera.near !== near) {
    camera.fov = fov;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}

// a box stretched from a to b
function strut(a, b, thick) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const g = new THREE.BoxGeometry(thick, dir.length(), thick);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate(...from.add(to).multiplyScalar(0.5).toArray());
  return g;
}
const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };

export function createCockpit() {
  const group = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.8, emissive: 0x030304 });
  const soft = new THREE.MeshStandardMaterial({ color: 0x25272d, roughness: 0.65, emissive: 0x040406 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xb3120f, roughness: 0.3 });
  const gauge = new THREE.MeshBasicMaterial({ color: 0x49c8ff });
  const needle = new THREE.MeshBasicMaterial({ color: 0xff7a2a });
  const add = (geometry, material, parent = group) => {
    const m = new THREE.Mesh(geometry, material);
    parent.add(m);
    return m;
  };
  add(mergeGeometries([
    box(2.0, 0.26, 0.4, 0, 0.82, -0.66), box(0.52, 0.07, 0.22, DRIVER_X, 1.0, -0.66),
    box(0.08, 0.5, 1.5, -1.0, 0.72, 0.1), box(0.08, 0.5, 1.5, 1.0, 0.72, 0.1),
    strut([-0.98, 0.94, -0.86], [-0.8, 1.66, -0.3], 0.09), strut([0.98, 0.94, -0.86], [0.8, 1.66, -0.3], 0.09),
    box(1.7, 0.08, 0.14, 0, 1.69, -0.32),
  ]), dark);
  add(mergeGeometries([box(2.0, 0.035, 0.44, 0, 0.96, -0.66), box(0.26, 0.09, 0.04, 0.05, 1.56, -0.45), box(0.02, 0.1, 0.02, 0.05, 1.64, -0.45)]), soft);
  add(mergeGeometries([box(1.84, 0.06, 1.35, 0, 0.9, -1.55), box(0.5, 0.05, 1.3, 0, 0.94, -1.55)]), paint);
  add(mergeGeometries([box(0.11, 0.012, 0.01, DRIVER_X - 0.11, 0.995, -0.545), box(0.11, 0.012, 0.01, DRIVER_X + 0.11, 0.995, -0.545), box(0.2, 0.008, 0.01, 0.2, 0.9, -0.455)]), gauge);
  add(box(0.012, 0.05, 0.01, DRIVER_X, 1.0, -0.545), needle);

  const wheel = new THREE.Group();
  wheel.position.set(DRIVER_X, 0.9, -0.34);
  wheel.rotation.x = -0.38;
  const spin = new THREE.Group();
  wheel.add(spin);
  add(new THREE.TorusGeometry(0.19, 0.024, 10, 32), soft, spin);
  add(mergeGeometries([box(0.36, 0.035, 0.02, 0, 0, 0), box(0.035, 0.18, 0.02, 0, -0.09, 0), box(0.1, 0.07, 0.035, 0, 0, 0)]), dark, spin);
  group.add(wheel);
  group.visible = false;

  return {
    group,
    update(s) {
      group.position.set(s.x, 0, s.z);
      spin.rotation.z = -s.steer * 1.7;
      paint.color.set(CARS[s.car].color);
    },
  };
}

export function createFlames() {
  const group = new THREE.Group();
  const cone = (radius, length, near, far) => {
    const g = new THREE.ConeGeometry(radius, length, 10, 4, true);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, length / 2);
    const pos = g.getAttribute('position'), colors = [];
    const a = new THREE.Color(...near), b = new THREE.Color(...far), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const k = Math.min(1, Math.max(0, pos.getZ(i) / length));
      c.copy(a).lerp(b, k).multiplyScalar(1 - k);
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return g;
  };
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const outer = cone(0.17, 1.5, [3.2, 1.3, 0.25], [1.6, 0.25, 0.02]);
  const inner = cone(0.09, 0.75, [1.2, 2.2, 4.0], [0.2, 0.4, 2.0]);
  const jets = [-0.55, 0.55].map((x) => {
    const jet = new THREE.Group();
    jet.add(new THREE.Mesh(outer, mat), new THREE.Mesh(inner, mat));
    jet.position.x = x;
    group.add(jet);
    return jet;
  });
  group.visible = false;

  return {
    group,
    update(s, rush) {
      group.visible = rush > 0.03;
      group.position.set(s.x, s.car === 'suv' ? 0.52 : 0.44, s.z + s.hl + 0.06);
      group.rotation.y = -s.vx * 0.022;
      jets.forEach((jet, i) => {
        const flicker = 0.85 + 0.2 * Math.sin(s.time * 67 + i * 2) + 0.12 * Math.sin(s.time * 131 + i * 5);
        jet.scale.set(0.8 + rush * 0.3, 0.8 + rush * 0.3, rush * flicker);
      });
    },
  };
}
