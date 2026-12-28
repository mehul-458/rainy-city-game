// LEVEL 8: rain streaks, splashes where it lands and spray behind the cars.
import * as THREE from 'three';
import { rng } from '../rng.js';
import { G } from './materials.js';

function instanced(count, seed, vertex, fragment, uniforms, blending = THREE.AdditiveBlending) {
  const r = rng(seed);
  const g = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  g.index = base.index;
  g.setAttribute('position', base.getAttribute('position'));
  g.setAttribute('uv', base.getAttribute('uv'));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => r()), 4));
  g.instanceCount = count;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms, vertexShader: `attribute vec4 aSeed; varying vec2 vUv; varying float vA;\n${vertex}`,
    fragmentShader: `varying vec2 vUv; varying float vA;\n${fragment}`,
    transparent: true, depthWrite: false, blending, side: THREE.DoubleSide,
  }));
  m.frustumCulled = false;
  m.layers.set(1);
  return m;
}

// brightness near the street lamps, which stand every 24 m
const LAMP = `float lampGlow(vec3 p){
  float lz = -12.0 - 24.0 * floor((-p.z - 12.0) / 24.0 + 0.5);
  float d = min(length(p - vec3(-7.2, 5.0, lz)), length(p - vec3(7.2, 5.0, lz)));
  return 1.0 / (1.0 + d * d * 0.08);
}`;

export function createWeather(scene, count) {
  const u = { uTime: G.uTime, uSpeed: { value: 0 }, uCar: { value: new THREE.Vector3() }, uTravel: { value: 0 } };
  const rain = instanced(count, 11, `
    uniform float uTime, uSpeed; ${LAMP}
    void main(){
      vec3 box = vec3(34.0, 16.0, 44.0);
      vec3 p = aSeed.xyz * box;
      p.y -= uTime * (13.0 + aSeed.w * 5.0);
      p.x += uTime * 0.8;
      vec3 origin = cameraPosition - vec3(box.x * 0.5, 5.0, box.z - 5.0);
      p = origin + mod(p - origin, box);
      vec3 dir = normalize(vec3(0.06, 1.0, -uSpeed * 0.016));   // leans with speed
      vec3 side = normalize(cross(dir, cameraPosition - p));
      vec3 w = p + side * position.x * 0.012 + dir * position.y * (0.45 + uSpeed * 0.006);
      vUv = uv;
      vA = (0.16 + lampGlow(p) * 1.6) * smoothstep(1.5, 5.0, length(p - cameraPosition)) * step(0.0, p.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`, `
    void main(){
      float a = max(0.0, 1.0 - abs(vUv.x - 0.5) * 2.0) * max(0.0, 1.0 - abs(vUv.y - 0.5) * 2.0);
      gl_FragColor = vec4(vec3(0.62, 0.68, 0.8) * a * vA * 0.55, 1.0);
    }`, u);

  const splash = instanced(Math.floor(count / 4), 23, `
    uniform float uTime; ${LAMP}
    void main(){
      float t = uTime * (2.2 + aSeed.w) + aSeed.z * 7.0;
      float cycle = floor(t); float f = fract(t);
      vec2 box = vec2(26.0, 34.0);
      vec2 p = fract(aSeed.xy + cycle * vec2(0.618, 0.414)) * box;
      vec2 origin = vec2(-13.0, cameraPosition.z - 36.0);
      p = origin + mod(p - origin, box);
      float y = abs(p.x) > 7.2 ? 0.16 : 0.015;
      vec3 w = vec3(p.x, y, p.y) + vec3(position.x, 0.0, position.y) * (0.03 + f * (0.08 + aSeed.w * 0.09));
      vUv = uv; vA = (1.0 - f) * (0.12 + lampGlow(vec3(p.x, 0.0, p.y)) * 1.8);
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`, `
    void main(){
      float r = length(vUv - 0.5) * 2.0;
      float ring = smoothstep(1.0, 0.85, r) * smoothstep(0.5, 0.75, r);
      gl_FragColor = vec4(vec3(0.65, 0.7, 0.82) * ring * vA * 0.24, 1.0);
    }`, u);

  const spray = instanced(360, 37, `
    uniform float uTime, uSpeed; uniform vec3 uCar;
    void main(){
      float age = fract(uTime * (1.6 + aSeed.w) + aSeed.z);
      float wheel = aSeed.x < 0.5 ? -0.93 : 0.93;
      vec3 p = uCar + vec3(wheel + (aSeed.x - 0.5) * 1.4 * age, 0.15 + sin(age * 3.14) * (0.2 + aSeed.y * 0.55), 1.7 + age * (1.0 + uSpeed * 0.09));
      vec4 mv = viewMatrix * vec4(p, 1.0);
      mv.xy += position.xy * (0.08 + age * 0.45);
      vUv = uv; vA = (1.0 - age) * clamp(uSpeed / 30.0, 0.0, 1.0);
      gl_Position = projectionMatrix * mv;
    }`, `
    void main(){
      float a = max(0.0, 1.0 - length(vUv - 0.5) * 2.0);
      gl_FragColor = vec4(vec3(0.5, 0.42, 0.45) * a * a * vA * 0.16, 1.0);
    }`, u);

  const snow = instanced(Math.floor(count * 0.8), 53, `
    uniform float uTime, uSpeed;
    void main(){
      vec3 box = vec3(40.0, 16.0, 50.0);
      vec3 p = aSeed.xyz * box;
      p.y -= uTime * (1.4 + aSeed.w);
      p.x += sin(uTime * 0.8 + aSeed.w * 20.0) * 0.6;
      vec3 origin = cameraPosition - vec3(box.x * 0.5, 5.0, box.z - 6.0);
      p = origin + mod(p - origin, box);
      vec4 mv = viewMatrix * vec4(p, 1.0);
      mv.xy += position.xy * (0.035 + aSeed.w * 0.05);
      vUv = uv; vA = smoothstep(1.2, 4.0, -mv.z) * step(0.0, p.y);
      gl_Position = projectionMatrix * mv;
    }`, `
    void main(){
      float a = max(0.0, 1.0 - length(vUv - 0.5) * 2.0);
      gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), min(1.0, a * 1.6) * vA * 0.85);
    }`, u, THREE.NormalBlending);

  const all = [rain, splash, spray, snow];
  scene.add(...all);
  return {
    setLevel(level, kind) {
      for (const m of [rain, splash, spray]) m.visible = kind === 'rain' && level >= 8;
      snow.visible = kind === 'snow' && level >= 1;
    },
    update(sim) { u.uSpeed.value = sim.speed; u.uCar.value.set(sim.x, 0, sim.z); },
    dispose() { scene.remove(...all); all.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); },
  };
}
