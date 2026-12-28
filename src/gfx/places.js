// What makes each place different. "rain" keeps the dusk and night presets.
import * as THREE from 'three';

const rgb = (r, g, b) => new THREE.Color(r, g, b);

export const PLACE_LOOK = {
  rain: { scenery: 'city', flatSky: 0x9fb6c8, weather: 'rain', wet: true, lamps: true, emit: 1, bloom: 0.055 },
  sunny: {
    scenery: 'city', flatSky: 0x9fc4ee, emit: 0.12, bloom: 0.018,
    preset: {
      zenith: rgb(0.11, 0.3, 0.72), horizon: rgb(0.52, 0.66, 0.85), glow: rgb(0.25, 0.18, 0.08), cloud: 0.3,
      sun: rgb(1.0, 0.92, 0.78), sunI: 3.8, dir: [-0.22, 0.9, 0.3], hemiI: 0, envI: 1.0, fogMode: 1, density: 0.0022, shadow: 1, exposure: 1.02,
    },
  },
  desert: {
    scenery: 'desert', flatSky: 0xe6c99a, ground: 0xb9854a, flatGround: 0xd2a866, emit: 0.4, bloom: 0.015,
    preset: {
      zenith: rgb(0.09, 0.27, 0.68), horizon: rgb(0.82, 0.62, 0.42), glow: rgb(0.5, 0.3, 0.1), cloud: 0.12,
      sun: rgb(1.0, 0.88, 0.68), sunI: 3.2, dir: [0.55, 0.62, 0.35], hemiI: 0, envI: 0.9, fogMode: 1, density: 0.0026, shadow: 1, exposure: 0.92,
    },
  },
  forest: {
    scenery: 'forest', flatSky: 0xa9a7a2, ground: 0x2c4022, flatGround: 0x4a6638, emit: 1, bloom: 0.03,
    preset: {
      zenith: rgb(0.07, 0.15, 0.3), horizon: rgb(0.4, 0.37, 0.38), glow: rgb(1.2, 0.5, 0.18), cloud: 0.4,
      sun: rgb(1.0, 0.66, 0.4), sunI: 3.4, dir: [-0.55, 0.42, 0.55], hemiI: 0, envI: 1.5, fogMode: 1, density: 0.0085, shadow: 1, exposure: 1.1,
    },
  },
  snow: {
    scenery: 'snow', flatSky: 0xc3ccd8, ground: 0xb8c0cc, flatGround: 0xe6eaf0, weather: 'snow', emit: 0.8, bloom: 0.012,
    preset: {
      zenith: rgb(0.25, 0.32, 0.46), horizon: rgb(0.55, 0.61, 0.7), glow: rgb(0.1, 0.1, 0.12), cloud: 0.7,
      sun: rgb(0.85, 0.9, 1.0), sunI: 1.5, dir: [-0.3, 0.7, 0.5], hemiI: 0, envI: 1.35, fogMode: 1, density: 0.0095, shadow: 1, exposure: 0.95,
    },
  },
};
