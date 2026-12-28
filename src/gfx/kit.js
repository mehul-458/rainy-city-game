// Instanced scenery: parts are collected per 80 m chunk, built once and shared
// between the copies of the block that make the road endless.
import * as THREE from 'three';
import { PERIOD, CHUNK, COPIES } from '../config.js';

export function createKit() {
  const buckets = new Map(), meshes = [], ground = [];
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  let total = 0;

  // one copy of a part: position, scale, yaw, flat colour, pbr tint, emission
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

  // parts: name -> [geometry, flat material, full material, casts a shadow]
  function finish(parts, noShadow) {
    const templates = [];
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
    for (const k of COPIES) for (const t of templates) copy(t, t.mesh, k);
  }

  function copy(data, source, k) {
    const m = new THREE.InstancedMesh(source.geometry, data.flat, source.count);
    m.instanceMatrix = source.instanceMatrix;
    m.instanceColor = data.color;
    m.boundingSphere = source.boundingSphere;
    m.position.z = k * PERIOD;
    m.userData = data;
    group.add(m);
    meshes.push(m);
    total += source.count;
  }

  // a whole-period set of big blocks, without chunks
  function layer(geometry, list, color, tint, flat, full) {
    const mesh = new THREE.InstancedMesh(geometry, flat, list.length);
    const tints = new Float32Array(list.length * 3);
    const tc = new THREE.Color(tint), fc = new THREE.Color(color);
    list.forEach((b, i) => {
      dummy.position.set(b.x, b.y ?? b.h / 2, b.z); dummy.rotation.set(0, b.ry || 0, 0); dummy.scale.set(b.d, b.h, b.w); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, fc);
      tc.toArray(tints, i * 3);
    });
    mesh.computeBoundingSphere();
    const data = { name: 'layer', zMin: -PERIOD, zMax: 0, flat, full, cast: false, color: mesh.instanceColor, tint: new THREE.InstancedBufferAttribute(tints, 3) };
    for (const k of COPIES) copy(data, mesh, k);
  }

  function addGround(mesh, flat, full) {
    mesh.userData = { flat, full };
    mesh.material = flat;
    mesh.receiveShadow = true;
    ground.push(mesh);
    group.add(mesh);
  }

  // Depth layers: small parts are drawn near the car, big shapes much further.
  let small = new Set();
  function cull(camZ, reach = 340, noSmall = false) {
    for (const m of meshes) {
      const u = m.userData;
      const isSmall = small.has(u.name);
      const far = isSmall ? Math.min(110, reach) : reach;
      m.visible = !(isSmall && noSmall) && m.position.z + u.zMax > camZ - far && m.position.z + u.zMin < camZ + 45;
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

  return {
    group, ground, put, finish, layer, addGround, cull, setLevel,
    set small(names) { small = new Set(names); },
    get copies() { return total; },
  };
}
