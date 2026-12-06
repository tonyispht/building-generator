// Walls with real thickness and real openings.
import { slices } from './shapes.js';

// World frame of a wall edge: u along the wall, v up from the floor, w outwards from the face.
export function wallFrame(e, y) {
  return {
    at: (u, v, w = 0) => [e.a[0] + e.dir[0] * u + e.n[0] * w, y + v, e.a[1] + e.dir[1] * u + e.n[1] * w],
    n: [e.n[0], 0, e.n[1]],
    u: [e.dir[0], 0, e.dir[1]],
  };
}

const uniq = (a) => a.sort((x, y) => x - y).filter((v, i, s) => !i || v - s[i - 1] > 1e-4);

function breakpoints(from, to, extra, maxCell) {
  const base = uniq([from, to, ...extra.filter((v) => v > from && v < to)]);
  if (!maxCell) return base;
  const out = [base[0]];
  for (let i = 1; i < base.length; i++) {
    const n = Math.ceil((base[i] - base[i - 1]) / maxCell - 1e-6);
    for (let k = 1; k <= n; k++) out.push(base[i - 1] + ((base[i] - base[i - 1]) * k) / n);
  }
  return out;
}

// One vertical face (outer or inner) at depth w, from uFrom to uTo, with the openings cut out.
function face(mb, slot, f, w, sign, uFrom, uTo, height, openings, tops, maxCell, curveSeg) {
  const hint = f.n.map((v) => v * sign);
  const q = (u0, v0, u1, v1) => {
    if (v1 - v0 > 1e-4 && u1 - u0 > 1e-4) mb.quad(slot, f.at(u0, v0, w), f.at(u1, v0, w), f.at(u1, v1, w), f.at(u0, v1, w), hint);
  };
  const us = breakpoints(uFrom, uTo, [...openings.flatMap((o) => [o.u0, o.u1]), ...tops.us], maxCell);
  for (let i = 0; i < us.length - 1; i++) {
    const a = us[i], b = us[i + 1], mid = (a + b) / 2;
    const top = tops.at(mid);
    if (top <= 0.01) continue;
    const cuts = openings.filter((o) => mid > o.u0 && mid < o.u1).sort((x, y) => x.v0 - y.v0);
    let v = 0;
    const solid = (to) => {
      const vs = breakpoints(v, Math.min(to, top), [], maxCell);
      for (let k = 0; k < vs.length - 1; k++) q(a, vs[k], b, vs[k + 1]);
    };
    for (const o of cuts) { solid(o.v0); v = o.v1; }
    if (v < top) solid(top);
  }
  // fill between each opening's bounding box and its curved outline
  for (const o of openings) {
    const sl = slices(o.shape, o.u1 - o.u0, o.v1 - o.v0, curveSeg);
    for (let i = 0; i < sl.length - 1; i++) {
      const s = sl[i], t = sl[i + 1], h = o.v1 - o.v0;
      const P = (x, v) => f.at(o.u0 + x, o.v0 + v, w);
      if (s.hi < h - 1e-4 || t.hi < h - 1e-4) mb.quad(slot, P(s.x, s.hi), P(t.x, t.hi), P(t.x, h), P(s.x, h), hint);
      if (s.lo > 1e-4 || t.lo > 1e-4) mb.quad(slot, P(s.x, 0), P(t.x, 0), P(t.x, t.lo), P(s.x, s.lo), hint);
    }
  }
}

// Inside surfaces of a hole through (or into) the wall, from depth 0 to -depth.
export function reveal(mb, slot, f, o, depth, curveSeg) {
  const w = o.u1 - o.u0;
  const sl = slices(o.shape, w, o.v1 - o.v0, curveSeg);
  const P = (x, v, d) => f.at(o.u0 + x, o.v0 + v, -d);
  const up = [0, 1, 0], down = [0, -1, 0];
  for (let i = 0; i < sl.length - 1; i++) {
    const s = sl[i], t = sl[i + 1];
    mb.quad(slot, P(s.x, s.hi, 0), P(t.x, t.hi, 0), P(t.x, t.hi, depth), P(s.x, s.hi, depth), down);
    // doors have no raised sill: the floor slab is the threshold
    if (!(o.kind === 'door' && s.lo < 1e-4 && t.lo < 1e-4)) mb.quad(slot, P(s.x, s.lo, 0), P(t.x, t.lo, 0), P(t.x, t.lo, depth), P(s.x, s.lo, depth), up);
  }
  const first = sl[0], last = sl[sl.length - 1];
  mb.quad(slot, P(0, first.lo, 0), P(0, first.hi, 0), P(0, first.hi, depth), P(0, first.lo, depth), f.u);
  mb.quad(slot, P(w, last.lo, 0), P(w, last.hi, 0), P(w, last.hi, depth), P(w, last.lo, depth), f.u.map((v) => -v));
}

export function buildWalls(mb, plan) {
  const { detail, interior, thickness: t } = plan;
  for (const level of plan.levels) {
    const below = level.index < 0;
    const slot = below ? 'base' : 'wall';
    const h = level.top - level.y;
    for (const wall of level.walls) {
      mb.part = below ? 'Basement' : `Walls_F${level.index + 1}`;
      const f = wallFrame(wall, level.y);
      const cut = interior || detail.cutOpenings;
      const openings = cut ? wall.openings : [];
      const tops = plan.damage ? plan.damage.tops(wall, level) : { us: [], at: () => h };
      const cell = plan.damage || (plan.weathering > 0.01 && detail.weatherCells) ? detail.maxCell : 0;
      face(mb, slot, f, 0, 1, 0, wall.len, h, openings, tops, cell, detail.curveSeg);
      if (interior || plan.damage) face(mb, 'interior', f, -t, -1, wall.u0, wall.u1, h, openings, tops, 0, detail.curveSeg);
      const depth = interior || plan.damage ? t : detail.recess;
      for (const o of openings) reveal(mb, 'trim', f, o, depth, detail.curveSeg);
      if (plan.damage) plan.damage.cap(mb, slot, f, wall, tops, h);
    }
  }
}
