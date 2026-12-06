// Opening outlines. Every shape is convex and described by vertical slices {x, lo, hi}
// across its w x h box, which makes wall cut-outs, reveals, glass and frames trivial.
export const SHAPES = ['rect', 'arched', 'pointed', 'round', 'hexagon'];

export function slices(shape, w, h, seg = 8) {
  const curve = (fn) => Array.from({ length: seg + 1 }, (_, i) => {
    const x = (w * (1 - Math.cos((Math.PI * i) / seg))) / 2;
    return { x, ...fn(Math.min(w, Math.max(0, x))) };
  });
  switch (shape) {
    case 'arched': {
      const r = w / 2, ry = Math.min(r, h * 0.45);
      return curve((x) => ({ lo: 0, hi: h - ry + ry * Math.sqrt(Math.max(0, 1 - ((x - r) / r) ** 2)) }));
    }
    case 'pointed': {
      const rise = Math.min(w * 0.866, h * 0.5);
      const half = Math.max(2, Math.ceil(seg / 2));
      return Array.from({ length: half * 2 + 1 }, (_, i) => {
        const x = (w * i) / (half * 2);
        const k = x <= w / 2 ? x : w - x; // distance from the nearer jamb
        const arc = Math.sqrt(Math.max(0, w * w - (w - k) ** 2)) / (w * 0.866);
        return { x, lo: 0, hi: h - rise + rise * arc };
      });
    }
    case 'round':
      return curve((x) => {
        const s = Math.sqrt(Math.max(0, 1 - ((x - w / 2) / (w / 2)) ** 2));
        return { lo: h / 2 - (h / 2) * s, hi: h / 2 + (h / 2) * s };
      });
    case 'hexagon':
      return [{ x: 0, lo: h * 0.22, hi: h * 0.78 }, { x: w * 0.28, lo: 0, hi: h }, { x: w * 0.72, lo: 0, hi: h }, { x: w, lo: h * 0.22, hi: h * 0.78 }];
    default:
      return [{ x: 0, lo: 0, hi: h }, { x: w, lo: 0, hi: h }];
  }
}

/** Closed outline [[x,y]] going along the bottom left->right then the top right->left. */
export function outline(sl) {
  const pts = [...sl.map((s) => [s.x, s.lo]), ...[...sl].reverse().map((s) => [s.x, s.hi])];
  return pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
  });
}
