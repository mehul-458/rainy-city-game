/* global __DEBUG__ */
import * as THREE from 'three';
import './style.css';
import { DT } from './config.js';
import { makeLayout } from './layout.js';
import { createSim } from './sim.js';
import { buildBaseScene } from './scene-base.js';
import { createPipeline, QUALITY } from './gfx/pipeline.js';
import { createPlatform } from './platform.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createInterpolator } from './interpolate.js';
import { t } from './i18n.js';

const DEBUG = typeof __DEBUG__ === 'boolean' ? __DEBUG__ : true;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

async function main() {
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t[el.dataset.t]; });
  const platform = await createPlatform();
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const layout = makeLayout();
  const sim = createSim();
  const base = buildBaseScene(layout);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 800);
  const audio = createAudio();

  const device = platform.deviceType();
  const touchDevice = device ? device !== 'desktop' : matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  document.body.classList.toggle('touch', touchDevice);
  // start light: a smooth game matters more than extra effects (High is in the pause menu)
  const guess = touchDevice || (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'medium';
  const saved = platform.load('quality');
  let quality = params.get('q') || (QUALITY[saved] || saved === 'classic' ? saved : guess);
  const autoQuality = !saved && !params.get('q');
  let level = params.has('level') ? Number(params.get('level')) : quality === 'classic' ? 0 : 9;
  let pipeline = null, resScale = 1;

  const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  function fit() {
    const w = innerWidth, h = innerHeight;
    const q = QUALITY[pipeline?.quality];
    renderer.setPixelRatio(!q || level === 0 ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, q.scale) * resScale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 82 : 62;
    camera.updateProjectionMatrix();
    pipeline?.resize();
  }

  async function setGraphics(name) {
    quality = name;
    if (name === 'classic') { level = 0; fit(); return; }
    if (!pipeline || pipeline.quality !== name) {
      $('loading').hidden = false;
      await tick();
      pipeline?.dispose();
      pipeline = createPipeline(renderer, layout, name);
      $('loading').hidden = true;
    }
    if (level === 0) level = 9;
    fit();
    pipeline.setLevel(level);
  }
  function setLevel(l) {
    level = l;
    if (l > 0 && !pipeline) pipeline = createPipeline(renderer, layout, quality === 'classic' ? guess : quality);
    fit();
    if (l > 0) pipeline.setLevel(l);
  }

  function placeCamera(s) {
    const lagged = level >= 8;
    const x = lagged ? s.cam.lagX : s.x, z = lagged ? s.cam.lagZ : s.z;
    camera.position.set(x * 0.7, 4.3, z + 9.2);
    camera.lookAt(x * 0.5, 1.1, z - 11);
  }
  function draw(info, s = sim) {
    placeCamera(s);
    if (level === 0) {
      base.sync(s);
      renderer.setRenderTarget(null);
      renderer.render(base.scene, camera);
    } else pipeline.render(s, camera, info);
  }

  // ---- game states: demo -> playing <-> paused -> over -> playing
  let state = 'demo', busy = false;
  let best = Number(platform.load('best')) || 0;
  audio.setMuted(platform.load('muted') === '1' || platform.siteMuted());
  platform.onSettings((m) => audio.setMuted(m));
  const show = () => {
    $('start').hidden = state !== 'demo';
    $('pause').hidden = state !== 'paused';
    $('over').hidden = state !== 'over';
    $('mute').textContent = audio.muted ? '🔇' : '🔊';
  };

  function takeWheel() {
    audio.unlock();
    if (state !== 'demo' || busy) return;
    if (sim.crashed) sim.reset();
    sim.takeover();
    state = 'playing';
    platform.start();
    show();
  }
  async function resumeAfterBreak(before) {
    busy = true;
    await platform.adBreak(() => audio.hold(true));
    audio.hold(false);
    input.clear();
    before();
    state = 'playing';
    busy = false;
    platform.start();
    show();
  }
  function togglePause() {
    audio.unlock();
    if (busy) return;
    if (state === 'playing') { state = 'paused'; platform.stop(); input.clear(); show(); }
    else if (state === 'paused') resumeAfterBreak(() => {});
    else if (state === 'over' && sim.crashTime > 0.8) restart();
  }
  const restart = () => { if (!busy) resumeAfterBreak(() => { sim.reset((Math.random() * 1e9) | 0); }); };

  let fpsOn = false;
  const input = createInput({
    onAny: takeWheel,
    onPause: togglePause,
    onKey(code) {
      if (code === 'Enter' && state === 'over' && sim.crashTime > 0.8) restart();
      if (!DEBUG) return;
      const m = code.match(/^(?:Digit|Numpad)(\d)$/);
      if (m) setLevel(Number(m[1]));
      if (code === 'KeyF') { fpsOn = !fpsOn; $('fps').hidden = !fpsOn; }
    },
  });
  $('resume').onclick = togglePause;
  $('again').onclick = restart;
  $('pausebtn').onclick = togglePause;
  $('mute').onclick = () => { audio.unlock(); audio.setMuted(!audio.muted); platform.save('muted', audio.muted ? 1 : 0); show(); };
  $('quality').value = quality;
  $('quality').onchange = async (e) => { const v = e.target.value; platform.save('quality', v); e.target.blur(); await setGraphics(v); };
  document.addEventListener('visibilitychange', () => {
    audio.hold(document.hidden);
    if (document.hidden && state === 'playing') togglePause();
  });
  addEventListener('resize', fit);

  await tick();
  if (level > 0) await setGraphics(quality === 'classic' ? guess : quality);
  else fit();
  $('loading').hidden = true;
  platform.loaded();
  show();

  // ---- main loop with a fixed time step
  const smooth = createInterpolator();
  smooth.remember(sim);
  let last = performance.now(), acc = 0, popup = 0, frozen = false;
  let age = 0, frames = 0, spent = 0, fps = 0, fpsT = 0, fpsN = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (frozen) return;
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (state !== 'paused' && !busy) acc += elapsed;
    let steps = 0;
    while (acc >= DT && steps++ < 6) {
      acc -= DT;
      smooth.remember(sim);
      sim.step(state === 'demo' ? sim.autopilot() : input.read());
      for (const ev of sim.events) {
        if (ev === 'nearmiss' && state === 'playing') { popup = 0.9; audio.whoosh(); }
        if (ev === 'brake' && state === 'playing') audio.screech();
        if (ev === 'crash' && state === 'playing') {
          state = 'over';
          audio.crash();
          platform.stop();
          const score = Math.round(sim.score);
          if (score > best) { best = score; platform.save('best', best); platform.celebrate(); }
          $('final').textContent = score;
          show();
        }
      }
      if (state === 'demo' && sim.crashed && sim.crashTime > 1) sim.reset();
    }
    if (steps >= 6) acc = 0;
    popup = Math.max(0, popup - elapsed);
    $('near').style.opacity = Math.min(1, popup * 2);
    $('score').textContent = state === 'demo' ? 0 : Math.round(sim.score);
    $('best').textContent = best;
    $('speed').textContent = Math.round(sim.speed * 3.6);
    $('boost').style.transform = `scaleX(${sim.boost.toFixed(3)})`;
    audio.update(sim.speed, state === 'playing');
    const braking = state === 'playing' && sim.braking;
    $('brake').classList.toggle('on', braking);
    $('speed').classList.toggle('braking', braking);
    draw(undefined, smooth.blend(sim, Math.min(1, acc / DT)));

    fpsT += elapsed; fpsN++;
    if (fpsT > 0.5) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fpsOn) $('fps').textContent = `LEVEL ${level} · ${Math.round(fps)} fps`; }
    // keep it smooth: lower the resolution first, then the quality tier
    age += elapsed;
    if (autoQuality && level > 0 && age > 3 && state !== 'paused' && !busy && !document.hidden) {
      frames++; spent += elapsed;
      if (spent > 2) {
        const rate = frames / spent;
        frames = 0; spent = 0;
        if (rate < 50) {
          if (resScale > 0.7) { resScale -= 0.15; fit(); }
          // rebuilding the scene pauses briefly, so mid-run only when it is bad
          else if (quality !== 'low' && (state !== 'playing' || rate < 30)) {
            resScale = 1; age = 0;
            setGraphics(quality === 'high' ? 'medium' : 'low').then(() => { $('quality').value = quality; });
          }
        }
      }
    }
  }
  requestAnimationFrame(loop);

  // ---- screenshot hook: freeze the game at a chosen moment and LEVEL
  if (DEBUG) {
    window.__game = {
      shot({ level: l = 9, time = 6, debugAO = false, hud = false } = {}) {
        frozen = true;
        setLevel(l);
        sim.reset();
        sim.takeover();
        const n = Math.round(time * 60);
        for (let i = 0; i < n; i++) { sim.step(sim.autopilot()); if (i >= n - 4) draw({ debugAO }); }
        for (const id of ['hud', 'start', 'pause', 'over', 'touch']) $(id).style.visibility = hud ? '' : 'hidden';
        renderer.info.autoReset = false;
        renderer.info.reset();
        draw({ debugAO });
        const info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, copies: pipeline?.copies || 0, crashed: sim.crashed, x: sim.x, z: sim.z };
        renderer.info.autoReset = true;
        return info;
      },
      ready: true,
    };
  }
}

main().catch((e) => {
  console.error(e);
  document.getElementById('loading').textContent = 'This game needs WebGL 2. Please try an up-to-date browser.';
});
