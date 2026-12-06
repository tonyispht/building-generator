import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateBuilding, defaultConfig, applyStyle, randomizeConfig, defaultLocks, STYLES, ROOFS_FOR_SHAPE, GROUPS } from '../src/core/index.js';
import { checkGeometry } from './helpers.mjs';
import { climbWholeBuilding } from './walk-lib.mjs';

const LEVELS = ['low', 'medium', 'high', 'ultra'];
const make = (style, patch = {}) => {
  const c = applyStyle(defaultConfig(), style);
  for (const [g, v] of Object.entries(patch)) c[g] = { ...c[g], ...v };
  return c;
};

test('every style x footprint x complexity builds; higher levels add real geometry', () => {
  for (const style of Object.keys(STYLES)) {
    for (const shape of Object.keys(ROOFS_FOR_SHAPE)) {
      const counts = LEVELS.map((level) => {
        const r = generateBuilding(make(style, { footprint: { shape, width: 15, depth: 14 }, complexity: { level } }));
        checkGeometry(r.group, `${style}/${shape}/${level}`);
        r.collision().traverse((o) => o.isMesh && assert.ok(o.geometry.attributes.position.array.every(Number.isFinite), `${style}/${shape} collision`));
        return r.stats.triangles;
      });
      for (let i = 1; i < counts.length; i++) assert.ok(counts[i] > counts[i - 1], `${style}/${shape}: ${counts.join(' < ')}`);
    }
  }
});

test('walk into every style and climb it (ruins excluded)', () => {
  for (const style of Object.keys(STYLES).filter((s) => s !== 'ruins')) {
    const r = generateBuilding(make(style, { footprint: { shape: 'rect', width: 13, depth: 11 }, floors: { count: 3 } }));
    assert.deepEqual(r.warnings, [], style);
    climbWholeBuilding(r, style);
  }
});

test('triangle budget is respected, and reported when impossible', () => {
  for (const style of Object.keys(STYLES)) {
    for (const budget of [40000, 12000, 6000]) {
      const r = generateBuilding(make(style, { complexity: { level: 'ultra', budget } }));
      if (r.warnings.some((w) => w.includes('below the minimum'))) assert.ok(r.stats.triangles > budget);
      else assert.ok(r.stats.triangles <= budget, `${style}@${budget}: ${r.stats.triangles}`);
    }
  }
  const tiny = generateBuilding(make('modern', { complexity: { level: 'high', budget: 100 } }));
  assert.ok(tiny.warnings.some((w) => w.includes('below the minimum')));
});

test('LOD1 and LOD2 are each lighter and keep the same silhouette', () => {
  for (const style of Object.keys(STYLES)) {
    for (const level of LEVELS) {
      for (const mode of ['none', 'floors']) {
        const r = generateBuilding(make(style, { complexity: { level }, interior: { mode } }));
        const [a, b, c] = r.lods();
        assert.ok(a.triangles > b.triangles && b.triangles > c.triangles, `${style}/${level}/${mode}: ${a.triangles}, ${b.triangles}, ${c.triangles}`);
        const w = (l) => l.plan.top.loops[0].map((p) => p[0].toFixed(2)).join();
        assert.equal(w(a), w(c));
        r.dispose();
      }
    }
  }
});

test('randomize is deterministic and leaves locked groups alone', () => {
  const start = make('modern');
  const locks = defaultLocks();
  assert.deepEqual(randomizeConfig(start, locks, 77), randomizeConfig(start, locks, 77));
  for (const group of GROUPS) {
    const only = { ...defaultLocks(), [group.id]: true };
    for (let seed = 0; seed < 15; seed++) assert.deepEqual(randomizeConfig(start, only, seed)[group.id], start[group.id], `${group.id} changed while locked`);
  }
  const shapes = new Set(), styles = new Set();
  for (let seed = 0; seed < 150; seed++) {
    const c = randomizeConfig(start, locks, seed);
    shapes.add(c.footprint.shape);
    styles.add(c.style.preset);
    const r = generateBuilding(c);
    checkGeometry(r.group, `seed ${seed}`);
    assert.equal(r.config.interior.mode, 'floors');
  }
  assert.equal(shapes.size, 6);
  assert.equal(styles.size, 8);
});
