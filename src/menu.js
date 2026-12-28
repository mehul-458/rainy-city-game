// The garage menu: mode, car, place and goals.
import { MODES, CARS, PLACES } from './catalog.js';
import { t } from './i18n.js';

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
export const missionText = (m) => t.missions[m.type].replace('{n}', m.target);

export function createMenu({ root, profile, onPlace, onPick, onDrive, onClose }) {
  const TABS = ['mode', 'car', 'place', 'goals'];
  let tab = 'mode', arming = '';
  const body = root.querySelector('.body'), coins = root.querySelector('.coins'), tabs = root.querySelector('.tabs');

  for (const name of TABS) {
    const b = el('button', '', t.tabs[name]);
    b.onclick = () => { tab = name; arming = ''; draw(); };
    b.dataset.tab = name;
    tabs.append(b);
  }
  root.querySelector('#drive').onclick = () => onDrive();
  root.querySelector('#back').onclick = () => onClose();

  function card(selected, title, text, onClick) {
    const b = el('button', `card${selected ? ' selected' : ''}`);
    b.append(el('b', '', title));
    if (text) b.append(el('span', '', text));
    b.onclick = onClick;
    return b;
  }

  const views = {
    mode: () => MODES.map((m) => card(profile.data.mode === m, t.modes[m][0], t.modes[m][1], () => { profile.set('mode', m); onPick(); draw(); })),
    place: () => PLACES.map((p) => card(profile.data.place === p, t.places[p][0], t.places[p][1], () => { profile.set('place', p); onPlace(p); draw(); })),
    car: () => Object.entries(CARS).map(([id, c]) => {
      const owned = profile.data.owned.includes(id);
      const b = card(profile.data.car === id, c.name, '', () => {
        if (owned) profile.set('car', id);
        else if (profile.data.coins >= c.price && arming === id) profile.buy(id);
        else if (profile.data.coins >= c.price) arming = id;
        else return;
        if (arming !== id || owned) arming = '';
        onPick();
        draw();
      });
      const paint = el('i', 'paint');
      paint.style.background = hex(c.color);
      b.prepend(paint);
      for (const [label, v] of [[t.statSpeed, (c.cruise - 26) / 22], [t.statTurn, (c.lateral - 7) / 6.5], [t.statBrake, (c.brake - 30) / 32]]) {
        const row = el('span', 'stat', label);
        const bar = el('span', 'meter');
        const fill = el('span');
        fill.style.width = `${Math.round(v * 100)}%`;
        bar.append(fill);
        row.append(bar);
        b.append(row);
      }
      if (c.shield) b.append(el('span', 'tag', `🛡 ${t.shield}`));
      const state = owned ? (profile.data.car === id ? t.selected : t.select) : arming === id ? t.confirm : `🪙 ${c.price}`;
      b.append(el('em', !owned && profile.data.coins < c.price ? 'locked' : '', state));
      return b;
    }),
    goals: () => {
      const list = el('div', 'goals');
      list.append(el('h3', '', t.goals));
      for (const m of profile.missions()) {
        const row = el('p', '', missionText(m));
        row.append(el('em', '', `+${m.reward} 🪙`));
        list.append(row);
      }
      list.append(el('h3', '', `${t.bestRuns} · ${t.modes[profile.data.mode][0]}`));
      const runs = profile.data.best[profile.data.mode] || [];
      if (!runs.length) list.append(el('p', '', profile.data.mode === 'free' ? t.freeNote : t.noRuns));
      runs.forEach((v, i) => list.append(el('p', '', `${i + 1}.  ${v}`)));
      return [list];
    },
  };

  function draw() {
    coins.textContent = `🪙 ${profile.data.coins}`;
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.tab === tab);
    body.dataset.tab = tab;
    body.replaceChildren(...views[tab]());
  }

  return {
    open() { arming = ''; root.hidden = false; draw(); },
    close() { root.hidden = true; },
    refresh: draw,
    get isOpen() { return !root.hidden; },
  };
}
