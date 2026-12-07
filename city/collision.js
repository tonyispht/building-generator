// Collision lookup for one building. The slow part, sorting triangles into a grid, is plain
// arrays so the web worker can do it; the main thread only reads the cells around the player.
import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';

const CELL = 1.5; // metres

/** @param tris Float32Array, 9 numbers per triangle */
export function gridData(tris) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i++) {
    const a = i % 3;
    if (tris[i] < min[a]) min[a] = tris[i];
    if (tris[i] > max[a]) max[a] = tris[i];
  }
  if (!tris.length) min.fill(0), max.fill(0);
  const dim = [0, 1, 2].map((a) => Math.floor((max[a] - min[a]) / CELL) + 1);
  const cellsOf = (t, visit) => {
    const lo = [0, 0, 0], hi = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      const p = tris[t * 9 + a], q = tris[t * 9 + 3 + a], r = tris[t * 9 + 6 + a];
      lo[a] = Math.floor((Math.min(p, q, r) - min[a]) / CELL);
      hi[a] = Math.floor((Math.max(p, q, r) - min[a]) / CELL);
    }
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) visit((x * dim[1] + y) * dim[2] + z);
  };
  const count = tris.length / 9;
  const start = new Uint32Array(dim[0] * dim[1] * dim[2] + 1);
  for (let t = 0; t < count; t++) cellsOf(t, (c) => start[c + 1]++);
  for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
  const items = new Uint32Array(start[start.length - 1]);
  const next = start.slice(0, -1);
  for (let t = 0; t < count; t++) cellsOf(t, (c) => { items[next[c]++] = t; });
  return { min, dim, start, items };
}

// Borrows three's capsule-against-triangle maths and only replaces how nearby triangles are found.
export class GridCollider extends Octree {
  constructor(tris, grid) {
    super();
    this.tris = tris;
    this.grid = grid;
    this.made = new Array(tris.length / 9);
    this.seen = new Uint32Array(tris.length / 9);
    this.query = 0;
  }

  triangle(i) {
    const t = this.tris, o = i * 9;
    return (this.made[i] ||= new THREE.Triangle(
      new THREE.Vector3(t[o], t[o + 1], t[o + 2]),
      new THREE.Vector3(t[o + 3], t[o + 4], t[o + 5]),
      new THREE.Vector3(t[o + 6], t[o + 7], t[o + 8])));
  }

  getCapsuleTriangles({ start: a, end: b, radius }, out) {
    const { min, dim, start, items } = this.grid;
    const from = (v, w, n) => Math.max(0, Math.floor((Math.min(v, w) - radius - min[n]) / CELL));
    const to = (v, w, n) => Math.min(dim[n] - 1, Math.floor((Math.max(v, w) + radius - min[n]) / CELL));
    const q = ++this.query;
    for (let x = from(a.x, b.x, 0); x <= to(a.x, b.x, 0); x++) {
      for (let y = from(a.y, b.y, 1); y <= to(a.y, b.y, 1); y++) {
        for (let z = from(a.z, b.z, 2); z <= to(a.z, b.z, 2); z++) {
          const c = (x * dim[1] + y) * dim[2] + z;
          for (let i = start[c]; i < start[c + 1]; i++) {
            const t = items[i];
            if (this.seen[t] !== q) { this.seen[t] = q; out.push(this.triangle(t)); }
          }
        }
      }
    }
  }
}
