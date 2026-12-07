// Turns a config into a measured plan: levels, wall edges, stairwell and openings.
// The visual mesh and the collision mesh are both built from this, so they always agree.
import { makeFootprint, maxSetback, offsetLoop, edgesOf, pointInLoops, rectW, rectD, MIN_SIZE } from './footprint.js';

export const SLAB = 0.3;
export const STAIR = { flight: 0.95, gap: 0.1, riser: 0.19, tread: 0.27, landing: 1.0, headroom: 2.1 };

export function makePlan(cfg, detail, { shellOnly = false } = {}) {
  const warnings = [];
  const fp = cfg.footprint;
  const { count, height, foundation, basement } = cfg.floors;
  const interior = cfg.interior.mode === 'floors';
  const t = detail.wallThickness;

  if (fp.width < MIN_SIZE[fp.shape]) warnings.push(`${fp.shape} needs at least ${MIN_SIZE[fp.shape]} m width; using that.`);
  if (fp.shape !== 'rect' && fp.depth < MIN_SIZE[fp.shape]) warnings.push(`${fp.shape} needs at least ${MIN_SIZE[fp.shape]} m depth; using that.`);

  const sbMax = maxSetback(fp);
  const segments = detail.roundSegments(fp);

  const levels = [];
  let used = 0;
  const first = basement ? -1 : 0;
  for (let i = first; i < count; i++) {
    const wanted = i >= 0 && i >= cfg.floors.setbackStart - 1 ? cfg.floors.setback * (i - cfg.floors.setbackStart + 2) : 0;
    const s = Math.min(wanted, sbMax);
    used = Math.max(used, wanted - s);
    const shape = makeFootprint(fp, s, segments);
    const y = foundation + i * height;
    levels.push({
      index: i, y, top: y + height, setback: s, ...shape,
      inner: shape.loops.map((l) => offsetLoop(l, t)),
      walls: shape.loops.flatMap((loop, li) => {
        const inner = edgesOf(offsetLoop(loop, t));
        return edgesOf(loop).map((e, ei) => {
          const along = (p) => (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1];
          return { ...e, id: `${li}.${ei}`, loop: li, ia: inner[ei].a, ib: inner[ei].b, u0: along(inner[ei].a), u1: along(inner[ei].b), openings: [] };
        });
      }),
    });
  }
  if (used > 0.01) warnings.push('Setbacks were limited so upper floors stay at least 3.5 m deep.');

  const ground = levels.find((l) => l.index === 0);
  const top = levels[levels.length - 1];
  const plan = { cfg, detail, levels, ground, top, thickness: t, interior, warnings, segments, wallTop: top.top, stair: null };
  if (interior && levels.length > 1) plan.stair = placeStair(plan);
  // a shell-only LOD keeps the stair's footprint so doors stay where they are in LOD0
  if (shellOnly) plan.interior = false;
  plan.solids = [];
  return plan;
}

// A switchback stair that stacks in the same well on every floor, tucked against the back.
function placeStair(plan) {
  const { top, levels, thickness: t } = plan;
  const height = plan.cfg.floors.height;
  const risers = Math.ceil(height / 2 / STAIR.riser);
  const run = risers * STAIR.tread;
  const W = STAIR.flight * 2 + STAIR.gap;
  const L = run + STAIR.landing;
  const approach = 1.0;

  const fits = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [(x0 + x1) / 2, (z0 + z1) / 2]]
    .every(([x, z]) => levels.every((lv) => pointInLoops(lv.inner, x, z)));

  const wings = [...top.wings].sort((a, b) => rectW(b) * rectD(b) - rectW(a) * rectD(a));
  const order = plan.cfg.footprint.shape === 'courtyard' ? [top.wings[0], top.wings[2], top.wings[3], top.wings[1]] : wings;
  for (const wing of order) {
    const r = { x0: wing.x0 + t, x1: wing.x1 - t, z0: wing.z0 + t, z1: wing.z1 - t };
    const m = 0.03;
    const options = [];
    // run along Z, entered from the front (+Z) side of the well
    if (rectW(r) >= W + 2 * m && rectD(r) >= L + approach + m) {
      options.push({ x0: r.x0 + m, x1: r.x0 + m + W, z0: r.z0 + m, z1: r.z0 + m + L, rot: false });
    }
    // run along X, entered from +X
    if (rectD(r) >= W + 2 * m && rectW(r) >= L + approach + m) {
      options.push({ x0: r.x0 + m, x1: r.x0 + m + L, z0: r.z0 + m, z1: r.z0 + m + W, rot: true });
    }
    if (rectW(r) < rectD(r)) options.sort((a, b) => a.rot - b.rot);
    else if (rectD(r) < L + approach) options.sort((a, b) => b.rot - a.rot);
    for (const o of options) {
      if (!fits(o.x0, o.x1, o.z0, o.z1)) continue;
      // local frame: u across the well, v from the entry edge towards the far end
      const at = o.rot
        ? (u, v) => [o.x1 - v, o.z0 + u]
        : (u, v) => [o.x0 + u, o.z1 - v];
      return { ...o, at, risers, run, width: W, length: L, hole: [[o.x0, o.z0], [o.x0, o.z1], [o.x1, o.z1], [o.x1, o.z0]] };
    }
  }
  plan.warnings.push('Footprint is too small for stairs: upper floors have no stairwell. Widen the building.');
  return null;
}
