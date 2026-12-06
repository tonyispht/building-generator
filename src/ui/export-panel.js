// The Export and Presets groups.
import { FORMATS, UNITS, DEFAULT_EXPORT, exportBuilding, exportBatch } from '../export/index.js';
import { sanitizeConfig, GROUPS } from '../core/index.js';
import { el } from './dom.js';

// The public web demo is built with VITE_DEMO=1: everything works except model downloads.
export const DEMO = import.meta.env.VITE_DEMO === '1';
export const STORE_URL = 'https://tonyispht.itch.io/building-generator';

export function download(data, filename) {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  const a = el('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function exportGroups({ getConfig, getLocks, load }) {
  const options = { ...DEFAULT_EXPORT };
  const status = el('p', { class: 'note', id: 'export-status', role: 'status' });
  const drops = el('p', { class: 'note drops', id: 'drops' });
  const hint = el('p', { class: 'note', id: 'axis-hint' });

  const select = (id, label, entries, key) => {
    const input = el('select', { id }, entries.map(([v, t]) => el('option', { value: v }, t)));
    input.value = options[key];
    input.addEventListener('change', () => { options[key] = input.value; refresh(); });
    return el('div', { class: 'row' }, el('label', { htmlFor: id }, label), input);
  };
  const check = (key, label) => {
    const input = el('input', { id: `ex-${key}`, type: 'checkbox', checked: options[key] });
    input.addEventListener('change', () => { options[key] = input.checked; refresh(); });
    return el('div', { class: 'row row-toggle' }, el('label', { htmlFor: `ex-${key}` }, label), input);
  };

  const count = el('input', { id: 'batch-count', type: 'number', min: 1, max: 100, value: 5, inputMode: 'numeric' });
  const buttons = [];

  async function run(work) {
    buttons.forEach((b) => (b.disabled = true));
    status.textContent = 'Working…';
    await new Promise((r) => setTimeout(r, 30));
    try {
      const out = await work();
      download(out.data, out.filename);
      status.textContent = `Saved ${out.filename} (${(out.data.length / 1048576).toFixed(2)} MB)`;
    } catch (e) {
      console.error(e);
      status.textContent = `Export failed: ${e.message}`;
    }
    buttons.forEach((b) => (b.disabled = false));
  }

  const one = el('button', { type: 'button', class: 'primary', id: 'export-one', onclick: DEMO ? null : () => run(() => exportBuilding(getConfig(), options)) }, 'Download model');
  const batch = el('button', { type: 'button', id: 'export-batch', onclick: DEMO ? null : () => run(() => {
    const n = Math.max(1, Math.min(100, Math.floor(Number(count.value)) || 1));
    count.value = n;
    return exportBatch(getConfig(), getLocks(), n, options, { onProgress: (i, total) => (status.textContent = `Building ${i} of ${total}…`) });
  }) }, 'Download batch (.zip)');
  buttons.push(one, batch);
  if (DEMO) {
    buttons.forEach((b) => (b.disabled = true));
    status.append('Downloads are off in this demo. ', el('a', { href: STORE_URL, target: '_blank', rel: 'noopener' }, 'Get the full version'), '.');
  }

  function refresh() {
    drops.textContent = FORMATS[options.format].drops;
    const off = FORMATS[options.format].metresOnly && (options.units !== 'm' || options.up !== 'y');
    hint.textContent = off ? 'Warning: glTF is defined as metres and Y-up. With these settings the model will look the wrong size or lie on its side in standard viewers.' : '';
    hint.hidden = !off;
  }

  const presetStatus = el('p', { class: 'note', id: 'preset-status', role: 'status' });
  const file = el('input', { type: 'file', accept: '.json,application/json', id: 'preset-file', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data?.app !== 'building-generator' || typeof data.config !== 'object') throw new Error('not a Building Generator preset');
      const locks = Object.fromEntries(GROUPS.map((g) => [g.id, Boolean(data.locks?.[g.id])]));
      load(sanitizeConfig(data.config), data.locks ? locks : null);
      presetStatus.textContent = `Loaded ${f.name}`;
    } catch (e) {
      presetStatus.textContent = `Could not load ${f.name}: ${e.message}`;
    }
  });

  refresh();
  return [
    { id: 'export', label: 'Export', body: [
      select('ex-format', 'Format', Object.entries(FORMATS).map(([k, f]) => [k, f.label]), 'format'),
      drops,
      el('p', { class: 'note' }, 'FBX is not offered: three.js has no FBX writer, and a home-made one could not be verified in Unity. Use GLB (Blender and Unreal read it; Unity needs the glTFast package).'),
      select('ex-units', 'Scale units', Object.entries(UNITS).map(([k, u]) => [k, u.label]), 'units'),
      select('ex-up', 'Up axis', [['y', 'Y-up (three.js, Unity)'], ['z', 'Z-up (Blender, Unreal, CAD)']], 'up'),
      hint,
      check('pivot', 'Pivot at base centre'),
      check('merge', 'Merge by material'),
      check('bake', 'Bake textures'),
      check('lods', 'LOD0, 1, 2'),
      check('collision', 'Collision mesh'),
      el('p', { class: 'note' }, 'Bake writes one tiling image per material with its colour included; off exports plain colours. LOD exports always include the collision mesh. With a basement, the pivot stays at ground level.'),
      one,
      el('div', { class: 'row' }, el('label', { htmlFor: 'batch-count' }, 'Batch size'), count),
      batch,
      el('p', { class: 'note' }, 'Batch makes random variations; locked groups keep your settings.'),
      status,
    ] },
    { id: 'presets', label: 'Presets', body: [
      el('div', { class: 'bar' },
        el('button', { type: 'button', id: 'preset-save', onclick: () => {
          const c = getConfig();
          download(new TextEncoder().encode(JSON.stringify({ app: 'building-generator', version: 1, config: c, locks: getLocks() }, null, 2)), `preset_${c.style.preset}_${c.seed}.json`);
        } }, 'Save preset'),
        el('button', { type: 'button', onclick: () => file.click() }, 'Load preset')),
      file, presetStatus,
    ] },
  ];
}
