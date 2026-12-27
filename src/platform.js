// One small interface over the CrazyGames SDK, the Poki SDK and a plain website.
/* global __PLATFORM__ */
export const PLATFORM = typeof __PLATFORM__ === 'string' ? __PLATFORM__ : 'web';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const timeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

export async function createPlatform() {
  let cg = null, poki = null, playing = false;
  if (PLATFORM === 'crazygames' && window.CrazyGames) {
    try {
      await timeout(window.CrazyGames.SDK.init(), 4000);
      if (window.CrazyGames.SDK.environment !== 'disabled') cg = window.CrazyGames.SDK;
    } catch { /* play on without the SDK */ }
  }
  if (PLATFORM === 'poki' && window.PokiSDK) {
    try { await timeout(window.PokiSDK.init(), 4000); } catch { /* ad blocker: play on */ }
    poki = window.PokiSDK;
  }
  safe(() => cg?.game.loadingStart());

  return {
    loaded() { safe(() => cg?.game.loadingStop()); safe(() => poki?.gameLoadingFinished()); },
    // never send the same gameplay event twice in a row
    start() { if (playing) return; playing = true; safe(() => cg?.game.gameplayStart()); safe(() => poki?.gameplayStart()); },
    stop() { if (!playing) return; playing = false; safe(() => cg?.game.gameplayStop()); safe(() => poki?.gameplayStop()); },
    celebrate() { safe(() => cg?.game.happytime()); },
    // an ad break between runs; onAd is called only if an ad really starts
    adBreak(onAd) {
      return new Promise((resolve) => {
        if (poki) { poki.commercialBreak(onAd).then(resolve, resolve); return; }
        if (cg) {
          try { cg.ad.requestAd('midgame', { adStarted: onAd, adFinished: resolve, adError: resolve }); } catch { resolve(); }
          return;
        }
        resolve();
      });
    },
    // CrazyGames asks games to use this instead of guessing from touch support
    deviceType() { return safe(() => cg?.user.systemInfo.device.type, null); },
    siteMuted() { return safe(() => !!cg?.game.settings?.muteAudio, false); },
    onSettings(fn) { safe(() => cg?.game.addSettingsChangeListener((s) => fn(!!s.muteAudio))); },
    load(key) { return safe(() => (cg ? cg.data.getItem(key) : localStorage.getItem(key)), null); },
    save(key, value) { safe(() => (cg ? cg.data.setItem(key, String(value)) : localStorage.setItem(key, String(value)))); },
  };
}
