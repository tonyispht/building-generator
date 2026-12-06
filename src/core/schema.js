// The single description of every setting. The UI, randomizer, presets and sanitizer all read it.
const R = (key, label, min, max, step, def, extra = {}) => ({ type: 'range', key, label, min, max, step, def, ...extra });
const S = (key, label, options, def, extra = {}) => ({ type: 'select', key, label, options: options.map((o) => (Array.isArray(o) ? o : [o, o[0].toUpperCase() + o.slice(1)])), def, ...extra });
const T = (key, label, def, extra = {}) => ({ type: 'toggle', key, label, def, ...extra });
const C = (key, label, def) => ({ type: 'color', key, label, def });

import { PALETTES, WALL_TEXTURES, ROOF_TEXTURES, BASE_TEXTURES } from './palettes.js';
import { STYLES } from './styles.js';

export const ROOFS_FOR_SHAPE = {
  rect: ['flat', 'gable', 'hip', 'pyramid', 'dome', 'spire'],
  L: ['flat', 'gable', 'hip', 'dome', 'spire'],
  T: ['flat', 'gable', 'hip', 'dome', 'spire'],
  U: ['flat', 'gable', 'hip', 'dome', 'spire'],
  courtyard: ['flat', 'hip', 'dome', 'spire'],
  round: ['flat', 'pyramid', 'dome', 'spire'],
};

export const GROUPS = [
  {
    id: 'style', label: 'Style',
    params: [S('preset', 'Style', Object.entries(STYLES).map(([id, st]) => [id, st.label]), 'suburban')],
  },
  {
    id: 'footprint', label: 'Footprint',
    params: [
      S('shape', 'Shape', [['rect', 'Rectangle'], ['L', 'L-shape'], ['T', 'T-shape'], ['U', 'U-shape'], ['courtyard', 'Courtyard'], ['round', 'Round']], 'rect'),
      R('width', 'Width (m)', 4, 40, 0.5, 10, { rand: [7, 16] }),
      R('depth', 'Depth (m)', 4, 40, 0.5, 8, { rand: [6, 14] }),
      R('wing', 'Wing thickness', 0.25, 0.65, 0.01, 0.45, { when: (c) => !['rect', 'round'].includes(c.footprint.shape) }),
    ],
  },
  {
    id: 'floors', label: 'Floors',
    params: [
      R('count', 'Floor count', 1, 20, 1, 2, { rand: [1, 4] }),
      R('height', 'Floor height (m)', 2.4, 6, 0.1, 3, { rand: [2.7, 3.5] }),
      R('setback', 'Setback per floor (m)', 0, 2, 0.1, 0, { rand: [0, 0] }),
      R('setbackStart', 'Setbacks start at floor', 2, 10, 1, 2, { when: (c) => c.floors.setback > 0 }),
      R('foundation', 'Foundation height (m)', 0, 2, 0.05, 0.4, { rand: [0.15, 0.8] }),
      T('basement', 'Basement', false, { chance: 0.15 }),
    ],
  },
  {
    id: 'roof', label: 'Roof',
    params: [
      S('type', 'Type', ['flat', 'gable', 'hip', 'pyramid', 'dome', 'spire'], 'gable', { allowed: (c) => ROOFS_FOR_SHAPE[c.footprint.shape] }),
      R('pitch', 'Pitch (deg)', 10, 70, 1, 35, { rand: [25, 50], when: (c) => c.roof.type !== 'flat' && c.roof.type !== 'dome' }),
      R('overhang', 'Overhang (m)', 0, 1.5, 0.05, 0.4, { rand: [0.15, 0.7] }),
      R('parapet', 'Parapet height (m)', 0, 2, 0.05, 0.6, { rand: [0.3, 1], when: (c) => ['flat', 'dome', 'spire'].includes(c.roof.type) }),
    ],
  },
  {
    id: 'windows', label: 'Windows',
    params: [
      S('shape', 'Shape', [['rect', 'Rectangle'], ['arched', 'Arched'], ['pointed', 'Pointed'], ['round', 'Round'], ['hexagon', 'Hexagon']], 'rect'),
      R('width', 'Width (m)', 0.4, 3, 0.05, 1.0, { rand: [0.7, 1.5] }),
      R('height', 'Height (m)', 0.4, 4, 0.05, 1.3, { rand: [0.9, 1.7] }),
      R('sill', 'Sill height (m)', 0.1, 1.8, 0.05, 0.9, { rand: [0.7, 1] }),
      R('spacing', 'Spacing (m)', 0.15, 5, 0.05, 1.2, { rand: [0.7, 2] }),
      S('frame', 'Frame', [['none', 'None'], ['thin', 'Thin'], ['thick', 'Thick']], 'thin'),
      T('shutters', 'Shutters', false, { chance: 0.3 }),
      S('lighting', 'Lit windows', [['dark', 'All dark'], ['some', 'Some lit'], ['all', 'All lit']], 'some'),
    ],
  },
  {
    id: 'doors', label: 'Doors',
    params: [
      S('style', 'Style', [['panel', 'Panelled'], ['plank', 'Plank'], ['arched', 'Arched plank'], ['double', 'Double'], ['glass', 'Glass'], ['sliding', 'Sliding metal'], ['saloon', 'Saloon']], 'panel'),
      R('count', 'Door count', 1, 8, 1, 1, { rand: [1, 2] }),
      S('placement', 'Placement', [['front', 'Front'], ['frontback', 'Front and back'], ['all', 'All sides']], 'front', { when: (c) => c.doors.count > 1 }),
      R('width', 'Width (m)', 0.9, 3, 0.05, 1.2, { rand: [1.1, 1.6] }),
      R('height', 'Height (m)', 1.9, 4, 0.05, 2.3, { rand: [2.2, 2.5] }),
      T('steps', 'Entry steps', true, { chance: 0.9 }),
      S('awning', 'Awning', [['none', 'None'], ['flat', 'Flat canopy'], ['sloped', 'Sloped'], ['striped', 'Striped fabric']], 'none'),
    ],
  },
  {
    id: 'materials', label: 'Materials',
    params: [
      S('palette', 'Palette preset', PALETTES.map((p) => [p.id, p.label]), PALETTES[0].id),
      C('wall', 'Wall colour', PALETTES[0].wall),
      S('wallTexture', 'Wall texture', WALL_TEXTURES, 'plaster'),
      C('roof', 'Roof colour', PALETTES[0].roof),
      S('roofTexture', 'Roof texture', ROOF_TEXTURES, 'shingles'),
      C('trim', 'Trim colour', PALETTES[0].trim),
      C('glass', 'Glass colour', PALETTES[0].glass),
      C('door', 'Door colour', PALETTES[0].door),
      C('accent', 'Accent colour', PALETTES[0].accent),
      C('base', 'Foundation colour', PALETTES[0].base),
      S('baseTexture', 'Foundation texture', BASE_TEXTURES, 'stone'),
    ],
  },
  {
    id: 'details', label: 'Details',
    params: [
      R('balconies', 'Balconies', 0, 1, 0.05, 0),
      S('columns', 'Columns', [['none', 'None'], ['entrance', 'At entrances'], ['front', 'Front portico'], ['around', 'All around']], 'none'),
      R('chimneys', 'Chimneys', 0, 8, 1, 0),
      S('chimneyType', 'Chimney type', [['brick', 'Masonry'], ['stack', 'Smokestack'], ['pipe', 'Stove pipe']], 'brick', { when: (c) => c.details.chimneys > 0 }),
      S('sign', 'Sign', [['none', 'None'], ['board', 'Board'], ['hanging', 'Hanging'], ['neon', 'Neon']], 'none'),
      { type: 'text', key: 'signText', label: 'Sign text', def: 'TAVERN', max: 14, when: (c) => c.details.sign !== 'none' },
      R('pipes', 'Pipes', 0, 1, 0.05, 0),
      R('vents', 'Vents', 0, 20, 1, 0),
      R('antennas', 'Antennas', 0, 8, 1, 0),
      T('railings', 'Roof and terrace railings', false),
      T('porch', 'Front porch', false),
      T('falseFront', 'False front', false),
      T('timber', 'Timber framing', false),
      T('crenellations', 'Crenellated parapet', false),
      T('lights', 'Light strips', false),
      R('damage', 'Damage', 0, 1, 0.05, 0),
      R('weathering', 'Weathering', 0, 1, 0.05, 0.15),
    ],
  },
  {
    id: 'interior', label: 'Interior', lockDefault: true,
    params: [S('mode', 'Interior', [['none', 'None (shell only)'], ['floors', 'Floors and stairs (walkable)']], 'floors')],
  },
  {
    id: 'complexity', label: 'Complexity', lockDefault: true,
    params: [
      S('level', 'Detail level', [['low', 'Low-poly'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], 'medium'),
      { type: 'number', key: 'budget', label: 'Triangle budget (0 = off)', min: 0, max: 5000000, step: 100, def: 0 },
    ],
  },
];

const PALETTE_KEYS = ['wall', 'roof', 'trim', 'glass', 'door', 'accent', 'base'];

/** Returns a copy of the config with a palette preset's colours applied. */
export function applyPalette(config, id) {
  const p = PALETTES.find((x) => x.id === id) || PALETTES[0];
  return { ...config, materials: { ...config.materials, palette: p.id, ...Object.fromEntries(PALETTE_KEYS.map((k) => [k, p[k]])) } };
}

export const groupById = (id) => GROUPS.find((g) => g.id === id);

export function defaultConfig() {
  const c = { version: 1, seed: 1234 };
  for (const g of GROUPS) {
    c[g.id] = {};
    for (const p of g.params) c[g.id][p.key] = p.def;
  }
  return c;
}

export const defaultLocks = () => Object.fromEntries(GROUPS.map((g) => [g.id, Boolean(g.lockDefault)]));

function coerce(p, v) {
  if (v === undefined || v === null) return p.def;
  switch (p.type) {
    case 'range': {
      const n = Number(v);
      if (!Number.isFinite(n)) return p.def;
      const stepped = Math.round((n - p.min) / p.step) * p.step + p.min;
      return Number(Math.min(p.max, Math.max(p.min, stepped)).toFixed(4));
    }
    case 'number': {
      const n = Number(v);
      return Number.isFinite(n) ? Math.round(Math.min(p.max, Math.max(p.min, n))) : p.def;
    }
    case 'select': return p.options.some((o) => o[0] === v) ? v : p.def;
    case 'toggle': return Boolean(v);
    case 'color': return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : p.def;
    case 'text': return String(v).slice(0, p.max || 40);
    default: return p.def;
  }
}

/** Accepts anything (e.g. a hand-edited preset) and returns a valid config. */
export function sanitizeConfig(input) {
  const src = input && typeof input === 'object' ? input : {};
  const c = { version: 1, seed: Number.isFinite(Number(src.seed)) ? Math.abs(Math.floor(Number(src.seed))) % 1000000000 : 1234 };
  for (const g of GROUPS) {
    c[g.id] = {};
    for (const p of g.params) c[g.id][p.key] = coerce(p, src[g.id]?.[p.key]);
  }
  for (const g of GROUPS) {
    for (const p of g.params) {
      if (!p.allowed) continue;
      const ok = p.allowed(c);
      if (!ok.includes(c[g.id][p.key])) c[g.id][p.key] = ok.includes('hip') ? 'hip' : ok[0];
    }
  }
  return c;
}
