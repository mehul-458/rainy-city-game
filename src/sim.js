// Game rules. Fixed time step and seeded randomness: the same inputs always
// give the same run. Rendering only reads this state.
import { PERIOD, LANES, DT, SEED } from './config.js';
import { rng } from './rng.js';
import { CARS, VEHICLES, PLAYER_HALF } from './catalog.js';

export const TRAFFIC_SPEED = 12;
export const BRAKE_SPEED = 6;                 // m/s, about 22 km/h
export const CHECKPOINT = 400;                // time trial, metres
export const TRAFFIC_COLORS = [0x2e6f9e, 0xd9d9d9, 0x23262b, 0x3f7d5a, 0x7b5ea7, 0xc7a23a, 0x9b2f2f];
const MAX_TRAFFIC = 18;
const KINDS = Object.keys(VEHICLES);
const TOTAL_WEIGHT = KINDS.reduce((a, k) => a + VEHICLES[k].weight, 0);

export function createSim() {
  const s = {};
  let r;

  s.reset = (seed = SEED, mode = s.mode || 'endless', car = s.car || 'street') => {
    r = rng(seed);
    const [hl, hw] = PLAYER_HALF[car];
    Object.assign(s, {
      mode, car, stats: CARS[car], hl, hw,
      time: 0, frame: 0, x: LANES[2], z: 0, vx: 0, steer: 0, braking: false, wasBraking: false,
      speed: mode === 'police' ? 28 : 22, boost: 1, boosting: false,
      distance: 0, start: 0, score: 0, crashed: false, overReason: '', crashTime: 0, wraps: 0,
      nearMiss: 0, topSpeed: 0, wrongWay: 0, wrongNow: false, checkpoints: 0, played: 0,
      timeLeft: 45, gap: 26, policeX: LANES[2], policeBack: 9, ghost: 0, shield: !!CARS[car].shield,
      freeLane: 2, nextRow: 45, nextOncoming: 90,
      traffic: [],
      cam: { lagX: LANES[2], lagZ: 0 },
      events: [],
    });
    for (let i = 0; i < MAX_TRAFFIC; i++) s.traffic.push({ active: false, x: 0, z: 0, kind: 'sedan', color: 0, dir: 1, hl: 2.25, hw: 0.96, passed: false });
    fillRows();
  };

  const pickKind = () => {
    let t = r() * TOTAL_WEIGHT;
    for (const k of KINDS) { t -= VEHICLES[k].weight; if (t <= 0) return k; }
    return 'sedan';
  };

  function spawn(lane, ahead, dir) {
    const car = s.traffic.find((c) => !c.active);
    if (!car) return null;
    const kind = pickKind();
    Object.assign(car, {
      active: true, passed: false, kind, dir, x: LANES[lane], z: s.z - ahead,
      hl: VEHICLES[kind].hl, hw: VEHICLES[kind].hw, color: r.pick(TRAFFIC_COLORS),
    });
    return car;
  }

  // distance along the road measured in each traffic stream's moving frame
  const sameFrame = () => s.distance - TRAFFIC_SPEED * s.time;
  const oncomingFrame = () => s.distance + TRAFFIC_SPEED * s.time;

  // Same-direction traffic comes in rows. One lane next to the previous free
  // lane always stays open and the whole stream drives at one speed, so there is
  // always a way through. In two-way mode oncoming cars use the left two lanes
  // and one of the right two lanes is always open.
  function fillRows() {
    const two = s.mode === 'twoway';
    const lanes = two ? [2, 3] : [0, 1, 2, 3];
    const hardness = () => s.distance - s.start;
    while (s.nextRow < sameFrame() + 230) {
      const step = r() < 0.5 ? -1 : 1;
      s.freeLane = Math.min(lanes[lanes.length - 1], Math.max(lanes[0], s.freeLane + (r() < 0.6 ? step : 0)));
      const open = lanes.filter((l) => l !== s.freeLane);
      const count = r() < Math.min(0.65, 0.25 + hardness() / 4000) ? 2 : 1;
      let longest = 2.25;
      for (let n = 0; n < count && open.length; n++) {
        const lane = open.splice(Math.floor(r() * open.length), 1)[0];
        const car = spawn(lane, s.nextRow - sameFrame() + r.range(0, 3), 1);
        if (car) longest = Math.max(longest, car.hl);
      }
      const calm = s.mode === 'free' ? 8 : 0;
      s.nextRow += r.range(28, 40) - Math.min(8, hardness() / 500) + (longest - 2.25) * 2 + calm;
    }
    if (two) {
      while (s.nextOncoming < oncomingFrame() + 250) {
        spawn(r() < 0.5 ? 0 : 1, s.nextOncoming - oncomingFrame(), -1);
        s.nextOncoming += r.range(50, 85);
      }
    }
  }

  // the player takes the wheel from the attract-mode driver
  s.takeover = () => {
    s.start = s.distance; s.score = 0; s.nearMiss = 0; s.boost = 1; s.topSpeed = 0;
    s.wrongWay = 0; s.checkpoints = 0; s.played = 0; s.timeLeft = 45; s.gap = 26;
  };

  // simple driver for the attract mode, screenshots and the fairness test
  s.autopilot = () => {
    const room = (i) => {                       // free road ahead; 0 while a car is alongside
      let best = 200;
      for (const c of s.traffic) {
        if (!c.active || Math.abs(c.x - LANES[i]) > 1.5) continue;
        const d = s.z - c.z, len = c.hl + s.hl;
        if (d > -len) best = Math.min(best, Math.max(0, d - len));
      }
      return best;
    };
    const first = s.mode === 'twoway' ? 2 : 0;
    let lane = 0;
    LANES.forEach((l, i) => { if (Math.abs(l - s.x) < Math.abs(LANES[lane] - s.x)) lane = i; });
    const here = room(lane);
    let goal = lane, value = here + 6;          // prefer to stay
    for (const dir of [-1, 1]) {
      for (let n = lane + dir, k = 1; n >= first && n < 4; n += dir, k++) {
        if (room(n) <= (s.speed - TRAFFIC_SPEED) * 0.65 + 2) break;
        const v = room(n) - k * 2;
        if (here < 45 && v > value) { value = v; goal = lane + dir; }
      }
    }
    if (goal < first) goal = first;
    const dx = LANES[goal] - s.x - s.vx * 0.22;
    const chased = s.mode === 'police' && s.gap < 18 && here > 55;
    return { steer: Math.max(-1, Math.min(1, dx)), boost: chased, brake: goal === lane && here < 9 };
  };

  function end(reason) {
    if (s.crashed) return;
    s.crashed = true;
    s.overReason = reason;
    s.events.push(reason === 'time' ? 'timeup' : reason === 'busted' ? 'busted' : 'crash');
  }

  function hit() {
    if (s.ghost > 0) return;
    if (s.mode === 'free' || s.mode === 'timetrial' || s.shield) {
      // bump: slow down and pass through traffic for a moment
      if (s.mode === 'timetrial') s.timeLeft = Math.max(0, s.timeLeft - 5);
      if (s.shield && s.mode !== 'free' && s.mode !== 'timetrial') s.shield = false;
      s.ghost = 2.2;
      s.speed = 9;
      s.events.push('bump');
      return;
    }
    s.speed = 6;
    end(s.mode === 'police' ? 'busted' : 'crash');
  }

  s.step = (input) => {
    s.events.length = 0;
    s.time += DT;
    s.frame++;
    if (s.crashed) { s.crashTime += DT; s.speed = Math.max(0, s.speed - (s.overReason === 'time' ? 12 : 40) * DT); }
    else s.played += DT;
    s.ghost = Math.max(0, s.ghost - DT);
    const st = s.stats;

    // The wheel turns over a moment and the car follows, so a turn eases in and
    // out. Turning back or letting go is quicker than turning in.
    const want = s.crashed ? 0 : input.steer || 0;
    const rate = (want === 0 || want * s.steer < 0 ? 11 : 8) * DT;
    s.steer += Math.max(-rate, Math.min(rate, want - s.steer));
    s.vx += (s.steer * st.lateral - s.vx) * Math.min(1, DT * 12);
    s.x += s.vx * DT;
    if (Math.abs(s.x) > 6.2) { s.x = Math.sign(s.x) * 6.2; s.vx = 0; s.steer = 0; }

    s.braking = false;
    if (!s.crashed) {
      s.braking = !!input.brake;
      s.boosting = !!input.boost && !s.braking && s.boost > 0.02;
      // a chase starts fast, so there is time to react before the police close in
      const cruise = Math.min(st.cruise, (s.mode === 'police' ? 28 : 22) + (s.distance - s.start) / 250);
      if (s.braking) {
        if (s.speed > BRAKE_SPEED + 4 && !s.wasBraking) s.events.push('brake');
        s.speed = Math.max(BRAKE_SPEED, s.speed - st.brake * DT);
      } else {
        const target = s.boosting ? cruise + 16 : cruise;
        s.speed += (target - s.speed) * Math.min(1, DT * (s.boosting ? 2.4 : 1.8));
      }
      s.boost = Math.max(0, Math.min(1, s.boost + (s.boosting ? -st.drain : 0.06) * DT));
      s.topSpeed = Math.max(s.topSpeed, s.speed * 3.6);
    } else s.boosting = false;
    s.wasBraking = s.braking;
    s.z -= s.speed * DT;
    s.distance += s.speed * DT;

    s.wrongNow = s.mode === 'twoway' && s.x < -0.5 && s.speed > 18 && !s.crashed;
    if (!s.crashed) {
      s.score += s.speed * DT * (s.boosting ? 2 : 1) * (s.wrongNow ? 2.5 : 1);
      if (s.wrongNow) s.wrongWay += s.speed * DT;
      if (s.mode === 'timetrial') {
        s.timeLeft -= DT;
        if (s.distance - s.start >= (s.checkpoints + 1) * CHECKPOINT) {
          s.checkpoints++;
          s.timeLeft += Math.max(9, 16 - s.checkpoints * 0.5);
          s.score += 500;
          s.events.push('checkpoint');
        }
        if (s.timeLeft <= 0) { s.timeLeft = 0; end('time'); }
      }
    }
    if (s.mode === 'police') {
      // the police car keeps a steady pace: stay faster than it
      const police = Math.min(35, 26 + s.played * 0.07);
      if (!s.crashed) {
        s.gap = Math.min(40, s.gap + (s.speed - police) * DT);
        if (s.gap <= 4.6) end('busted');
      } else s.gap = Math.max(s.hl + 2.6, s.gap - 14 * DT);
      // drawn closer than the real gap, so that it stays in the picture
      s.policeBack = 4.6 + Math.max(0, s.gap - 4.6) * 0.1;
      let target = s.x;                        // the police car swerves round traffic
      for (const c of s.traffic) {
        if (c.active && Math.abs(c.z - s.z - s.policeBack) < c.hl + 4 && Math.abs(c.x - target) < 2) target = c.x + (c.x > 0 ? -3.5 : 3.5);
      }
      s.policeX += (target - s.policeX) * Math.min(1, DT * 3);
    }

    for (const c of s.traffic) {
      if (!c.active) continue;
      const len = c.hl + s.hl;
      const behind = c.z - s.z, sameLane = Math.abs(c.x - s.x) < c.hw + s.hw;
      let v = TRAFFIC_SPEED * c.dir * (s.crashed ? Math.max(0, 1 - s.crashTime) : 1);
      // a driver behind you brakes too, so braking never gets you rear-ended
      if (!s.crashed && c.dir > 0 && sameLane && behind > len - 1 && behind < len + 7) v = Math.min(v, s.speed);
      c.z -= v * DT;
      const dz = c.z - s.z, dx = Math.abs(c.x - s.x);
      if (!s.crashed && Math.abs(dz) < len - 0.15 && dx < c.hw + s.hw - 0.05) hit();
      if (!c.passed && dz > c.hl + 0.8) {
        c.passed = true;
        if (!s.crashed && s.ghost <= 0 && dx < c.hw + s.hw + 1.7) {
          const points = s.wrongNow ? 250 : 100;
          s.nearMiss++;
          s.score += points;
          s.boost = Math.min(1, s.boost + 0.18);
          if (s.mode === 'police') s.gap = Math.min(40, s.gap + 2.5);
          s.events.push('nearmiss');
        }
      }
      if (dz > 30) c.active = false;
    }
    fillRows();

    // wrap the world: everything shifts by one period, so nothing visibly changes
    if (s.z < -PERIOD) {
      s.z += PERIOD;
      s.wraps++;
      for (const c of s.traffic) c.z += PERIOD;
      s.cam.lagZ += PERIOD;
    }
    s.cam.lagX += (s.x - s.cam.lagX) * Math.min(1, DT * 16);
    s.cam.lagZ += (s.z - s.cam.lagZ) * Math.min(1, DT * 14);
  };

  s.reset();
  return s;
}
