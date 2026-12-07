// Entry point: config in, THREE.Group out. No DOM, no UI.
import { sanitizeConfig } from './schema.js';
import { detailFor, LEVELS } from './detail.js';
import { makePlan } from './plan.js';
import { MeshBuilder, meshStats } from './mesh.js';
import { buildWalls } from './walls.js';
import { buildFoundation, buildFloors, buildStairs } from './structure.js';
import { buildRoof } from './roof.js';
import { layoutOpenings } from './layout.js';
import { buildOpenings, stepRun } from './openings.js';
import { buildDetails } from './details.js';
import { buildCollision } from './collision.js';
import { makeDamage } from './damage.js';
import { makeShade } from './weather.js';
import { makeMaterials, tileSizes } from './materials.js';

/**
 * Builds one variant. `variant` describes how much to simplify:
 * { level, shellOnly, noWeather, noDetails, noWindows, coarse }
 */
function build(cfg, variant, merge = true) {
  const level = variant.level || cfg.complexity.level;
  const overrides = {};
  if (variant.noDetails) Object.assign(overrides, { noDetails: true, props: 0 });
  if (variant.noWindows) overrides.noWindows = true;
  if (variant.coarse) Object.assign(overrides, { curveSeg: 2, dome: 8 });
  const detail = detailFor(level, cfg, overrides);
  // facet count of round plans stays the same across LODs so openings line up
  if (variant.facets) detail.roundSegments = () => variant.facets;

  const plan = makePlan(cfg, detail, { shellOnly: variant.shellOnly });
  layoutOpenings(plan);
  plan.stepRun = stepRun(plan, plan.doors[0]?.wall);
  plan.weathering = variant.noWeather ? 0 : cfg.details.weathering;
  plan.damage = makeDamage(plan, cfg.details.damage);
  plan.damage?.trimOpenings();

  const shade = makeShade(cfg.seed, plan.weathering);
  const mb = new MeshBuilder({ tile: tileSizes(cfg), shade });
  buildFoundation(mb, plan);
  buildFloors(mb, plan);
  buildWalls(mb, plan);
  buildStairs(mb, plan);
  const roof = buildRoof(mb, plan);
  buildOpenings(mb, plan);
  buildDetails(mb, plan, roof);
  const materials = makeMaterials(cfg, { interior: plan.interior, vertexColors: Boolean(shade) });
  const group = mb.toGroup(materials, { merge });
  return { group, plan, roof, materials, triangles: mb.triangles, variant };
}

export function disposeBuilding(result) {
  result.group.traverse((o) => o.isMesh && o.geometry.dispose());
  for (const m of Object.values(result.materials)) {
    m.map?.dispose();
    m.dispose();
  }
}

// Simplifications in the order we give things up to meet a triangle budget.
function budgetLadder(cfg) {
  const start = LEVELS.indexOf(cfg.complexity.level);
  const steps = [{ v: { level: LEVELS[start] }, note: null }];
  for (let i = start - 1; i >= 0; i--) steps.push({ v: { level: LEVELS[i] }, note: `detail lowered to ${LEVELS[i]}` });
  let v = { level: 'low' };
  for (const [patch, note] of [
    [{ noWeather: true }, 'weathering turned off'],
    [{ noDetails: true }, 'decorative details removed'],
    [{ coarse: true, facets: 8 }, 'curves simplified'],
    [{ noWindows: true }, 'window geometry removed'],
  ]) {
    v = { ...v, ...patch };
    steps.push({ v, note });
  }
  return steps;
}

function fitBudget(cfg, merge) {
  const budget = cfg.complexity.budget;
  const steps = budgetLadder(cfg);
  let result = null;
  const notes = [];
  for (const step of steps) {
    const next = build(cfg, step.v, merge);
    // a step that doesn't help (e.g. curves on a boxy house) is not reported
    if (result && next.triangles >= result.triangles) { disposeBuilding(next); continue; }
    if (result) disposeBuilding(result);
    result = next;
    if (step.note) notes.push(step.note);
    if (!budget || result.triangles <= budget) break;
  }
  return { result, notes, met: !budget || result.triangles <= budget };
}

/** LOD1 and LOD2 for a finished LOD0: shells without interiors, progressively simpler. */
function buildLods(cfg, lod0, merge) {
  const facets = lod0.plan.top.round?.n;
  const top = LEVELS.indexOf(lod0.variant.level || cfg.complexity.level);
  const base = { ...lod0.variant, shellOnly: true, facets };
  // same level without the interior first, then one level at a time downwards
  const ladder = [
    ...LEVELS.slice(0, top + 1).reverse().map((level) => ({ ...base, level })),
    { ...base, level: 'low', noWeather: true },
    { ...base, level: 'low', noWeather: true, coarse: true },
    { ...base, level: 'low', noWeather: true, coarse: true, noDetails: true },
    { ...base, level: 'low', noWeather: true, coarse: true, noDetails: true, noWindows: true },
  ];
  // every distinct simplification lighter than LOD0, heaviest first
  const found = [];
  for (const variant of ladder) {
    const next = build(cfg, variant, merge);
    const prev = found.length ? found[found.length - 1].triangles : lod0.triangles;
    if (next.triangles < prev) found.push(next);
    else disposeBuilding(next);
  }
  const last = found.pop() || build(cfg, ladder[ladder.length - 1], merge);
  // LOD1 is the candidate nearest the geometric middle of LOD0 and LOD2
  const target = Math.max(Math.sqrt(lod0.triangles * last.triangles), lod0.triangles * 0.3);
  const score = (l) => Math.abs(Math.log(l.triangles / target));
  const middle = found.sort((a, b) => score(a) - score(b)).shift() || build(cfg, ladder[ladder.length - 1], merge);
  found.forEach(disposeBuilding);
  const lods = [lod0, middle, last];
  lods.forEach((l, i) => { l.group.name = `Building_LOD${i}`; });
  return lods;
}

export function generateBuilding(input, { merge = true } = {}) {
  const cfg = sanitizeConfig(input);
  const { result, notes, met } = fitBudget(cfg, merge);
  const warnings = [...result.plan.warnings];
  const { budget } = cfg.complexity;
  if (!met) warnings.push(`Triangle budget ${budget.toLocaleString('en-US')} is below the minimum for this building (${result.triangles.toLocaleString('en-US')}). Reduce floors or size, or turn the interior off.`);
  else if (notes.length) warnings.push(`To stay within ${budget.toLocaleString('en-US')} triangles: ${notes.join(', ')}.`);

  let levels = null;
  return {
    ...result,
    config: cfg,
    stats: meshStats(result.group),
    warnings,
    collision: () => buildCollision(result.plan),
    lods: () => (levels ||= buildLods(cfg, result, merge)),
    dispose: () => (levels || [result]).forEach(disposeBuilding),
  };
}

/** One low-detail exterior with no interior, for showing a building from a distance. */
export function generateShell(input) {
  const cfg = sanitizeConfig(input);
  return build(cfg, { level: 'low', shellOnly: true, noWeather: true, noDetails: false });
}
