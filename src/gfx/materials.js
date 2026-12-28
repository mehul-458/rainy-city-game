// Shader patches shared by every upgraded material: world-space UVs, wear,
// wet ground, ambient occlusion on sky light only, and fog.
import * as THREE from 'three';

export const G = {
  uTime: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uAOTex: { value: null }, uAOOn: { value: 0 },
  uRefl: { value: null }, uReflMatrix: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
  uTwoWay: { value: 0 }, uWet: { value: 0 }, uRipple: { value: 0 }, uEmit: { value: 0 }, uContact: { value: 0 }, uLamp: { value: 0 },
  uFogMode: { value: 0 }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.005 },
  uCars: { value: Array.from({ length: 18 }, () => new THREE.Vector4(0, 9999, 1, 1)) },
};

export const NOISE_GLSL = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// value noise that repeats every per cells in y, so the looping road has no seam
float pnoise(vec2 p, float per){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float y0 = mod(i.y, per), y1 = mod(i.y + 1.0, per);
  return mix(mix(h21(vec2(i.x, y0)), h21(vec2(i.x + 1.0, y0)), f.x),
             mix(h21(vec2(i.x, y1)), h21(vec2(i.x + 1.0, y1)), f.x), f.y);
}`;

export const FOG_GLSL = /* glsl */`
uniform float uFogMode, uFogDensity; uniform vec3 uFogColor;
vec3 applyFog(vec3 col, vec3 wpos){
  float d = length(wpos - cameraPosition);
  float f = uFogMode < 0.5
    ? smoothstep(120.0, 380.0, d)
    : 1.0 - exp(-d * uFogDensity * (0.3 + 0.7 * exp(-max(wpos.y, 0.0) * 0.05)));
  return mix(col, uFogColor, f);
}`;

const GROUND_FRAG = /* glsl */`
uniform float uWet, uRipple, uReflOn, uContact, uTime, uTwoWay;
uniform sampler2D uRefl; uniform mat4 uReflMatrix; uniform vec4 uCars[18];
float gPuddle = 0.0, gDry = 0.0;
vec2 rippleNormal(vec2 p){
  vec2 n = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (2.2 + float(k) * 0.9) + float(k) * 17.3;
    vec2 cell = floor(q), f = fract(q) - 0.5;
    float seed = h21(mod(cell, 528.0) + float(k));
    float t = fract(uTime * (0.9 + seed * 0.6) + seed);
    vec2 d = f - (vec2(h21(cell + 3.1), h21(cell + 7.7)) - 0.5) * 0.4;
    float r = length(d);
    float ring = sin((r - t * 0.45) * 55.0) * smoothstep(0.06, 0.0, abs(r - t * 0.45)) * (1.0 - t);
    n += d / max(r, 0.001) * ring;
  }
  return n;
}`;

// opts: uv (metres per tile), wear, rust, ground ('road' | 'walk'), emit, atlas, window, paint
export function patch(mat, opts = {}) {
  const key = JSON.stringify(opts);
  mat.fog = false;
  if (opts.back) mat.defines = { ...mat.defines, NO_LAMPS: 1 };
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uRes: G.uRes, uAOTex: G.uAOTex, uAOOn: G.uAOOn, uFogMode: G.uFogMode, uFogColor: G.uFogColor,
      uFogDensity: G.uFogDensity, uEmit: G.uEmit, uLamp: G.uLamp,
    });
    if (opts.ground) Object.assign(s.uniforms, { uWet: G.uWet, uRipple: G.uRipple, uReflOn: G.uReflOn, uContact: G.uContact, uTime: G.uTime, uTwoWay: G.uTwoWay, uRefl: G.uRefl, uReflMatrix: G.uReflMatrix, uCars: G.uCars });

    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm; varying vec3 vLocal; varying vec2 vRawUv;
        ${opts.emit ? 'attribute vec3 aEmit; varying vec3 vEmit;' : ''}
        ${opts.atlas ? 'attribute vec2 aUv;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 wp = vec4(transformed, 1.0); vec3 wn = normal;
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
          #endif
          vWPos = (modelMatrix * wp).xyz; vWNrm = normalize(mat3(modelMatrix) * wn);
          vLocal = position; vRawUv = uv;
        }
        ${opts.emit ? 'vEmit = aEmit;' : ''}
        ${opts.uv ? `{
          vec3 an = abs(vWNrm);
          vec2 wuv = (an.x > an.y && an.x > an.z) ? vec2(-vWPos.z * sign(vWNrm.x), vWPos.y)
                   : (an.z > an.y) ? vec2(vWPos.x * sign(vWNrm.z), vWPos.y) : vec2(vWPos.x, -vWPos.z);
          wuv /= ${opts.uv.toFixed(3)};
          #ifdef USE_MAP
            vMapUv = wuv;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv = wuv;
          #endif
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv = wuv;
          #endif
          #ifdef USE_METALNESSMAP
            vMetalnessMapUv = wuv;
          #endif
          #ifdef USE_AOMAP
            vAoMapUv = wuv;
          #endif
        }` : ''}
        ${opts.atlas ? `
          #ifdef USE_MAP
            vMapUv = uv * vec2(0.5, 0.25) + aUv;
          #endif` : ''}`);

    let color = '';
    if (opts.soil) color += `{
      float big = pnoise(vec2(vWPos.x * 0.15, vWPos.z * 0.15), 36.0);
      float fine = pnoise(vec2(vWPos.x * 1.5, vWPos.z * 1.5), 360.0);
      diffuseColor.rgb *= mix(0.78, 1.14, big) * mix(0.9, 1.08, fine);
    }`;
    if (opts.wear) color += `{
      float big = pnoise(vec2(vWPos.x * 0.35 + vWPos.y * 0.3, vWPos.z * 0.35), 84.0);
      float mid = pnoise(vec2(vWPos.y * 1.5 + vWPos.x, vWPos.z * 1.5), 360.0);
      diffuseColor.rgb *= mix(0.62, 1.16, big) * mix(0.88, 1.08, mid);
      float dirt = smoothstep(2.6, 0.0, vWPos.y) * (0.45 + 0.55 * mid);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.034, 0.024), dirt * 0.7);
    }`;
    if (opts.rust) color += `{
      float n1 = pnoise(vec2(vWPos.x * 6.0 + vWPos.z * 2.0, vWPos.z * 6.0), 1440.0);
      float n2 = pnoise(vec2(vWPos.y * 9.0, vWPos.z * 9.0), 2160.0);
      float rust = smoothstep(-0.18, -0.48, vLocal.y) * smoothstep(0.42, 0.75, n1 * 0.6 + n2 * 0.4);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.042, 0.012), rust);
    }`;
    if (opts.paint) color += `{
      float side = smoothstep(0.7, 0.8, abs(vLocal.x));
      float gap = 0.0;
      gap += side * step(abs(vLocal.z + 0.72), 0.009) * step(0.45, vLocal.y);
      gap += side * step(abs(vLocal.z - 0.72), 0.009) * step(0.45, vLocal.y);
      gap += side * step(abs(vLocal.y - 0.45), 0.008) * step(abs(vLocal.z), 0.72);
      float top = step(0.9, vLocal.y);
      gap += top * step(abs(vLocal.z - 1.52), 0.008) * step(abs(vLocal.x), 0.78);
      gap += top * step(abs(vLocal.z + 1.05), 0.008) * step(abs(vLocal.x), 0.78);
      gap += top * step(abs(abs(vLocal.x) - 0.78), 0.008) * step(1.05, abs(vLocal.z));
      gap += step(1.9, vLocal.z) * step(abs(vLocal.y - 0.74), 0.008) * step(abs(vLocal.x), 0.82);
      diffuseColor.rgb *= 1.0 - min(gap, 1.0) * 0.88;
      float edge = smoothstep(0.62, 0.45, vLocal.y) + smoothstep(1.95, 2.2, abs(vLocal.z));
      float scr = step(0.86, pnoise(vec2(vLocal.z * 9.0 + vLocal.x * 9.0, vLocal.y * 90.0), 4096.0)) * min(edge, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45), scr * 0.7);
      float dirt = smoothstep(0.82, 0.38, vLocal.y) * pnoise(vec2(vLocal.z * 7.0 + vLocal.x * 5.0, vLocal.y * 11.0), 4096.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.048, 0.035), dirt * 0.85);
    }`;
    if (opts.ground) color += `{
      float n = pnoise(vec2(vWPos.x * 0.25, vWPos.z * 0.25), 60.0) * 0.7 + pnoise(vec2(vWPos.x * 0.75, vWPos.z * 0.75), 180.0) * 0.3;
      ${opts.ground === 'road' ? `
      float gutter = smoothstep(1.5, 0.2, abs(abs(vWPos.x) - 6.9)) * 0.17;
      float dash = step(mod(-vWPos.z, 8.0), 3.0) * step(abs(mod(vWPos.x + 1.75, 3.5) - 1.75), 0.08) * step(abs(vWPos.x), 4.0);
      float solid = step(abs(abs(vWPos.x) - 6.75), 0.08);
      float worn = 0.6 + 0.4 * pnoise(vec2(vWPos.x * 9.0, vWPos.z * 9.0), 2160.0);
      dash *= 1.0 - uTwoWay * step(abs(vWPos.x), 0.5);
      float yellow = uTwoWay * step(abs(abs(vWPos.x) - 0.17), 0.07);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.54, 0.5) * worn, min(dash + solid, 1.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.48, 0.03) * worn, yellow);`
      : `float gutter = smoothstep(1.2, 0.0, abs(vWPos.x) - 7.2) * 0.1;
      diffuseColor.rgb *= mix(0.75, 1.1, pnoise(vec2(vWPos.x * 1.5, vWPos.z * 1.5), 360.0));`}
      gPuddle = smoothstep(0.55, 0.66, n + gutter) * uWet;
      gDry = smoothstep(0.36, 0.22, n + gutter) * uWet;
      diffuseColor.rgb *= mix(1.0, mix(0.55, 1.0, gDry), uWet) * mix(1.0, 0.7, gPuddle);
    }`;

    let frag = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm; varying vec3 vLocal; varying vec2 vRawUv;
        uniform vec2 uRes; uniform sampler2D uAOTex; uniform float uAOOn, uEmit, uLamp;
        ${opts.emit ? 'varying vec3 vEmit;' : ''}
        ${NOISE_GLSL}
        ${FOG_GLSL}
        ${opts.ground ? GROUND_FRAG : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        if (uAOOn > 0.5) {
          float ssao = texture2D(uAOTex, gl_FragCoord.xy / uRes).r;
          reflectedLight.indirectDiffuse *= ssao;
          reflectedLight.indirectSpecular *= ssao;
        }
        ${opts.ground ? `if (uContact > 0.5) {
          float c = 1.0;
          for (int i = 0; i < 18; i++) {
            vec4 car = uCars[i];
            vec2 d = abs(vWPos.xz - car.xy) - car.zw;
            c *= 1.0 - 0.85 * (1.0 - smoothstep(-0.45, 0.55, max(d.x, d.y)));
          }
          reflectedLight.indirectDiffuse *= c; reflectedLight.indirectSpecular *= c;
          reflectedLight.directDiffuse *= mix(1.0, c, 0.35);
        }` : ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #ifndef NO_LAMPS
        if (uLamp > 0.0) {
          // lamps stand every 24 m; each fades out before the next pair takes over
          float lz = -12.0 - 24.0 * floor((-vWPos.z - 12.0) / 24.0 + 0.5);
          float reach = smoothstep(12.0, 3.0, abs(vWPos.z - lz));
          vec3 wn = normalize(vWNrm);
          for (int s = 0; s < 2; s++) {
            vec3 d = vec3(s == 0 ? -7.2 : 7.2, 5.9, lz) - vWPos;
            float d2 = dot(d, d);
            float ndl = max(dot(wn, d * inversesqrt(d2)), 0.0);
            reflectedLight.directDiffuse += vec3(1.0, 0.56, 0.22) * diffuseColor.rgb * (uLamp * ndl * reach / (6.0 + d2));
          }
        }
        #endif`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWPos);');

    if (opts.emit) {
      let e = 'vec3 e = vEmit * uEmit;';
      if (opts.window) e += `
        float blind = step(0.72 - 0.4 * fract(vWPos.z * 0.37), vRawUv.y);
        float room = 0.5 + 0.5 * pnoise(vec2(vRawUv.x * 4.0 + floor(vWPos.z), vRawUv.y * 3.0 + floor(vWPos.y)), 4096.0);
        e *= mix(room * (0.55 + 0.45 * vRawUv.y), 0.22, blind);
        e *= 1.0 - 0.8 * step(abs(vRawUv.x - 0.5), 0.02);`;
      if (opts.shop) e += `
        vec2 cell = vec2(floor(vWPos.z * 2.6), floor(vRawUv.y * 5.0));
        float goods = h21(mod(cell, 64.0));
        float shelf = step(fract(vRawUv.y * 5.0), 0.09) * step(vRawUv.y, 0.62);
        float item = step(fract(vRawUv.y * 5.0), 0.35 + goods * 0.5) * step(0.12, fract(vWPos.z * 2.6)) * step(vRawUv.y, 0.6);
        float ceilingLight = smoothstep(0.6, 1.0, vRawUv.y) * 0.5 + 0.55 * step(0.86, vRawUv.y) * step(0.7, fract(vWPos.z * 0.9));
        float person = step(0.8, h21(vec2(floor(vWPos.z * 0.8), 3.0))) * step(abs(fract(vWPos.z * 0.8) - 0.5), 0.14) * step(vRawUv.y, 0.66);
        e *= 0.34 + ceilingLight;
        e *= mix(1.0, 0.25 + goods * 0.75, item);
        e *= 1.0 - shelf * 0.6;
        e *= 1.0 - person * 0.85;`;
      if (opts.atlas) e += `
        #ifdef USE_MAP
          float lum = dot(sampledDiffuseColor.rgb, vec3(0.333));
          e *= smoothstep(0.02, 0.6, lum) + 0.04;
          diffuseColor.rgb *= 0.4;
        #endif`;
      frag = frag.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n{ ${e}\n totalEmissiveRadiance += e; }`);
    }

    if (opts.ground) {
      frag = frag
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          if (uWet > 0.5) roughnessFactor = mix(mix(0.4, 0.9, gDry), 0.05, gPuddle);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec3 flatN = normalize((viewMatrix * vec4(vWNrm, 0.0)).xyz);
            normal = normalize(mix(normal, flatN, gPuddle));
            if (uRipple > 0.5 && gPuddle > 0.01) {
              vec2 rn = rippleNormal(vWPos.xz) * gPuddle * 0.45;
              normal = normalize(normal + (viewMatrix * vec4(rn.x, 0.0, rn.y, 0.0)).xyz);
            }
          }`)
        .replace('#include <opaque_fragment>', `
          if (uReflOn > 0.5 && vWNrm.y > 0.9) {
            vec4 rc = uReflMatrix * vec4(vWPos, 1.0);
            vec3 wn = (vec4(normal, 0.0) * viewMatrix).xyz;
            vec3 V = normalize(cameraPosition - vWPos);
            vec2 uv = rc.xy / rc.w + wn.xz * vec2(0.04, 0.08);
            float rough = mix(mix(0.4, 0.9, gDry), 0.05, gPuddle);
            float lod = rough * 7.0 - 0.3;
            vec3 refl = vec3(0.0); float wsum = 0.0;
            for (int i = -2; i <= 2; i++) {
              float w = 1.0 - abs(float(i)) / 3.0;
              vec2 o = vec2(float(i) * 0.002, float(i) * 0.032) * max(rough - 0.05, 0.0) * 1.6;
              refl += textureLod(uRefl, uv + o, max(lod, 0.0)).rgb * w; wsum += w;
            }
            refl /= wsum;
            float F = 0.02 + 0.98 * pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
            float k = mix(mix(min(F, 0.38), 0.03, gDry), clamp(F + 0.3, 0.0, 0.82), gPuddle);
            outgoingLight = outgoingLight * (1.0 - k) + refl * k;
            // bright lamps and signs smear into long streaks on wet asphalt
            vec3 streak = vec3(0.0);
            float wob = (pnoise(vec2(vWPos.x * 9.0, vWPos.z * 2.0), 480.0) - 0.5) * 0.006;
            for (int i = 1; i <= 4; i++) {
              float w = 1.0 - float(i) / 5.0, o = float(i) * 0.028;
              streak += (max(textureLod(uRefl, uv + vec2(wob, o), 1.6).rgb - 0.9, 0.0)
                       + max(textureLod(uRefl, uv + vec2(wob, -o), 1.6).rgb - 0.9, 0.0)) * w;
            }
            outgoingLight += streak * 0.025 * (1.0 - gDry * 0.9);
          }
          #include <opaque_fragment>`);
    }
    s.fragmentShader = frag;
  };
  return mat;
}
