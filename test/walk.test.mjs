import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateBuilding, defaultConfig } from '../src/core/index.js';
import { walker, climbWholeBuilding } from './walk-lib.mjs';

const cfg = (patch) => {
  const c = defaultConfig();
  for (const [g, v] of Object.entries(patch)) c[g] = { ...c[g], ...v };
  return c;
};

for (const shape of ['rect', 'L', 'T', 'U', 'courtyard', 'round']) {
  test(`walk in the door and up every floor: ${shape}`, () => {
    const roof = { type: shape === 'round' ? 'pyramid' : 'hip' };
    for (const floors of [{ count: 3, height: 3, foundation: 0.4 }, { count: 4, height: 2.4, foundation: 1.2 }, { count: 2, height: 4.5, foundation: 0 }]) {
      const r = generateBuilding(cfg({ footprint: { shape, width: 15, depth: 14 }, floors, roof }));
      assert.deepEqual(r.warnings, []);
      climbWholeBuilding(r, `${shape} h=${floors.height}`);
    }
  });
}

test('walls stop the player; closed shell cannot be entered', () => {
  const r = generateBuilding(cfg({ footprint: { width: 10, depth: 8 } }));
  const p = walker(r.collision(), [-3.5, 0, 8]);
  assert.equal(p.walkTo([-3.5, 0], 6), false);
  assert.ok(p.pos[2] > 3.9, `walked through the wall to z=${p.pos[2]}`);
  const shut = generateBuilding(cfg({ interior: { mode: 'none' } }));
  const q = walker(shut.collision(), [0, 0, 9]);
  assert.equal(q.walkTo([0, 0], 8), false);
  assert.ok(q.pos[2] > 3.9);
});

test('basement: down the stairs, back up, and on to the top', () => {
  for (const foundation of [0.4, 1.2]) {
    const r = generateBuilding(cfg({ footprint: { width: 14, depth: 12 }, floors: { count: 3, basement: true, foundation }, roof: { type: 'hip' } }));
    climbWholeBuilding(r, `basement f=${foundation}`);
  }
});
