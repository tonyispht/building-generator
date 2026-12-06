// Ruins: jagged wall tops, missing roof, broken glass. All derived from the seed.
import { makeRng, valueNoise } from './rng.js';

export function makeDamage(plan, amount) {
  if (amount <= 0.02) return null;
  const { seed } = plan.cfg;
  const base = plan.ground.y;
  const total = plan.wallTop - base;

  const ruinY = (x, z) => {
    const n = valueNoise(seed, x * 0.28 + 11.3, z * 0.28 + 4.7) * 0.75 + valueNoise(seed + 1, x * 1.1, z * 1.1) * 0.25;
    const y = plan.wallTop + 0.25 - amount * total * (0.1 + 1.5 * n);
    return Math.max(base + 0.5, Math.round(y / 0.16) * 0.16);
  };

  // height (above the level floor) of the wall at distance u along it
  const heightAt = (wall, level, u) => {
    const h = level.top - level.y;
    if (level.index < 0) return h;
    const STEP = 0.45;
    const c = Math.min(wall.len, (Math.floor(u / STEP) + 0.5) * STEP);
    let top = ruinY(wall.a[0] + wall.dir[0] * c, wall.a[1] + wall.dir[1] * c) - level.y;
    if (level.index === 0) {
      for (const o of wall.openings) if (o.kind === 'door' && u > o.u0 - 0.5 && u < o.u1 + 0.5) top = Math.max(top, o.v1 + 0.25);
    }
    return Math.min(h, Math.max(0, top));
  };

  const lowest = (wall, level, u0, u1) => {
    let min = Infinity;
    for (let u = Math.max(0, u0); u <= Math.min(wall.len, u1) + 1e-6; u += 0.15) min = Math.min(min, heightAt(wall, level, Math.min(u, wall.len - 1e-3)));
    return min;
  };

  // a floor survives only if every wall still reaches above it
  const kept = new Map();
  const keepsFloor = (level) => {
    if (level.index <= 0) return true;
    if (!kept.has(level.index)) {
      const prev = plan.levels.find((l) => l.index === level.index - 1);
      kept.set(level.index, keepsFloor(prev) && prev.walls.every((w) => lowest(w, prev, 0, w.len) >= prev.top - prev.y - 0.01));
    }
    return kept.get(level.index);
  };

  const noRoof = amount > 0.22;
  return {
    amount,
    noRoof,
    noGables: amount > 0.1,
    keepsFloor,
    solidHeight: lowest,
    tops(wall, level) {
      const us = [];
      for (let u = 0.45; u < wall.len; u += 0.45) us.push(u);
      return { us, at: (u) => heightAt(wall, level, u) };
    },
    // drop openings whose head would stick out of the broken wall
    trimOpenings() {
      for (const level of plan.levels) {
        for (const wall of level.walls) {
          wall.openings = wall.openings.filter((o) => o.kind === 'door' || lowest(wall, level, o.u0 - 0.2, o.u1 + 0.2) > o.v1 + 0.1);
        }
      }
      plan.windows = plan.windows.filter((w) => w.wall.openings.includes(w.window));
    },
    // top of the broken wall, so it reads as solid masonry
    cap(mb, slot, f, wall, tops, h) {
      const t = plan.thickness;
      const us = [0, ...tops.us, wall.len];
      let prev = null;
      for (let i = 0; i < us.length - 1; i++) {
        const a = us[i], b = us[i + 1], top = tops.at((a + b) / 2);
        const ia = Math.max(a, wall.u0), ib = Math.min(b, wall.u1);
        if (top > 0.01 && top < h - 0.01) mb.quad('base', f.at(a, top, 0), f.at(b, top, 0), f.at(ib, top, -t), f.at(ia, top, -t), [0, 1, 0]);
        if (prev !== null && Math.abs(prev - top) > 0.01) {
          mb.quad(slot, f.at(a, Math.min(prev, top), 0), f.at(a, Math.max(prev, top), 0), f.at(a, Math.max(prev, top), -t), f.at(a, Math.min(prev, top), -t), prev > top ? f.u : f.u.map((v) => -v));
        }
        prev = top;
      }
    },
    roofCells(quad) {
      const rng = makeRng(seed, 'roof', ...quad.flat().map((v) => v.toFixed(2)));
      const w = Math.hypot(quad[1][0] - quad[0][0], quad[1][2] - quad[0][2]);
      const nx = Math.max(2, Math.round(w / 0.9)), ny = 5, cells = [];
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < ny; j++) if (rng() > amount * 1.8) cells.push([i / nx, (i + 1) / nx, j / ny, (j + 1) / ny]);
      }
      return cells;
    },
    deckHoles: () => [],
    skipDome: (i, j) => makeRng(seed, 'dome', i, j)() < amount * 1.5,
    brokenWindow: (level, wall, i) => makeRng(seed, 'broken', level.index, wall.id, i)() < amount * 1.2,
    missingDoor: (i) => makeRng(seed, 'doorless', i)() < amount,
    ruinY,
  };
}
