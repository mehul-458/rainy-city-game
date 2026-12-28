// Draws a frame at any LEVEL from 1 to 9. LEVEL 0 is the untouched base scene.
import * as THREE from 'three';
import { buildCity } from './city.js';
import { makeTextures, makeSignAtlas } from './textures.js';
import { createLighting } from './lighting.js';
import { createWeather } from './weather.js';
import { G, patch } from './materials.js';
import * as P from './passes.js';
import { detailedCar } from '../cars.js';

const PLAYER_COLOR = 0xb3120f;

export const QUALITY = {
  high: { scale: 1.25, msaa: 2, shadow: 1024, nightShadows: true, lights: 8, refl: 0.4, vol: 16, volDiv: 2, ao: true, motion: true, bloom: 5, rain: 2400, tex: 512, reach: 260 },
  medium: { scale: 1, msaa: 0, shadow: 1024, nightShadows: false, lights: 4, refl: 0.3, vol: 10, volDiv: 4, ao: false, motion: false, bloom: 4, rain: 1400, tex: 512, reach: 200 },
  low: { scale: 0.85, msaa: 0, shadow: 512, nightShadows: false, lights: 0, refl: 0.22, vol: 0, volDiv: 4, ao: false, motion: false, bloom: 4, rain: 600, tex: 256, reach: 170 },
};

function carMaterials(color, tex) {
  const flat = (c, extra) => patch(new THREE.MeshLambertMaterial({ color: c, ...extra }), {});
  const std = (o, opts = {}) => patch(new THREE.MeshStandardMaterial(o), opts);
  return {
    flat: {
      paint: flat(color), glass: flat(0x2a3138), trim: flat(0x1c1c1e), tyre: flat(0x141414), rim: flat(0x8d9196),
      head: flat(0xf5f0dc), tail: flat(0xaa2222), plate: flat(0xd8d8d0),
    },
    pbr: {
      paint: patch(new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }), { paint: true }),
      glass: std({ color: 0x0b1118, roughness: 0.06 }),
      trim: std({ color: 0x17181a, roughness: 0.55, normalMap: tex.metal.normalMap }),
      tyre: std({ color: 0x0c0c0d, roughness: 0.88 }),
      rim: std({ color: 0xb8bcc2, roughness: 0.28, metalness: 1 }),
      head: std({ color: 0xcfd4d8, roughness: 0.1, emissive: 0xfff0d0, emissiveIntensity: 0 }),
      tail: std({ color: 0x4a0606, roughness: 0.15, emissive: 0xff1408, emissiveIntensity: 0 }),
      plate: std({ color: 0xc9c9c0, roughness: 0.4, emissive: 0xfff2da, emissiveIntensity: 0 }),
    },
  };
}

export function createPipeline(renderer, layout, qualityName) {
  const Q = QUALITY[qualityName];
  const scene = new THREE.Scene();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = makeTextures(Q.tex, aniso);
  const city = buildCity(layout, tex, makeSignAtlas(), qualityName === 'low');
  scene.add(city.group);
  const lighting = createLighting(renderer, scene, city.lights, Q);
  const weather = createWeather(scene, Q.rain);

  // cars
  const sets = new Map();
  const materialsFor = (color) => {
    if (!sets.has(color)) sets.set(color, carMaterials(color, tex));
    return sets.get(color);
  };
  // one model per shape; other colours are clones that share its geometry
  const models = new Map();
  const makeCar = (color, truck) => {
    const m = materialsFor(color);
    if (!models.has(truck)) {
      const model = detailedCar(m.pbr, truck);
      model.children.forEach((o) => { o.userData.part = Object.keys(m.pbr).find((k) => m.pbr[k] === o.material); });
      models.set(truck, model);
    }
    const g = models.get(truck).clone();
    g.traverse((o) => {
      if (!o.isMesh) return;
      o.userData = { part: o.userData.part };
      o.material = m.pbr[o.userData.part];
      o.userData.full = o.material;
      o.userData.flat = m.flat[o.userData.part];
      o.layers.enable(2);
      o.userData.prev = new THREE.Matrix4();
    });
    scene.add(g);
    return g;
  };
  const player = makeCar(PLAYER_COLOR, false);
  player.traverse((o) => { o.userData.isPlayer = true; });
  const traffic = [], carCache = new Map();
  let level = 9;
  // tail and head lamp glow; the player's tail lamps flare when braking
  function lamps(set, l, braking = false) {
    const mine = set === sets.get(PLAYER_COLOR);
    set.pbr.tail.emissiveIntensity = l >= 6 ? (braking ? 5 : mine ? 1.3 : 2) : braking ? 2 : 0;
    set.pbr.head.emissiveIntensity = l >= 6 ? 3 : 0;
    set.pbr.plate.emissiveIntensity = l >= 6 ? 0.18 : 0;
  }
  const dressCar = (g) => g.traverse((o) => { if (o.isMesh) o.material = level >= 2 ? o.userData.full : o.userData.flat; });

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
    city.ground.forEach((m) => { m.visible = false; });
    city.cull(camera.position.z, 100, true);
    weather.setLevel(0);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(targets.refl);
    renderer.render(scene, mirror);
    renderer.shadowMap.autoUpdate = true;
    weather.setLevel(level);
    city.ground.forEach((m) => { m.visible = true; });
    city.cull(camera.position.z, Q.reach);
    G.uAOOn.value = ao;
  }

  function renderAO(camera) {
    camera.layers.set(0);
    scene.overrideMaterial = mats.normal;
    renderer.setClearColor(0x8080ff, 1);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(targets.pre);
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true;
    scene.overrideMaterial = null;
    renderer.setClearColor(0x000000, 1);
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
  scene.traverse((o) => {
    if (o.isMesh && o.userData.prev) hookVelocity(o);
  });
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

  function setLevel(l) {
    level = l;
    city.setLevel(l);
    lighting.setLevel(l);
    weather.setLevel(l);
    dressCar(player);
    traffic.forEach((t) => dressCar(t.mesh));
    G.uWet.value = l >= 5 ? 1 : 0;
    G.uRipple.value = l >= 8 ? 1 : 0;
    G.uEmit.value = l >= 6 ? 1 : 0;
    G.uContact.value = l >= 4 ? 1 : 0;
    for (const set of sets.values()) lamps(set, l);
  }

  function syncCars(sim) {
    lamps(sets.get(PLAYER_COLOR), level, sim.braking);
    player.position.set(sim.x, 0, sim.z);
    player.rotation.set(sim.braking && sim.speed > 7 ? -0.018 : 0, -sim.vx * 0.022, sim.crashed ? 0 : sim.vx * 0.005);
    const cars = G.uCars.value;
    let n = 0;
    cars[n++].set(sim.x, sim.z, 0.95, 2.2);
    sim.traffic.forEach((c, i) => {
      const key = `${c.truck}-${c.color}`;
      if (!traffic[i] || traffic[i].key !== key) {
        if (traffic[i]) scene.remove(traffic[i].mesh);
        const mesh = makeCar(c.color, c.truck);
        mesh.traverse((o) => { if (o.isMesh) hookVelocity(o); });
        traffic[i] = { key, mesh, active: false };
        dressCar(mesh);
        if (level >= 6) { const s = sets.get(c.color).pbr; s.tail.emissiveIntensity = 3.6; s.head.emissiveIntensity = 7; }
      }
      const t = traffic[i];
      t.mesh.visible = c.active;
      t.mesh.position.set(c.x, 0, c.z);
      if (c.active && !t.active) t.fresh = true;
      t.active = c.active;
      if (c.active && n < cars.length) cars[n++].set(c.x, c.z + (c.truck ? 0.1 : 0), c.truck ? 1.15 : 0.95, c.truck ? 3.4 : 2.2);
    });
    while (n < cars.length) cars[n++].set(0, 99999, 0.1, 0.1);
  }

  // info.debugAO shows the occlusion buffer alone
  function render(sim, camera, info = {}) {
    if (!targets) allocate();
    G.uTime.value = sim.time;
    syncCars(sim);
    lighting.update(sim, camera);
    weather.update(sim);
    camera.updateMatrixWorld();

    const useAO = level >= 4 && Q.ao;
    city.cull(camera.position.z, Q.reach);
    G.uAOOn.value = 0;
    if (useAO) renderAO(camera);
    const useRefl = level >= 5;
    G.uAOOn.value = useAO ? 1 : 0;
    if (useRefl) renderReflection(camera);
    G.uReflOn.value = useRefl ? 1 : 0;
    G.uRefl.value = targets.refl.texture;

    camera.layers.set(0); camera.layers.enable(1);
    renderer.setRenderTarget(targets.main);
    renderer.render(scene, camera);
    let color = targets.main;

    if (level >= 7 && Q.vol) color = renderVolumetric(camera, sim, color);

    // keep the previous camera valid when the looping road wraps around
    curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (sim.wraps !== prevWraps) {
      prevVP.multiply(new THREE.Matrix4().makeTranslation(0, 0, -240));
      scene.traverse((o) => { if (o.userData.prev) o.userData.prev.elements[14] += 240; });
      prevWraps = sim.wraps;
    }
    const useMotion = level >= 8 && Q.motion;
    const needVel = useMotion || level >= 9;
    traffic.forEach((t) => {
      if (t.fresh) { t.mesh.updateMatrixWorld(true); t.mesh.traverse((o) => { if (o.isMesh) o.userData.prev.copy(o.matrixWorld); }); t.fresh = false; }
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
    scene.traverse((o) => { if (o.userData.prev) o.userData.prev.copy(o.matrixWorld); });

    const bloom = level >= 6 ? renderBloom(color) : null;
    const f = mats.final.uniforms;
    f.tInput.value = color.texture;
    f.uTexel.value.set(1 / color.width, 1 / color.height);
    f.uAA.value = Q.msaa ? 0 : 1;
    f.tBloom.value = bloom ? bloom.texture : null;
    f.tVel.value = targets.vel.texture;
    f.tAO.value = targets.aoOut.texture;
    f.uBloom.value = bloom ? 0.055 : 0;
    f.uExposure.value = lighting.preset.exposure;
    f.uMode.value = level >= 9 ? 2 : level >= 3 ? 1 : 0;
    f.uGrade.value = level >= 9 ? 1 : 0;
    f.uFrame.value = Math.round(sim.time * 60);
    f.uDebugAO.value = info.debugAO ? 1 : 0;
    camera.layers.set(0); camera.layers.enable(1);
    P.blit(renderer, mats.final, null);
  }

  function dispose() {
    weather.dispose();
    lighting.dispose();
    if (targets) Object.values(targets).flat().forEach((t) => t.dispose());
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const t of Object.values(tex)) { t.map.dispose(); t.normalMap.dispose(); t.orm.dispose(); }
    targets = null;
  }

  return { setLevel, render, resize: allocate, dispose, copies: city.copies, quality: qualityName };
}
