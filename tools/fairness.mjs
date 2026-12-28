// Runs the game logic without graphics over many random seeds, per mode and car,
// and reports how long a simple driver lasts.
import { createSim } from '../src/sim.js';
import { MODES, CARS } from '../src/catalog.js';

const RUNS = 40, LIMIT = 180 * 60;
const sim = createSim();
for (const mode of MODES) {
  for (const car of mode === 'endless' ? Object.keys(CARS) : ['street']) {
    const times = [];
    let bumps = 0, checkpoints = 0;
    for (let seed = 1; seed <= RUNS; seed++) {
      sim.reset(seed, mode, car);
      let n = 0;
      while (!sim.crashed && n++ < LIMIT) {
        sim.step(sim.autopilot());
        if (sim.events.includes('bump')) bumps++;
      }
      checkpoints += sim.checkpoints;
      times.push(n / 60);
    }
    times.sort((a, b) => a - b);
    console.log(`${mode.padEnd(9)} ${car.padEnd(6)} median ${times[RUNS >> 1].toFixed(0)}s worst ${times[0].toFixed(0)}s full ${times.filter((t) => t >= 180).length}/${RUNS}`
      + `${bumps ? ` bumps/run ${(bumps / RUNS).toFixed(1)}` : ''}${mode === 'timetrial' ? ` checkpoints/run ${(checkpoints / RUNS).toFixed(1)}` : ''}`);
  }
}
