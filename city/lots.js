// Which building stands where. Pure and deterministic: (world seed, block, lot) -> generator config.
import { defaultConfig, randomizeConfig, sanitizeConfig } from '../src/core/index.js';
import { makeRng, hashString } from '../src/core/rng.js';

export const BLOCK = 60;   // a block holds 2 x 2 lots
export const STREET = 14;
export const PITCH = BLOCK + STREET;
export const LOT = BLOCK / 2;

const SIGNS = ['HOTEL', 'DINER', 'TAVERN', 'SALOON', 'BOOKS', 'ARCADE', 'BAKERY', 'DOCK 7', 'RAMEN', 'CINEMA', 'BANK', 'MOTEL', 'GARAGE', 'CAFE', 'PHARMACY', 'RECORDS'];

// style -> [weight downtown, weight midtown, weight outskirts, lowest, highest floor count]
const MIX = {
  modern: [5, 3, 1, 2, 15],
  scifi: [3, 2, 1, 2, 15],
  industrial: [1.5, 2, 1.5, 2, 10],
  fantasy: [1.5, 1.5, 1, 2, 12],
  medieval: [0.3, 1.5, 2, 1, 5],
  suburban: [0, 1, 4, 1, 3],
  western: [0, 0.8, 2, 1, 3],
  ruins: [0.2, 0.6, 1.2, 1, 4],
};
const HEIGHTS = [[8, 15], [3, 8], [1, 3]];
export const DISTRICTS = ['Downtown', 'Midtown', 'Old edge'];

// smooth value noise over blocks, so tall and low districts form neighbourhoods
export function districtAt(world, bx, bz) {
  const at = (x, z) => hashString(`${world}:d:${x}:${z}`) / 4294967295;
  const fx = bx / 3.5, fz = bz / 3.5, x = Math.floor(fx), z = Math.floor(fz);
  const sx = (fx - x) ** 2 * (3 - 2 * (fx - x)), sz = (fz - z) ** 2 * (3 - 2 * (fz - z));
  const a = at(x, z) + (at(x + 1, z) - at(x, z)) * sx;
  const b = at(x, z + 1) + (at(x + 1, z + 1) - at(x, z + 1)) * sx;
  const v = a + (b - a) * sz;
  return v > 0.58 ? 0 : v > 0.4 ? 1 : 2;
}

/** k = 0..3. Lots 0,1 face the street to the north (-Z), lots 2,3 the one to the south (+Z). */
export function lotAt(world, bx, bz, k, theme = 'mixed') {
  const seed = hashString(`${world}:${bx}:${bz}:${k}`) % 1000000000;
  const rng = makeRng(seed, 'city');
  const district = districtAt(world, bx, bz);
  const total = Object.values(MIX).reduce((s, m) => s + m[district], 0);
  let roll = rng() * total, styleId = 'modern';
  for (const [id, m] of Object.entries(MIX)) { roll -= m[district]; if (roll <= 0 && m[district] > 0) { styleId = id; break; } }

  if (MIX[theme]) styleId = theme;

  const base = defaultConfig();
  base.style.preset = styleId;
  const cfg = randomizeConfig(base, { style: true, interior: true, complexity: true }, seed);

  const [, , , lo, hi] = MIX[styleId];
  const [d0, d1] = HEIGHTS[district];
  let from = Math.min(Math.max(lo, d0), hi), to = Math.max(from, Math.min(hi, d1));
  // a one-style city spreads that style's own height range across the districts
  if (MIX[theme]) {
    from = lo + Math.round((hi - lo) * [0.5, 0.2, 0][district]);
    to = lo + Math.round((hi - lo) * [1, 0.6, 0.35][district]);
  }
  const floors = from + Math.floor(rng() * (to - from + 1));
  cfg.floors.count = floors;
  cfg.floors.basement = false;
  cfg.floors.height = Math.min(cfg.floors.height, floors > 6 ? 3.4 : 4.2);
  cfg.floors.foundation = Math.min(cfg.floors.foundation, 0.9);

  // big enough for a stairwell, small enough for the lot
  const fp = cfg.footprint;
  const min = { rect: 9, L: 12, T: 13, U: 16, courtyard: 18, round: 12 }[fp.shape];
  const grow = floors >= 8 ? 4 : floors >= 5 ? 2 : 0;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  fp.width = clamp(fp.width + grow + rng() * 3, min, 22);
  fp.depth = fp.shape === 'round' ? fp.width : clamp(fp.depth + grow + rng() * 3, min, 20);

  // setbacks must leave the top floor wide enough for the stairwell
  if (floors > 1) cfg.floors.setback = fp.shape === 'rect' ? Math.min(cfg.floors.setback, Math.floor(Math.max(0, Math.min(fp.width, fp.depth) - 10) / 2 / (floors - 1) * 10) / 10) : (floors > 5 ? 0 : cfg.floors.setback);
  cfg.doors.steps = true;
  cfg.doors.height = Math.min(cfg.doors.height, cfg.floors.height - 0.15);
  if (cfg.details.sign !== 'none') cfg.details.signText = rng.pick(SIGNS);
  cfg.interior.mode = 'floors';
  cfg.complexity.level = 'medium';
  cfg.complexity.budget = 0;
  const config = sanitizeConfig(cfg);

  const south = k >= 2;
  const x = bx * PITCH + (k % 2 ? LOT / 2 : -LOT / 2);
  // front wall sits a few metres back from the pavement
  const edge = bz * PITCH + (south ? BLOCK / 2 : -BLOCK / 2);
  const z = south ? edge - 4 - config.footprint.depth / 2 : edge + 4 + config.footprint.depth / 2;
  return {
    key: `${bx}:${bz}:${k}`, bx, bz, k, x, z, turn: south ? 1 : -1, seed, district, styleId, config,
    w: config.footprint.width, d: config.footprint.depth,
    height: config.floors.foundation + config.floors.count * config.floors.height,
  };
}
