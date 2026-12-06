// What each complexity level means in actual geometry.
export const LEVELS = ['low', 'medium', 'high', 'ultra'];

const TABLE = {
  low:    { curveSeg: 4,  round: 12, dome: 10, trim: 0, recess: 0.04, cutOpenings: false, roofTiles: 0, tileRow: 0,    tileWidth: 0,    props: 0, mullions: 0, weatherCells: false, maxCell: 2.5 },
  medium: { curveSeg: 6,  round: 20, dome: 16, trim: 1, recess: 0.14, cutOpenings: true,  roofTiles: 0, tileRow: 0,    tileWidth: 0,    props: 1, mullions: 1, weatherCells: true,  maxCell: 1.5 },
  high:   { curveSeg: 10, round: 32, dome: 28, trim: 2, recess: 0.2,  cutOpenings: true,  roofTiles: 1, tileRow: 0.34, tileWidth: 0,    props: 2, mullions: 2, weatherCells: true,  maxCell: 0.9 },
  ultra:  { curveSeg: 16, round: 48, dome: 40, trim: 3, recess: 0.28, cutOpenings: true,  roofTiles: 2, tileRow: 0.3,  tileWidth: 0.3,  props: 3, mullions: 3, weatherCells: true,  maxCell: 0.5 },
};

export function detailFor(level, cfg, overrides = {}) {
  const d = { ...TABLE[level], level, ...overrides };
  d.domeSegments = d.dome;
  d.wallThickness = 0.25;
  d.crenellate = Boolean(cfg.details?.crenellations);
  // Round footprints need facets wide enough to hold a window or door.
  d.roundSegments = (fp) => {
    const rx = fp.width / 2, rz = fp.depth / 2;
    const circ = Math.PI * (3 * (rx + rz) - Math.sqrt((3 * rx + rz) * (rx + 3 * rz)));
    const widest = Math.max(cfg.windows?.width ?? 1, 1.1);
    return Math.max(8, Math.min(d.round, Math.floor(circ / (widest + 0.4))));
  };
  return d;
}
