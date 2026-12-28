// What the player keeps between runs: coins, cars, choices, goals and best runs.
import { MODES, CARS, PLACES, VIEWS } from './catalog.js';

export const MISSIONS = {
  nearMiss: { tiers: [5, 12, 25, 40], value: (s) => s.nearMiss },
  distance: { tiers: [1000, 2500, 5000, 8000], value: (s) => s.distance - s.start },
  speed: { tiers: [140, 170, 200], value: (s) => s.topSpeed },
  score: { tiers: [2000, 5000, 12000, 25000], value: (s) => s.score },
  checkpoints: { tiers: [3, 6, 10], mode: 'timetrial', value: (s) => s.checkpoints },
  police: { tiers: [30, 60, 120], mode: 'police', value: (s) => s.played },
  wrongway: { tiers: [200, 600, 1500], mode: 'twoway', value: (s) => s.wrongWay },
};
const REWARDS = [100, 200, 350, 500];
const TYPES = Object.keys(MISSIONS);

export function createProfile(platform) {
  const data = { coins: 0, owned: ['street'], car: 'street', mode: 'endless', place: 'rain', view: 'chase', best: {}, tiers: {}, slots: ['nearMiss', 'distance', 'speed'] };
  try { Object.assign(data, JSON.parse(platform.load('profile')) || {}); } catch { /* start fresh */ }
  // never trust what storage gives back
  data.coins = Math.max(0, Number(data.coins) || 0);
  data.owned = Array.isArray(data.owned) ? data.owned.filter((c) => CARS[c]) : [];
  if (!data.owned.includes('street')) data.owned.push('street');
  if (!data.owned.includes(data.car)) data.car = 'street';
  if (!MODES.includes(data.mode)) data.mode = 'endless';
  if (!PLACES.includes(data.place)) data.place = 'rain';
  if (!VIEWS.includes(data.view)) data.view = 'chase';
  if (!data.best || typeof data.best !== 'object') data.best = {};
  if (!data.tiers || typeof data.tiers !== 'object') data.tiers = {};
  data.slots = (Array.isArray(data.slots) ? data.slots : []).filter((t) => MISSIONS[t]).slice(0, 3);
  const oldBest = Number(platform.load('best')) || 0;      // from the first version
  if (oldBest && !data.best.endless) data.best.endless = [oldBest];

  const fresh = new Set();                                  // goals that start with the next run
  const save = () => platform.save('profile', JSON.stringify(data));
  const tierOf = (type) => Number(data.tiers[type]) || 0;
  const open = (type) => tierOf(type) < MISSIONS[type].tiers.length;
  const refill = (after = 0) => {
    for (let i = 0; i < TYPES.length && data.slots.length < 3; i++) {
      const type = TYPES[(after + i) % TYPES.length];
      if (!data.slots.includes(type) && open(type)) { data.slots.push(type); fresh.add(type); }
    }
  };
  data.slots = data.slots.filter(open);
  refill();
  fresh.clear();

  const mission = (type) => ({ type, mode: MISSIONS[type].mode, target: MISSIONS[type].tiers[tierOf(type)], reward: REWARDS[Math.min(tierOf(type), REWARDS.length - 1)] });

  return {
    data,
    save,
    missions: () => data.slots.map(mission),
    best: (mode = data.mode) => data.best[mode]?.[0] || 0,
    set(key, value) { data[key] = value; save(); },
    buy(car) {
      if (data.owned.includes(car) || data.coins < CARS[car].price) return false;
      data.coins -= CARS[car].price;
      data.owned.push(car);
      data.car = car;
      save();
      return true;
    },
    newRun() { fresh.clear(); },
    // goals met during the current run; the reward is paid at once
    check(sim) {
      if (sim.mode === 'free') return [];
      const done = [];
      for (const type of [...data.slots]) {
        if (fresh.has(type)) continue;
        const m = mission(type);
        if ((m.mode && m.mode !== sim.mode) || MISSIONS[type].value(sim) < m.target) continue;
        data.coins += m.reward;
        data.tiers[type] = tierOf(type) + 1;
        data.slots.splice(data.slots.indexOf(type), 1);
        refill(TYPES.indexOf(type) + 1);
        done.push(m);
      }
      if (done.length) save();
      return done;
    },
    finish(sim) {
      const score = Math.round(sim.score);
      if (sim.mode === 'free') return { coins: 0, record: false, score };
      const coins = Math.floor(score / 40) + sim.nearMiss * 5;
      const list = data.best[sim.mode] || (data.best[sim.mode] = []);
      const record = score > (list[0] || 0);
      if (score > 0) { list.push(score); list.sort((a, b) => b - a); list.length = Math.min(list.length, 5); }
      data.coins += coins;
      save();
      return { coins, record, score };
    },
  };
}
