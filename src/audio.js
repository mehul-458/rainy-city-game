// All sound is synthesised, so there are no audio files to license or load.
export function createAudio() {
  let ctx = null, master, engine, engine2, engineGain, muted = false, held = false;

  function noiseBuffer(seconds) {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  const apply = () => { if (master) master.gain.value = muted || held ? 0 : 0.5; };

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.connect(ctx.destination); apply();
      const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engine = ctx.createOscillator(); engine.type = 'sawtooth';
      engine2 = ctx.createOscillator(); engine2.type = 'square';
      engine.connect(low); engine2.connect(low); low.connect(engineGain); engineGain.connect(master);
      engine.start(); engine2.start();
      const rain = ctx.createBufferSource(); rain.buffer = noiseBuffer(3); rain.loop = true;
      const hi = ctx.createBiquadFilter(); hi.type = 'bandpass'; hi.frequency.value = 2600; hi.Q.value = 0.4;
      const rg = ctx.createGain(); rg.gain.value = 0.05;
      rain.connect(hi); hi.connect(rg); rg.connect(master); rain.start();
    }
    if (ctx.state !== 'running') ctx.resume();
  }

  function burst(freq, q, dur, gain, sweep) {
    if (!ctx) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuffer(dur);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(freq, ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(freq * sweep, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f); f.connect(g); g.connect(master); src.start();
  }

  return {
    unlock,
    update(speed, active) {
      if (!ctx) return;
      const f = 38 + speed * 2.1;
      engine.frequency.setTargetAtTime(f, ctx.currentTime, 0.08);
      engine2.frequency.setTargetAtTime(f * 0.501, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(active ? 0.11 : 0.02, ctx.currentTime, 0.1);
    },
    whoosh() { burst(900, 1.2, 0.35, 0.5, 0.35); },
    screech() { burst(1700, 4, 0.35, 0.22, 0.65); },
    crash() { burst(180, 0.7, 0.8, 1.6, 0.3); burst(2500, 0.6, 0.35, 0.5, 0.4); },
    setMuted(m) { muted = m; apply(); },
    hold(h) { held = h; apply(); },   // silence during ads and when hidden
    get muted() { return muted; },
  };
}
