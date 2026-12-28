// Game rules. Fixed time step and seeded randomness: the same inputs always
// give the same run. Rendering only reads this state.
import { PERIOD, LANES, DT, SEED } from './config.js';
import { rng } from './rng.js';

export const TRAFFIC_SPEED = 12;
export const BRAKE_SPEED = 6;    // m/s, about 22 km/h
export const BRAKE_POWER = 45;   // m/s lost per second
export const CAR_COLORS = [0x2e6f9e, 0xd9d9d9, 0x23262b, 0x3f7d5a, 0x7b5ea7, 0xc7a23a];
const MAX_TRAFFIC = 16;

export function createSim() {
  const s = {};
  let r;

  s.reset = (seed = SEED) => {
    r = rng(seed);
    Object.assign(s, {
      time: 0, frame: 0, x: LANES[2], z: 0, vx: 0, steer: 0, braking: false, speed: 22, boost: 1, boosting: false,
      distance: 0, score: 0, crashed: false, crashTime: 0, nearMiss: 0, wraps: 0,
      freeLane: 2, nextRow: 45, start: 0,
      traffic: [],
      cam: { x: LANES[2] * 0.7, lagX: LANES[2], lagZ: 0 },
      events: [],
    });
    for (let i = 0; i < MAX_TRAFFIC; i++) s.traffic.push({ active: false, x: 0, z: 0, color: 0, truck: false, passed: false });
    fillRows();
  };

  // Rows of one or two cars. One lane next to the previous free lane always stays
  // open, and all traffic drives at the same speed, so there is always a way through.
  function fillRows() {
    while (s.nextRow < s.distanceAhead() + 230) {
      const step = r() < 0.5 ? -1 : 1;
      s.freeLane = Math.min(3, Math.max(0, s.freeLane + (r() < 0.6 ? step : 0)));
      const open = [0, 1, 2, 3].filter((l) => l !== s.freeLane);
      const count = r() < Math.min(0.65, 0.25 + (s.distance - s.start) / 4000) ? 2 : 1;
      for (let n = 0; n < count && open.length; n++) {
        const lane = open.splice(Math.floor(r() * open.length), 1)[0];
        const car = s.traffic.find((c) => !c.active);
        if (!car) break;
        car.active = true;
        car.passed = false;
        car.x = LANES[lane];
        car.z = s.z - (s.nextRow - s.distanceAhead()) - r.range(0, 3);
        car.truck = r() < 0.12;
        car.color = r.pick(CAR_COLORS);
      }
      s.nextRow += r.range(28, 40) - Math.min(8, (s.distance - s.start) / 500);
    }
  }
  // distance along the road measured in the traffic's moving frame
  s.distanceAhead = () => s.distance - TRAFFIC_SPEED * s.time;

  // the player takes the wheel from the attract-mode driver
  s.takeover = () => { s.start = s.distance; s.score = 0; s.nearMiss = 0; s.boost = 1; };

  // simple driver for the attract mode and for screenshots
  s.autopilot = () => {
    // room ahead in a lane; 0 while a car is alongside
    const room = (i) => {
      let best = 200;
      for (const c of s.traffic) {
        if (!c.active || Math.abs(c.x - LANES[i]) > 1.5) continue;
        const d = s.z - c.z, len = c.truck ? 5.8 : 4.5;
        if (d > -len) best = Math.min(best, Math.max(0, d - len));
      }
      return best;
    };
    let lane = 0;
    LANES.forEach((l, i) => { if (Math.abs(l - s.x) < Math.abs(LANES[lane] - s.x)) lane = i; });
    const here = room(lane);
    let goal = lane, value = here + 6;                 // prefer to stay
    for (const dir of [-1, 1]) {
      for (let n = lane + dir, k = 1; n >= 0 && n < 4; n += dir, k++) {
        if (room(n) <= (s.speed - TRAFFIC_SPEED) * 0.65 + 2) break; // too close to cross
        const v = room(n) - k * 2;
        if (here < 45 && v > value) { value = v; goal = lane + dir; }
      }
    }
    const dx = LANES[goal] - s.x - s.vx * 0.22;
    return { steer: Math.max(-1, Math.min(1, dx)), boost: false, brake: goal === lane && here < 8 };
  };

  s.step = (input) => {
    s.events.length = 0;
    s.time += DT;
    s.frame++;
    if (s.crashed) { s.crashTime += DT; s.speed = Math.max(0, s.speed - 40 * DT); }

    // The wheel turns over a moment and the car follows, so a turn eases in and
    // out. Turning back or letting go is quicker than turning in.
    const want = s.crashed ? 0 : input.steer || 0;
    const rate = (want === 0 || want * s.steer < 0 ? 11 : 8) * DT;
    s.steer += Math.max(-rate, Math.min(rate, want - s.steer));
    s.vx += (s.steer * 10.5 - s.vx) * Math.min(1, DT * 12);
    s.x += s.vx * DT;
    if (Math.abs(s.x) > 6.2) { s.x = Math.sign(s.x) * 6.2; s.vx = 0; s.steer = 0; }

    s.braking = false;
    if (!s.crashed) {
      s.braking = !!input.brake;
      s.boosting = !!input.boost && !s.braking && s.boost > 0.02;
      const cruise = Math.min(34, 22 + (s.distance - s.start) / 250);
      if (s.braking) {
        if (s.speed > BRAKE_SPEED + 4 && !s.wasBraking) s.events.push('brake');
        s.speed = Math.max(BRAKE_SPEED, s.speed - BRAKE_POWER * DT);
      } else {
        const target = s.boosting ? cruise + 16 : cruise;
        s.speed += (target - s.speed) * Math.min(1, DT * 1.8);
      }
      s.boost = Math.max(0, Math.min(1, s.boost + (s.boosting ? -0.35 : 0.06) * DT));
    }
    s.wasBraking = s.braking;
    s.z -= s.speed * DT;
    s.distance += s.speed * DT;
    if (!s.crashed) s.score += s.speed * DT * (s.boosting ? 2 : 1);

    for (const c of s.traffic) {
      if (!c.active) continue;
      const len = c.truck ? 3.6 : 2.25;
      const behind = c.z - s.z, sameLane = Math.abs(c.x - s.x) < 1.95;
      let v = s.crashed ? TRAFFIC_SPEED * Math.max(0, 1 - s.crashTime) : TRAFFIC_SPEED;
      // a driver behind you brakes too, so braking never gets you rear-ended
      if (!s.crashed && sameLane && behind > len + 2 && behind < len + 9) v = Math.min(v, s.speed);
      c.z -= v * DT;
      const dz = c.z - s.z, dx = Math.abs(c.x - s.x);
      if (!s.crashed && Math.abs(dz) < len + 2.1 && dx < 1.95) {
        s.crashed = true;
        s.speed = 6;
        s.events.push('crash');
      }
      if (!c.passed && dz > 3) {
        c.passed = true;
        if (!s.crashed && dx < 3.6) {
          s.nearMiss++;
          s.score += 100;
          s.boost = Math.min(1, s.boost + 0.18);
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
