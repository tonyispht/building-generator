import assert from 'node:assert/strict';

export function checkGeometry(group, label) {
  let tris = 0;
  group.traverse((o) => {
    if (!o.isMesh) return;
    for (const [name, a] of Object.entries(o.geometry.attributes)) {
      assert.ok(a.array.every(Number.isFinite), `${label}: non-finite ${name} in ${o.name}`);
    }
    const idx = o.geometry.index;
    assert.ok(idx.array.every((i) => i < o.geometry.attributes.position.count), `${label}: bad index`);
    tris += idx.count / 3;
  });
  assert.ok(tris > 0, `${label}: empty`);
  return tris;
}
