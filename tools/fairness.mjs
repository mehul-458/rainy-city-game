// Runs the game logic without graphics over many random seeds and reports how
// long a simple driver survives. A sudden drop means traffic became unfair.
import { createSim } from '../src/sim.js';
const RUNS = 60, LIMIT = 180 * 60;
const sim = createSim();
const times = [];
for (let seed = 1; seed <= RUNS; seed++) {
  sim.reset(seed);
  let n = 0;
  while (!sim.crashed && n++ < LIMIT) sim.step(sim.autopilot());
  times.push(n / 60);
}
times.sort((a, b) => a - b);
console.log(`runs: ${RUNS}, survived the full 180 s: ${times.filter((t) => t >= 180).length}`);
console.log(`median ${times[RUNS >> 1].toFixed(0)} s, worst ${times[0].toFixed(0)} s`);
