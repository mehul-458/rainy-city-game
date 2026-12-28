// Draws a frame at any LEVEL from 1 to 9. LEVEL 0 is the untouched base scene.
import * as THREE from 'three';
import { buildCity } from './city.js';
import { buildNature } from './nature.js';
import { PLACE_LOOK } from './places.js';
import { makeTextures, makeSignAtlas } from './textures.js';
import { createLighting } from './lighting.js';
import { createWeather } from './weather.js';
import { G, patch } from './materials.js';
import * as P from './passes.js';
import { buildModel, PART_COLORS } from '../vehicles.js';
import { createCockpit, createFlames } from '../rig.js';
import { CARS, VEHICLES } from '../catalog.js';
import { TRAFFIC_COLORS } from '../sim.js';

const POLICE_COLOR = 0x121a30;

// High used to cost more than twice as much: it now smooths edges in the last
// pass instead of multisampling, and redraws the mirror every second frame.
export const QUALITY = {
  high: { scale: 1, msaa: 0, shadow: 1024, dayShadows: true, nightShadows: true, lights: 6, refl: 0.35, reflEvery: 2, vol: 12, volDiv: 4, ao: true, motion: true, bloom: 5, rain: 1800, tex: 512, reach: 220 },
  medium: { scale: 1, msaa: 0, shadow: 1024, dayShadows: true, nightShadows: false, lights: 4, refl: 0.3, reflEvery: 2, vol: 10, volDiv: 4, ao: false, motion: false, bloom: 4, rain: 1400, tex: 512, reach: 200 },
  low: { scale: 0.85, msaa: 0, shadow: 512, dayShadows: false, nightShadows: false, lights: 0, refl: 0.22, reflEvery: 3, vol: 0, volDiv: 4, ao: false, motion: false, bloom: 4, rain: 600, tex: 256, reach: 170 },
};

// painted textures are slow to make, so keep them when the quality changes
const textureCache = new Map();
function texturesFor(size, aniso) {
  if (!textureCache.has(size)) textureCache.set(size, { tex: makeTextures(size, aniso), atlas: makeSignAtlas() });
  return textureCache.get(size);
}

// one material per part, shared by every vehicle; paint is one per colour
function carMaterials(tex) {
  const flat = (c) => patch(new THREE.MeshLambertMaterial({ color: c }), {});
  const std = (o) => patch(new THREE.MeshStandardMaterial(o), {});
  const lamp = (color, emissive) => std({ color, roughness: 0.15, emissive, emissiveIntensity: 0 });
  const part = (name, full) => ({ flat: flat(PART_COLORS[name]), full });
  const shared = {
    glass: part('glass', std({ color: 0x0b1118, roughness: 0.06 })),
    trim: part('trim', std({ color: 0x17181a, roughness: 0.55, normalMap: tex.metal.normalMap })),
    tyre: part('tyre', std({ color: 0x0c0c0d, roughness: 0.88 })),
    rim: part('rim', std({ color: 0xb8bcc2, roughness: 0.28, metalness: 1 })),
    head: part('head', lamp(0xcfd4d8, 0xfff0d0)),
    tail: part('tail', lamp(0x4a0606, 0xff1408)),
    plate: part('plate', std({ color: 0xc9c9c0, roughness: 0.4 })),
    green: part('green', std({ color: 0x14612c, roughness: 0.4 })),
    yellow: part('yellow', std({ color: 0xe8b60c, roughness: 0.45 })),
    white: part('white', std({ color: 0xd6d6d0, roughness: 0.4 })),
    cargo: part('cargo', std({ color: 0x77797e, roughness: 0.6, metalness: 0.2 })),
    red: part('red', lamp(0x5a0808, 0xff1010)),
    blue: part('blue', lamp(0x081468, 0x2050ff)),
  };
  const playerLamps = { head: part('head', lamp(0xcfd4d8, 0xfff0d0)), tail: part('tail', lamp(0x4a0606, 0xff1408)) };
  const paints = new Map();
  const paint = (color, player) => {
    const key = `${color}-${player}`;
    if (!paints.has(key)) {
      const full = player
        ? patch(new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }), { paint: true })
        : std({ color, roughness: 0.3, metalness: 0.15 });
      paints.set(key, { flat: flat(color), full });
    }
    return paints.get(key);
  };
  return { shared, playerLamps, paint };
}

export function createPipeline(renderer, layout, qualityName, startPlace = 'rain') {
  const Q = QUALITY[qualityName];
  const scene = new THREE.Scene();
  const { tex, atlas } = texturesFor(Q.tex, renderer.capabilities.getMaxAnisotropy());
  atlas.userData.asphalt = tex.asphalt;
  const lighting = createLighting(renderer, scene, Q);
  const weather = createWeather(scene, Q.rain);
  let level = 9, place = startPlace, land = null, frame = 0, mirrorStale = true;

  // scenery is built the first time a place is visited
  const lands = new Map();
  function landFor(kind) {
    if (!lands.has(kind)) {
      const noShadow = qualityName === 'low';
      const built = kind === 'city' ? buildCity(layout, tex, atlas, noShadow) : buildNature(kind, atlas, noShadow);
      scene.add(built.group);
      lands.set(kind, built);
    }
    return lands.get(kind);
  }

  // vehicles: one model per shape; every car on the road is a clone of it
  const materials = carMaterials(tex);
  const models = new Map(), movers = new Set();
  function makeCar(kind, color, isPlayer) {
    if (!models.has(kind)) models.set(kind, buildModel(kind));
    const g = models.get(kind).clone();
    for (const o of g.children) {
      const part = o.userData.part;
      const set = part === 'paint' ? materials.paint(color, isPlayer) : (isPlayer && materials.playerLamps[part]) || materials.shared[part];
      o.userData = { part, full: set.full, flat: set.flat, prev: new THREE.Matrix4(), isPlayer };
      o.material = level >= 2 ? set.full : set.flat;
      o.layers.enable(2);
      hookVelocity(o);
      movers.add(o);
    }
    scene.add(g);
    return g;
  }
  const players = new Map();
  const slots = [], pool = new Map();
  let police = null;

  const cockpit = createCockpit();
  cockpit.group.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.prev = new THREE.Matrix4();
    o.userData.isPlayer = true;
    o.layers.enable(2);
    hookVelocity(o);
    movers.add(o);
  });
  const flames = createFlames();
  flames.group.traverse((o) => o.layers.set(1));
  scene.add(cockpit.group, flames.group);

  // targets
  let targets = null;
  const size = new THREE.Vector2();
  function allocate() {
    renderer.getDrawingBufferSize(size);
    const w = size.x, h = size.y, hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    if (targets) Object.values(targets).flat().forEach((t) => t.dispose());
    const depthRT = (dw, dh, opts) => {
      const t = P.rt(dw, dh, { depthBuffer: true, ...opts });
      t.depthTexture = new THREE.DepthTexture(Math.max(1, dw), Math.max(1, dh), THREE.UnsignedIntType);
      return t;
    };
    targets = {
      main: depthRT(w, h, { samples: Q.msaa }),
      pre: depthRT(hw, hh),
      ao: P.rt(hw, hh), aoBlur: P.rt(hw, hh), aoOut: P.rt(hw, hh),
      refl: P.rt(Math.ceil(w * Q.refl), Math.ceil(h * Q.refl), {
        depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      }),
      vol: P.rt(Math.ceil(w / Q.volDiv), Math.ceil(h / Q.volDiv)), volBlur: P.rt(Math.ceil(w / Q.volDiv), Math.ceil(h / Q.volDiv)), volOut: P.rt(Math.ceil(w / Q.volDiv), Math.ceil(h / Q.volDiv)),
      comp: P.rt(w, h), mb: P.rt(w, h),
      vel: P.rt(w, h, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
      bloom: Array.from({ length: Q.bloom }, (_, i) => P.rt(w >> (i + 1), h >> (i + 1))),
    };
    G.uRes.value.set(w, h);
  }

  const mats = {
    gtao: P.gtaoPass(), blur: P.blurPass(), down: P.downPass(), up: P.upPass(), add: P.addPass(),
    vol: Q.vol ? P.volumetricPass(Q.vol) : null, motion: P.motionPass(), final: P.finalPass(),
    normal: new THREE.MeshNormalMaterial(),
  };
  const noise = P.blueNoise(64);
  const velMat = new THREE.ShaderMaterial({
    uniforms: { uPrevModel: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uPlayer: { value: 0 }, tDepth: { value: null }, uRes: G.uRes },
    vertexShader: `uniform mat4 uPrevModel, uPrevVP; varying vec4 vNow; varying vec4 vPrev;
      void main(){ vNow = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vPrev = uPrevVP * uPrevModel * vec4(position, 1.0); gl_Position = vNow; }`,
    fragmentShader: `uniform float uPlayer; uniform sampler2D tDepth; uniform vec2 uRes; varying vec4 vNow; varying vec4 vPrev;
      void main(){
        if (gl_FragCoord.z > texture2D(tDepth, gl_FragCoord.xy / uRes).x + 0.00012) discard;
        vec2 v = (vNow.xy / vNow.w - vPrev.xy / vPrev.w) * 0.5;
        gl_FragColor = vec4(v, uPlayer > 0.5 ? 2.0 : 1.0, 1.0);
      }`,
  });
  const prevVP = new THREE.Matrix4(), curVP = new THREE.Matrix4();
  let prevWraps = 0;

  const mirror = new THREE.PerspectiveCamera();
  const fwd = new THREE.Vector3(), target = new THREE.Vector3();
  function renderReflection(camera) {
    camera.updateMatrixWorld();
    mirror.position.copy(camera.position); mirror.position.y *= -1;
    camera.getWorldDirection(fwd);
    target.copy(camera.position).add(fwd); target.y *= -1;
    mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion); mirror.up.y *= -1;
    mirror.lookAt(target);
    mirror.far = camera.far;
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirror.updateMatrixWorld();
    mirror.layers.set(0); mirror.layers.enable(1);
    G.uReflMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
    const ao = G.uAOOn.value;
    G.uAOOn.value = 0; G.uReflOn.value = 0;
    land.ground.forEach((m) => { m.visible = false; });
    land.cull(camera.position.z, 100, true);
    weather.setLevel(0);
    const inside = cockpit.group.visible;
    cockpit.group.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(targets.refl);
    renderer.render(scene, mirror);
    renderer.shadowMap.autoUpdate = true;
    weather.setLevel(level, look().weather);
    cockpit.group.visible = inside;
    land.ground.forEach((m) => { m.visible = true; });
    land.cull(camera.position.z, Q.reach);
    G.uAOOn.value = ao;
  }

  function renderAO(camera) {
    camera.layers.set(0);
    land.cull(camera.position.z, 90, true);      // occlusion only matters close by
    scene.overrideMaterial = mats.normal;
    renderer.setClearColor(0x8080ff, 1);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(targets.pre);
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true;
    scene.overrideMaterial = null;
    renderer.setClearColor(0x000000, 1);
    land.cull(camera.position.z, Q.reach);
    const g = mats.gtao.uniforms;
    g.tDepth.value = targets.pre.depthTexture; g.tNormal.value = targets.pre.texture;
    g.uTexel.value.set(1 / targets.ao.width, 1 / targets.ao.height);
    g.uInvProj.value.copy(camera.projectionMatrixInverse);
    g.uProjY.value = camera.projectionMatrix.elements[5];
    P.blit(renderer, mats.gtao, targets.ao);
    const b = mats.blur.uniforms;
    b.tInput.value = targets.ao.texture; b.uDir.value.set(1 / targets.ao.width, 0); P.blit(renderer, mats.blur, targets.aoBlur);
    b.tInput.value = targets.aoBlur.texture; b.uDir.value.set(0, 1 / targets.ao.height); P.blit(renderer, mats.blur, targets.aoOut);
    G.uAOTex.value = targets.aoOut.texture;
  }

  function renderVolumetric(camera, sim, input) {
    const v = mats.vol.uniforms;
    v.tDepth.value = targets.main.depthTexture;
    v.uInvProj.value.copy(camera.projectionMatrixInverse);
    v.uCamWorld.value.copy(camera.matrixWorld);
    v.tNoise.value = noise;
    v.uCar.value.set(sim.x, 0, sim.z);
    v.uTime.value = sim.time;
    P.blit(renderer, mats.vol, targets.vol);
    const b = mats.blur.uniforms;
    b.tInput.value = targets.vol.texture; b.uDir.value.set(1 / targets.vol.width, 0); P.blit(renderer, mats.blur, targets.volBlur);
    b.tInput.value = targets.volBlur.texture; b.uDir.value.set(0, 1 / targets.vol.height); P.blit(renderer, mats.blur, targets.volOut);
    mats.add.uniforms.tInput.value = input.texture;
    mats.add.uniforms.tVol.value = targets.volOut.texture;
    P.blit(renderer, mats.add, targets.comp);
    return targets.comp;
  }

  function renderVelocity(camera) {
    velMat.uniforms.tDepth.value = targets.main.depthTexture;
    velMat.uniforms.uPrevVP.value.copy(prevVP);
    camera.layers.set(2);
    scene.overrideMaterial = velMat;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(targets.vel);
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, camera);
    renderer.setClearColor(0x000000, 1);
    renderer.shadowMap.autoUpdate = true;
    scene.overrideMaterial = null;
  }
  function hookVelocity(o) {
    o.onBeforeRender = (r, s, c, g, material) => {
      if (material !== velMat) return;
      velMat.uniforms.uPrevModel.value.copy(o.userData.prev);
      velMat.uniforms.uPlayer.value = o.userData.isPlayer ? 1 : 0;
      velMat.uniformsNeedUpdate = true;
    };
  }

  function renderBloom(source) {
    const d = mats.down.uniforms;
    let src = source;
    targets.bloom.forEach((t, i) => {
      d.tInput.value = src.texture;
      d.uTexel.value.set(1 / src.width, 1 / src.height);
      d.uThreshold.value = i === 0 ? 1.0 : 0;
      P.blit(renderer, mats.down, t);
      src = t;
    });
    const u = mats.up.uniforms;
    for (let i = targets.bloom.length - 1; i > 0; i--) {
      u.tInput.value = targets.bloom[i].texture;
      u.uTexel.value.set(1 / targets.bloom[i].width, 1 / targets.bloom[i].height);
      u.uWeight.value = 0.85;
      P.blit(renderer, mats.up, targets.bloom[i - 1], false);
    }
    return targets.bloom[0];
  }

  const look = () => PLACE_LOOK[place];
  function dress() {
    lighting.setLevel(level, place, land.lights);
    weather.setLevel(level, look().weather);
    land.setLevel(level);
    for (const o of movers) if (o.userData.full) o.material = level >= 2 ? o.userData.full : o.userData.flat;
    G.uWet.value = look().wet && level >= 5 ? 1 : 0;
    G.uRipple.value = look().wet && level >= 8 ? 1 : 0;
    G.uEmit.value = level >= 6 ? look().emit : 0;
    G.uContact.value = level >= 4 ? 1 : 0;
    mirrorStale = true;
    renderer.shadowMap.needsUpdate = true;
  }
  function setLevel(l) { level = l; dress(); }
  function setPlace(name) {
    place = name;
    land = landFor(look().scenery);
    for (const other of lands.values()) other.group.visible = other === land;
    dress();
  }

  function syncCars(sim, info) {
    const night = lighting.night, dim = level >= 6;
    const { tail, head } = materials.shared;
    tail.full.emissiveIntensity = !dim ? 0 : night ? 3.6 : 1;
    head.full.emissiveIntensity = !dim ? 0 : night ? 7 : look().emit > 0.5 ? 2 : 0;
    const mine = materials.playerLamps;
    mine.tail.full.emissiveIntensity = sim.braking ? (dim ? 5 : 2) : !dim ? 0 : night ? 1.3 : 0.4;
    mine.head.full.emissiveIntensity = night ? 3 : 0;

    if (!players.has(sim.car)) players.set(sim.car, makeCar(sim.car, CARS[sim.car].color, true));
    for (const [name, g] of players) g.visible = name === sim.car && info.view !== 'cockpit';
    const player = players.get(sim.car);
    player.position.set(sim.x, 0, sim.z);
    player.rotation.set(sim.braking && sim.speed > 7 ? -0.018 : 0, -sim.vx * 0.022, sim.crashed ? 0 : sim.vx * 0.005);
    cockpit.group.visible = info.view === 'cockpit';
    cockpit.update(sim);
    flames.update(sim, info.rush || 0);

    const cars = G.uCars.value;
    let n = 0;
    cars[n++].set(sim.x, sim.z, sim.hw, sim.hl);
    sim.traffic.forEach((c, i) => {
      let slot = slots[i];
      if (c.active) {
        const key = `${c.kind}-${c.color}`;
        if (!slot || slot.key !== key) {
          if (slot) { slot.mesh.visible = false; pool.get(slot.key).push(slot.mesh); }
          if (!pool.has(key)) pool.set(key, []);
          slot = slots[i] = { key, mesh: pool.get(key).pop() || makeCar(c.kind, c.color, false), fresh: true };
        }
        if (!slot.active) slot.fresh = true;
        slot.mesh.position.set(c.x, 0, c.z);
        slot.mesh.rotation.y = c.dir < 0 ? Math.PI : 0;
        if (n < cars.length) cars[n++].set(c.x, c.z, c.hw, c.hl);
      }
      if (slot) { slot.active = c.active; slot.mesh.visible = c.active; }
    });
    while (n < cars.length) cars[n++].set(0, 99999, 0.1, 0.1);

    if (sim.mode === 'police') {
      if (!police) police = makeCar('police', POLICE_COLOR, false);
      police.visible = true;
      police.position.set(sim.policeX, 0, sim.z + sim.policeBack);
      const blink = Math.floor(sim.time * 6) % 2;
      materials.shared.red.full.emissiveIntensity = blink ? 7 : 0.3;
      materials.shared.blue.full.emissiveIntensity = blink ? 0.3 : 9;
    } else if (police) police.visible = false;
  }

  // info: { view, rush, debugAO }
  function render(sim, camera, info = {}) {
    if (!targets) allocate();
    frame++;
    G.uTime.value = sim.time;
    G.uTwoWay.value = sim.mode === 'twoway' ? 1 : 0;
    syncCars(sim, info);
    lighting.update(sim, camera);
    weather.update(sim);
    camera.updateMatrixWorld();

    // keep the previous camera and mirror valid when the looping road wraps around
    const wrapped = sim.wraps !== prevWraps;
    if (wrapped) {
      const shift = new THREE.Matrix4().makeTranslation(0, 0, -240);
      prevVP.multiply(shift);
      G.uReflMatrix.value.multiply(shift);
      for (const o of movers) o.userData.prev.elements[14] += 240;
      prevWraps = sim.wraps;
    }

    const useAO = level >= 4 && Q.ao;
    land.cull(camera.position.z, Q.reach);
    G.uAOOn.value = 0;
    renderer.shadowMap.autoUpdate = false;
    if (useAO) renderAO(camera);
    const useRefl = level >= 5 && look().wet;
    G.uAOOn.value = useAO ? 1 : 0;
    if (useRefl && (mirrorStale || frame % Q.reflEvery === 0)) { renderReflection(camera); mirrorStale = false; }
    G.uReflOn.value = useRefl ? 1 : 0;
    G.uRefl.value = targets.refl.texture;

    camera.layers.set(0); camera.layers.enable(1);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(targets.main);
    // faint moonlight shadows can be redrawn every other frame; sun shadows cannot
    if (!lighting.night || wrapped || frame % 2 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    let color = targets.main;

    if (level >= 7 && Q.vol && lighting.night) color = renderVolumetric(camera, sim, color);

    curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const useMotion = level >= 8 && Q.motion;
    const needVel = useMotion || level >= 9;
    slots.forEach((t) => {
      if (t.fresh) { t.mesh.updateMatrixWorld(true); for (const o of t.mesh.children) o.userData.prev.copy(o.matrixWorld); t.fresh = false; }
    });
    if (needVel) renderVelocity(camera);
    if (useMotion) {
      const m = mats.motion.uniforms;
      m.tDepth.value = targets.main.depthTexture; m.tInput.value = color.texture; m.tVel.value = targets.vel.texture;
      m.uInvProj.value.copy(camera.projectionMatrixInverse); m.uCamWorld.value.copy(camera.matrixWorld);
      m.uPrevVP.value.copy(prevVP);
      P.blit(renderer, mats.motion, targets.mb);
      color = targets.mb;
    }
    prevVP.copy(curVP);
    for (const o of movers) o.userData.prev.copy(o.matrixWorld);

    const bloom = level >= 6 ? renderBloom(color) : null;
    const f = mats.final.uniforms;
    f.tInput.value = color.texture;
    f.uTexel.value.set(1 / color.width, 1 / color.height);
    f.uAA.value = Q.msaa ? 0 : 1;
    f.tBloom.value = bloom ? bloom.texture : null;
    f.tVel.value = targets.vel.texture;
    f.tAO.value = targets.aoOut.texture;
    f.uBloom.value = bloom ? look().bloom : 0;
    f.uExposure.value = lighting.preset.exposure;
    f.uMode.value = level >= 9 ? 2 : level >= 3 ? 1 : 0;
    f.uGrade.value = level >= 9 ? 1 : 0;
    f.uFrame.value = Math.round(sim.time * 60);
    f.uDebugAO.value = info.debugAO ? 1 : 0;
    camera.layers.set(0); camera.layers.enable(1);
    P.blit(renderer, mats.final, null);
    renderer.shadowMap.autoUpdate = true;
  }

  // build every vehicle shape and compile the shaders before the first frame
  function prepare(camera) {
    for (const kind of Object.keys(VEHICLES)) {
      const key = `${kind}-${TRAFFIC_COLORS[0]}`;
      if (!pool.has(key)) pool.set(key, []);
      const mesh = makeCar(kind, TRAFFIC_COLORS[0], false);
      mesh.visible = false;
      pool.get(key).push(mesh);
    }
    camera.layers.set(0); camera.layers.enable(1);
    renderer.compile(scene, camera);
  }

  setPlace(startPlace);

  function dispose() {
    weather.dispose();
    lighting.dispose();
    if (targets) Object.values(targets).flat().forEach((t) => t.dispose());
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    targets = null;
  }

  return { setLevel, setPlace, prepare, render, resize: allocate, dispose, get copies() { return land.copies; }, quality: qualityName };
}
