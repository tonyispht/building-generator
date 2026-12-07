// Looking out from inside each stairwell, every cut floor edge must be visible and a real depth.
import * as THREE from 'three';
import { lotAt } from './lots.js';
import { generateBuilding } from '../src/core/index.js';
import { SLAB } from '../src/core/plan.js';

let checked = 0, missing = 0, buildings = 0;
for (let i = 0; buildings < 40; i++) {
  const lot = lotAt(1, (i % 9) - 4, Math.floor(i / 9) - 3, i % 4);
  if (lot.config.floors.count < 2 || lot.styleId === 'ruins') continue;
  const b = generateBuilding(lot.config);
  const { stair, levels } = b.plan;
  if (!stair) continue;
  buildings++;
  b.group.updateMatrixWorld(true);
  const cx = (stair.x0 + stair.x1) / 2, cz = (stair.z0 + stair.z1) / 2;
  const sides = [[-1, 0, cx - stair.x0], [1, 0, stair.x1 - cx], [0, -1, cz - stair.z0], [0, 1, stair.z1 - cz]];
  for (const level of levels.slice(1)) {
    for (const [dx, dz, dist] of sides) {
      for (const depth of [0.03, SLAB - 0.03]) {
        // start just inside the edge, so stairs and rails in the well cannot get in the way
        const from = new THREE.Vector3(cx + dx * (dist - 0.015), level.y - depth, cz + dz * (dist - 0.015));
        const hit = new THREE.Raycaster(from, new THREE.Vector3(dx, 0, dz), 0, 0.02).intersectObject(b.group, true)[0];
        checked++;
        if (!hit) missing++;
      }
    }
  }
  b.dispose();
}
console.log(`floor depth ${SLAB} m, ${buildings} buildings, ${checked} edge points, ${missing} see-through`);
process.exit(missing || SLAB < 0.3 ? 1 : 0);
