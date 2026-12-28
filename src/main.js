/* global __DEBUG__ */
import * as THREE from 'three';
import './style.css';
import { DT } from './config.js';
import { makeLayout } from './layout.js';
import { createSim, CHECKPOINT } from './sim.js';
import { buildBaseScene } from './scene-base.js';
import { createPipeline, QUALITY } from './gfx/pipeline.js';
import { PLACE_LOOK } from './gfx/places.js';
import { placeCamera } from './rig.js';
import { createStreaks } from './boostfx.js';
import { createProfile } from './profile.js';
import { createMenu, missionText } from './menu.js';
import { VIEWS } from './catalog.js';
import { createPlatform } from './platform.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createInterpolator } from './interpolate.js';
import { t } from './i18n.js';

const DEBUG = typeof __DEBUG__ === 'boolean' ? __DEBUG__ : true;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// touch the page only when a value really changes
const shown = new Map();
function set(id, value) {
  if (shown.get(id) !== value) { shown.set(id, value); $(id).textContent = value; }
}

async function main() {
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t[el.dataset.t]; });
  const platform = await createPlatform();
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const profile = createProfile(platform);
  const layout = makeLayout();
  const sim = createSim();
  const smooth = createInterpolator();
  const base = buildBaseScene(layout);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 800);
  const audio = createAudio();
  const streaks = createStreaks($('streaks'));

  const newRun = (seed) => {
    sim.reset(seed, profile.data.mode, profile.data.car);
    profile.newRun();
    smooth.remember(sim);
  };
  newRun();

  const device = platform.deviceType();
  const touchDevice = device ? device !== 'desktop' : matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  document.body.classList.toggle('touch', touchDevice);
  // start light: a smooth game matters more than extra effects (High is in the pause menu)
  const guess = touchDevice || (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'medium';
  const saved = platform.load('quality');
  let quality = params.get('q') || (QUALITY[saved] || saved === 'classic' ? saved : guess);
  const autoQuality = !saved && !params.get('q');
  let level = params.has('level') ? Number(params.get('level')) : quality === 'classic' ? 0 : 9;
  let place = profile.data.place, view = profile.data.view;
  let pipeline = null, resScale = 1, rush = 0;

  const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  function fit() {
    const w = innerWidth, h = innerHeight;
    const q = QUALITY[pipeline?.quality];
    renderer.setPixelRatio(!q || level === 0 ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, q.scale) * resScale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline?.resize();
  }
  function build(name) {
    pipeline?.dispose();
    pipeline = createPipeline(renderer, layout, name, place);
    pipeline.prepare(camera);
  }

  async function setGraphics(name) {
    quality = name;
    if (name === 'classic') { level = 0; fit(); return; }
    if (!pipeline || pipeline.quality !== name) {
      $('loading').hidden = false;
      await tick();
      build(name);
      $('loading').hidden = true;
    }
    if (level === 0) level = 9;
    fit();
    pipeline.setLevel(level);
  }
  function setLevel(l) {
    level = l;
    if (l > 0 && !pipeline) build(quality === 'classic' ? guess : quality);
    fit();
    if (l > 0) pipeline.setLevel(l);
  }
  function setPlace(name) {
    place = name;
    base.setPlace(name);
    pipeline?.setPlace(name);
    audio.rain(PLACE_LOOK[name].weather === 'rain');
  }
  setPlace(place);

  function draw(info = {}, s = sim) {
    const i = { view, rush, ...info };
    placeCamera(camera, s, view, level >= 8, rush, innerWidth < innerHeight);
    if (level === 0) {
      base.sync(s, i);
      renderer.setRenderTarget(null);
      renderer.render(base.scene, camera);
    } else pipeline.render(s, camera, i);
  }

  // ---- game states: demo -> playing <-> paused -> over -> playing
  let state = 'demo', busy = false, note = { text: '', time: 0 };
  audio.setMuted(platform.load('muted') === '1' || platform.siteMuted());
  platform.onSettings((m) => audio.setMuted(m));
  const toast = (text, time = 2) => { note = { text, time }; };
  const show = () => {
    const inMenu = menu.isOpen;
    $('start').hidden = state !== 'demo' || inMenu;
    $('pause').hidden = state !== 'paused' || inMenu;
    $('over').hidden = state !== 'over' || inMenu;
    $('touch').hidden = inMenu;
    $('mute').textContent = audio.muted ? '🔇' : '🔊';
  };

  function takeWheel() {
    audio.unlock();
    if (state !== 'demo' || busy || menu.isOpen) return;
    if (sim.crashed) newRun();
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
    if (menu.isOpen) { closeMenu(); return; }
    if (state === 'playing') { state = 'paused'; platform.stop(); input.clear(); show(); }
    else if (state === 'paused') resumeAfterBreak(() => {});
    else if (state === 'over' && sim.crashTime > 0.8) restart();
  }
  const startRun = () => { newRun((Math.random() * 1e9) | 0); sim.takeover(); };
  const restart = () => { if (!busy) resumeAfterBreak(startRun); };

  // ---- menu
  const menu = createMenu({
    root: $('menu'), profile,
    onPlace(name) { setPlace(name); },
    onPick() { if (state === 'demo') newRun(); },   // preview the car behind the menu
    onDrive() {
      audio.unlock();
      if (busy) return;
      menu.close();
      // a run that is given up still counts
      if (state === 'paused' && !sim.crashed) profile.finish(sim);
      if (state === 'demo') {
        newRun((Math.random() * 1e9) | 0);
        sim.takeover();
        input.clear();
        state = 'playing';
        platform.start();
        show();
      } else restart();
      $('menubtn').blur();
    },
    onClose() { closeMenu(); },
  });
  function openMenu() {
    if (busy || menu.isOpen) return;
    if (state === 'playing') { state = 'paused'; platform.stop(); }
    input.clear();
    menu.open();
    show();
  }
  function closeMenu() {
    menu.close();
    input.clear();
    show();
  }

  function cycleView() {
    view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    profile.set('view', view);
    toast(t.views[view], 1.2);
  }

  let fpsOn = false;
  const input = createInput({
    onAny: takeWheel,
    onPause: togglePause,
    onKey(code) {
      if (code === 'Enter' && state === 'over' && !menu.isOpen && sim.crashTime > 0.8) restart();
      if (code === 'KeyC') cycleView();
      if (code === 'KeyM') { if (menu.isOpen) closeMenu(); else openMenu(); }
      if (!DEBUG) return;
      const m = code.match(/^(?:Digit|Numpad)(\d)$/);
      if (m) setLevel(Number(m[1]));
      if (code === 'KeyF') { fpsOn = !fpsOn; $('fps').hidden = !fpsOn; }
      if (code === 'KeyG') { profile.set('coins', profile.data.coins + 5000); if (menu.isOpen) menu.refresh(); }
    },
  });
  const press = (id, fn) => { $(id).onclick = (e) => { e.currentTarget.blur(); fn(); }; };
  press('resume', togglePause);
  press('again', restart);
  press('pausebtn', togglePause);
  press('menubtn', openMenu);
  press('viewbtn', cycleView);
  press('startmenu', openMenu);
  press('pausemenu', openMenu);
  press('overmenu', openMenu);
  press('mute', () => { audio.unlock(); audio.setMuted(!audio.muted); platform.save('muted', audio.muted ? 1 : 0); show(); });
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

  function finishRun() {
    state = 'over';
    platform.stop();
    const { coins, record, score } = profile.finish(sim);
    if (record && score > 0) platform.celebrate();
    $('overtitle').textContent = sim.overReason === 'time' ? t.timeup : sim.overReason === 'busted' ? t.busted : t.over;
    $('final').textContent = score;
    $('dist').textContent = `${Math.round(sim.distance - sim.start)} m`;
    $('nears').textContent = sim.nearMiss;
    $('won').textContent = `+${coins}`;
    $('record').hidden = !(record && score > 0);
    show();
  }

  // ---- main loop with a fixed time step
  smooth.remember(sim);
  let last = performance.now(), acc = 0, popup = 0, frozen = false, wasBoosting = false;
  let age = 0, frames = 0, spent = 0, fps = 0, fpsT = 0, fpsN = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (frozen) return;
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    const still = state === 'paused' || busy;
    if (!still) acc += elapsed;
    let steps = 0;
    while (acc >= DT && steps++ < 6) {
      acc -= DT;
      smooth.remember(sim);
      sim.step(state === 'demo' ? sim.autopilot() : input.read());
      if (state === 'playing') {
        for (const ev of sim.events) {
          if (ev === 'nearmiss') { popup = 0.9; $('near').textContent = `${t.near} +${sim.wrongNow ? 250 : 100}`; audio.whoosh(); }
          if (ev === 'brake') audio.screech();
          if (ev === 'checkpoint') { audio.chime(); toast(`${t.checkpoint} +500`); }
          if (ev === 'bump') { audio.crash(); if (sim.mode !== 'free') toast(sim.mode === 'timetrial' ? '−5 s' : t.shieldLost); }
          if (ev === 'crash' || ev === 'busted') { audio.crash(); finishRun(); }
          if (ev === 'timeup') finishRun();
        }
      }
      if (state === 'demo' && sim.crashed && sim.crashTime > 1) newRun();
    }
    if (steps >= 6) acc = 0;

    const playing = state === 'playing';
    if (playing) for (const m of profile.check(sim)) { audio.chime(); toast(`${t.goalDone}: ${missionText(m)} +${m.reward} 🪙`, 3.5); }

    const boosting = playing && sim.boosting;
    if (boosting && !wasBoosting) audio.boost();
    wasBoosting = boosting;
    if (!still) rush += ((boosting ? 1 : 0) - rush) * Math.min(1, elapsed * (boosting ? 7 : 3.5));
    streaks(still ? 0 : rush, elapsed);

    popup = Math.max(0, popup - elapsed);
    if (!still) note.time = Math.max(0, note.time - elapsed);
    $('near').style.opacity = Math.min(1, popup * 2);
    set('toast', note.text);
    $('toast').style.opacity = Math.min(1, note.time * 2);
    set('score', state === 'demo' ? 0 : Math.round(sim.score));
    set('best', profile.best(sim.mode));
    set('speed', Math.round(sim.speed * 3.6));
    set('coins', profile.data.coins);
    $('boost').style.transform = `scaleX(${sim.boost.toFixed(3)})`;

    // the line under the buttons depends on the mode
    let status = '';
    const live = state === 'playing' || state === 'paused';
    if (live && sim.mode === 'timetrial') status = `⏱ ${Math.ceil(sim.timeLeft)} s   ⚑ ${Math.max(0, Math.ceil((sim.checkpoints + 1) * CHECKPOINT - (sim.distance - sim.start)))} m`;
    else if (live && sim.mode === 'police') status = `🚓 ${t.policeGap} ${Math.max(0, Math.round(sim.gap - 4.6))} m`;
    else if (playing && sim.wrongNow) status = t.wrongway;
    if (live && sim.shield) status = `🛡 ${status}`;
    set('status', status.trim());
    $('status').hidden = !status;
    $('status').classList.toggle('alert', (sim.mode === 'timetrial' && sim.timeLeft < 10) || (sim.mode === 'police' && sim.gap < 14));

    const chase = sim.mode === 'police' && playing ? Math.max(0.05, 1 - (sim.gap - 4.6) / 30) : 0;
    audio.update(sim.speed, playing, boosting, chase);
    $('siren').classList.toggle('on', chase > 0);
    $('siren').style.opacity = chase ? (0.25 + chase * 0.75).toFixed(2) : 0;
    const braking = playing && sim.braking;
    $('brake').classList.toggle('on', braking);
    $('speed').classList.toggle('braking', braking);
    draw(undefined, smooth.blend(sim, Math.min(1, acc / DT)));

    fpsT += elapsed; fpsN++;
    if (fpsT > 0.5) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fpsOn) $('fps').textContent = `LEVEL ${level} · ${quality} · ${Math.round(fps)} fps`; }
    // keep it smooth: lower the resolution first, then the quality tier
    age += elapsed;
    if (autoQuality && level > 0 && age > 3 && !still && !menu.isOpen && !document.hidden) {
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

  // ---- screenshot hook: freeze the game at a chosen moment
  if (DEBUG) {
    window.__game = {
      shot({ level: l = 9, time = 6, debugAO = false, hud = false, mode = 'endless', car = 'street', place: p = 'rain', view: v = 'chase', boost = false, lineup = false } = {}) {
        frozen = true;
        setPlace(p);
        view = v;
        setLevel(l);
        sim.reset(undefined, mode, car);
        sim.takeover();
        rush = boost ? 1 : 0;
        const n = Math.round(time * 60);
        for (let i = 0; i < n; i++) {
          sim.step({ ...sim.autopilot(), boost: boost && i > n - 60 });
          if (i >= n - 4) draw({ debugAO });
        }
        if (lineup) {                            // every vehicle side by side
          const rows = [['auto', -5.25, 10], ['hatch', -1.75, 10], ['sedan', 1.75, 16], ['suv', 5.25, 12], ['van', -5.25, 24], ['truck', -1.75, 26], ['bus', 5.25, 28]];
          sim.traffic.forEach((c, i) => {
            const row = rows[i];
            c.active = !!row;
            if (row) Object.assign(c, { kind: row[0], x: row[1], z: sim.z - row[2], dir: 1, color: 0x2e6f9e });
          });
        }
        for (const id of ['hud', 'start', 'pause', 'over', 'touch']) $(id).style.visibility = hud ? '' : 'hidden';
        streaks(rush, 0.3);
        renderer.info.autoReset = false;
        renderer.info.reset();
        draw({ debugAO });
        const info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, crashed: sim.crashed, x: sim.x, z: sim.z };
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
