// Tileable greyscale detail maps, generated as raw pixels (no DOM, no image files).
// Values sit near white so that multiplying by a material colour keeps the chosen colour.
import { hashString } from './rng.js';

export const TEXTURE_SIZE = 256;
/** Metres covered by one repeat. */
export const TILE_METRES = { plaster: 2, brick: 2, stone: 2.4, planks: 1.6, siding: 1.6, concrete: 3, panels: 2.4, corrugated: 1.2, shingles: 1.6, tiles: 1.6, slate: 1.8, thatch: 1.5, floor: 2 };

const N = TEXTURE_SIZE;
const rand = (a, b = 0, c = 0) => hashString(`${a},${b},${c}`) / 4294967295;

// value noise that repeats every N pixels
function noise(x, y, cells, salt) {
  const fx = (x / N) * cells, fy = (y / N) * cells;
  const i = Math.floor(fx), j = Math.floor(fy);
  const sx = fx - i, sy = fy - j;
  const at = (a, b) => rand(((a % cells) + cells) % cells, ((b % cells) + cells) % cells, salt);
  const ux = sx * sx * (3 - 2 * sx), uy = sy * sy * (3 - 2 * sy);
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * ux;
  const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * ux;
  return top + (bot - top) * uy;
}
const fbm = (x, y, salt) => noise(x, y, 8, salt) * 0.55 + noise(x, y, 32, salt + 1) * 0.3 + noise(x, y, 128, salt + 2) * 0.15;

// staggered rows of blocks; returns {row, col, dx, dy, w, h} for a pixel
function courses(x, y, rows, cols, jitter = 0) {
  const h = N / rows, row = Math.floor(y / h), w = N / cols;
  const shift = (row % 2) * w * 0.5 + jitter * (rand(row, 9) - 0.5) * w;
  const xs = (((x + shift) % N) + N) % N;
  const col = Math.floor(xs / w);
  return { row, col, dx: xs - col * w, dy: y - row * h, w, h };
}

const PAINT = {
  plaster: (x, y) => 0.9 + (fbm(x, y, 1) - 0.5) * 0.16,
  concrete: (x, y) => {
    const seam = x % 128 < 2 || y % 128 < 2 ? 0.8 : 1;
    const hole = Math.hypot((x % 128) - 20, (y % 128) - 20) < 3 ? 0.7 : 1;
    return (0.9 + (fbm(x, y, 5) - 0.5) * 0.2) * seam * hole;
  },
  brick: (x, y) => {
    const c = courses(x, y, 24, 8);
    if (c.dy < 2 || c.dx < 2) return 1.0;
    return 0.68 + rand(c.row, c.col, 2) * 0.22 + (noise(x, y, 64, 8) - 0.5) * 0.12;
  },
  stone: (x, y) => {
    const c = courses(x, y, 8, 5, 0.6);
    const edge = Math.min(c.dx, c.w - c.dx, c.dy, c.h - c.dy);
    if (edge < 2) return 0.52;
    return 0.74 + rand(c.row, c.col, 3) * 0.22 + (fbm(x, y, 11) - 0.5) * 0.22 + (edge < 5 ? 0.04 : 0);
  },
  planks: (x, y) => {
    const board = Math.floor(x / 32);
    if (x % 32 < 2) return 0.55;
    return 0.8 + rand(board, 4) * 0.15 + (noise(x * 6, y, 64, 13) - 0.5) * 0.14;
  },
  floor: (x, y) => {
    const board = Math.floor(y / 32);
    const join = (x + board * 91) % 128 < 2;
    if (y % 32 < 2 || join) return 0.6;
    return 0.8 + rand(board, Math.floor((x + board * 91) / 128), 6) * 0.16 + (noise(x, y * 6, 64, 14) - 0.5) * 0.12;
  },
  siding: (x, y) => {
    const t = (y % 32) / 32;
    return t < 0.08 ? 0.6 : 0.86 + t * 0.14 + (noise(x, y * 4, 64, 15) - 0.5) * 0.05;
  },
  panels: (x, y) => {
    const c = courses(x, y, 3, 2);
    const edge = Math.min(c.dx, c.w - c.dx, c.dy, c.h - c.dy);
    if (edge < 1.5) return 0.55;
    const rivet = Math.hypot(Math.min(c.dx, c.w - c.dx) - 7, Math.min(c.dy, c.h - c.dy) - 7) < 2.5;
    return rivet ? 0.66 : 0.88 + rand(c.row, c.col, 7) * 0.12 + (edge < 4 ? -0.08 : 0);
  },
  corrugated: (x, y) => 0.82 + Math.sin((x / N) * Math.PI * 2 * 10) * 0.17 + (fbm(x, y, 17) - 0.5) * 0.06,
  shingles: (x, y) => {
    const c = courses(x, y, 8, 8, 0.5);
    const t = c.dy / c.h;
    if (c.dx < 2) return 0.6;
    return (0.74 + rand(c.row, c.col, 19) * 0.22) * (t < 0.14 ? 0.72 : 1) + t * 0.04;
  },
  tiles: (x, y) => {
    const c = courses(x, y, 8, 8);
    const round = Math.sin((c.dx / c.w) * Math.PI);
    return (0.66 + round * 0.34) * (c.dy < 4 ? 0.62 : 1) * (0.92 + rand(c.row, c.col, 23) * 0.08);
  },
  slate: (x, y) => {
    const c = courses(x, y, 10, 7, 0.9);
    if (c.dx < 1.5 || c.dy < 2) return 0.55;
    return 0.74 + rand(c.row, c.col, 29) * 0.24 + (fbm(x, y, 31) - 0.5) * 0.1;
  },
  thatch: (x, y) => {
    const straw = noise(x, y / 6, 128, 37);
    const layer = (y % 64) / 64;
    return 0.62 + straw * 0.42 - (layer < 0.12 ? 0.18 : 0);
  },
};

const cache = new Map();

export function texturePixels(type) {
  if (!PAINT[type]) return null;
  let data = cache.get(type);
  if (!data) {
    data = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const v = Math.max(0, Math.min(255, Math.round(PAINT[type](x, y) * 255)));
        data.set([v, v, v, 255], (y * N + x) * 4);
      }
    }
    cache.set(type, data);
  }
  return data;
}
