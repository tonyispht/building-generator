// Decorative and structural extras. Each function adds geometry and, where a player could bump
// into it, a collision solid on plan.solids.
import { makeRng } from './rng.js';
import { offsetLoop, edgesOf, rectW, rectD } from './footprint.js';
import { wallFrame } from './walls.js';
import { drawText, cleanSignText } from './font.js';

const frontWalls = (level) => level.walls.filter((w) => w.loop === 0 && w.n[1] > 0.7).sort((a, b) => b.len - a.len);

function solidBox(plan, kind, f, u0, v0, w0, u1, v1, w1) {
  plan.solids.push({ kind,
    bottom: [f.at(u0, v0, w0), f.at(u1, v0, w0), f.at(u1, v0, w1), f.at(u0, v0, w1)],
    top: [f.at(u0, v1, w0), f.at(u1, v1, w0), f.at(u1, v1, w1), f.at(u0, v1, w1)] });
}

function timber(mb, plan) {
  mb.part = 'TimberFrame';
  const multi = plan.cfg.floors.count > 1;
  for (const level of plan.levels) {
    if (level.index < 0 || (multi && level.index === 0)) continue;
    const h = level.top - level.y;
    for (const wall of level.walls) {
      if (wall.len < 0.7) continue;
      const f = wallFrame(wall, level.y);
      const top = plan.damage ? plan.damage.solidHeight(wall, level, 0, wall.len) : h;
      if (top < h - 0.1) continue;
      const beam = (u0, v0, u1, v1) => mb.fbox('trim', f, u0, v0, 0, u1, v1, 0.06);
      beam(0, 0, wall.len, 0.16);
      beam(0, h - 0.16, wall.len, h);
      const posts = [0.08, wall.len - 0.08, ...wall.openings.flatMap((o) => [o.u0 - 0.09, o.u1 + 0.09])].sort((a, b) => a - b);
      for (const u of posts) beam(u - 0.07, 0.16, u + 0.07, h - 0.16);
      if (plan.detail.props < 2) continue;
      // diagonal braces in blank bays
      for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i] + 0.07, b = posts[i + 1] - 0.07;
        if (b - a < 0.6 || wall.openings.some((o) => (a + b) / 2 > o.u0 && (a + b) / 2 < o.u1)) continue;
        const flip = i % 2;
        const p = f.at(flip ? b : a, 0.18, 0.025), q = f.at(flip ? a : b, h - 0.18, 0.025);
        mb.rod('trim', p, q, 0.055, 4, { caps: [false, false] });
      }
      for (const o of wall.openings) mb.fbox('trim', f, o.u0 - 0.02, o.v0 - 0.2, 0, o.u1 + 0.02, o.v0 - 0.1, 0.055);
    }
  }
}

function column(mb, plan, f, u, w, height) {
  const sides = [4, 8, 12, 20][['low', 'medium', 'high', 'ultra'].indexOf(plan.detail.level)];
  const r = 0.16;
  mb.rod('trim', f.at(u, 0.12, w), f.at(u, height - 0.14, w), r, sides, { r1: r * 0.85, caps: [false, false] });
  mb.fbox('trim', f, u - 0.23, 0, w - 0.23, u + 0.23, 0.12, w + 0.23);
  mb.fbox('trim', f, u - 0.23, height - 0.14, w - 0.23, u + 0.23, height, w + 0.23);
  if (plan.detail.trim >= 3) {
    mb.rod('trim', f.at(u, 0.12, w), f.at(u, 0.24, w), r * 1.25, sides);
    mb.rod('trim', f.at(u, height - 0.26, w), f.at(u, height - 0.14, w), r * 1.15, sides);
  }
  solidBox(plan, 'column', f, u - r, 0, w - r, u + r, height, w + r);
}

function columns(mb, plan) {
  const mode = plan.cfg.details.columns;
  if (mode === 'none') return;
  mb.part = 'Columns';
  const level = plan.ground;
  const h = level.top - level.y - 0.1;
  const run = plan.stepRun;
  const reach = plan.porch ? plan.porch.depth - 0.25 : run ? Math.min(0.5, run.landing - 0.1) : 0.5;

  if (mode === 'entrance') {
    for (const { wall, door } of plan.doors) {
      const f = wallFrame(wall, level.y);
      const a = door.u0 - 0.22, b = door.u1 + 0.22;
      column(mb, plan, f, a, reach, door.v1 + 0.35);
      column(mb, plan, f, b, reach, door.v1 + 0.35);
      mb.fbox('trim', f, a - 0.28, door.v1 + 0.35, 0, b + 0.28, Math.min(h, door.v1 + 0.55), reach + 0.28);
    }
    return;
  }
  const walls = mode === 'around' ? level.walls.filter((w) => w.loop === 0) : frontWalls(level);
  const F = level.y;
  for (const wall of walls) {
    const f = wallFrame(wall, level.y);
    const w = 1.15;
    const n = Math.max(1, Math.round(wall.len / 2.4));
    for (let i = 0; i <= n; i++) {
      const u = 0.25 + ((wall.len - 0.5) * i) / n;
      if (wall.openings.some((o) => o.kind === 'door' && u > o.u0 - 0.35 && u < o.u1 + 0.35)) continue;
      column(mb, plan, f, u, w, h);
      if (F > 0.05) {
        mb.fbox('base', f, u - 0.25, -F, w - 0.25, u + 0.25, 0, w + 0.25);
        solidBox(plan, 'column', f, u - 0.25, -F, w - 0.25, u + 0.25, 0, w + 0.25);
      }
    }
    mb.fbox('trim', f, 0, h, 0, wall.len, h + 0.22, w + 0.3);
  }
}

function porch(mb, plan) {
  if (!plan.porch) return;
  const { wall, depth } = plan.porch;
  const level = plan.ground, F = level.y;
  const f = wallFrame(wall, F);
  const h = Math.min(level.top - F - 0.15, 2.9);
  mb.part = 'Porch';
  if (F > 0.02) {
    mb.fbox('floor', f, 0, -Math.min(F, 0.14), 0.12, wall.len, -0.002, depth);
    solidBox(plan, 'porch', f, 0, -F, 0.12, wall.len, 0, depth);
    for (let u = 0.15; u < wall.len; u += 1.8) mb.fbox('trim', f, u - 0.08, -F, depth - 0.18, u + 0.08, -Math.min(F, 0.14), depth - 0.02);
  }
  const n = Math.max(1, Math.round(wall.len / 2.6));
  for (let i = 0; i <= n; i++) {
    const u = 0.1 + ((wall.len - 0.2) * i) / n;
    if (wall.openings.some((o) => o.kind === 'door' && u > o.u0 - 0.3 && u < o.u1 + 0.3)) continue;
    mb.fbox('trim', f, u - 0.07, 0, depth - 0.2, u + 0.07, h, depth - 0.06);
    solidBox(plan, 'post', f, u - 0.07, 0, depth - 0.2, u + 0.07, h, depth - 0.06);
  }
  if (plan.damage?.noRoof) return;
  mb.prism('roof',
    [f.at(-0.15, h + 0.3, 0), f.at(wall.len + 0.15, h + 0.3, 0), f.at(wall.len + 0.15, h, depth + 0.15), f.at(-0.15, h, depth + 0.15)],
    [f.at(-0.15, h + 0.42, 0), f.at(wall.len + 0.15, h + 0.42, 0), f.at(wall.len + 0.15, h + 0.12, depth + 0.15), f.at(-0.15, h + 0.12, depth + 0.15)]);
  mb.fbox('trim', f, 0, h - 0.14, depth - 0.2, wall.len, h + 0.02, depth - 0.06);
}

function falseFront(mb, plan) {
  if (!plan.cfg.details.falseFront || plan.damage) return;
  const wall = frontWalls(plan.top)[0];
  if (!wall) return;
  mb.part = 'FalseFront';
  const f = wallFrame(wall, plan.wallTop);
  const L = wall.len;
  const rise = plan.cfg.roof.type === 'flat' ? 1.1 : Math.min(3.2, Math.tan((plan.cfg.roof.pitch * Math.PI) / 180) * 2.2 + 0.7);
  mb.fbox('wall', f, 0, 0, -0.18, L, rise, 0.02);
  mb.fbox('wall', f, L * 0.22, rise, -0.18, L * 0.78, rise + 0.6, 0.02);
  for (const [a, b, v] of [[-0.12, L * 0.22, rise], [L * 0.78, L + 0.12, rise], [L * 0.22 - 0.12, L * 0.78 + 0.12, rise + 0.6]]) mb.fbox('trim', f, a, v, -0.24, b, v + 0.14, 0.14);
  mb.fbox('trim', f, -0.1, -0.1, 0, L + 0.1, 0.1, 0.14);
  plan.falseFront = { wall, rise };
}

function sign(mb, plan) {
  const { sign: kind, signText } = plan.cfg.details;
  const text = cleanSignText(signText);
  if (kind === 'none' || !plan.doors.length) return;
  mb.part = 'Sign';
  const { wall, door } = plan.doors[0];
  const level = plan.ground;

  // u runs right-to-left for someone facing a wall, so columns are laid out backwards
  const letters = (f, u0, v0, w, px, slot) => drawText(text, (c, r) => {
    const a = u0 + (textPx - 1 - c) * px, b = v0 + (4 - r) * px;
    mb.quad(slot, f.at(a, b, w), f.at(a + px * 0.92, b, w), f.at(a + px * 0.92, b + px * 0.92, w), f.at(a, b + px * 0.92, w), f.n);
  });
  const textPx = Math.max(1, drawText(text, () => {}));

  if (kind === 'hanging') {
    const f = wallFrame(wall, level.y);
    const u = door.u1 + 0.35, v = Math.min(door.v1 + 0.2, level.top - level.y - 0.15);
    mb.rod('metal', f.at(u, v, 0), f.at(u, v, 0.95), 0.025, 6);
    for (const w of [0.2, 0.85]) mb.rod('metal', f.at(u, v, w), f.at(u, v - 0.15, w), 0.012, 4);
    mb.fbox('accent', f, u - 0.04, v - 0.75, 0.15, u + 0.04, v - 0.15, 0.9);
    const px = Math.min(0.07, 0.66 / textPx);
    for (const side of [1, -1]) {
      // a frame turned 90 degrees so the lettering faces along the street
      const face = { at: (a, b, d) => f.at(u + side * (0.041 + d), b, 0.525 - side * a), n: f.u.map((x) => x * side) };
      if (plan.detail.props >= 1) letters(face, (-textPx * px) / 2, v - 0.45 - px * 2.5, 0, px, 'interior');
    }
    return;
  }

  const ff = plan.falseFront;
  const target = ff ? ff.wall : wall;
  const f = wallFrame(target, ff ? plan.wallTop : level.y);
  const span = ff ? ff.wall.len * 0.8 : Math.min(wall.len - 0.3, Math.max(door.u1 - door.u0 + 1.2, textPx * 0.13));
  const px = Math.min(ff ? 0.16 : 0.1, (span - 0.3) / textPx);
  const W = textPx * px + 0.36, Hs = px * 5 + 0.24;
  let u = ff ? ff.wall.len / 2 : (door.u0 + door.u1) / 2;
  u = Math.min(target.len - W / 2, Math.max(W / 2, u));
  const awning = plan.cfg.doors.awning !== 'none' || plan.porch ? 0.75 : 0.25;
  const v = ff ? ff.rise * 0.5 - Hs / 2 + 0.1 : Math.min(door.v1 + awning, level.top - level.y + 0.05);
  mb.fbox(kind === 'neon' ? 'metal' : 'accent', f, u - W / 2, v, 0.02, u + W / 2, v + Hs, 0.1);
  if (plan.detail.trim >= 1) {
    for (const [a, b, c, d] of [[0, 0, W, 0.05], [0, Hs - 0.05, W, Hs], [0, 0, 0.05, Hs], [W - 0.05, 0, W, Hs]]) mb.fbox(kind === 'neon' ? 'glow' : 'trim', f, u - W / 2 + a, v + b, 0.1, u - W / 2 + c, v + d, 0.125);
  }
  if (plan.detail.props >= 1) letters(f, u - (textPx * px) / 2, v + 0.12, 0.103, px, kind === 'neon' ? 'glow' : 'interior');
}

function chimneys(mb, plan, roof) {
  const { chimneys: count, chimneyType: type } = plan.cfg.details;
  if (!count) return;
  mb.part = 'Chimneys';
  const top = plan.top;
  const rng = makeRng(plan.cfg.seed, 'chimney');
  for (let i = 0; i < count; i++) {
    const w = top.wings[i % top.wings.length];
    const alongX = rectW(w) >= rectD(w);
    const t = ((Math.floor(i / top.wings.length) + 0.5) / Math.ceil(count / top.wings.length)) * 0.76 + 0.12 + rng.range(-0.04, 0.04);
    const off = rng.range(0.12, 0.26) * (rng.chance(0.5) ? 1 : -1);
    const x = alongX ? w.x0 + rectW(w) * t : w.x0 + rectW(w) * (0.5 + off);
    const z = alongX ? w.z0 + rectD(w) * (0.5 + off) : w.z0 + rectD(w) * t;
    const surface = roof.heightAt(x, z);
    const from = plan.damage?.noRoof ? plan.ground.y : plan.wallTop - 0.1;
    const rise = type === 'stack' ? 3.5 : 1.1;
    const to = plan.damage?.noRoof ? plan.damage.ruinY(x, z) + 0.8 : (surface ?? plan.wallTop) + rise;
    const slot = type === 'brick' ? 'base' : 'metal';
    if (type === 'brick') {
      mb.box(slot, x - 0.32, from, z - 0.25, x + 0.32, to, z + 0.25);
      mb.box('trim', x - 0.4, to, z - 0.33, x + 0.4, to + 0.12, z + 0.33);
      if (plan.detail.props >= 2) for (const dx of [-0.14, 0.14]) mb.rod('roof', [x + dx, to + 0.12, z], [x + dx, to + 0.45, z], 0.09, 8, { r1: 0.07 });
    } else {
      const sides = 6 + plan.detail.props * 3;
      const r = type === 'stack' ? 0.45 : 0.16;
      mb.rod(slot, [x, from, z], [x, to, z], r, sides, { r1: r * 0.85 });
      mb.rod(type === 'stack' ? 'trim' : slot, [x, to, z], [x, to + 0.15, z], r * 1.15, sides);
      if (plan.detail.props >= 2 && type === 'stack') for (let y = from + 1; y < to - 0.4; y += 1.1) mb.rod('trim', [x, y, z], [x, y + 0.09, z], r * 1.06, sides, { caps: [false, false] });
    }
  }
}

function pipes(mb, plan) {
  const amount = plan.cfg.details.pipes;
  if (amount <= 0 || plan.detail.props < 1) return;
  mb.part = 'Pipes';
  const rng = makeRng(plan.cfg.seed, 'pipes');
  const sides = 4 + plan.detail.props * 2;
  for (const wall of plan.ground.walls) {
    const roll = rng();
    if (roll > amount) continue;
    const f = wallFrame(wall, 0);
    const u = 0.14;
    mb.rod('metal', f.at(u, 0.1, 0.14), f.at(u, plan.wallTop - 0.05, 0.14), 0.055, sides);
    if (plan.detail.props >= 2) for (let y = 0.8; y < plan.wallTop - 0.3; y += 1.6) mb.fbox('trim', f, u - 0.09, y, 0, u + 0.09, y + 0.07, 0.2);
    mb.rod('metal', f.at(u, 0.1, 0.14), f.at(u, 0.04, 0.36), 0.055, sides);
    if (roll < amount * 0.45 && wall.len > 2) {
      const y = plan.ground.top - 0.28;
      mb.rod('metal', f.at(u, y, 0.16), f.at(wall.len - 0.2, y, 0.16), 0.09, sides);
      if (plan.detail.props >= 2) for (let a = 1; a < wall.len - 0.4; a += 1.4) mb.rod('trim', f.at(a, y, 0.16), f.at(a + 0.09, y, 0.16), 0.125, sides);
    }
  }
}

function vents(mb, plan, roof) {
  const count = plan.cfg.details.vents;
  if (!count || plan.detail.props < 1) return;
  mb.part = 'Vents';
  const rng = makeRng(plan.cfg.seed, 'vents');
  const flat = roof.deckY !== null && plan.cfg.roof.type === 'flat';
  const walls = plan.levels.filter((l) => l.index >= 0).flatMap((l) => l.walls.map((w) => ({ w, l })));
  for (let i = 0; i < count; i++) {
    if (flat) {
      const wing = plan.top.wings[i % plan.top.wings.length];
      const x = rng.range(wing.x0 + 0.9, wing.x1 - 0.9), z = rng.range(wing.z0 + 0.9, wing.z1 - 0.9);
      const y = roof.deckY;
      if (rng.chance(0.5)) {
        mb.box('metal', x - 0.45, y, z - 0.35, x + 0.45, y + 0.6, z + 0.35);
        if (plan.detail.props >= 2) for (let k = 0; k < 4; k++) mb.box('trim', x - 0.38, y + 0.12 + k * 0.11, z + 0.35, x + 0.38, y + 0.17 + k * 0.11, z + 0.37);
        plan.solids.push({ kind: 'vent', bottom: [[x - 0.45, y, z - 0.35], [x + 0.45, y, z - 0.35], [x + 0.45, y, z + 0.35], [x - 0.45, y, z + 0.35]], top: [[x - 0.45, y + 0.6, z - 0.35], [x + 0.45, y + 0.6, z - 0.35], [x + 0.45, y + 0.6, z + 0.35], [x - 0.45, y + 0.6, z + 0.35]] });
      } else {
        mb.rod('metal', [x, y, z], [x, y + 0.5, z], 0.14, 8);
        mb.rod('metal', [x, y + 0.5, z], [x, y + 0.72, z], 0.3, 8, { r1: 0.08 });
      }
    } else {
      const { w, l } = rng.pick(walls);
      const u = rng.range(0.4, Math.max(0.41, w.len - 0.4));
      const v = l.top - l.y - 0.42;
      if (w.openings.some((o) => u + 0.3 > o.u0 && u - 0.3 < o.u1 && v < o.v1 + 0.1)) continue;
      if (plan.damage && plan.damage.solidHeight(w, l, u - 0.3, u + 0.3) < v + 0.3) continue;
      const f = wallFrame(w, l.y);
      mb.fbox('metal', f, u - 0.24, v, 0, u + 0.24, v + 0.28, 0.09);
      for (let k = 0; k < 3; k++) mb.fbox('trim', f, u - 0.2, v + 0.05 + k * 0.08, 0.09, u + 0.2, v + 0.08 + k * 0.08, 0.11);
    }
  }
}

function railingRun(mb, plan, a, b, y, height = 1.0) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const spacing = [2, 1.2, 0.6, 0.28][['low', 'medium', 'high', 'ultra'].indexOf(plan.detail.level)];
  const n = Math.max(1, Math.round(len / spacing));
  mb.rod('metal', [a[0], y + height, a[1]], [b[0], y + height, b[1]], 0.035, 4);
  if (plan.detail.props >= 2) mb.rod('metal', [a[0], y + 0.12, a[1]], [b[0], y + 0.12, b[1]], 0.02, 4);
  for (let i = 0; i <= n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n;
    // runs that meet at a corner share one post
    const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    if (plan.posts.has(key)) continue;
    plan.posts.add(key);
    mb.rod('metal', [x, y, z], [x, y + height, z], 0.022, 4, { caps: [false, false] });
  }
}

function railings(mb, plan, roof) {
  if (!plan.cfg.details.railings || plan.damage) return;
  mb.part = 'Railings';
  if (roof.deckLoops && plan.cfg.roof.parapet < 0.5) {
    const y = roof.deckY + (plan.cfg.roof.parapet >= 0.05 ? plan.cfg.roof.parapet + 0.08 : 0);
    for (const loop of roof.deckLoops) for (const e of edgesOf(offsetLoop(loop, 0.1))) railingRun(mb, plan, e.a, e.b, y, plan.cfg.roof.parapet >= 0.05 ? 0.4 : 1);
  }
  for (let i = 1; i < plan.levels.length; i++) {
    const lv = plan.levels[i], below = plan.levels[i - 1];
    if (lv.setback - below.setback < 0.3 || lv.index < 1) continue;
    for (const e of edgesOf(offsetLoop(below.loops[0], 0.12))) railingRun(mb, plan, e.a, e.b, lv.y + 0.03);
  }
}

function balconies(mb, plan) {
  mb.part = 'Balconies';
  for (const { wall, window: o, level } of plan.windows) {
    if (!o.balcony) continue;
    const f = wallFrame(wall, level.y);
    const a = Math.max(0.02, o.u0 - 0.3), b = Math.min(wall.len - 0.02, o.u1 + 0.3), d = 0.9;
    mb.fbox('base', f, a, -0.14, 0, b, 0.02, d);
    solidBox(plan, 'balcony', f, a, -0.14, 0, b, 0.02, d);
    const pt = (u, w) => { const p = f.at(u, 0, w); return [p[0], p[2]]; };
    const y = level.y + 0.02;
    railingRun(mb, plan, pt(a + 0.04, 0.04), pt(a + 0.04, d - 0.04), y);
    railingRun(mb, plan, pt(a + 0.04, d - 0.04), pt(b - 0.04, d - 0.04), y);
    railingRun(mb, plan, pt(b - 0.04, d - 0.04), pt(b - 0.04, 0.04), y);
    if (plan.detail.trim >= 2) for (const u of [a + 0.12, b - 0.2]) mb.prism('trim', [f.at(u, -0.5, 0), f.at(u + 0.08, -0.5, 0), f.at(u + 0.08, -0.5, 0.06), f.at(u, -0.5, 0.06)], [f.at(u, -0.14, 0), f.at(u + 0.08, -0.14, 0), f.at(u + 0.08, -0.14, d - 0.2), f.at(u, -0.14, d - 0.2)]);
  }
}

// Sci-fi: light strips at floor lines and corners.
function lightStrips(mb, plan) {
  if (!plan.cfg.details.lights || plan.damage) return;
  mb.part = 'LightStrips';
  for (const level of plan.levels) {
    if (level.index < 0) continue;
    for (const wall of level.walls) {
      const f = wallFrame(wall, level.y);
      mb.fbox('glow', f, 0.1, level.top - level.y - 0.12, 0, wall.len - 0.1, level.top - level.y - 0.06, 0.035);
      if (plan.detail.trim >= 2 && !plan.top.round) mb.fbox('glow', f, 0.12, 0.2, 0, 0.17, level.top - level.y - 0.35, 0.035);
      if (plan.detail.trim >= 3 && wall.len > 2) mb.fbox('metal', f, 0.35, 0.06, 0, wall.len - 0.35, 0.2, 0.07);
    }
  }
}

function antennas(mb, plan, roof) {
  const count = plan.cfg.details.antennas;
  if (!count || plan.damage || plan.detail.props < 1) return;
  mb.part = 'Antennas';
  const rng = makeRng(plan.cfg.seed, 'antenna');
  for (let i = 0; i < count; i++) {
    const w = plan.top.wings[i % plan.top.wings.length];
    const x = rng.range(w.x0 + 0.5, w.x1 - 0.5), z = rng.range(w.z0 + 0.5, w.z1 - 0.5);
    const y = roof.heightAt(x, z) ?? plan.wallTop;
    const h = rng.range(1.2, 3.2);
    mb.rod('metal', [x, y - 0.2, z], [x, y + h, z], 0.04, 5, { r1: 0.015 });
    mb.rod('glow', [x, y + h, z], [x, y + h + 0.12, z], 0.05, 6);
    if (plan.detail.props >= 2) {
      mb.rod('metal', [x - 0.35, y + h * 0.7, z], [x + 0.35, y + h * 0.7, z], 0.015, 4);
      mb.rod('metal', [x, y + h * 0.4, z], [x, y + h * 0.45, z + 0.25], 0.02, 4);
      mb.rod('trim', [x, y + h * 0.45, z + 0.25], [x, y + h * 0.5, z + 0.34], 0.06, 10, { r1: 0.38 });
    }
  }
}

function rubble(mb, plan) {
  if (!plan.damage || plan.detail.props < 1) return;
  mb.part = 'Rubble';
  const rng = makeRng(plan.cfg.seed, 'rubble');
  const walls = plan.ground.walls.filter((w) => w.loop === 0);
  const total = walls.reduce((s, w) => s + w.len, 0);
  const n = Math.round(total * plan.damage.amount * [0, 0.8, 1.6, 3.2][plan.detail.props]);
  for (let i = 0; i < n; i++) {
    const w = rng.pick(walls);
    const u = rng.range(0, w.len), d = 0.25 + rng() ** 2 * 1.8;
    if (w.openings.some((o) => o.kind === 'door' && u > o.u0 - 0.6 && u < o.u1 + 0.6)) continue;
    const x = w.a[0] + w.dir[0] * u + w.n[0] * d, z = w.a[1] + w.dir[1] * u + w.n[1] * d;
    const s = rng.range(0.08, 0.32) * (1.3 - d / 3);
    const a = rng.range(0, Math.PI);
    const c = Math.cos(a), sn = Math.sin(a);
    const ring = (y, k) => [[-1, -0.7], [1, -0.7], [1, 0.7], [-1, 0.7]].map(([px, pz]) => [x + (px * c - pz * sn) * s * k, y, z + (px * sn + pz * c) * s * k]);
    mb.prism(rng.chance(0.65) ? 'base' : 'wall', ring(0, 1), ring(s * rng.range(0.6, 1.1), rng.range(0.55, 0.9)), { caps: [false, true] });
  }
}

export function buildDetails(mb, plan, roof) {
  plan.posts = new Set();
  if (plan.detail.noDetails) {
    falseFront(mb, plan); // part of the silhouette, so even distant LODs keep it
    porch(mb, plan);
    return;
  }
  if (plan.cfg.details.timber) timber(mb, plan);
  porch(mb, plan);
  columns(mb, plan);
  falseFront(mb, plan);
  sign(mb, plan);
  balconies(mb, plan);
  chimneys(mb, plan, roof);
  pipes(mb, plan);
  vents(mb, plan, roof);
  railings(mb, plan, roof);
  lightStrips(mb, plan);
  antennas(mb, plan, roof);
  rubble(mb, plan);
}
