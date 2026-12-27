// LEVEL 2: seamless PBR sets generated in code. Colour, normal and ORM of one
// material come from the same height field, so joints line up in every map.
import * as THREE from 'three';
import { rng } from '../rng.js';

// periodic value noise on a u,v in [0,1) tile
function makeNoise(seed) {
  const r = rng(seed);
  const P = new Float32Array(65536);
  for (let i = 0; i < P.length; i++) P[i] = r();
  const at = (x, y) => P[((y & 255) << 8) | (x & 255)];
  return (u, v, f) => {
    const x = u * f, y = v * f;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    let tx = x - x0, ty = y - y0;
    tx *= tx * (3 - 2 * tx); ty *= ty * (3 - 2 * ty);
    const xa = ((x0 % f) + f) % f, xb = (xa + 1) % f;
    const ya = ((y0 % f) + f) % f, yb = (ya + 1) % f;
    const a = at(xa, ya) + (at(xb, ya) - at(xa, ya)) * tx;
    const b = at(xa, yb) + (at(xb, yb) - at(xa, yb)) * tx;
    return a + (b - a) * ty;
  };
}

const toSRGB = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const step = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// surface(u, v) -> [height in metres, r, g, b (linear albedo), roughness, metalness]
function bake(N, tile, surface) {
  const h = new Float32Array(N * N);
  const col = new Uint8Array(N * N * 4), nrm = new Uint8Array(N * N * 4), orm = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x, s = surface((x + 0.5) / N, (y + 0.5) / N);
      h[i] = s[0];
      col[i * 4] = toSRGB(Math.min(0.8, s[1])); col[i * 4 + 1] = toSRGB(Math.min(0.8, s[2]));
      col[i * 4 + 2] = toSRGB(Math.min(0.8, s[3])); col[i * 4 + 3] = 255;
      orm[i * 4 + 1] = s[4] * 255; orm[i * 4 + 2] = s[5] * 255; orm[i * 4 + 3] = 255;
    }
  }
  const H = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  const texel = tile / N, R = Math.max(2, Math.round(N / 100));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const nx = -(H(x + 1, y) - H(x - 1, y)) / (2 * texel);
      const ny = -(H(x, y + 1) - H(x, y - 1)) / (2 * texel);
      const l = Math.hypot(nx, ny, 1);
      nrm[i * 4] = (nx / l * 0.5 + 0.5) * 255; nrm[i * 4 + 1] = (ny / l * 0.5 + 0.5) * 255;
      nrm[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; nrm[i * 4 + 3] = 255;
      const around = (H(x + R, y) + H(x - R, y) + H(x, y + R) + H(x, y - R)) / 4;
      orm[i * 4] = clamp01(1 - Math.max(0, around - h[i]) / (R * texel) * 1.4) * 255;
    }
  }
  return { col, nrm, orm };
}

function texture(data, N, srgb, aniso) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function makeTextures(N, aniso) {
  const n = makeNoise(7), m = makeNoise(91);
  const fbm = (u, v, f) => n(u, v, f) * 0.55 + m(u, v, f * 3) * 0.3 + n(u, v, f * 9) * 0.15;

  const specs = {
    // 2 m tile: bricks 21 cm wide with 1 cm mortar
    brick: [2, (u, v) => {
      const row = Math.floor(v * 28), uu = (u * 9 + (row % 2) * 0.5) % 9, c = Math.floor(uu);
      const fx = uu - c, fy = v * 28 - row;
      const edge = Math.min(Math.min(fx, 1 - fx) * 0.222, Math.min(fy, 1 - fy) * 0.0714);
      const b = step(0.004, 0.009, edge);
      const id = n(((c * 7 + row * 13) % 64 + 0.5) / 64, (row + 0.5) / 28, 64);
      const grain = fbm(u, v, 24);
      const tone = 0.65 + id * 0.75 + (grain - 0.5) * 0.45;
      const mortar = 0.27 + (grain - 0.5) * 0.14;
      return [b * (0.011 + (grain - 0.5) * 0.004),
        mortar + (0.24 * tone - mortar) * b, mortar + (0.085 * tone - mortar) * b,
        mortar * 0.95 + (0.052 * tone - mortar * 0.95) * b, 0.82 + (1 - b) * 0.1, 0];
    }],
    // 4 m tile: cast panels 2 m wide with form joints and tie holes
    concrete: [4, (u, v) => {
      const g = fbm(u, v, 5), fine = m(u, v, 96);
      const joint = step(0.004, 0.012, Math.min(Math.abs((u * 2) % 1 - 0.5) * 2, Math.abs((v * 2) % 1 - 0.5) * 2));
      const hole = step(0.028, 0.02, Math.hypot(((u * 4) % 1 - 0.5), ((v * 4) % 1 - 0.5)) / 4 * 4 * 0.5);
      const pore = fine > 0.8 ? (fine - 0.8) * 5 : 0;
      const a = 0.3 * (0.72 + g * 0.56) * (0.85 + joint * 0.15) * (1 - pore * 0.35) * (1 - hole * 0.45);
      return [joint * 0.006 + g * 0.004 - pore * 0.002 - hole * 0.01, a, a * 0.98, a * 0.94, 0.78 + fine * 0.18, 0];
    }],
    // 2.4 m tile: 40 cm paving stones
    paving: [2.4, (u, v) => {
      const cx = Math.floor(u * 6), cy = Math.floor(v * 6), fx = u * 6 - cx, fy = v * 6 - cy;
      const edge = Math.min(fx, 1 - fx, fy, 1 - fy) * 0.4;
      const b = step(0.004, 0.014, edge);
      const id = n((cx + 0.5) / 6, (cy + 0.5) / 6, 6), g = fbm(u, v, 20);
      const a = (0.22 * (0.7 + id * 0.6) + (g - 0.5) * 0.09) * (0.35 + b * 0.65);
      return [b * (0.008 + g * 0.002), a, a * 0.98, a * 0.95, 0.85, 0];
    }],
    asphalt: [4, (u, v) => {
      const stone = m(u, v, 160), g = fbm(u, v, 6);
      const crack = step(0.012, 0.0, Math.abs(n(u, v, 6) * 0.7 + m(u, v, 14) * 0.3 - 0.5)) * step(0.45, 0.65, n(u, v, 3));
      const a = 0.07 * (0.65 + g * 0.5 + (stone - 0.5) * 0.9) * (1 - crack * 0.6);
      return [stone * 0.005 - crack * 0.008, a, a, a * 1.04, 0.92 - stone * 0.1, 0];
    }],
    // painted metal: light base, the per-object colour tints it
    metal: [1, (u, v) => {
      const g = fbm(u, v, 6), s = step(0.008, 0.0, Math.abs(n(u * 1, v * 9 % 1, 9) - 0.5)) * step(0.55, 0.7, m(u, v, 5));
      const a = 0.55 + (g - 0.5) * 0.12 + s * 0.2;
      return [g * 0.0012 - s * 0.0006, a, a, a, 0.42 + g * 0.2 - s * 0.15, s > 0.5 ? 1 : 0];
    }],
    glass: [1, (u, v) => {
      const g = fbm(u, v, 4);
      const a = 0.04 + g * 0.015;
      return [g * 0.002, a, a * 1.08, a * 1.15, 0.05 + step(0.55, 0.85, m(u, v, 7)) * 0.12, 0];
    }],
  };

  const out = {};
  for (const [name, [tile, fn]] of Object.entries(specs)) {
    const size = name === 'metal' || name === 'glass' ? N / 2 : N;
    const d = bake(size, tile, fn);
    out[name] = { tile, map: texture(d.col, size, true, aniso), normalMap: texture(d.nrm, size, false, aniso), orm: texture(d.orm, size, false, aniso) };
  }
  return out;
}

// invented shop names only
export function makeSignAtlas() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const x = c.getContext('2d');
  const names = ['NOODLE 88', 'KOI BAR', '24H MART', 'HOTEL LUNA', 'VELVET', 'RAMEN YA', 'PIXEL PLAY', 'CAFE ORBIT'];
  names.forEach((t, i) => {
    const px = (i % 2) * 512, py = Math.floor(i / 2) * 128;
    x.fillStyle = '#1a1410'; x.fillRect(px, py, 512, 128);
    x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(px + 14, py + 14, 484, 100);
    x.fillStyle = '#fff';
    x.font = 'bold 66px "Trebuchet MS", "DejaVu Sans", sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(t, px + 256, py + 68, 450);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
