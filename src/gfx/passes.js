// Full-screen passes: ambient occlusion, bloom, volumetric light, motion blur
// and the final grade.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE_GLSL } from './materials.js';

const quad = new FullScreenQuad();
export function blit(renderer, mat, target, clear = true) {
  quad.material = mat;
  renderer.setRenderTarget(target);
  renderer.autoClear = clear;
  quad.render(renderer);
  renderer.autoClear = true;
}

const pass = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, v && v.__shared ? v.u : { value: v }])),
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `varying vec2 vUv;\n${frag}`,
  depthTest: false, depthWrite: false, ...extra,
});

export const rt = (w, h, opts = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
  type: THREE.HalfFloatType, depthBuffer: false, ...opts,
});

const VIEWPOS = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uInvProj;
vec3 viewPos(vec2 uv){
  float d = texture2D(tDepth, uv).x;
  vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}`;

// Ground-truth ambient occlusion with two radii (about 1 m and 15 cm).
export const gtaoPass = () => pass(/* glsl */`
  ${VIEWPOS}
  uniform sampler2D tNormal; uniform vec2 uTexel; uniform float uProjY;
  float slice(vec3 P, vec3 N, vec3 V, vec2 dir, float radius, float jitter){
    vec3 d3 = vec3(dir, 0.0);
    vec3 ortho = d3 - V * dot(d3, V);
    vec3 axis = normalize(cross(d3, V));
    vec3 pn = N - axis * dot(N, axis);
    float len = length(pn);
    float cn = clamp(dot(pn, V) / max(len, 1e-4), -1.0, 1.0);
    float n = sign(dot(ortho, pn)) * acos(cn);
    float rUv = clamp(radius * uProjY * 0.5 / -P.z, 3.0 * uTexel.y, 0.25);
    vec2 stepUv = dir * vec2(uTexel.x / uTexel.y, 1.0) * rUv / 3.0;
    float c1 = -1.0, c2 = -1.0;
    for (int i = 0; i < 3; i++) {
      vec2 o = stepUv * (float(i) + 0.3 + jitter * 0.7);
      for (int s = 0; s < 2; s++) {
        vec3 q = viewPos(vUv + (s == 0 ? -o : o)) - P;
        float l = length(q);
        float c = mix(dot(q / max(l, 1e-4), V), -1.0, smoothstep(radius * 0.6, radius * 1.4, l));
        if (s == 0) c1 = max(c1, c); else c2 = max(c2, c);
      }
    }
    float h1 = n + max(-acos(clamp(c1, -1.0, 1.0)) - n, -1.5708);
    float h2 = n + min(acos(clamp(c2, -1.0, 1.0)) - n, 1.5708);
    float a = 0.25 * (-cos(2.0 * h1 - n) + cos(n) + 2.0 * h1 * sin(n))
            + 0.25 * (-cos(2.0 * h2 - n) + cos(n) + 2.0 * h2 * sin(n));
    return len * a;
  }
  void main(){
    if (texture2D(tDepth, vUv).x > 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 P = viewPos(vUv), V = normalize(-P);
    vec3 N = normalize(texture2D(tNormal, vUv).xyz * 2.0 - 1.0);
    vec2 px = floor(gl_FragCoord.xy);
    float noise = fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
    float big = 0.0, small = 0.0;
    for (int k = 0; k < 2; k++) {
      float a = (float(k) + noise) * 1.5708;
      vec2 dir = vec2(cos(a), sin(a));
      big += slice(P, N, V, dir, 1.1, fract(noise * 7.3));
      small += slice(P, N, V, dir, 0.16, fract(noise * 3.7));
    }
    float ao = pow(clamp(big / 2.0 * 1.06, 0.0, 1.0), 1.3) * pow(clamp(small / 2.0, 0.0, 1.0), 1.1);
    gl_FragColor = vec4(vec3(clamp(ao, 0.0, 1.0)), -P.z);
  }`, { tDepth: null, tNormal: null, uTexel: new THREE.Vector2(), uInvProj: new THREE.Matrix4(), uProjY: 1 });

// edge-aware blur: alpha carries view distance
export const blurPass = () => pass(/* glsl */`
  uniform sampler2D tInput; uniform vec2 uDir;
  void main(){
    vec4 c = texture2D(tInput, vUv);
    vec3 sum = c.rgb; float w = 1.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec4 s = texture2D(tInput, vUv + uDir * float(i));
      float k = exp(-float(i * i) / 8.0) * exp(-abs(s.a - c.a) * 25.0 / (1.0 + c.a));
      sum += s.rgb * k; w += k;
    }
    gl_FragColor = vec4(sum / w, c.a);
  }`, { tInput: null, uDir: new THREE.Vector2() });

export const downPass = () => pass(/* glsl */`
  uniform sampler2D tInput; uniform vec2 uTexel; uniform float uThreshold;
  vec3 tap(vec2 o){
    vec3 c = min(texture2D(tInput, vUv + o * uTexel).rgb, vec3(40.0));
    float br = max(c.r, max(c.g, c.b));
    return uThreshold > 0.0 ? c * max(br - uThreshold, 0.0) / max(br, 1e-4) : c;
  }
  void main(){
    vec3 c = tap(vec2(0.0)) * 0.5 + (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
    gl_FragColor = vec4(c, 1.0);
  }`, { tInput: null, uTexel: new THREE.Vector2(), uThreshold: 0 });

export const upPass = () => pass(/* glsl */`
  uniform sampler2D tInput; uniform vec2 uTexel; uniform float uWeight;
  void main(){
    vec3 c = vec3(0.0);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
      c += texture2D(tInput, vUv + vec2(x, y) * uTexel).rgb * (2.0 - abs(float(x))) * (2.0 - abs(float(y)));
    gl_FragColor = vec4(c / 16.0 * uWeight, 1.0);
  }`, { tInput: null, uTexel: new THREE.Vector2(), uWeight: 1 }, { blending: THREE.AdditiveBlending, transparent: true });

// Blue noise by void filling: each rank goes to the emptiest spot so far.
export function blueNoise(N = 64) {
  const energy = new Float32Array(N * N), used = new Uint8Array(N * N), data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) energy[i] = ((i * 7919) % 1009) * 1e-7;
  for (let rank = 0; rank < N * N; rank++) {
    let best = -1;
    for (let i = 0; i < N * N; i++) if (!used[i] && (best < 0 || energy[i] < energy[best])) best = i;
    used[best] = 1;
    data[best * 4] = Math.floor((rank / (N * N)) * 256);
    data[best * 4 + 3] = 255;
    const bx = best % N, by = (best / N) | 0;
    for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
      energy[((by + y + N) % N) * N + ((bx + x + N) % N)] += Math.exp(-(x * x + y * y) / 4.5);
    }
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

// Light in a thin mist, marched at half resolution.
export const volumetricPass = (steps) => pass(/* glsl */`
  ${VIEWPOS}
  uniform mat4 uCamWorld; uniform sampler2D tNoise; uniform vec3 uCar; uniform float uTime, uStrength;
  ${NOISE_GLSL}
  void main(){
    vec3 v = viewPos(vUv);
    vec3 ro = uCamWorld[3].xyz;
    vec3 end = (uCamWorld * vec4(v, 1.0)).xyz;
    float dist = length(end - ro);
    vec3 rd = (end - ro) / dist;
    float maxT = min(dist, 95.0);
    float dt = maxT / float(${steps});
    float t = dt * texture2D(tNoise, gl_FragCoord.xy / 64.0).r;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < ${steps}; i++) {
      vec3 p = ro + rd * t;
      float uneven = 0.6 + 0.8 * pnoise(vec2(p.x * 0.18 + uTime * 0.12, p.z * 0.1 + uTime * 0.22), 24.0);
      float dens = (0.35 + 0.65 * exp(-max(p.y, 0.0) * 0.35)) * uneven;
      vec3 light = vec3(0.0);
      // street lamps stand every 24 m, so only the nearest pair matters
      float lz = -12.0 - 24.0 * floor((-p.z - 12.0) / 24.0 + 0.5);
      for (int s = 0; s < 2; s++) {
        vec3 d = p - vec3(s == 0 ? -7.2 : 7.2, 6.0, lz);
        float d2 = dot(d, d);
        float cone = smoothstep(0.55, 0.92, -d.y / sqrt(d2));
        light += vec3(1.0, 0.55, 0.2) * (cone * 7.0 / (4.0 + d2) + 0.5 / (1.0 + d2 * 1.5));
      }
      // two headlight beams
      for (int s = 0; s < 2; s++) {
        vec3 d = p - vec3(uCar.x + (s == 0 ? -0.65 : 0.65), 0.72, uCar.z - 2.3);
        float along = -d.z;
        if (along > 0.0) {
          float off = length(d.xy - vec2(0.0, -along * 0.025));
          float w = 0.12 + along * 0.13;
          light += vec3(1.0, 0.92, 0.78) * exp(-off * off / (w * w)) * 0.55 * exp(-along / 14.0) / (1.0 + along * 0.12);
        }
      }
      // soft glow at the far end of the avenue
      light += vec3(0.9, 0.45, 0.35) * smoothstep(45.0, 95.0, t) * 0.0035 * exp(-abs(p.x) / 14.0);
      acc += light * dens * dt;
      t += dt;
    }
    gl_FragColor = vec4(acc * uStrength, -v.z);
  }`, { tDepth: null, uInvProj: new THREE.Matrix4(), uCamWorld: new THREE.Matrix4(), tNoise: null, uCar: new THREE.Vector3(), uTime: 0, uStrength: 0.06 });

export const addPass = () => pass(/* glsl */`
  uniform sampler2D tInput, tVol;
  void main(){ gl_FragColor = vec4(texture2D(tInput, vUv).rgb + texture2D(tVol, vUv).rgb, 1.0); }`,
  { tInput: null, tVol: null });

// Per-pixel motion blur. tVel: xy screen motion, b = 1 moving object, 2 = player car.
export const motionPass = () => pass(/* glsl */`
  ${VIEWPOS}
  uniform sampler2D tInput, tVel; uniform mat4 uCamWorld, uPrevVP; uniform float uShutter;
  void main(){
    vec3 v = viewPos(vUv);
    vec4 vel = texture2D(tVel, vUv);
    vec2 motion;
    if (vel.b > 1.5) motion = vec2(0.0);
    else if (vel.b > 0.5) motion = vel.xy;
    else {
      vec4 prev = uPrevVP * uCamWorld * vec4(v, 1.0);
      motion = vUv - (prev.xy / prev.w * 0.5 + 0.5);
      motion *= 1.0 - smoothstep(45.0, 140.0, -v.z);
    }
    motion *= uShutter;
    float len = length(motion);
    if (len > 0.045) motion *= 0.045 / len;
    vec3 sum = texture2D(tInput, vUv).rgb; float w = 1.0;
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 8; i++) {
      vec2 uv = vUv + motion * ((float(i) + jitter) / 8.0 - 0.5);
      float k = texture2D(tVel, uv).b > 1.5 && vel.b < 1.5 ? 0.0 : 1.0;
      sum += texture2D(tInput, uv).rgb * k; w += k;
    }
    gl_FragColor = vec4(sum / w, 1.0);
  }`, { tDepth: null, tInput: null, tVel: null, uInvProj: new THREE.Matrix4(), uCamWorld: new THREE.Matrix4(), uPrevVP: new THREE.Matrix4(), uShutter: 0.3 });

export const finalPass = () => pass(/* glsl */`
  uniform sampler2D tInput, tBloom, tVel, tAO;
  uniform float uExposure, uBloom, uMode, uGrade, uFrame, uDebugAO, uAA; uniform vec2 uTexel;
  vec3 neutral(vec3 c){
    float x = min(c.r, min(c.g, c.b));
    float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    c -= offset;
    float peak = max(c.r, max(c.g, c.b));
    if (peak < 0.76) return c;
    float d = 0.24, np = 1.0 - d * d / (peak + d - 0.76);
    c *= np / peak;
    return mix(c, vec3(np), 1.0 - 1.0 / (0.15 * (peak - np) + 1.0));
  }
  vec3 aces(vec3 c){
    const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    c = i * (c / 0.6);
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    return clamp(o * c, 0.0, 1.0);
  }
  float luma(vec3 c){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); }
  // cheap edge smoothing when multisampling is off: blur along edges only
  vec3 smoothed(vec2 uv){
    vec3 m = texture2D(tInput, uv).rgb;
    vec3 n = texture2D(tInput, uv + vec2(0.0, uTexel.y)).rgb, s = texture2D(tInput, uv - vec2(0.0, uTexel.y)).rgb;
    vec3 e = texture2D(tInput, uv + vec2(uTexel.x, 0.0)).rgb, w = texture2D(tInput, uv - vec2(uTexel.x, 0.0)).rgb;
    float lm = luma(m), ln = luma(n), ls = luma(s), le = luma(e), lw = luma(w);
    float hi = max(lm, max(max(ln, ls), max(le, lw))), lo = min(lm, min(min(ln, ls), min(le, lw)));
    if (hi - lo < max(0.04, hi * 0.15)) return m;
    bool horizontal = abs(ln + ls - 2.0 * lm) > abs(le + lw - 2.0 * lm);
    return m * 0.5 + (horizontal ? n + s : e + w) * 0.25;
  }
  vec3 scene(vec2 uv){
    vec3 c = uAA > 0.5 ? smoothed(uv) : texture2D(tInput, uv).rgb;
    if (uBloom > 0.0) c += texture2D(tBloom, uv).rgb * uBloom;
    return c;
  }
  void main(){
    if (uDebugAO > 0.5) { gl_FragColor = vec4(texture2D(tAO, vUv).rrr, 1.0); return; }
    vec2 d = vUv - 0.5;
    vec3 c;
    c = scene(vUv);
    if (uGrade > 0.5 && dot(d, d) > 0.14) {                      // colour fringe, corners only
      vec2 ca = d * smoothstep(0.38, 0.72, length(d)) * 0.006;
      c.r = texture2D(tInput, vUv + ca).r + texture2D(tBloom, vUv + ca).r * uBloom;
      c.b = texture2D(tInput, vUv - ca).b + texture2D(tBloom, vUv - ca).b * uBloom;
    }
    c *= uExposure;
    if (uMode > 1.5) c = aces(c * 1.05); else if (uMode > 0.5) c = neutral(c);
    c = clamp(c, 0.0, 1.0);
    if (uGrade > 0.5) {
      float car = step(1.5, texture2D(tVel, vUv).b);            // keep the car's colour
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec3 g = mix(vec3(l), c, 0.9);
      g += vec3(-0.012, 0.007, 0.017) * (1.0 - smoothstep(0.0, 0.3, l));   // teal shadows
      g *= mix(vec3(1.0), vec3(1.05, 1.0, 0.92), smoothstep(0.22, 0.8, l)); // amber highlights
      g = clamp(g, 0.0, 1.0);
      g = mix(g, g * g * (3.0 - 2.0 * g), 0.22);
      c = mix(g, c, car * 0.75);
      c *= 1.0 - dot(d, d) * 0.6;
    }
    c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    if (uGrade > 0.5) {
      float n = fract(sin(dot(gl_FragCoord.xy + fract(uFrame * 0.6180339) * 917.0, vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * 0.035 * (1.0 - 0.5 * dot(c, vec3(0.333)));
    }
    gl_FragColor = vec4(c, 1.0);
  }`, { tInput: null, tBloom: null, tVel: null, tAO: null, uExposure: 1, uBloom: 0, uMode: 0, uGrade: 0, uFrame: 0, uDebugAO: 0, uAA: 0, uTexel: new THREE.Vector2() });
