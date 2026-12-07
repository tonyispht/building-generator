// Foundation, floor slabs, terraces, ceiling, stairs and stair railings.
import { SLAB, STAIR } from './plan.js';
import { offsetLoop, edgesOf, trapezoids } from './footprint.js';

export function slab(mb, slot, loops, y0, y1, caps = [true, true]) {
  for (const tz of trapezoids(loops)) mb.extrude(slot, tz, y0, y1, { caps, sides: [] });
}

// Thin vertical band following a loop (used for edges of slabs and plinths).
export function band(mb, slot, loop, y0, y1, outward = true) {
  for (const e of edgesOf(loop)) {
    const n = outward ? [e.n[0], 0, e.n[1]] : [-e.n[0], 0, -e.n[1]];
    mb.quad(slot, [e.a[0], y0, e.a[1]], [e.b[0], y0, e.b[1]], [e.b[0], y1, e.b[1]], [e.a[0], y1, e.a[1]], n);
  }
}

export function buildFoundation(mb, plan) {
  const { cfg, ground, detail } = plan;
  const F = cfg.floors.foundation;
  mb.part = 'Foundation';
  if (F > 0.01) {
    const out = ground.loops.map((l) => offsetLoop(l, -0.12));
    const bottom = cfg.floors.basement ? Math.max(0, F - 0.3) : 0;
    for (const loop of out) band(mb, 'base', loop, bottom, F - 0.02);
    // ledge between plinth and wall
    out.forEach((loop, li) => {
      const o = edgesOf(loop), w = edgesOf(ground.loops[li]);
      o.forEach((e, i) => mb.quad('base', [e.a[0], F - 0.02, e.a[1]], [e.b[0], F - 0.02, e.b[1]], [w[i].b[0], F - 0.02, w[i].b[1]], [w[i].a[0], F - 0.02, w[i].a[1]], [0, 1, 0]));
    });
    if (detail.trim >= 2) for (const loop of out) band(mb, 'trim', offsetLoop(loop, -0.03), F - 0.1, F - 0.02);
  }
}

export function buildFloors(mb, plan) {
  const { levels, interior, stair, detail } = plan;
  for (let i = 0; i < levels.length; i++) {
    const lv = levels[i];
    const below = levels[i - 1];
    mb.part = `Floor_${lv.index + 1}`;
    if (plan.damage && !plan.damage.keepsFloor(lv)) continue;
    if (interior) {
      const holes = stair && below ? [stair.hole] : [];
      const lowest = i === 0;
      slab(mb, 'floor', [...lv.inner, ...holes], lowest ? lv.y - 0.02 : lv.y - SLAB, lv.y, [!lowest, true]);
      // the cut edge faces into the stairwell, where it is seen from
      for (const h of holes) band(mb, 'interior', h, lv.y - SLAB, lv.y);
    }
    // terrace where this floor steps back from the one below
    if (below && lv.setback - below.setback > 0.01) {
      mb.part = `Terrace_${lv.index + 1}`;
      slab(mb, 'base', [below.loops[0], lv.loops[0]], lv.y - 0.03, lv.y + 0.03);
      for (const l of [below.loops[0]]) band(mb, 'trim', offsetLoop(l, -0.02), lv.y - 0.12, lv.y + 0.05);
    } else if (below && detail.trim >= 2 && lv.index > 0 && !plan.damage) {
      mb.part = 'Cornices';
      lv.loops.forEach((l) => band(mb, 'trim', offsetLoop(l, -0.05), lv.y - 0.09, lv.y + 0.05));
      lv.loops.forEach((l) => slab(mb, 'trim', [offsetLoop(l, -0.05), l], lv.y - 0.09, lv.y + 0.05));
    }
  }
  if (interior && !plan.damage) {
    mb.part = 'Ceiling';
    const top = plan.top;
    slab(mb, 'interior', top.inner, top.top - 0.06, top.top - 0.04);
  }
}

export function buildStairs(mb, plan) {
  const { stair } = plan;
  if (!stair || !plan.interior) return;
  // stairs stop where the ruin has lost the floor above
  const levels = plan.damage ? plan.levels.filter((l) => plan.damage.keepsFloor(l)) : plan.levels;
  if (levels.length < 2) return;
  const H = plan.cfg.floors.height;
  const { risers, run, at } = stair;
  const rise = H / 2 / risers;
  const tread = run / risers;
  const rail = 0.95;
  const P = (u, v) => at(u, v);
  const quadAt = (u0, u1, v0, v1) => [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
  const fw = STAIR.flight, W = stair.width;

  for (let i = 0; i < levels.length - 1; i++) {
    const y = levels[i].y;
    mb.part = `Stairs_${levels[i].index + 1}`;
    for (let s = 0; s < risers; s++) {
      // flight A climbs towards the far end, flight B returns
      const ya = y + (s + 1) * rise;
      mb.extrude('floor', quadAt(0, fw, s * tread, (s + 1) * tread), Math.max(y, ya - rise - 0.14), ya);
      const yb = y + H / 2 + (s + 1) * rise;
      mb.extrude('floor', quadAt(W - fw, W, run - (s + 1) * tread, run - s * tread), yb - rise - 0.14, yb);
    }
    mb.extrude('floor', quadAt(0, W, run, stair.length), y + H / 2 - 0.16, y + H / 2);
    mb.part = `StairRails_${levels[i].index + 1}`;
    const bar = (u, v0, h0, v1, h1) => {
      const a = P(u, v0), b = P(u, v1);
      mb.rod('metal', [a[0], h0 + rail, a[1]], [b[0], h1 + rail, b[1]], 0.03, 5);
      mb.rod('metal', [a[0], h0, a[1]], [a[0], h0 + rail, a[1]], 0.025, 4);
      mb.rod('metal', [b[0], h1, b[1]], [b[0], h1 + rail, b[1]], 0.025, 4);
    };
    bar(fw - 0.03, 0.05, y, run, y + H / 2);
    bar(W - fw + 0.03, run, y + H / 2, 0.05, y + H);
  }
  // guard the side of the well that faces the room on every upper floor
  mb.part = 'StairRails_Top';
  for (let i = 1; i < levels.length; i++) {
    const ly = levels[i].y;
    const n = Math.max(2, Math.ceil(stair.length / 1.1));
    const pt = (k) => P(W - 0.02, 0.05 + ((stair.length - 0.1) * k) / n);
    mb.rod('metal', [pt(0)[0], ly + rail, pt(0)[1]], [pt(n)[0], ly + rail, pt(n)[1]], 0.03, 5);
    for (let k = 0; k <= n; k++) mb.rod('metal', [pt(k)[0], ly, pt(k)[1]], [pt(k)[0], ly + rail, pt(k)[1]], 0.02, 4);
  }
  // guard the open edge of the well on the top floor
  const y = levels[levels.length - 1].y;
  const posts = [[0.02, 0.02], [fw + STAIR.gap / 2, 0.02]];
  const a = P(...posts[0]), b = P(...posts[1]);
  mb.rod('metal', [a[0], y + rail, a[1]], [b[0], y + rail, b[1]], 0.03, 5);
  for (const p of [a, b]) mb.rod('metal', [p[0], y, p[1]], [p[0], y + rail, p[1]], 0.025, 4);
}
