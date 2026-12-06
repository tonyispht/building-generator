// Triangle accumulator. Geometry is bucketed by (material slot, part name); winding is fixed
// from a "this face should look this way" hint, and UVs are projected in metres so repeating
// textures keep a constant world size.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const vec = { sub, cross, dot, norm, add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s] };

export class MeshBuilder {
  constructor({ tile = {}, shade = null } = {}) {
    this.buckets = new Map();
    this.tile = tile; // slot -> metres per texture repeat
    this.shade = shade; // (pos, normal, slot) => brightness multiplier
    this.part = 'Body';
    this.triangles = 0;
    this.faces = new Map(); // three corners -> where that triangle went
  }

  bucket(slot) {
    const key = `${slot}\n${this.part}`;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = { slot, part: this.part, pos: [], nor: [], uv: [], col: [], dead: new Set() }));
    return b;
  }

  tri(slot, a0, a1, a2, hint, normals) {
    // snap to the welding grid so slivers can't collapse into zero-area triangles later
    const [p0, p1, p2] = [a0, a1, a2].map((p) => p.map((v) => Math.round(v * 1e4) / 1e4));
    let n = cross(sub(p1, p0), sub(p2, p0));
    const len = Math.hypot(...n);
    if (len < 1e-7) return;
    let pts = [p0, p1, p2], ns = normals;
    if (hint && dot(n, hint) < 0) {
      pts = [p0, p2, p1];
      ns = normals && [normals[0], normals[2], normals[1]];
      n = [-n[0], -n[1], -n[2]];
    }
    n = norm(n);
    // Where two solids touch, both contact faces are hidden: drop the pair. Exact repeats are dropped too.
    const key = pts.map((p) => p.join()).sort().join('|');
    const seen = this.faces.get(key);
    if (seen) {
      if (!seen.bucket.dead.has(seen.at) && dot(n, seen.n) < 0) {
        seen.bucket.dead.add(seen.at);
        this.triangles--;
      }
      return;
    }
    const t = Math.abs(n[1]) > 0.999 ? [1, 0, 0] : norm(cross([0, 1, 0], n));
    const bt = cross(n, t);
    const size = this.tile[slot] || 2;
    const b = this.bucket(slot);
    this.faces.set(key, { bucket: b, at: b.pos.length / 9, n });
    for (let i = 0; i < 3; i++) {
      const p = pts[i], vn = ns ? ns[i] : n;
      b.pos.push(p[0], p[1], p[2]);
      b.nor.push(vn[0], vn[1], vn[2]);
      // v grows downwards so image row 0 is the top of a wall (glTF convention)
      b.uv.push(dot(p, t) / size, -dot(p, bt) / size);
      const s = this.shade ? this.shade(p, vn, slot) : 1;
      b.col.push(s, s, s);
    }
    this.triangles++;
  }

  quad(slot, a, b, c, d, hint, normals) {
    this.tri(slot, a, b, c, hint, normals && [normals[0], normals[1], normals[2]]);
    this.tri(slot, a, c, d, hint, normals && [normals[0], normals[2], normals[3]]);
  }

  // Convex solid between two rings with matching vertex order. `caps` = [bottom, top].
  prism(slot, bottom, top, { caps = [true, true], sides = null } = {}) {
    const n = bottom.length;
    const centre = [0, 1, 2].map((k) => [...bottom, ...top].reduce((s, p) => s + p[k], 0) / (2 * n));
    const away = (pts) => {
      let h = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
      if (Math.hypot(...h) < 1e-7 && pts[3]) h = cross(sub(pts[2], pts[0]), sub(pts[3], pts[0]));
      return dot(h, sub(pts[0], centre)) < 0 ? [-h[0], -h[1], -h[2]] : h;
    };
    for (let i = 0; i < n; i++) {
      if (sides && !sides.includes(i)) continue;
      const j = (i + 1) % n;
      const q = [bottom[i], bottom[j], top[j], top[i]];
      this.quad(slot, ...q, away(q));
    }
    for (const [on, ring] of [[caps[0], bottom], [caps[1], top]]) {
      if (!on) continue;
      const h = away(ring);
      for (let i = 1; i < n - 1; i++) this.tri(slot, ring[0], ring[i], ring[i + 1], h);
    }
  }

  // Vertical extrusion of a convex [x,z] polygon.
  extrude(slot, poly, y0, y1, opts) {
    this.prism(slot, poly.map(([x, z]) => [x, y0, z]), poly.map(([x, z]) => [x, y1, z]), opts);
  }

  box(slot, x0, y0, z0, x1, y1, z1, opts) {
    this.extrude(slot, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y0, y1, opts);
  }

  // Box in a local frame: origin + u*U + v*V + w*W.
  fbox(slot, f, u0, v0, w0, u1, v1, w1, opts) {
    const p = (u, v, w) => f.at(u, v, w);
    this.prism(slot,
      [p(u0, v0, w0), p(u1, v0, w0), p(u1, v0, w1), p(u0, v0, w1)],
      [p(u0, v1, w0), p(u1, v1, w0), p(u1, v1, w1), p(u0, v1, w1)], opts);
  }

  // Straight round bar from a to b.
  rod(slot, a, b, r, sides = 6, { caps = [true, true], r1 = r } = {}) {
    const axis = norm(sub(b, a));
    const t = norm(cross(Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], axis));
    const s = cross(axis, t);
    const ring = (c, rad) => Array.from({ length: sides }, (_, i) => {
      const an = (i / sides) * Math.PI * 2;
      return c.map((v, k) => v + (t[k] * Math.cos(an) + s[k] * Math.sin(an)) * rad);
    });
    this.prism(slot, ring(a, r), ring(b, r1), { caps });
  }

  /** @returns THREE.Group with indexed meshes, one per material (merge) or per part+material. */
  toGroup(materials, { merge = true, name = 'Building' } = {}) {
    const groups = new Map();
    for (const raw of this.buckets.values()) {
      const b = compact(raw);
      if (!b.pos.length) continue;
      const key = merge ? b.slot : `${b.part}_${b.slot}`;
      if (!groups.has(key)) groups.set(key, { slot: b.slot, list: [] });
      groups.get(key).list.push(b);
    }
    const out = new THREE.Group();
    out.name = name;
    for (const [key, { slot, list }] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
      const geo = new THREE.BufferGeometry();
      const attr = (field, size) => {
        const arr = new Float32Array(list.reduce((s, b) => s + b[field].length, 0));
        let o = 0;
        for (const b of list) { arr.set(b[field], o); o += b[field].length; }
        return new THREE.BufferAttribute(arr, size);
      };
      geo.setAttribute('position', attr('pos', 3));
      geo.setAttribute('normal', attr('nor', 3));
      geo.setAttribute('uv', attr('uv', 2));
      if (this.shade) geo.setAttribute('color', attr('col', 3));
      const indexed = mergeVertices(geo, 1e-4);
      geo.dispose();
      const mesh = new THREE.Mesh(indexed, materials[slot]);
      mesh.name = key;
      out.add(mesh);
    }
    return out;
  }
}

function compact(b) {
  if (!b.dead.size) return b;
  const keep = (arr, perTri) => arr.filter((_, i) => !b.dead.has(Math.floor(i / perTri)));
  return { ...b, pos: keep(b.pos, 9), nor: keep(b.nor, 9), uv: keep(b.uv, 6), col: keep(b.col, 9) };
}

export function meshStats(group) {
  let triangles = 0, vertices = 0;
  const mats = new Set();
  group.traverse((o) => {
    if (!o.isMesh) return;
    triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    vertices += o.geometry.attributes.position.count;
    mats.add(o.material.name);
  });
  const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
  return { triangles, vertices, materials: mats.size, size: { x: size.x, y: size.y, z: size.z } };
}
