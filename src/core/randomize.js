// Deterministic: the same seed and the same locked groups always give the same building.
import { makeRng } from './rng.js';
import { GROUPS, sanitizeConfig, defaultConfig, applyPalette } from './schema.js';
import { STYLES } from './styles.js';

/** Applies a style's values to every group that isn't locked. */
export function applyStyle(config, id, locks = {}) {
  const style = STYLES[id];
  if (!style) return config;
  let out = { ...config, style: { ...config.style, preset: id } };
  for (const [group, values] of Object.entries(style.set)) {
    if (locks[group]) continue;
    out[group] = { ...defaultConfig()[group], ...values };
    if (group === 'materials') out = applyPalette(out, values.palette);
  }
  return sanitizeConfig(out);
}

export function randomizeConfig(config, locks = {}, seed = Math.floor(Math.random() * 1e6)) {
  const rng = makeRng(seed, 'randomize');
  let out = { ...config, seed };
  const styleId = locks.style ? config.style.preset : makeRng(seed, 'style').pick(Object.keys(STYLES));
  out = { ...applyStyle(out, styleId, locks), seed };
  const style = STYLES[styleId];

  for (const group of GROUPS) {
    if (locks[group.id] || group.id === 'style') continue;
    const values = { ...out[group.id] };
    for (const p of group.params) {
      const key = `${group.id}.${p.key}`;
      const r = makeRng(seed, key);
      const vary = style.vary[key];
      if (vary) {
        // numeric pairs are ranges, everything else is a pick list
        const isRange = p.type === 'range' && vary.length === 2;
        values[p.key] = isRange ? r.range(vary[0], vary[1]) : r.pick(vary);
      } else if (group.id === 'footprint') {
        if (p.key === 'shape') values.shape = r.pick(['rect', 'rect', 'rect', 'rect', 'L', 'L', 'T', 'U', 'courtyard', 'round']);
        else if (p.rand) values[p.key] = r.range(...p.rand);
        else if (p.key === 'wing') values.wing = r.range(0.35, 0.55);
      } else if (['width', 'height', 'spacing', 'sill', 'pitch', 'overhang', 'foundation', 'parapet'].includes(p.key)) {
        // stay close to the style's value
        values[p.key] = values[p.key] * (0.85 + r() * 0.3);
      }
    }
    out = { ...out, [group.id]: values };
    if (group.id === 'materials') out = applyPalette(out, out.materials.palette);
  }
  const fp = out.footprint;
  if (!locks.footprint) {
    if (['U', 'courtyard'].includes(fp.shape)) { fp.width = Math.max(fp.width, 13 + rng.int(0, 6)); fp.depth = Math.max(fp.depth, 12 + rng.int(0, 5)); }
    if (['L', 'T'].includes(fp.shape)) { fp.width = Math.max(fp.width, 10); fp.depth = Math.max(fp.depth, 10); }
    if (fp.shape === 'round') fp.depth = fp.width;
  }
  return sanitizeConfig(out);
}
