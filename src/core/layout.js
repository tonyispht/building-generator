// Decides where doors and windows go. Output lives on plan.levels[].walls[].openings.
import { makeRng } from './rng.js';
import { SLAB } from './plan.js';

const JAMB = 0.2;

// Usable stretch of a wall: inside both the outer face and the inner face.
const span = (w) => [Math.max(0, w.u0) + JAMB, Math.min(w.len, w.u1) - JAMB];

function blocksStair(plan, wall, u) {
  const s = plan.stair;
  if (!s) return false;
  const inward = plan.thickness + 0.7;
  const x = wall.a[0] + wall.dir[0] * u - wall.n[0] * inward;
  const z = wall.a[1] + wall.dir[1] * u - wall.n[1] * inward;
  const m = 0.55;
  return x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m;
}

function placeDoors(plan) {
  const cfg = plan.cfg.doors;
  const ground = plan.ground;
  const H = plan.cfg.floors.height;
  const outer = ground.walls.filter((w) => w.loop === 0);
  const facing = (nx, nz) => outer
    .map((w) => ({ w, score: w.n[0] * nx + w.n[1] * nz }))
    .filter((e) => e.score > 0.7 && span(e.w)[1] - span(e.w)[0] >= 0.8)
    // most directly facing, then widest, then nearest that side
    .sort((a, b) => b.score - a.score || b.w.len - a.w.len || (b.w.a[0] + b.w.b[0] - a.w.a[0] - a.w.b[0]) * nx + (b.w.a[1] + b.w.b[1] - a.w.a[1] - a.w.b[1]) * nz)
    .map((e) => e.w);

  const sides = { front: [[0, 1]], frontback: [[0, 1], [0, -1]], all: [[0, 1], [0, -1], [1, 0], [-1, 0]] }[cfg.placement];
  const perSide = sides.map((_, i) => Math.floor(cfg.count / sides.length) + (i < cfg.count % sides.length ? 1 : 0));
  const height = Math.min(cfg.height, H - SLAB - 0.25);
  const shape = cfg.style === 'arched' ? 'arched' : 'rect';
  const doors = [];

  const tryPlace = (wall, centre, width) => {
    const [lo, hi] = span(wall);
    const w = Math.min(width, hi - lo);
    if (w < 0.8) return false;
    // slide along the wall until the doorway is free
    for (let step = 0; step <= 24; step++) {
      const u = Math.min(hi - w / 2, Math.max(lo + w / 2, centre + (step % 2 ? -1 : 1) * Math.ceil(step / 2) * 0.35));
      const clash = wall.openings.some((o) => u + w / 2 + 0.25 > o.u0 && u - w / 2 - 0.25 < o.u1);
      if (!clash && !blocksStair(plan, wall, u)) {
        const door = { kind: 'door', shape, u0: u - w / 2, u1: u + w / 2, v0: 0, v1: height, index: doors.length };
        wall.openings.push(door);
        doors.push({ wall, door, level: ground });
        return true;
      }
    }
    return false;
  };

  let missing = 0;
  sides.forEach(([nx, nz], i) => {
    const walls = facing(nx, nz);
    for (let k = 0; k < perSide[i]; k++) {
      const total = perSide[i];
      const wall = walls[0];
      const ok = wall && (tryPlace(wall, (wall.len * (k + 1)) / (total + 1), cfg.width) || walls.slice(1).some((w) => tryPlace(w, w.len / 2, cfg.width)));
      if (!ok) missing++;
    }
  });
  if (missing) plan.warnings.push(`Only ${doors.length} of ${cfg.count} doors fit on the chosen sides.`);
  // a courtyard needs a way in from the building
  const yard = ground.walls.filter((w) => w.loop === 1).sort((a, b) => b.n[1] - a.n[1])[0];
  if (yard) tryPlace(yard, yard.len / 2, cfg.width);
  plan.doors = doors;
}

function placeWindows(plan) {
  const cfg = plan.cfg.windows;
  const H = plan.cfg.floors.height;
  const F = plan.cfg.floors.foundation;
  const { seed } = plan.cfg;
  const litShare = { dark: 0, some: 0.4, all: 1 }[cfg.lighting];
  plan.windows = [];
  for (const level of plan.levels) {
    let v0, v1, w = cfg.width;
    if (level.index < 0) {
      // basement lights sit just above ground, inside the plinth height
      v0 = 0.1 - level.y;
      v1 = Math.min(v0 + 0.5, F - SLAB - 0.05 - level.y);
      w = Math.min(w, 0.9);
      if (v1 - v0 < 0.25) continue;
    } else {
      v0 = Math.min(cfg.sill, H - SLAB - 0.8);
      v1 = Math.min(v0 + cfg.height, H - SLAB - 0.2);
    }
    for (const wall of level.walls) {
      const [lo, hi] = span(wall);
      let width = Math.min(w, hi - lo);
      if (width < 0.35) continue;
      const n = Math.max(1, Math.floor((hi - lo + cfg.spacing) / (width + cfg.spacing)));
      const bay = (hi - lo) / n;
      width = Math.min(width, bay - 0.08);
      if (width < 0.35) continue;
      for (let i = 0; i < n; i++) {
        const u = lo + bay * (i + 0.5);
        const o = { kind: 'window', shape: level.index < 0 ? 'rect' : cfg.shape, u0: u - width / 2, u1: u + width / 2, v0, v1, index: i, gap: bay - width };
        if (level.index === 0 && wall.openings.some((d) => d.kind === 'door' && o.u1 + 0.3 > d.u0 && o.u0 - 0.3 < d.u1)) continue;
        o.lit = makeRng(seed, 'lit', level.index, wall.id, i)() < litShare;
        // balconies turn an upper window into a floor-length one
        if (level.index > 0 && wall.loop === 0 && makeRng(seed, 'balcony', level.index, wall.id, i)() < plan.cfg.details.balconies) {
          o.balcony = true;
          o.v0 = 0.06;
        }
        wall.openings.push(o);
        plan.windows.push({ wall, window: o, level });
      }
    }
  }
}

export function layoutOpenings(plan) {
  placeDoors(plan);
  placeWindows(plan);
  // the porch sits along the wall holding the first front door
  const main = plan.doors.find((d) => d.wall.n[1] > 0.7);
  plan.porch = plan.cfg.details.porch && main && main.wall.len >= 2.5 ? { wall: main.wall, depth: 1.8 } : null;
}
