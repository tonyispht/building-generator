// Walks a player-sized capsule through the collision mesh using three.js's own Octree.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { Capsule } from 'three/addons/math/Capsule.js';
import { pointInLoops } from '../src/core/footprint.js';

const R = 0.3, TALL = 1.75;

// Breadth-first route across the ground floor, keeping clear of walls and the stairwell.
function route(plan, from, to) {
  const STEP = 0.2, M = 0.36;
  const s = plan.stair;
  const free = (x, z) => [[0, 0], [M, 0], [-M, 0], [0, M], [0, -M], [M * 0.7, M * 0.7], [-M * 0.7, M * 0.7], [M * 0.7, -M * 0.7], [-M * 0.7, -M * 0.7]]
    .every(([dx, dz]) => pointInLoops(plan.ground.inner, x + dx, z + dz)) && !(s && x > s.x0 - M && x < s.x1 + M && z > s.z0 - M && z < s.z1 + M);
  const key = (i, j) => `${i},${j}`;
  const start = [Math.round(from[0] / STEP), Math.round(from[1] / STEP)];
  const queue = [start], prev = new Map([[key(...start), null]]);
  while (queue.length) {
    const [i, j] = queue.shift();
    if (Math.hypot(i * STEP - to[0], j * STEP - to[1]) < 0.3) {
      const path = [to];
      for (let c = [i, j]; c; c = prev.get(key(...c))) path.unshift([c[0] * STEP, c[1] * STEP]);
      return path;
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [i + di, j + dj];
      if (!prev.has(key(...n)) && free(n[0] * STEP, n[1] * STEP)) { prev.set(key(...n), [i, j]); queue.push(n); }
    }
  }
  return null;
}


export function walker(collision, start, underground = () => false) {
  collision.updateMatrixWorld(true);
  const world = new Octree().fromGraphNode(collision);
  const capsule = new Capsule(new Vector3(start[0], start[1] + R, start[2]), new Vector3(start[0], start[1] + TALL - R, start[2]), R);
  let vy = 0;
  return {
    get pos() { return [capsule.start.x, capsule.start.y - R, capsule.start.z]; },
    walkTo([x, z], seconds = 14) {
      const dt = 1 / 90;
      for (let t = 0; t < seconds; t += dt) {
        const dx = x - capsule.start.x, dz = z - capsule.start.z, d = Math.hypot(dx, dz);
        if (d < 0.12) return true;
        vy -= 12 * dt;
        capsule.translate(new Vector3((dx / d) * 1.6 * dt, vy * dt, (dz / d) * 1.6 * dt));
        // the ground outside the building is y = 0 (a game would cut it away over a basement)
        if (capsule.start.y < R && !underground(capsule.start.x, capsule.start.z)) { capsule.translate(new Vector3(0, R - capsule.start.y, 0)); vy = 0; }
        for (let i = 0; i < 3; i++) {
          const hit = world.capsuleIntersect(capsule);
          if (!hit) break;
          if (hit.normal.y > 0.5) vy = 0;
          capsule.translate(hit.normal.multiplyScalar(hit.depth));
        }
      }
      return false;
    },
  };
}

export function climbWholeBuilding(r, label) {
  const { plan } = r;
  const col = r.collision();
  const { wall, door } = plan.doors[0];
  const u = (door.u0 + door.u1) / 2;
  const at = (w) => [wall.a[0] + wall.dir[0] * u + wall.n[0] * w, wall.a[1] + wall.dir[1] * u + wall.n[1] * w];
  const start = at(5);
  const p = walker(col, [start[0], 0, start[1]], plan.cfg.floors.basement ? (x, z) => pointInLoops(plan.ground.loops, x, z) : undefined);
  assert.ok(p.walkTo(at(-plan.thickness - 0.75)), `${label}: could not enter through the door, stuck at ${p.pos}`);
  assert.ok(Math.abs(p.pos[1] - plan.ground.y) < 0.12, `${label}: not on ground floor (${p.pos[1]} vs ${plan.ground.y})`);

  const s = plan.stair;
  if (!s) return;
  const fa = 0.47, fb = s.width - 0.47, far = s.length - 0.45;
  const path = route(plan, at(-plan.thickness - 0.75), s.at(fa, -0.55));
  assert.ok(path, `${label}: no route from the door to the stairs`);
  for (const point of path) assert.ok(p.walkTo(point), `${label}: blocked on the way to the stairs at ${p.pos.map((v) => v.toFixed(2))}`);
  const first = plan.levels.findIndex((l) => l.index === 0);
  if (first > 0) {
    // down to the basement and back, then carry on upwards
    for (const [a, b] of [[fb, -0.55], [fb, far], [fa, far], [fa, -0.55]]) assert.ok(p.walkTo(s.at(a, b)), `${label}: stuck going down at ${p.pos.map((v) => v.toFixed(2))}`);
    assert.ok(Math.abs(p.pos[1] - plan.levels[first - 1].y) < 0.15, `${label}: expected basement y ${plan.levels[first - 1].y}, got ${p.pos[1].toFixed(2)}`);
    for (const [a, b] of [[fa, -0.55], [fa, far], [fb, far], [fb, -0.55]]) assert.ok(p.walkTo(s.at(a, b)), `${label}: stuck leaving the basement at ${p.pos.map((v) => v.toFixed(2))}`);
    for (const point of route(plan, s.at(fb, -0.55), s.at(fa, -0.55))) p.walkTo(point);
  }
  for (let i = first; i < plan.levels.length - 1; i++) {
    for (const [a, b] of [[fa, -0.55], [fa, far], [fb, far], [fb, -0.55]]) {
      assert.ok(p.walkTo(s.at(a, b)), `${label}: stuck going up floor ${i} near (${a},${b}) at ${p.pos.map((v) => v.toFixed(2))}`);
    }
    assert.ok(Math.abs(p.pos[1] - plan.levels[i + 1].y) < 0.15, `${label}: expected floor y ${plan.levels[i + 1].y}, got ${p.pos[1].toFixed(2)}`);
  }
}
