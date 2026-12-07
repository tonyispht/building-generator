// Turns a config into plain arrays. Runs inside a web worker, and in Node for the walk tests.
import { generateBuilding, generateShell, disposeBuilding } from '../src/core/index.js';

const arr = (a) => a && a.array.slice();

export function buildFull(config) {
  const b = generateBuilding(config);
  const meshes = b.group.children.map((m) => ({
    pos: arr(m.geometry.attributes.position), nor: arr(m.geometry.attributes.normal),
    uv: arr(m.geometry.attributes.uv), col: arr(m.geometry.attributes.color), index: arr(m.geometry.index),
    mat: {
      slot: m.material.name, color: m.material.color.getHex(), map: m.material.map?.name || null,
      emissive: m.material.emissiveIntensity && m.material.emissive.getHex(),
      double: m.material.side === 2, opacity: m.material.transparent ? m.material.opacity : 1,
    },
  }));
  const col = b.collision();
  const tris = [];
  for (const piece of col.children) {
    const g = piece.geometry, p = g.attributes.position.array, ix = g.index.array;
    for (const i of ix) tris.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    g.dispose();
  }
  const info = { stair: Boolean(b.plan.stair), triangles: b.stats.triangles, warnings: b.warnings };
  const plan = b.plan;
  b.dispose();
  return { meshes, collision: new Float32Array(tris), info, plan };
}

// Everything merged into one coloured mesh with a per-vertex glow, so a distant building is one draw call.
export function buildShell(config) {
  const b = generateShell(config);
  let verts = 0, count = 0;
  for (const m of b.group.children) { verts += m.geometry.attributes.position.count; count += m.geometry.index.count; }
  const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), col = new Float32Array(verts * 3), glow = new Float32Array(verts);
  const index = new Uint32Array(count);
  let v = 0, i = 0;
  for (const m of b.group.children) {
    const g = m.geometry, n = g.attributes.position.count, mat = m.material;
    pos.set(g.attributes.position.array, v * 3);
    nor.set(g.attributes.normal.array, v * 3);
    const lit = mat.name === 'glassLit' || mat.name === 'glow';
    const c = lit && mat.name === 'glow' ? mat.emissive : mat.color;
    const dim = mat.map ? 0.82 : 1; // textured surfaces average a bit darker than their tint
    for (let k = 0; k < n; k++) { col.set([c.r * dim, c.g * dim, c.b * dim], (v + k) * 3); glow[v + k] = lit ? 1 : 0; }
    for (const x of g.index.array) index[i++] = x + v;
    v += n;
  }
  disposeBuilding(b);
  return { pos, nor, col, glow, index };
}
