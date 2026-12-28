// LEVEL 3 and 6: sky, main light with cascaded shadows, sky environment,
// and a pool of real point lights for the brightest things.
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { PERIOD } from '../config.js';
import { G, NOISE_GLSL } from './materials.js';
import { LIGHT_COLORS } from './city.js';
import { PLACE_LOOK } from './places.js';

const rgb = (r, g, b) => new THREE.Color(r, g, b);
const WHITE = [0.8, 0.8, 0.7];

export const PRESETS = {
  flat: {
    zenith: new THREE.Color(0x9fb6c8), horizon: new THREE.Color(0x9fb6c8), glow: rgb(0, 0, 0), cloud: 0,
    sun: rgb(1, 1, 1), sunI: 1.4, dir: [-4, 10, 6], hemiI: 1.6, envI: 0, fogMode: 0, density: 0, shadow: 0, exposure: 1,
  },
  dusk: {
    zenith: rgb(0.075, 0.15, 0.42), horizon: rgb(0.34, 0.24, 0.30), glow: rgb(1.5, 0.5, 0.16), cloud: 0.35,
    sun: rgb(1.0, 0.5, 0.23), sunI: 4.2, dir: [-0.5, 0.42, 0.62], hemiI: 0, envI: 1.25, fogMode: 1, density: 0.0062, shadow: 1, exposure: 1.05,
  },
  night: {
    zenith: rgb(0.006, 0.013, 0.038), horizon: rgb(0.06, 0.047, 0.066), glow: rgb(0.09, 0.035, 0.015), cloud: 0.6,
    sun: rgb(0.38, 0.55, 1.0), sunI: 0.6, dir: [-0.35, 0.8, 0.45], hemiI: 0, envI: 3.2, fogMode: 1, density: 0.005, shadow: 1, exposure: 1.2,
  },
};

const skyShader = {
  uniforms: {
    uZenith: { value: rgb(0, 0, 0) }, uHorizon: { value: rgb(0, 0, 0) }, uGlow: { value: rgb(0, 0, 0) },
    uCloud: { value: 0 }, uTime: G.uTime,
  },
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 uZenith, uHorizon, uGlow; uniform float uCloud, uTime; varying vec3 vDir;
    ${NOISE_GLSL}
    void main(){
      vec3 d = normalize(vDir); float h = max(d.y, 0.0);
      vec3 col = mix(uHorizon, uZenith, pow(h, 0.5));
      col += uGlow * pow(max(dot(normalize(d.xz + 1e-5), vec2(-0.45, -0.89)), 0.0), 3.0) * exp(-h * 7.0);
      vec2 p = d.xz / (h + 0.18);
      float c = pnoise(p * 1.6 + vec2(uTime * 0.01, 0.0), 512.0) * 0.6 + pnoise(p * 4.7, 512.0) * 0.4;
      col = mix(col, col * 0.55 + uHorizon * 0.5, smoothstep(0.45, 0.8, c) * uCloud * smoothstep(0.02, 0.2, h));
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function createLighting(renderer, scene, quality) {
  let cityLights = [];
  const skyMat = new THREE.ShaderMaterial({ ...skyShader, side: THREE.BackSide, depthWrite: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), skyMat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.layers.set(1);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xdde8ff, 0x55504a, 1.6);
  scene.add(hemi);
  const sun = new SunLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality.shadow, quality.shadow);
  sun.shadow.camera.far = 90;
  sun.shadow.camera.near = 1;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const pool = [];
  for (let i = 0; i < quality.lights; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 22, 2);
    pool.push(l);
    scene.add(l);
  }
  const head = new THREE.SpotLight(0xfff1d8, 0, 65, 0.52, 0.75, 2);
  head.visible = false;
  scene.add(head, head.target);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envs = {};
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));

  function applySky(p) {
    const u = skyMat.uniforms;
    u.uZenith.value.copy(p.zenith); u.uHorizon.value.copy(p.horizon); u.uGlow.value.copy(p.glow); u.uCloud.value = p.cloud;
  }

  let preset = PRESETS.flat, night = false;
  function setLevel(level, place = 'rain', lamps = []) {
    const look = PLACE_LOOK[place];
    cityLights = lamps;
    night = !!look.lamps && level >= 6;
    const name = level < 3 ? 'flat' : look.preset ? place : level >= 6 ? 'night' : 'dusk';
    preset = name === place ? look.preset : PRESETS[name];
    if (name === 'flat') preset = { ...PRESETS.flat, zenith: new THREE.Color(look.flatSky), horizon: new THREE.Color(look.flatSky) };
    applySky(preset);
    if (preset.envI && !envs[name]) envs[name] = pmrem.fromScene(envScene, 0, 1, 100).texture;
    scene.environment = preset.envI ? envs[name] : null;
    scene.environmentIntensity = preset.envI;
    hemi.intensity = preset.hemiI;
    hemi.visible = preset.hemiI > 0;
    sun.color.copy(preset.sun);
    sun.intensity = preset.sunI;
    sun.position.set(...preset.dir).normalize();
    sun.shadow.intensity = preset.shadow;
    G.uFogMode.value = preset.fogMode;
    G.uFogColor.value.copy(preset.horizon);
    G.uFogDensity.value = preset.density;
    for (const l of pool) l.visible = night;
    sun.castShadow = night ? quality.nightShadows : quality.dayShadows;
    G.uLamp.value = night ? 22 : 0;
    head.visible = night;
  }

  const cand = [], spare = [];
  let used = 0;
  const byDistance = (a, b) => a.d - b.d;
  function update(sim, camera) {
    sky.position.copy(camera.position);
    if (!head.visible) return;
    head.position.set(sim.x, 0.8, sim.z - sim.hl);
    head.target.position.set(sim.x + sim.vx * 0.4, 0.0, sim.z - 20);
    head.intensity = 150;

    if (!pool.length) return;

    // nearest lights around a point just ahead; the weight reaches zero at the
    // first light that does not fit, so nothing pops in or out
    const fx = sim.x * 0.5, fz = sim.z - 20;
    used = 0;
    const push = (x, y, z, color, intensity) => {
      const d = Math.hypot(x - fx, z - fz);
      if (d >= 60) return;
      const c = spare[used] || (spare[used] = {});
      c.x = x; c.y = y; c.z = z; c.color = color; c.intensity = intensity; c.d = d;
      cand[used++] = c;
    };
    for (const l of cityLights) for (const k of [1, 0, -1, -2]) push(l.x, l.y, l.z + k * PERIOD, l.color, l.intensity * 0.6);
    for (const c of sim.traffic) if (c.active) push(c.x, 0.5, c.z + c.dir * (c.hl + 1.1), c.dir > 0 ? LIGHT_COLORS.red : WHITE, 3);
    push(sim.x, 0.55, sim.z + sim.hl + 1, LIGHT_COLORS.red, sim.braking ? 9 : 2.5);
    cand.length = used;
    cand.sort(byDistance);
    const cut = cand.length > pool.length ? cand[pool.length].d : 60;
    for (let i = 0; i < pool.length; i++) {
      const l = pool[i], c = cand[i];
      if (!c) { l.intensity = 0; continue; }
      const w = Math.min(1, Math.max(0, (Math.min(cut, 60) - c.d) / 12));
      l.position.set(c.x, c.y, c.z);
      l.color.setRGB(c.color[0], c.color[1], c.color[2]);
      l.intensity = c.intensity * w;
    }
  }

  function dispose() {
    for (const l of pool) scene.remove(l);
    scene.remove(sky, hemi, sun, head, head.target);
    sun.dispose();
    pmrem.dispose();
    Object.values(envs).forEach((t) => t.dispose());
  }

  return { setLevel, update, dispose, get preset() { return preset; }, get night() { return night; }, sun };
}
