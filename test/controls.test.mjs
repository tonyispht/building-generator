// Every setting must visibly change the model: no dead controls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, STYLES, applyStyle, applyPalette, defaultConfig, sanitizeConfig, generateBuilding } from '../src/core/index.js';

function fingerprint(config) {
  const b = generateBuilding(config);
  let h = 0;
  const mix = (v) => { h = (Math.imul(h, 31) + (Math.round(v * 1000) | 0)) | 0; };
  const text = (s) => { for (const ch of String(s)) mix(ch.charCodeAt(0)); };
  b.group.traverse((o) => {
    if (!o.isMesh) return;
    text(o.name);
    const m = o.material;
    text(m.color.getHexString() + (m.map?.name ?? '') + (m.emissive?.getHexString() ?? ''));
    for (const a of ['position', 'color']) for (const v of o.geometry.attributes[a]?.array ?? []) mix(v);
  });
  b.dispose();
  return h;
}

const bases = () => {
  const out = Object.keys(STYLES).map((s) => applyStyle(defaultConfig(), s));
  for (const shape of ['L', 'rect']) {
    const c = defaultConfig();
    c.footprint.shape = shape;
    c.floors.count = 4;
    out.push(c);
  }
  return out;
};

// a control that only appears next to another setting gets that setting switched on
const prepare = (c, group, p) => {
  if (group === 'floors' && p.key === 'setbackStart') c.floors.setback = 1;
  if (group === 'floors') c.floors.count = Math.max(c.floors.count, 4);
  if (group === 'roof' && p.key === 'parapet') c.roof.type = 'flat';
  if (group === 'roof' && p.key === 'pitch') c.roof.type = 'gable';
  if (p.key === 'chimneyType') c.details.chimneys = 2;
  if (p.key === 'placement') c.doors.count = 4;
  if (p.key === 'signText') c.details.sign = 'board';
  return c;
};

for (const g of GROUPS) {
  if (g.id === 'style') continue;
  for (const p of g.params) {
    if (p.key === 'budget') continue;
    test(`${g.id}.${p.key} changes the model`, () => {
      const values = p.type === 'select' ? p.options.map((o) => o[0])
        : p.type === 'range' ? [p.min, p.max]
          : p.type === 'toggle' ? [false, true]
            : p.type === 'color' ? ['#112233', '#ddccbb']
              : ['INN', 'BAKERY'];
      const list = bases();
      // every value must differ from every other on at least one building
      const prints = values.map(() => []);
      const dead = [];
      for (const base of list) {
        values.forEach((v, i) => {
          let c = prepare(structuredClone(base), g.id, p);
          if (p.key === 'palette') c = applyPalette(c, v);
          else c[g.id][p.key] = v;
          prints[i].push(fingerprint(sanitizeConfig(c)));
        });
        if (values.every((_, i) => values.every((__, j) => i === j || prints[i].some((x, k) => x !== prints[j][k])))) return;
      }
      for (let i = 0; i < values.length; i++) for (let j = i + 1; j < values.length; j++) if (prints[i].every((x, k) => x === prints[j][k])) dead.push(`${values[i]} = ${values[j]}`);
      assert.fail(`no visible difference: ${dead.join(', ')}`);
    });
  }
}
