// Simple collision: a set of convex solids built from the same plan as the visible mesh.
// Each mesh is one convex piece, so it works as a triangle collider (three.js Octree, BVH)
// or as one convex hull per mesh (Rapier, cannon-es).
import * as THREE from 'three';
import { MeshBuilder } from './mesh.js';
import { trapezoids } from './footprint.js';
import { SLAB, STAIR } from './plan.js';
import { wallFrame } from './walls.js';
import { stepRun } from './openings.js';
import { buildRoof } from './roof.js';

export function buildCollision(plan) {
  const group = new THREE.Group();
  group.name = 'Collision';
  const material = new THREE.MeshBasicMaterial({ name: 'collision', color: '#3dff8b', wireframe: true });
  const counts = {};

  const solid = (kind, bottom, top) => {
    const mb = new MeshBuilder();
    mb.prism('c', bottom, top);
    if (!mb.triangles) return;
    const piece = mb.toGroup({ c: material }).children[0];
    piece.geometry.deleteAttribute('uv');
    counts[kind] = (counts[kind] || 0) + 1;
    piece.name = `COL_${kind}_${String(counts[kind]).padStart(3, '0')}`;
    piece.userData = { collider: 'convex', kind };
    group.add(piece);
  };
  const column = (kind, poly, y0, y1) => solid(kind, poly.map(([x, z]) => [x, y0, z]), poly.map(([x, z]) => [x, y1, z]));
  const fbox = (kind, f, u0, v0, w0, u1, v1, w1) => solid(kind,
    [f.at(u0, v0, w0), f.at(u1, v0, w0), f.at(u1, v0, w1), f.at(u0, v0, w1)],
    [f.at(u0, v1, w0), f.at(u1, v1, w0), f.at(u1, v1, w1), f.at(u0, v1, w1)]);

  const { interior, levels, stair, thickness: t } = plan;
  const F = plan.cfg.floors.foundation;
  const H = plan.cfg.floors.height;

  if (!interior) {
    // closed shell: solid blocks per floor, plus the plinth
    for (const lv of levels) for (const z of trapezoids(lv.loops)) column('block', z, Math.max(lv.y, 0), lv.top);
    if (F > 0.01 && !plan.cfg.floors.basement) for (const z of trapezoids(plan.ground.loops)) column('block', z, 0, F);
  } else {
    levels.forEach((lv, i) => {
      const h = lv.top - lv.y;
      for (const w of lv.walls) {
        const point = (u, inner) => {
          if (inner && u <= 1e-6) return w.ia;
          if (inner && u >= w.len - 1e-6) return w.ib;
          const d = inner ? t : 0;
          return [w.a[0] + w.dir[0] * u - w.n[0] * d, w.a[1] + w.dir[1] * u - w.n[1] * d];
        };
        const piece = (u0, u1, v0, v1) => {
          // broken walls are approximated in short runs
          const n = plan.damage ? Math.max(1, Math.ceil((u1 - u0) / 1.2)) : 1;
          for (let k = 0; k < n; k++) {
            const a = u0 + ((u1 - u0) * k) / n, b = u0 + ((u1 - u0) * (k + 1)) / n;
            const top = plan.damage ? Math.min(v1, plan.damage.solidHeight(w, lv, a, b)) : v1;
            if (b - a > 0.02 && top - v0 > 0.02) column('wall', [point(a), point(b), point(b, true), point(a, true)], lv.y + v0, lv.y + top);
          }
        };
        // only doorways are open; windows stay solid
        const doors = w.openings.filter((o) => o.kind === 'door').sort((a, b) => a.u0 - b.u0);
        let from = 0;
        for (const d of doors) {
          piece(from, d.u0, 0, h);
          piece(d.u0, d.u1, d.v1, h);
          from = d.u1;
        }
        piece(from, w.len, 0, h);
      }
      if (plan.damage && !plan.damage.keepsFloor(lv)) return;
      const holes = stair && i > 0 ? [stair.hole] : [];
      for (const z of trapezoids([...lv.inner, ...holes])) column('floor', z, lv.y - SLAB, lv.y);
    });
    if (!plan.damage) for (const z of trapezoids(plan.top.inner)) column('ceiling', z, plan.wallTop - 0.06, plan.wallTop);

    for (const w of plan.ground.walls) {
      for (const d of w.openings.filter((o) => o.kind === 'door')) fbox('threshold', wallFrame(w, plan.ground.y), d.u0, -SLAB, -t, d.u1, 0, 0.125);
    }

    if (stair) {
      const { at, run, width: W, length: L } = stair;
      const fw = STAIR.flight;
      const ramp = (kind, u0, u1, v0, y0, v1, y1) => {
        const a = at(u0, v0), b = at(u1, v0), c = at(u1, v1), d = at(u0, v1);
        const top = [[a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]]];
        solid(kind, top.map(([x, y, z]) => [x, y - 0.18, z]), top);
      };
      const rect = (kind, u0, u1, v0, v1, y0, y1) => column(kind, [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], y0, y1);
      for (let i = 0; i < levels.length - 1; i++) {
        if (plan.damage && !plan.damage.keepsFloor(levels[i + 1])) break;
        const y = levels[i].y;
        ramp('stair', 0, fw, 0, y, run, y + H / 2);
        rect('stair', 0, W, run, L, y + H / 2 - 0.18, y + H / 2);
        ramp('stair', W - fw, W, run, y + H / 2, 0, y + H);
        rect('rail', fw - 0.02, W - fw + 0.02, 0.05, run, y, y + H / 2 + 0.9);
        rect('rail', W - 0.04, W, 0.05, L, levels[i + 1].y, levels[i + 1].y + 1);
      }
      const ty = plan.top.y;
      if (!plan.damage) rect('rail', 0, fw, 0, 0.05, ty, ty + 1);
    }
  }

  for (const { wall, door, level } of plan.doors) {
    const run = stepRun(plan, wall);
    if (run) {
      const f = wallFrame(wall, 0);
      const u0 = door.u0 - 0.25, u1 = door.u1 + 0.25;
      fbox('step', f, u0, 0, 0.12, u1, level.y, run.landing);
      const end = run.landing + run.n * run.tread;
      solid('step',
        [f.at(u0, 0, run.landing), f.at(u1, 0, run.landing), f.at(u1, 0, end), f.at(u0, 0, end)],
        [f.at(u0, level.y, run.landing), f.at(u1, level.y, run.landing), f.at(u1, 0, end), f.at(u0, 0, end)]);
    }
  }

  for (const lv of levels.slice(1)) {
    const below = levels[lv.index - levels[0].index - 1];
    if (lv.setback - below.setback > 0.01) for (const z of trapezoids([below.loops[0], lv.loops[0]])) column('terrace', z, lv.y - 0.1, lv.y + 0.03);
  }

  const roof = buildRoof(new MeshBuilder(), { ...plan, detail: { ...plan.detail, trim: 0, roofTiles: 0, crenellate: false } });
  for (const s of roof.solids) solid('roof', s.bottom, s.top);
  for (const s of plan.solids) solid(s.kind, s.bottom, s.top);
  return group;
}
