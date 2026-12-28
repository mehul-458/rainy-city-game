# Rainy City Rush

Drive down a rain-soaked city avenue at night, weave through traffic, and score near misses.
Built with three.js. All textures, models and sounds are generated in code, so there are no asset files.

![Level 0 and level 9](docs/level0-vs-level9.jpg)

## Run it

Needs Node 20.19 or newer.

```bash
npm install
npm run dev          # then open the address it prints
```

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Steer | ← → or A D | ◀ ▶ |
| Boost | Shift or ↑ / W | Boost button |
| Brake | ↓, S or Space | Brake button |
| Pause | Esc or P | ⏸ |

In the normal build (not the portal builds), keys **0 to 9** switch the graphics level live and **F** shows the frame rate.

## Graphics levels

| Level | Adds |
|---|---|
| 0 | Original flat colours |
| 1 | City built from instanced parts, three layers of depth |
| 2 | PBR textures generated from height fields, detailed car |
| 3 | Dusk sun with cascaded shadows, sky environment light, height fog |
| 4 | Ground-truth ambient occlusion (two radii), contact shadows |
| 5 | Wet road with planar reflections |
| 6 | Night, emissive windows and signs, point lights, bloom |
| 7 | Volumetric light in mist |
| 8 | Rain, splashes, spray, motion blur, camera weight |
| 9 | ACES tone mapping, colour grade, lens effects |

![All levels](docs/all-levels.jpg)

The game starts at level 9 on Medium quality (Low on phones and small machines) and lowers resolution, then quality,
if the device cannot keep up.
Players can also choose High, Medium, Low or Classic (level 0) in the pause menu.

## Build

```bash
npm run build               # dist/web
npm run build:crazygames    # dist/crazygames (with CrazyGames SDK)
npm run build:poki          # dist/poki (with Poki SDK)
```

See [PUBLISHING.md](PUBLISHING.md) before uploading anywhere.

## Tools

```bash
npm i -D playwright && npx playwright install chromium   # once
npm run build && npm run shot -- --level 0,9 --time 6    # freeze the game and screenshot it
node tools/fairness.mjs                                  # check traffic is always survivable
```

## Layout

```
src/sim.js          game rules (fixed time step, seeded)
src/scene-base.js   level 0
src/gfx/            levels 1 to 9
src/platform.js     CrazyGames / Poki / plain web
promo/              cover art, thumbnail and screenshots for submissions
```
