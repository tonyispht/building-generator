// Deterministic, position-keyed randomness. Every feature asks for its own stream, e.g.
// rng(seed, 'lit', floor, edge, i), so adding or removing one feature (LODs, budgets) never
// reshuffles the others.
export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}

export function makeRng(...key) {
  let a = hashString(key.join('|'));
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + next() * (hi - lo);
  next.int = (lo, hi) => Math.floor(lo + next() * (hi - lo + 1));
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.chance = (p) => next() < p;
  return next;
}

// Smooth 2D value noise in [0,1].
export function valueNoise(seed, x, y) {
  const at = (i, j) => hashString(`${seed}:${i}:${j}`) / 4294967295;
  const i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j;
  const s = (t) => t * t * (3 - 2 * t);
  const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
  return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy);
}
