// The things a player can pick: modes, cars, places and camera views.
export const MODES = ['endless', 'twoway', 'timetrial', 'police', 'free'];

// cruise and lateral speed in m/s, brake in m/s lost per second
export const CARS = {
  street: { name: 'Street', price: 0, color: 0xb3120f, cruise: 34, lateral: 10.5, brake: 45, drain: 0.35 },
  hatch: { name: 'Pocket', price: 500, color: 0x1f6fd0, cruise: 33, lateral: 12.5, brake: 48, drain: 0.33 },
  suv: { name: 'Ranger', price: 1200, color: 0x2f5d3a, cruise: 34, lateral: 9.5, brake: 40, drain: 0.28, shield: true },
  muscle: { name: 'Bruiser', price: 2500, color: 0xe0621a, cruise: 40, lateral: 10.5, brake: 44, drain: 0.26 },
  sports: { name: 'Arrow', price: 5000, color: 0xf0b800, cruise: 43, lateral: 12.5, brake: 55, drain: 0.26 },
  super: { name: 'Comet', price: 10000, color: 0x6a2fb5, cruise: 48, lateral: 13.5, brake: 62, drain: 0.22 },
};

export const PLACES = ['rain', 'sunny', 'desert', 'forest', 'snow'];
export const VIEWS = ['chase', 'far', 'hood', 'cockpit'];

// traffic: half length, half width, how often it appears
export const VEHICLES = {
  sedan: { hl: 2.25, hw: 0.96, weight: 22 },
  hatch: { hl: 1.9, hw: 0.92, weight: 18 },
  suv: { hl: 2.35, hw: 1.02, weight: 12 },
  van: { hl: 2.55, hw: 1.05, weight: 9 },
  auto: { hl: 1.4, hw: 0.72, weight: 17 },
  bus: { hl: 5.3, hw: 1.22, weight: 10 },
  truck: { hl: 4.1, hw: 1.22, weight: 12 },
};
export const PLAYER_HALF = {
  street: [2.25, 0.96], hatch: [1.9, 0.92], suv: [2.35, 1.02], muscle: [2.4, 1.02], sports: [2.25, 1.0], super: [2.3, 1.04],
};
