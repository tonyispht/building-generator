// Roofs. Returns { faces, solids, peak, heightAt } for chimneys, damage and collision.
import { offsetLoop, edgesOf, trapezoids, rectW, rectD } from './footprint.js';
import { band, slab } from './structure.js';
import { vec } from './mesh.js';

const TH = 0.16;
const DECK = 0.22;
const DEG = Math.PI / 180;
const down = (p, d = TH) => [p[0], p[1] - d, p[2]];

// One planar roof face: [eave0, eave1, ridge1, ridge0] (ridge points may coincide).
function slopeFace(ctx, quad, boundary) {
  const { mb, detail, out, damage } = ctx;
  const [a, b, c, d] = quad;
  out.faces.push(quad);
  let n = vec.cross(vec.sub(b, a), vec.sub(d, a));
  if (n[1] < 0) n = vec.mul(n, -1);
  n = vec.norm(n);
  const surface = (s, t) => {
    // s in [0,1] along the eave, t in [0,1] up the slope
    const l = vec.add(a, vec.mul(vec.sub(d, a), t)), r = vec.add(b, vec.mul(vec.sub(c, b), t));
    return vec.add(l, vec.mul(vec.sub(r, l), s));
  };
  const cells = damage ? damage.roofCells(quad) : null;
  if (cells) {
    for (const [s0, s1, t0, t1] of cells) {
      const q = [surface(s0, t0), surface(s1, t0), surface(s1, t1), surface(s0, t1)];
      mb.quad('roof', ...q, n);
      mb.quad('trim', ...q.map((p) => down(p)), [0, -1, 0]);
    }
    return;
  }
  mb.quad('roof', a, b, c, d, n);
  mb.quad('trim', down(a), down(b), down(c), down(d), [0, -1, 0]);
  const centre = vec.mul(vec.add(vec.add(a, b), vec.add(c, d)), 0.25);
  for (const i of boundary) {
    const p = quad[i], q = quad[(i + 1) % 4];
    const mid = vec.mul(vec.add(p, q), 0.5);
    mb.quad('trim', p, q, down(q), down(p), [mid[0] - centre[0], 0, mid[2] - centre[2]]);
  }
  if (detail.roofTiles) tiles(ctx, quad, surface, n);
}

// Real tile courses: a raised, slightly tilted strip per row (High) or separate tiles (Ultra).
function tiles({ mb, detail }, [a, b, c, d], surface, n) {
  const slope = Math.hypot(...vec.sub(surface(0.5, 1), surface(0.5, 0)));
  const rows = Math.max(1, Math.round(slope / detail.tileRow));
  const lift = 0.035;
  const w0 = Math.hypot(...vec.sub(b, a)), w1 = Math.hypot(...vec.sub(c, d));
  const downSlope = vec.norm(vec.sub(surface(0.5, 0), surface(0.5, 1)));
  for (let k = 0; k < rows; k++) {
    const t0 = k / rows, t1 = (k + 1) / rows;
    const widthLo = w0 + (w1 - w0) * t0, widthHi = w0 + (w1 - w0) * t1;
    if (widthLo < 0.1) continue;
    const per = detail.roofTiles >= 2 ? Math.max(1, Math.round(widthLo / detail.tileWidth)) : 1;
    const shift = per > 1 && k % 2 ? 0.5 / per : 0;
    for (let i = shift ? -1 : 0; i < per; i++) {
      const s0 = Math.max(0, i / per + shift), s1 = Math.min(1, (i + 1) / per + shift);
      if (s1 - s0 < 0.01) continue;
      const gap = per > 1 ? 0.012 / widthLo : 0;
      const up = (p, h) => vec.add(p, vec.mul(n, h));
      const l0 = up(surface(s0 + gap, t0), lift), r0 = up(surface(s1 - gap, t0), lift);
      const r1 = up(surface(widthHi > 0.05 ? s1 - gap : 0.5, t1), 0.006), l1 = up(surface(widthHi > 0.05 ? s0 + gap : 0.5, t1), 0.006);
      mb.quad('roof', l0, r0, r1, l1, n);
      mb.quad('roof', surface(s0 + gap, t0), surface(s1 - gap, t0), r0, l0, downSlope);
    }
  }
}

// Gable / hip roof over a rectangle. ends = ['gable'|'hip'|'join', ...] for the low and high end.
function pitched(ctx, r, axis, ends, y, pitch, oh, bias = 0) {
  const { mb, out } = ctx;
  const alongX = axis === 'x';
  const a0 = alongX ? r.x0 : r.z0, a1 = alongX ? r.x1 : r.z1;
  const cb = alongX ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
  const hb = (alongX ? rectD(r) : rectW(r)) / 2;
  const tp = Math.tan(pitch * DEG);
  const P = (a, b, h) => (alongX ? [a, h + bias, cb + b] : [cb + b, h + bias, a]);
  const ye = y - oh * tp + TH, yr = y + hb * tp + TH;

  const eave = [], ridge = [];
  ends.forEach((kind, i) => {
    const end = i ? a1 : a0, out_ = i ? 1 : -1;
    eave[i] = kind === 'join' ? end : end + out_ * oh;
    ridge[i] = kind === 'hip' ? end - out_ * hb : eave[i];
  });
  if (ridge[0] > ridge[1]) ridge[0] = ridge[1] = (ridge[0] + ridge[1]) / 2;

  for (const side of [-1, 1]) {
    const boundary = [0];
    if (ends[1] !== 'hip') boundary.push(1);
    if (ends[0] !== 'hip') boundary.push(3);
    slopeFace(ctx, [P(eave[0], side * (hb + oh), ye), P(eave[1], side * (hb + oh), ye), P(ridge[1], 0, yr), P(ridge[0], 0, yr)], boundary);
  }
  ends.forEach((kind, i) => {
    const hint = (alongX ? [i ? 1 : -1, 0, 0] : [0, 0, i ? 1 : -1]);
    if (kind === 'hip') {
      slopeFace(ctx, [P(eave[i], -(hb + oh), ye), P(eave[i], hb + oh, ye), P(ridge[i], 0, yr), P(ridge[i], 0, yr)], [0]);
    } else if (kind === 'gable' && !(ctx.damage && ctx.damage.noGables)) {
      const end = i ? a1 : a0;
      const inset = i ? -0.02 : 0.02;
      mb.tri('wall', P(end, -hb, y), P(end, hb, y), P(end, 0, y + hb * tp), hint);
      mb.tri('wall', P(end + inset * 4, -hb, y), P(end + inset * 4, hb, y), P(end + inset * 4, 0, y + hb * tp), hint.map((v) => -v));
    }
  });
  // ridge cap
  if (ctx.detail.trim >= 2 && ridge[1] - ridge[0] > 0.1 && !ctx.damage) mb.rod('trim', P(ridge[0], 0, yr + 0.02), P(ridge[1], 0, yr + 0.02), 0.07, 6);
  out.peak = Math.max(out.peak, yr);
  const end = (i, k) => (ends[i] === 'hip' ? ridge[i] : i ? a1 : a0);
  out.solids.push({
    bottom: [P(a0, -hb, y), P(a1, -hb, y), P(a1, hb, y), P(a0, hb, y)],
    top: [P(end(0), 0, yr), P(end(1), 0, yr), P(end(1), 0, yr), P(end(0), 0, yr)],
  });
}

// Pointed roof (pyramid or cone) from an eave ring to an apex.
function pointed(ctx, ring, centre, y, rise, slotBase = true) {
  const apex = [centre[0], y + rise, centre[1]];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    slopeFace(ctx, [a, b, apex, apex], [0]);
  }
  ctx.out.peak = Math.max(ctx.out.peak, apex[1]);
  if (slotBase) ctx.out.solids.push({ bottom: ring.map((p) => [p[0], y, p[2]]), top: ring.map(() => apex) });
}

function flatDeck(ctx, plan, parapet) {
  const { mb, detail, out } = ctx;
  const top = plan.top, y = plan.wallTop;
  const oh = plan.cfg.roof.overhang * 0.6;
  const loops = top.loops.map((l) => offsetLoop(l, -oh));
  mb.part = 'RoofDeck';
  const holes = ctx.damage ? ctx.damage.deckHoles(top) : [];
  slab(mb, 'roof', [...loops, ...holes], y + DECK - 0.04, y + DECK, [false, true]);
  slab(mb, 'trim', [...loops, ...holes], y, y + 0.04, [true, false]);
  for (const l of loops) band(mb, 'trim', l, y, y + DECK);
  for (const t of trapezoids(loops)) out.solids.push({ bottom: t.map(([x, z]) => [x, y, z]), top: t.map(([x, z]) => [x, y + DECK, z]) });
  out.faces.push(...trapezoids(loops).map((t) => t.map(([x, z]) => [x, y + DECK, z])));
  out.peak = Math.max(out.peak, y + DECK);
  out.deckY = y + DECK;
  out.deckLoops = loops;
  if (parapet < 0.05 || ctx.damage) return;

  mb.part = 'Parapet';
  const thick = 0.2, y0 = y + DECK;
  const crenel = detail.crenellate;
  const solidH = crenel ? parapet * 0.55 : parapet;
  loops.forEach((loop) => {
    const outer = edgesOf(loop), inner = edgesOf(offsetLoop(loop, thick));
    outer.forEach((e, i) => {
      const quad = [e.a, e.b, inner[i].b, inner[i].a];
      mb.extrude('wall', quad, y0, y0 + solidH, { caps: [false, false], sides: [0, 2] });
      const lip = detail.trim >= 1 ? 0.04 : 0;
      const grow = (p, s) => [p[0] + e.n[0] * s, p[1] + e.n[1] * s];
      mb.extrude(crenel ? 'wall' : 'trim', [grow(e.a, lip), grow(e.b, lip), grow(inner[i].b, -lip), grow(inner[i].a, -lip)], y0 + solidH, y0 + solidH + (crenel ? 0.02 : 0.08), { sides: [0, 2] });
      out.solids.push({ bottom: quad.map(([x, z]) => [x, y0, z]), top: quad.map(([x, z]) => [x, y0 + solidH, z]) });
      if (crenel) {
        const n = Math.max(1, Math.floor(e.len / 1.1));
        for (let k = 0; k < n; k++) {
          const s0 = (k + 0.22) / n, s1 = (k + 0.78) / n;
          const L = (p, q, s) => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
          mb.extrude('wall', [L(e.a, e.b, s0), L(e.a, e.b, s1), L(inner[i].a, inner[i].b, s1), L(inner[i].a, inner[i].b, s0)], y0 + solidH, y0 + parapet);
        }
      }
    });
  });
  out.peak = Math.max(out.peak, y0 + parapet);
}

function ellipseRing(cx, cz, rx, rz, y, n) {
  return Array.from({ length: n }, (_, i) => {
    const a = Math.PI / 2 - Math.PI / n + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz];
  });
}

// Where a dome or spire sits: the whole footprint if round, else the middle of the main wing.
function crownBase(plan) {
  const top = plan.top;
  if (top.round) return { cx: 0, cz: 0, rx: top.round.rx, rz: top.round.rz };
  const w = top.wings[0];
  const r = (Math.min(rectW(w), rectD(w)) / 2) * 0.82;
  return { cx: (w.x0 + w.x1) / 2, cz: (w.z0 + w.z1) / 2, rx: r, rz: r };
}

function dome(ctx, plan) {
  const { mb, detail, out } = ctx;
  const { cx, cz, rx, rz } = crownBase(plan);
  const y0 = out.deckY;
  const drum = Math.min(1, Math.min(rx, rz) * 0.25);
  const n = detail.domeSegments, m = Math.max(3, Math.round(n / 4));
  mb.part = 'Dome';
  const base = ellipseRing(cx, cz, rx, rz, y0, n);
  const lip = ellipseRing(cx, cz, rx, rz, y0 + drum, n);
  mb.prism('wall', base, lip, { caps: [false, false] });
  const h = Math.min(rx, rz);
  const point = (i, j) => {
    const a = Math.PI / 2 - Math.PI / n + (i * 2 * Math.PI) / n, e = (j / m) * (Math.PI / 2);
    return {
      p: [cx + Math.cos(a) * Math.cos(e) * rx, y0 + drum + Math.sin(e) * h, cz + Math.sin(a) * Math.cos(e) * rz],
      n: vec.norm([(Math.cos(a) * Math.cos(e)) / rx, Math.sin(e) / h, (Math.sin(a) * Math.cos(e)) / rz]),
    };
  };
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < n; i++) {
      if (ctx.damage && ctx.damage.skipDome(i, j, n, m)) continue;
      const q = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
      mb.quad('roof', ...q.map((v) => v.p), q[0].n, q.map((v) => v.n));
      // the inside of a broken dome sits a little under the outer skin
      if (ctx.damage) mb.quad('trim', ...q.map((v) => vec.add(v.p, vec.mul(v.n, -0.05))), q[0].n.map((v) => -v));
    }
  }
  if (detail.trim >= 1) mb.prism('trim', ellipseRing(cx, cz, rx + 0.1, rz + 0.1, y0 + drum - 0.08, n), ellipseRing(cx, cz, rx + 0.1, rz + 0.1, y0 + drum + 0.06, n));
  if (detail.trim >= 2 && !ctx.damage) {
    for (let i = 0; i < n; i += Math.max(1, Math.round(n / 8))) {
      for (let j = 0; j < m; j++) mb.rod('trim', point(i, j).p, point(i, j + 1).p, 0.05, 4, { caps: [false, false] });
    }
  }
  if (detail.trim >= 1 && !ctx.damage) mb.rod('metal', [cx, y0 + drum + h - 0.05, cz], [cx, y0 + drum + h + h * 0.28, cz], 0.07, 6, { r1: 0.005 });
  out.peak = Math.max(out.peak, y0 + drum + h * 1.28);
  out.solids.push({ bottom: ellipseRing(cx, cz, rx, rz, y0, 8), top: ellipseRing(cx, cz, rx * 0.75, rz * 0.75, y0 + drum + h * 0.66, 8) });
  out.solids.push({ bottom: ellipseRing(cx, cz, rx * 0.75, rz * 0.75, y0 + drum + h * 0.66, 8), top: ellipseRing(cx, cz, rx * 0.15, rz * 0.15, y0 + drum + h, 8) });
}

function spire(ctx, plan) {
  const { mb, detail, out } = ctx;
  let { cx, cz, rx, rz } = crownBase(plan);
  if (!plan.top.round) { rx *= 0.72; rz *= 0.72; }
  const y0 = out.deckY;
  const n = plan.top.round ? detail.domeSegments : 8;
  const r = Math.min(rx, rz);
  const drum = Math.min(2.4, r * 0.9);
  mb.part = 'Spire';
  const base = ellipseRing(cx, cz, rx, rz, y0, n), lip = ellipseRing(cx, cz, rx, rz, y0 + drum, n);
  mb.prism('wall', base, lip, { caps: [false, false] });
  out.solids.push({ bottom: base, top: lip });
  if (detail.trim >= 1) mb.prism('trim', ellipseRing(cx, cz, rx + 0.12, rz + 0.12, y0 + drum - 0.12, n), ellipseRing(cx, cz, rx + 0.12, rz + 0.12, y0 + drum + 0.04, n));
  const oh = plan.cfg.roof.overhang * 0.6 + 0.1;
  const rise = r * Math.tan(plan.cfg.roof.pitch * DEG) * 2.2 + r;
  const peakY = y0 + drum;
  pointed(ctx, ellipseRing(cx, cz, rx + oh, rz + oh, peakY + TH * 0.5, n), [cx, cz], peakY, rise);
  if (detail.trim >= 1 && !ctx.damage) {
    mb.rod('metal', [cx, peakY + rise - 0.1, cz], [cx, peakY + rise + 0.9, cz], 0.04, 5);
    mb.rod('metal', [cx, peakY + rise + 0.9, cz], [cx, peakY + rise + 1.1, cz], 0.1, 6, { r1: 0.01 });
    out.peak = Math.max(out.peak, peakY + rise + 1.1);
  }
}

export function buildRoof(mb, plan) {
  const { cfg, detail, top } = plan;
  const { type, pitch, overhang, parapet } = cfg.roof;
  const y = plan.wallTop;
  const out = { faces: [], solids: [], peak: y, deckY: null, deckLoops: null };
  const damage = plan.damage;
  const ctx = { mb, detail, out, damage };
  const shape = cfg.footprint.shape;
  mb.part = 'Roof';

  if (!(damage && damage.noRoof)) {
    if (type === 'flat') flatDeck(ctx, plan, parapet);
    else if (type === 'dome') { flatDeck(ctx, plan, parapet); dome(ctx, plan); }
    else if (type === 'spire') { flatDeck(ctx, plan, parapet); spire(ctx, plan); }
    else if (type === 'pyramid') {
      if (top.round) {
        const { rx, rz, n } = top.round;
        const rise = Math.min(rx, rz) * Math.tan(pitch * DEG);
        const drop = overhang * Math.tan(pitch * DEG);
        pointed(ctx, ellipseRing(0, 0, rx + overhang, rz + overhang, y - drop + TH, n), [0, 0], y + TH, rise);
      } else {
        const w = top.wings[0];
        const half = Math.min(rectW(w), rectD(w)) / 2;
        const rise = half * Math.tan(pitch * DEG);
        const ye = y - overhang * (rise / half) + TH;
        const ring = [[w.x0 - overhang, ye, w.z1 + overhang], [w.x1 + overhang, ye, w.z1 + overhang], [w.x1 + overhang, ye, w.z0 - overhang], [w.x0 - overhang, ye, w.z0 - overhang]];
        pointed(ctx, ring, [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2], y + TH, rise);
      }
    } else if (shape === 'courtyard') {
      ringHip(ctx, plan);
    } else {
      const end = type === 'hip' ? 'hip' : 'gable';
      const main = top.wings[0];
      const mainAxis = shape === 'rect' && rectD(main) > rectW(main) ? 'z' : 'x';
      pitched(ctx, main, mainAxis, [end, end], y, pitch, overhang);
      const barCentre = (main.z0 + main.z1) / 2;
      top.wings.slice(1).forEach((w, i) => pitched(ctx, { ...w, z0: barCentre }, 'z', ['join', end], y, pitch, overhang, -0.012 * (i + 1)));
    }
  }

  out.heightAt = (x, z) => {
    let best = null;
    for (const q of out.faces) {
      for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
        const a = q[i], b = q[j], c = q[k];
        const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        if (Math.abs(det) < 1e-9) continue;
        const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det;
        const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det;
        if (l1 < -1e-4 || l2 < -1e-4 || l1 + l2 > 1.0001) continue;
        const h = l1 * a[1] + l2 * b[1] + (1 - l1 - l2) * c[1];
        if (best === null || h > best) best = h;
      }
    }
    return best;
  };
  return out;
}

function ringHip(ctx, plan) {
  const { cfg, top } = plan;
  const { pitch, overhang } = cfg.roof;
  const y = plan.wallTop, tp = Math.tan(pitch * DEG);
  const [outer, hole] = top.loops;
  const half = top.ring / 2;
  const ye = y - overhang * tp + TH, yr = y + half * tp + TH;
  const eave = offsetLoop(outer, -overhang);
  const ridge = offsetLoop(outer, half);
  const near = (p, loop) => loop.reduce((best, q) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(best[0] - p[0], best[1] - p[1]) ? q : best));
  const grown = offsetLoop(hole, -overhang);
  const inner = ridge.map((p) => near(p, grown));
  const P = (p, h) => [p[0], h, p[1]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    slopeFace(ctx, [P(eave[i], ye), P(eave[j], ye), P(ridge[j], yr), P(ridge[i], yr)], [0]);
    slopeFace(ctx, [P(inner[i], ye), P(inner[j], ye), P(ridge[j], yr), P(ridge[i], yr)], [0]);
    ctx.out.solids.push({
      bottom: [P(outer[i], y), P(outer[j], y), P(near(outer[j], hole), y), P(near(outer[i], hole), y)],
      top: [P(ridge[i], yr), P(ridge[j], yr), P(ridge[j], yr), P(ridge[i], yr)],
    });
    if (ctx.detail.trim >= 2 && !ctx.damage) ctx.mb.rod('trim', P(ridge[i], yr + 0.02), P(ridge[j], yr + 0.02), 0.07, 6);
  }
  ctx.out.peak = Math.max(ctx.out.peak, yr);
}
