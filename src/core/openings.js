// Windows, doors, steps and awnings.
import { wallFrame } from './walls.js';
import { slices, outline } from './shapes.js';

// Fill an opening outline at depth w (glass).
function pane(mb, slot, f, o, w, curveSeg) {
  const sl = slices(o.shape, o.u1 - o.u0, o.v1 - o.v0, curveSeg);
  for (let i = 0; i < sl.length - 1; i++) {
    const s = sl[i], t = sl[i + 1];
    const q = [f.at(o.u0 + s.x, o.v0 + s.lo, w), f.at(o.u0 + t.x, o.v0 + t.lo, w), f.at(o.u0 + t.x, o.v0 + t.hi, w), f.at(o.u0 + s.x, o.v0 + s.hi, w)];
    mb.quad(slot, ...q, f.n);
  }
}

// A raised band following the outline, from depth w0 to w1.
function frameBand(mb, f, o, fw, w0, w1, curveSeg, skipBottom = false) {
  const W = o.u1 - o.u0, H = o.v1 - o.v0;
  const inner = outline(slices(o.shape, W, H, curveSeg));
  const cx = W / 2, cy = H / 2;
  const outer = inner.map(([x, y]) => [cx + (x - cx) * ((W + 2 * fw) / W), cy + (y - cy) * ((H + 2 * fw) / H)]);
  const P = ([x, y], w) => f.at(o.u0 + x, o.v0 + y, w);
  for (let i = 0; i < inner.length; i++) {
    const j = (i + 1) % inner.length;
    const [a, b, c, d] = [inner[i], inner[j], outer[j], outer[i]];
    if (skipBottom && a[1] < 1e-4 && b[1] < 1e-4) continue;
    const dirX = (a[0] + b[0]) / 2 - cx, dirY = (a[1] + b[1]) / 2 - cy;
    const away = f.u.map((u, k) => u * dirX + (k === 1 ? dirY : 0));
    mb.quad('trim', P(a, w1), P(b, w1), P(c, w1), P(d, w1), f.n);
    mb.quad('trim', P(d, w0), P(c, w0), P(c, w1), P(d, w1), away);
    mb.quad('trim', P(a, w0), P(b, w0), P(b, w1), P(a, w1), away.map((v) => -v));
  }
}

// Height range of an opening at horizontal position x (for mullions and door leaves).
function rangeAt(sl, x) {
  for (let i = 0; i < sl.length - 1; i++) {
    const s = sl[i], t = sl[i + 1];
    if (x >= s.x - 1e-6 && x <= t.x + 1e-6) {
      const k = t.x - s.x < 1e-6 ? 0 : (x - s.x) / (t.x - s.x);
      return [s.lo + (t.lo - s.lo) * k, s.hi + (t.hi - s.hi) * k];
    }
  }
  return [sl[0].lo, sl[0].hi];
}

function window_(mb, plan, { wall, window: o, level }) {
  const { detail, interior, thickness: t } = plan;
  const cfg = plan.cfg.windows;
  const f = wallFrame(wall, level.y);
  const cut = interior || detail.cutOpenings;
  const depth = cut ? -Math.min(detail.recess, t - 0.05) : 0.012;
  const broken = plan.damage?.brokenWindow(level, wall, o.index);
  const W = o.u1 - o.u0, H = o.v1 - o.v0;
  mb.part = `Windows_F${level.index + 1}`;
  if (!broken) pane(mb, o.lit ? 'glassLit' : 'glass', f, o, depth, detail.curveSeg);
  const sl = slices(o.shape, W, H, detail.curveSeg);

  if (cfg.frame !== 'none' && detail.trim >= 1) {
    const fw = cfg.frame === 'thick' ? 0.13 : 0.065;
    frameBand(mb, f, o, fw, cut ? -0.01 : 0, 0.045, detail.curveSeg);
    if (cut && detail.trim >= 2) frameBand(mb, f, { ...o, u0: o.u0 + 0.05, u1: o.u1 - 0.05, v0: o.v0 + 0.05, v1: o.v1 - 0.05 }, 0.05, depth, depth + 0.05, detail.curveSeg);
  }

  // glazing bars
  const bar = 0.022;
  const vertical = [0, 1, 1, 2][detail.mullions];
  const horizontal = [0, 0, 1, 2][detail.mullions];
  if (cfg.frame !== 'none' && !broken && o.shape !== 'round') {
    for (let i = 1; i <= vertical; i++) {
      const x = (W * i) / (vertical + 1);
      const [lo, hi] = rangeAt(sl, x);
      mb.fbox('trim', f, o.u0 + x - bar, o.v0 + lo, depth, o.u0 + x + bar, o.v0 + hi, depth + 0.03);
    }
    for (let i = 1; i <= horizontal; i++) {
      const y = (H * i) / (horizontal + 1);
      const [lo, hi] = rangeAt(sl, 0.001);
      if (y > lo && y < hi) mb.fbox('trim', f, o.u0, o.v0 + y - bar, depth, o.u1, o.v0 + y + bar, depth + 0.03);
    }
  }

  if (detail.trim >= 1 && (o.shape === 'rect' || o.shape === 'arched' || o.shape === 'pointed')) {
    mb.fbox('trim', f, o.u0 - 0.1, o.v0 - 0.09, -0.02, o.u1 + 0.1, o.v0, 0.11); // sill
    if (detail.trim >= 2 && o.shape === 'rect') mb.fbox('trim', f, o.u0 - 0.12, o.v1 + 0.05, 0, o.u1 + 0.12, o.v1 + 0.17, 0.07); // lintel
  }
  if (detail.trim >= 3 && o.shape !== 'hexagon' && o.shape !== 'round') {
    mb.fbox('trim', f, (o.u0 + o.u1) / 2 - 0.09, o.v1 - 0.01, 0, (o.u0 + o.u1) / 2 + 0.09, o.v1 + 0.23, 0.11); // keystone
    for (const x of [o.u0 - 0.06, o.u1 - 0.04]) mb.fbox('trim', f, x, o.v0 - 0.2, 0, x + 0.1, o.v0 - 0.09, 0.08); // corbels
  }

  if (cfg.shutters && level.index >= 0 && detail.trim >= 1) {
    const sw = Math.min(W / 2, o.gap / 2 - 0.05);
    const [lo, hi] = rangeAt(sl, 0.001);
    if (sw > 0.15) {
      for (const [a, b] of [[o.u0 - sw - 0.08, o.u0 - 0.08], [o.u1 + 0.08, o.u1 + sw + 0.08]]) {
        mb.part = 'Shutters';
        mb.fbox('accent', f, a, o.v0 + lo, 0.005, b, o.v0 + hi, 0.05);
        if (detail.trim >= 2) {
          const slats = Math.floor((hi - lo - 0.2) / 0.13);
          for (let i = 0; i < slats; i++) {
            const v = o.v0 + lo + 0.1 + i * 0.13;
            mb.fbox('accent', f, a + 0.04, v, 0.05, b - 0.04, v + 0.07, 0.07);
          }
        }
      }
    }
  }
}

// A door leaf covering x in [xa, xb] of the opening, hinged at one side and swung `angle` inwards.
function leaf(mb, plan, f, o, xa, xb, { hinge = 'left', angle = 0, slide = 0, depth, vMin = 0, vMax = Infinity, style }) {
  const { detail } = plan;
  const W = o.u1 - o.u0;
  const sl = slices(o.shape, W, o.v1 - o.v0, Math.max(detail.curveSeg, 8));
  const len = xb - xa;
  const left = hinge === 'left';
  const c = Math.cos(angle), s = Math.sin(angle);
  const pivot = o.u0 + (left ? xa - slide : xb + slide);
  const dir = [left ? c : -c, -s]; // (u, w) along the leaf
  const nor = [left ? s : -s, c];
  const lf = { at: (a, v, d) => f.at(pivot + dir[0] * a + nor[0] * d, o.v0 + v, depth + dir[1] * a + nor[1] * d) };
  const front = f.u.map((u, k) => u * nor[0] + f.n[k] * nor[1]);
  const xs = [xa, ...sl.map((p) => p.x).filter((x) => x > xa + 1e-4 && x < xb - 1e-4), xb];
  const at = (x) => (left ? x - xa : xb - x);
  const top = (x) => Math.min(vMax, rangeAt(sl, x)[1] - 0.01);
  const T = 0.055;
  const slot = style === 'sliding' ? 'metal' : 'door';
  const base = Math.max(vMin, 0.012);

  if (style === 'glass') {
    for (let i = 0; i < xs.length - 1; i++) {
      const q = [lf.at(at(xs[i]), base, T / 2), lf.at(at(xs[i + 1]), base, T / 2), lf.at(at(xs[i + 1]), top(xs[i + 1]), T / 2), lf.at(at(xs[i]), top(xs[i]), T / 2)];
      mb.quad('glass', ...q, front);
    }
    const h = Math.min(top(xa), top(xb));
    for (const [a0, a1, v0, v1] of [[0, 0.09, base, h], [len - 0.09, len, base, h], [0, len, base, base + 0.18], [0, len, h - 0.09, h]]) mb.fbox('trim', lf, a0, v0, 0, a1, v1, T);
  } else {
    for (let i = 0; i < xs.length - 1; i++) {
      const a = at(xs[i]), b = at(xs[i + 1]);
      mb.prism(slot,
        [lf.at(a, base, 0), lf.at(b, base, 0), lf.at(b, base, T), lf.at(a, base, T)],
        [lf.at(a, top(xs[i]), 0), lf.at(b, top(xs[i + 1]), 0), lf.at(b, top(xs[i + 1]), T), lf.at(a, top(xs[i]), T)],
        { sides: [0, 2, ...(xs[i] === xa ? [left ? 3 : 1] : []), ...(xs[i + 1] === xb ? [left ? 1 : 3] : [])] });
    }
  }
  if (detail.trim < 1) return;
  const h = Math.min(top(xa + 0.02), top(xb - 0.02), vMax);
  const both = (a0, v0, a1, v1, sl_, t) => { mb.fbox(sl_, lf, a0, v0, T, a1, v1, T + t); if (detail.trim >= 2) mb.fbox(sl_, lf, a0, v0, -t, a1, v1, 0); };
  if (style === 'panel' || style === 'double' || style === 'saloon') {
    const rows = style === 'saloon' ? 1 : 3;
    const step = (h - base - 0.12) / rows;
    for (let r = 0; r < rows; r++) both(0.12, base + 0.12 + r * step, len - 0.12, base + r * step + step, slot, 0.018);
  } else if ((style === 'plank' || style === 'arched') && detail.trim >= 2) {
    const n = Math.max(2, Math.round(len / 0.18));
    for (let i = 1; i < n; i++) both((len * i) / n - 0.006, base + 0.02, (len * i) / n + 0.006, h - 0.02, 'trim', 0.008);
    for (const v of [0.3, h - 0.3]) both(0.03, v, len * 0.85, v + 0.07, 'metal', 0.018);
  } else if (style === 'sliding') {
    both(len * 0.45, base + 0.2, len * 0.55, h - 0.2, 'accent', 0.012);
  }
  if (style !== 'sliding' && style !== 'saloon') both(len - 0.16, 1.0, len - 0.09, 1.08, 'metal', 0.06);
}

function door(mb, plan, { wall, door: o, level }) {
  const { detail, interior, thickness: t } = plan;
  const cfg = plan.cfg.doors;
  const f = wallFrame(wall, level.y);
  const W = o.u1 - o.u0;
  const style = cfg.style;
  const cut = interior || detail.cutOpenings;
  mb.part = `Door_${o.index + 1}`;

  const open = interior;
  const depth = interior ? -t + 0.02 : cut ? -detail.recess : 0.01;
  if (cut) frameBand(mb, f, o, 0.1, -0.02, 0.05, detail.curveSeg, true);
  if (interior) mb.fbox('base', f, o.u0, -0.1, -t - 0.01, o.u1, 0.004, 0.125); // threshold

  const common = { depth, style };
  const swing = (100 * Math.PI) / 180;
  if (plan.damage?.missingDoor(o.index)) {
    // doorway left empty
  } else if (style === 'double' || style === 'glass' || style === 'arched' && W > 1.3) {
    leaf(mb, plan, f, o, 0, W / 2, { ...common, hinge: 'left', angle: open ? swing : 0 });
    leaf(mb, plan, f, o, W / 2, W, { ...common, hinge: 'right', angle: open ? swing : 0 });
  } else if (style === 'sliding') {
    leaf(mb, plan, f, o, 0, W / 2, { ...common, hinge: 'left', slide: open ? W / 2 - 0.04 : 0 });
    leaf(mb, plan, f, o, W / 2, W, { ...common, hinge: 'right', slide: open ? W / 2 - 0.04 : 0 });
  } else if (style === 'saloon') {
    const half = { ...common, depth: Math.min(depth + 0.08, -0.02), vMin: 0.55, vMax: 1.6, angle: open ? 1.2 : 0.3 };
    leaf(mb, plan, f, o, 0.01, W / 2 - 0.02, { ...half, hinge: 'left' });
    leaf(mb, plan, f, o, W / 2 + 0.02, W - 0.01, { ...half, hinge: 'right' });
    if (!interior) leaf(mb, plan, f, o, 0, W, { ...common, depth: depth - 0.02, style: 'plank' });
  } else {
    leaf(mb, plan, f, o, 0, W, { ...common, hinge: 'left', angle: open ? swing : 0 });
  }

  steps(mb, plan, f, o, level, wall);
  awning(mb, plan, f, o);
}

// Entry landing and stairs down from the ground floor to y = 0.
export function stepRun(plan, wall) {
  const F = plan.cfg.floors.foundation;
  if (!plan.cfg.doors.steps || F < 0.06) return null;
  const n = Math.ceil(F / 0.18);
  // on a porch the steps start at the edge of the deck
  const landing = plan.porch && wall === plan.porch.wall ? plan.porch.depth : 0.6;
  return { n, rise: F / n, landing, tread: 0.3, F };
}

function steps(mb, plan, f, o, level, wall) {
  const run = stepRun(plan, wall);
  if (!run) return;
  const { n, rise, landing, tread } = run;
  mb.part = 'Steps';
  const side = 0.25;
  mb.fbox('base', f, o.u0 - side, -level.y, 0.12, o.u1 + side, -0.002, landing);
  for (let k = 1; k < n; k++) {
    mb.fbox('base', f, o.u0 - side, -level.y, landing + (k - 1) * tread, o.u1 + side, -k * rise, landing + k * tread);
  }
}

function awning(mb, plan, f, o) {
  const kind = plan.cfg.doors.awning;
  if (kind === 'none' || plan.detail.props < 1 || plan.damage?.noRoof || plan.porch) return;
  mb.part = 'Awnings';
  const v = Math.min(o.v1 + 0.22, plan.cfg.floors.height - 0.1);
  const a = o.u0 - 0.35, b = o.u1 + 0.35, d = 1.0;
  if (kind === 'flat') {
    mb.fbox('trim', f, a, v, 0, b, v + 0.12, d);
    if (plan.detail.trim >= 1) for (const u of [a + 0.1, b - 0.14]) mb.rod('metal', f.at(u, v + 0.75, 0.03), f.at(u, v + 0.1, d - 0.1), 0.018, 5);
    return;
  }
  const drop = 0.38;
  const strips = kind === 'striped' ? Math.max(3, Math.round((b - a) / 0.3)) : 1;
  for (let i = 0; i < strips; i++) {
    const u0 = a + ((b - a) * i) / strips, u1 = a + ((b - a) * (i + 1)) / strips;
    const slot = kind === 'striped' ? (i % 2 ? 'interior' : 'accent') : 'roof';
    mb.prism(slot,
      [f.at(u0, v + 0.3, 0), f.at(u1, v + 0.3, 0), f.at(u1, v + 0.3 - drop, d), f.at(u0, v + 0.3 - drop, d)],
      [f.at(u0, v + 0.38, 0), f.at(u1, v + 0.38, 0), f.at(u1, v + 0.36 - drop, d), f.at(u0, v + 0.36 - drop, d)]);
  }
  for (const u of [a + 0.08, b - 0.08]) mb.rod('metal', f.at(u, v - 0.35, 0.02), f.at(u, v + 0.28 - drop, d - 0.08), 0.02, 5);
}

export function buildOpenings(mb, plan) {
  for (const d of plan.doors) door(mb, plan, d);
  if (!plan.detail.noWindows) for (const w of plan.windows) window_(mb, plan, w);
}
