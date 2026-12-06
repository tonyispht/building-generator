import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateBuilding, defaultConfig, sanitizeConfig, ROOFS_FOR_SHAPE, STYLES, applyStyle, randomizeConfig, defaultLocks } from '../src/core/index.js';
import { checkGeometry } from './helpers.mjs';

const cfg = (patch = {}) => {
  const c = defaultConfig();
  for (const [g, v] of Object.entries(patch)) c[g] = typeof v === 'object' ? { ...c[g], ...v } : v;
  return c;
};

test('every footprint x roof x interior builds clean geometry', () => {
  for (const [shape, roofs] of Object.entries(ROOFS_FOR_SHAPE)) {
    for (const type of roofs) {
      for (const mode of ['none', 'floors']) {
        const r = generateBuilding(cfg({ footprint: { shape, width: 16, depth: 14 }, floors: { count: 3 }, roof: { type }, interior: { mode } }));
        checkGeometry(r.group, `${shape}/${type}/${mode}`);
        assert.deepEqual(r.warnings, [], `${shape}/${type}/${mode}`);
        assert.ok(r.stats.size.y > 9, `${shape}/${type} height ${r.stats.size.y}`);
      }
    }
  }
});

test('extreme sizes do not break', () => {
  for (const footprint of [{ width: 4, depth: 4 }, { width: 40, depth: 40 }, { width: 4, depth: 40 }]) {
    for (const shape of Object.keys(ROOFS_FOR_SHAPE)) {
      const r = generateBuilding(cfg({ footprint: { shape, ...footprint }, floors: { count: 20, setback: 2, height: 6, basement: true, foundation: 0 } }));
      checkGeometry(r.group, `${shape} ${footprint.width}x${footprint.depth}`);
    }
  }
});

test('dimensions match the settings', () => {
  const r = generateBuilding(cfg({ footprint: { width: 12, depth: 9 }, floors: { count: 2, height: 3, foundation: 0.5 }, roof: { type: 'flat', overhang: 0, parapet: 0 }, doors: { steps: false } }));
  assert.ok(Math.abs(r.stats.size.x - 12.24) < 0.2, `x ${r.stats.size.x}`);
  assert.ok(Math.abs(r.stats.size.z - 9.24) < 0.2, `z ${r.stats.size.z}`);
  assert.ok(Math.abs(r.stats.size.y - 6.72) < 0.05, `y ${r.stats.size.y}`);
});

test('same seed gives identical output; sanitizer repairs bad input', () => {
  const a = generateBuilding(cfg()), b = generateBuilding(cfg());
  assert.deepEqual(a.group.children[0].geometry.attributes.position.array, b.group.children[0].geometry.attributes.position.array);
  const s = sanitizeConfig({ seed: 'x', footprint: { shape: 'round', width: 1e9 }, roof: { type: 'gable' }, floors: null });
  assert.equal(s.footprint.width, 40);
  assert.notEqual(s.roof.type, 'gable');
  assert.equal(s.floors.count, 2);
});

test('no two triangles share the same three corners', () => {
  for (const style of Object.keys(STYLES)) {
    for (const level of ['medium', 'ultra']) {
      const c = applyStyle(defaultConfig(), style);
      c.complexity.level = level;
      c.details.balconies = 0.6;
      c.details.railings = true;
      c.roof.parapet = 0;
      const seen = new Set();
      let dupes = 0;
      generateBuilding(c, { merge: false }).group.traverse((o) => {
        if (!o.isMesh) return;
        const p = o.geometry.attributes.position, ix = o.geometry.index.array;
        for (let i = 0; i < ix.length; i += 3) {
          const key = [0, 1, 2].map((k) => [p.getX(ix[i + k]), p.getY(ix[i + k]), p.getZ(ix[i + k])].map((v) => v.toFixed(4)).join()).sort().join('|');
          if (seen.has(key)) dupes++;
          else seen.add(key);
        }
      });
      assert.equal(dupes, 0, `${style}/${level}: ${dupes} duplicate triangles`);
    }
  }
});

test('random buildings have no zero-area or repeated faces', () => {
  for (let s = 1; s <= 80; s++) {
    const c = randomizeConfig(defaultConfig(), s % 2 ? defaultLocks() : {}, s);
    const seen = new Set();
    let bad = 0;
    generateBuilding(c, { merge: false }).group.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position, ix = o.geometry.index.array;
      for (let i = 0; i < ix.length; i += 3) {
        const keys = [0, 1, 2].map((k) => [p.getX(ix[i + k]), p.getY(ix[i + k]), p.getZ(ix[i + k])].map((v) => v.toFixed(4)).join());
        const key = [...keys].sort().join('|');
        if (new Set(keys).size < 3 || seen.has(key)) bad++;
        seen.add(key);
      }
    });
    assert.equal(bad, 0, `seed ${s}: ${bad} bad triangles`);
  }
});
