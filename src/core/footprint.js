// Plan-view geometry. Points are [x, z] in metres; +Z is the building front.
// Outer loops have positive shoelace area, holes negative, so for every loop the outward
// (away from solid) normal of edge a->b is (dz, -dx).
export const EPS = 1e-5;

export function area(loop) {
  let s = 0;
  for (let i = 0; i < loop.length; i++) {
    const [ax, az] = loop[i], [bx, bz] = loop[(i + 1) % loop.length];
    s += ax * bz - bx * az;
  }
  return s / 2;
}

export function edgesOf(loop) {
  return loop.map((a, i) => {
    const b = loop[(i + 1) % loop.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    const dir = [dx / len, dz / len];
    return { a, b, len, dir, n: [dir[1], -dir[0]], index: i };
  });
}

// Move every edge of the loop `d` metres into the solid (negative d grows it).
export function offsetLoop(loop, d) {
  if (!d) return loop.map((p) => [...p]);
  const edges = edgesOf(loop);
  return loop.map((p, i) => {
    const e0 = edges[(i + loop.length - 1) % loop.length], e1 = edges[i];
    // miter: p - d * (n0 + n1) / (1 + n0.n1)
    const k = 1 + e0.n[0] * e1.n[0] + e0.n[1] * e1.n[1];
    return [p[0] - (d * (e0.n[0] + e1.n[0])) / k, p[1] - (d * (e0.n[1] + e1.n[1])) / k];
  });
}

const rectLoop = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const rect = (x0, x1, z0, z1) => ({ x0, x1, z0, z1 });
export const rectW = (r) => r.x1 - r.x0;
export const rectD = (r) => r.z1 - r.z0;

export const MIN_SIZE = { rect: 4, L: 8, T: 8, U: 11, courtyard: 12, round: 5 };

/**
 * Footprint at a given setback. Returns { loops: [outer, ...holes], wings: [rect, ...] }.
 * wings[0] is the main wing. `segments` only affects round footprints.
 */
export function makeFootprint({ shape, width, depth, wing }, setback = 0, segments = 24) {
  const W = Math.max(width, MIN_SIZE[shape]);
  const D = shape === 'round' ? Math.max(depth, MIN_SIZE.round) : Math.max(depth, MIN_SIZE[shape]);
  const hw = W / 2, hd = D / 2, s = setback;
  const bd = Math.min(Math.max(D * wing, 4), D - 3); // back bar depth
  let aw = Math.min(Math.max(W * wing, 4), W - 3); // arm width
  if (shape === 'U') aw = Math.min(Math.max(W * wing * 0.75, 3.5), (W - 3) / 2);

  const inset = (loop) => offsetLoop(loop, s);
  const bar = rect(-hw + s, hw - s, -hd + s, -hd + bd - s);

  switch (shape) {
    case 'L':
      return {
        loops: [inset([[-hw, -hd], [hw, -hd], [hw, -hd + bd], [-hw + aw, -hd + bd], [-hw + aw, hd], [-hw, hd]])],
        wings: [bar, rect(-hw + s, -hw + aw - s, -hd + s, hd - s)],
      };
    case 'T':
      return {
        loops: [inset([[-hw, -hd], [hw, -hd], [hw, -hd + bd], [aw / 2, -hd + bd], [aw / 2, hd], [-aw / 2, hd], [-aw / 2, -hd + bd], [-hw, -hd + bd]])],
        wings: [bar, rect(-aw / 2 + s, aw / 2 - s, -hd + s, hd - s)],
      };
    case 'U':
      return {
        loops: [inset([[-hw, -hd], [hw, -hd], [hw, hd], [hw - aw, hd], [hw - aw, -hd + bd], [-hw + aw, -hd + bd], [-hw + aw, hd], [-hw, hd]])],
        wings: [bar, rect(-hw + s, -hw + aw - s, -hd + s, hd - s), rect(hw - aw + s, hw - s, -hd + s, hd - s)],
      };
    case 'courtyard': {
      const t = Math.min(Math.max(Math.min(W, D) * wing * 0.7, 4), (Math.min(W, D) - 3) / 2);
      const hole = rectLoop(-hw + t, hw - t, -hd + t, hd - t).reverse();
      return {
        loops: [inset(rectLoop(-hw, hw, -hd, hd)), hole],
        ring: t - s,
        wings: [
          rect(-hw + s, hw - s, -hd + s, -hd + t), rect(-hw + s, hw - s, hd - t, hd - s),
          rect(-hw + s, -hw + t, -hd + s, hd - s), rect(hw - t, hw - s, -hd + s, hd - s),
        ],
      };
    }
    case 'round': {
      const rx = hw - s, rz = hd - s;
      const n = Math.max(8, segments);
      // flat facet facing front
      const loop = Array.from({ length: n }, (_, i) => {
        const a = Math.PI / 2 - Math.PI / n + (i * 2 * Math.PI) / n;
        return [Math.cos(a) * rx, Math.sin(a) * rz];
      });
      const k = Math.cos(Math.PI / 4) * Math.cos(Math.PI / n);
      return { loops: [loop], round: { rx, rz, n }, wings: [rect(-rx * k, rx * k, -rz * k, rz * k)] };
    }
    default:
      return { loops: [inset(rectLoop(-hw, hw, -hd, hd))], wings: [rect(-hw + s, hw - s, -hd + s, hd - s)] };
  }
}

/** Largest usable setback per floor for a footprint, so wings never get thinner than 3.5 m. */
export function maxSetback(fp) {
  const probe = makeFootprint(fp, 0, 16);
  const thin = probe.ring ?? Math.min(...probe.wings.map((r) => Math.min(rectW(r), rectD(r))));
  return Math.max(0, (thin - 3.5) / 2);
}

export function pointInLoops(loops, x, z) {
  let inside = false;
  for (const loop of loops) {
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [ax, az] = loop[i], [bx, bz] = loop[j];
      if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    }
  }
  return inside;
}

/**
 * Split a polygon-with-holes (even-odd) into convex trapezoids, each [[x,z] x4] with sides
 * parallel to X. Used for floor slabs, flat roofs and collision, so holes are free.
 */
export function trapezoids(loops) {
  const zs = [...new Set(loops.flat().map((p) => Math.round(p[1] * 1e4) / 1e4))].sort((a, b) => a - b);
  const edges = loops.flatMap(edgesOf).filter((e) => Math.abs(e.b[1] - e.a[1]) > 1e-4);
  const out = [];
  for (let k = 0; k < zs.length - 1; k++) {
    const z0 = zs[k], z1 = zs[k + 1], mid = (z0 + z1) / 2;
    const xAt = (e, z) => e.a[0] + ((e.b[0] - e.a[0]) * (z - e.a[1])) / (e.b[1] - e.a[1]);
    const hits = edges
      .filter((e) => Math.min(e.a[1], e.b[1]) < mid && Math.max(e.a[1], e.b[1]) > mid)
      .sort((p, q) => xAt(p, mid) - xAt(q, mid));
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const l = hits[i], r = hits[i + 1];
      out.push([[xAt(l, z0), z0], [xAt(r, z0), z0], [xAt(r, z1), z1], [xAt(l, z1), z1]]);
    }
  }
  return out;
}
