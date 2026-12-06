// Weathering as per-vertex darkening: grime near the ground plus blotches and streaks.
import { valueNoise } from './rng.js';

const AFFECTED = new Set(['wall', 'base', 'roof', 'trim', 'door', 'accent', 'metal', 'interior']);

export function makeShade(seed, amount) {
  if (amount <= 0.01) return null;
  return (p, n, slot) => {
    if (!AFFECTED.has(slot)) return 1;
    const along = p[0] * Math.abs(n[2]) + p[2] * Math.abs(n[0]) + p[0] * Math.abs(n[1]);
    const ground = Math.max(0, 1 - Math.max(0, p[1]) / 1.6) * 0.5;
    const blotch = Math.max(0, valueNoise(seed, along * 0.7, (p[1] + p[2] * 0.2) * 0.7) - 0.45) * 0.8;
    const streak = Math.max(0, valueNoise(seed + 7, along * 2.6, p[1] * 0.35) - 0.55) * 0.7;
    const k = slot === 'interior' ? 0.5 : 1;
    return Math.max(0.3, 1 - amount * k * (ground + blotch + streak));
  };
}
