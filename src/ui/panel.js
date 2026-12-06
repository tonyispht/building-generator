// Settings panel generated from the core schema.
import { GROUPS } from '../core/index.js';
import { el } from './dom.js';

const OPEN_BY_DEFAULT = ['style', 'footprint'];

export function createPanel(root, { onChange, extraGroups = [], groupHeader = () => null }) {
  const controls = [];
  const sections = [];

  const section = (id, label, body, header) => {
    const details = el('details', { class: 'group', id: `group-${id}`, open: OPEN_BY_DEFAULT.includes(id) },
      el('summary', {}, el('span', {}, label), header), el('div', { class: 'body' }, body));
    sections.push(details);
    root.append(details);
  };

  function control(group, p) {
    const id = `${group.id}-${p.key}`;
    const emit = (value, commit) => onChange(group.id, p.key, value, commit);
    let input, readout, sync;
    if (p.type === 'range') {
      input = el('input', { id, type: 'range', min: p.min, max: p.max, step: p.step });
      readout = el('input', { class: 'num', type: 'number', min: p.min, max: p.max, step: p.step, 'aria-label': `${p.label} value` });
      input.addEventListener('input', () => { readout.value = input.value; emit(Number(input.value), false); });
      input.addEventListener('change', () => emit(Number(input.value), true));
      readout.addEventListener('change', () => emit(Number(readout.value), true));
      sync = (v) => { input.value = v; if (document.activeElement !== readout) readout.value = v; };
    } else if (p.type === 'select') {
      input = el('select', { id }, p.options.map(([value, text]) => el('option', { value }, text)));
      input.addEventListener('change', () => emit(input.value, true));
      sync = (v, cfg) => {
        input.value = v;
        const ok = p.allowed?.(cfg);
        for (const o of input.options) o.disabled = Boolean(ok) && !ok.includes(o.value);
      };
    } else if (p.type === 'toggle') {
      input = el('input', { id, type: 'checkbox' });
      input.addEventListener('change', () => emit(input.checked, true));
      sync = (v) => { input.checked = v; };
    } else if (p.type === 'color') {
      input = el('input', { id, type: 'color' });
      input.addEventListener('input', () => emit(input.value, false));
      input.addEventListener('change', () => emit(input.value, true));
      sync = (v) => { input.value = v; };
    } else if (p.type === 'number') {
      input = el('input', { id, type: 'number', min: p.min, max: p.max, step: p.step, inputMode: 'numeric' });
      input.addEventListener('change', () => emit(Number(input.value), true));
      sync = (v) => { if (document.activeElement !== input) input.value = v; };
    } else {
      input = el('input', { id, type: 'text', maxLength: p.max || 40 });
      input.addEventListener('change', () => emit(input.value, true));
      sync = (v) => { if (document.activeElement !== input) input.value = v; };
    }
    const row = el('div', { class: `row row-${p.type}` }, el('label', { htmlFor: id }, p.label), input, readout);
    controls.push({ group, p, row, sync });
    return row;
  }

  for (const g of GROUPS) section(g.id, g.label, g.params.map((p) => control(g, p)), groupHeader(g));
  for (const extra of extraGroups) section(extra.id, extra.label, extra.body, null);

  return {
    update(cfg) {
      for (const { group, p, row, sync } of controls) {
        row.hidden = p.when ? !p.when(cfg) : false;
        sync(cfg[group.id][p.key], cfg);
      }
    },
  };
}
