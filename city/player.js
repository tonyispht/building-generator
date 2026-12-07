// First-person body: a capsule walking against each nearby building's collision mesh.
import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { Capsule } from 'three/addons/math/Capsule.js';

export const RADIUS = 0.28, HEIGHT = 1.75, EYE = 1.62;

export function makeOctree(tris) {
  const tree = new Octree();
  const v = (i) => new THREE.Vector3(tris[i], tris[i + 1], tris[i + 2]);
  for (let i = 0; i < tris.length; i += 9) tree.addTriangle(new THREE.Triangle(v(i), v(i + 3), v(i + 6)));
  tree.build();
  return tree;
}

export class Player {
  constructor(x = 0, z = 0) {
    this.feet = new THREE.Vector3(x, 0, z);
    this.vy = 0;
    this.onFloor = true;
    this.capsule = new Capsule(new THREE.Vector3(), new THREE.Vector3(), RADIUS);
  }

  /** @param bodies [{ x, z, turn (1 or -1), tree, reach }]  turn -1 means the building is rotated 180 degrees */
  step(dt, vx, vz, bodies) {
    const f = this.feet;
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / n;
    for (let s = 0; s < n; s++) {
      this.vy = this.onFloor ? -2.5 : Math.max(-30, this.vy - 20 * h);
      f.x += vx * h;
      f.z += vz * h;
      f.y += this.vy * h;
      this.onFloor = false;
      for (const b of bodies) {
        const t = b.turn;
        const lx = (f.x - b.x) * t, lz = (f.z - b.z) * t;
        if (Math.abs(lx) > b.reach || Math.abs(lz) > b.reach) continue;
        for (let it = 0; it < 3; it++) {
          const px = (f.x - b.x) * t, pz = (f.z - b.z) * t;
          this.capsule.start.set(px, f.y + RADIUS, pz);
          this.capsule.end.set(px, f.y + HEIGHT - RADIUS, pz);
          const hit = b.tree.capsuleIntersect(this.capsule);
          if (!hit || hit.depth < 1e-5) break;
          const { normal, depth } = hit;
          if (normal.y > 0.55) {
            // floors, ramps and steps: lift straight up so you never slide back down a stair
            f.y += depth / normal.y;
            this.onFloor = true;
          } else {
            f.x += normal.x * t * depth;
            f.y += normal.y * depth;
            f.z += normal.z * t * depth;
          }
        }
      }
      if (f.y <= 0) { f.y = 0; this.onFloor = true; }
    }
  }
}
