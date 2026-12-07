// A robot walks in through each front door and then climbs the stairs, using the real physics.
//   node city/walk-test.mjs [count]
import { lotAt } from './lots.js';
import { buildFull } from './builder.js';
import { Player, makeOctree } from './player.js';

const COUNT = Number(process.argv[2] || 60);
const THEME = process.argv[3] || 'mixed';
const stats = { built: 0, doorFail: [], noStair: [], climbFail: [], ruinsShort: 0, ms: 0, floorsClimbed: 0 };

function walk(p, body, tx, tz, limit = 12) {
  for (let t = 0; t < limit; t += 1 / 60) {
    const dx = tx - p.feet.x, dz = tz - p.feet.z, d = Math.hypot(dx, dz);
    if (d < 0.18) return true;
    p.step(1 / 60, (dx / d) * 3, (dz / d) * 3, [body]);
  }
  return false;
}

for (let i = 0; stats.built < COUNT; i++) {
  const lot = lotAt(1 + (i % 7), (i % 13) - 6, Math.floor(i / 13) - 4, i % 4, THEME);
  const t0 = performance.now();
  const { collision, plan, info } = buildFull(lot.config);
  stats.ms += performance.now() - t0;
  stats.built++;
  const body = { x: 0, z: 0, turn: 1, tree: makeOctree(collision), reach: 40 };
  const tag = `${lot.styleId} ${lot.config.footprint.shape} ${lot.config.floors.count}fl seed ${lot.seed}`;

  const { wall, door, level } = plan.doors[0];
  const um = (door.u0 + door.u1) / 2;
  const at = (out) => [wall.a[0] + wall.dir[0] * um + wall.n[0] * out, wall.a[1] + wall.dir[1] * um + wall.n[1] * out];
  const p = new Player(...at(5));
  walk(p, body, ...at(1));
  const inside = walk(p, body, ...at(-1.4)) && Math.abs(p.feet.y - level.y) < 0.15;
  if (!inside) stats.doorFail.push(`${tag} y=${p.feet.y.toFixed(2)}/${level.y.toFixed(2)}`);

  if (lot.config.floors.count < 2) continue;
  if (!info.stair) { stats.noStair.push(tag); continue; }
  const { stair, levels } = plan;
  const top = plan.damage ? levels.filter((l) => plan.damage.keepsFloor(l)).length - 1 : levels.length - 1;
  if (plan.damage) { stats.ruinsShort++; continue; }
  const [sx, sz] = stair.at(0.47, -0.5);
  p.feet.set(sx, levels[0].y + 0.05, sz);
  const W = stair.width, run = stair.run;
  let ok = true;
  for (let f = 0; f < top && ok; f++) {
    const route = [[0.47, -0.45], [0.47, run + 0.5], [W - 0.47, run + 0.5], [W - 0.47, -0.45]];
    for (const [u, v] of route) ok = ok && walk(p, body, ...stair.at(u, v));
    ok = ok && Math.abs(p.feet.y - levels[f + 1].y) < 0.2;
    if (ok) stats.floorsClimbed++;
    else stats.climbFail.push(`${tag} stuck going to floor ${f + 2}, y=${p.feet.y.toFixed(2)} want ${levels[f + 1].y.toFixed(2)}`);
  }
}
stats.ms = Math.round(stats.ms / stats.built);
console.log(JSON.stringify(stats, null, 1));
