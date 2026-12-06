import './ui/style.css';
import { generateBuilding, defaultConfig, sanitizeConfig, applyPalette, applyStyle, randomizeConfig, defaultLocks } from './core/index.js';
import { createViewer } from './ui/viewer.js';
import { createPanel } from './ui/panel.js';
import { createHistory } from './ui/history.js';
import { exportGroups, DEMO, STORE_URL } from './ui/export-panel.js';
import { el } from './ui/dom.js';

const $ = (id) => document.getElementById(id);
const viewer = createViewer($('view'));
let config = applyStyle(defaultConfig(), 'suburban');
const locks = defaultLocks();
const history = createHistory(config);
const lockButtons = new Map();
let current = null;
let queued = false;

function rebuild() {
  try {
    const next = generateBuilding(config);
    viewer.setBuilding(next.group);
    current?.dispose();
    current = next;
    showStats(next);
  } catch (e) {
    console.error(e);
    $('warnings').replaceChildren(el('p', {}, `Could not build this combination: ${e.message}. Undo to go back.`));
  }
}

function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; rebuild(); });
}

function showStats({ stats, warnings }) {
  const n = (v) => Math.round(v).toLocaleString('en-US');
  const m = (v) => v.toFixed(1);
  $('stats').replaceChildren(
    ...[['Triangles', n(stats.triangles)], ['Vertices', n(stats.vertices)], ['Materials', stats.materials],
      ['Size W × H × D', `${m(stats.size.x)} × ${m(stats.size.y)} × ${m(stats.size.z)} m`]]
      .map(([k, v]) => el('div', {}, el('span', {}, k), el('b', {}, String(v)))));
  $('warnings').replaceChildren(...warnings.map((w) => el('p', {}, w)));
}

// `commit` is false while a slider is being dragged, so one drag is one undo step.
function setConfig(next, commit = true) {
  config = sanitizeConfig(next);
  if (commit) history.push(config);
  sync();
  schedule();
}

function sync() {
  panel.update(config);
  seedInput.value = config.seed;
  undoButton.disabled = !history.canUndo;
  redoButton.disabled = !history.canRedo;
}

function travel(step) {
  const state = history[step]();
  if (!state) return;
  config = state;
  sync();
  schedule();
}

function setLock(id, value) {
  locks[id] = value;
  const button = lockButtons.get(id);
  button.setAttribute('aria-pressed', String(value));
  button.textContent = value ? '🔒 Locked' : '🔓 Lock';
}

const panel = createPanel($('groups'), {
  onChange(group, key, value, commit) {
    if (group === 'style') return setConfig(applyStyle(config, value, locks));
    if (group === 'materials' && key === 'palette') return setConfig(applyPalette(config, value));
    setConfig({ ...config, [group]: { ...config[group], [key]: value } }, commit);
  },
  groupHeader(group) {
    const button = el('button', { type: 'button', class: 'lock', title: 'Locked groups are left alone by Randomize',
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); setLock(group.id, !locks[group.id]); } });
    lockButtons.set(group.id, button);
    setLock(group.id, locks[group.id]);
    return button;
  },
  extraGroups: exportGroups({
    getConfig: () => config,
    getLocks: () => ({ ...locks }),
    load(next, nextLocks) {
      if (nextLocks) for (const [id, v] of Object.entries(nextLocks)) setLock(id, v);
      setConfig(next);
      viewer.frame();
    },
  }),
});

const toggle = (key, label) => {
  const b = el('button', { type: 'button', 'aria-pressed': String(viewer.opts[key]), onclick: () => {
    viewer.set(key, !viewer.opts[key]);
    b.setAttribute('aria-pressed', String(viewer.opts[key]));
  } }, label);
  return b;
};
$('preview-bar').append(
  toggle('wireframe', 'Wireframe'), toggle('grid', 'Grid'), toggle('figure', '1.8 m figure'), toggle('night', 'Night'),
  el('button', { type: 'button', onclick: () => viewer.frame() }, 'Reset camera'));

const seedInput = el('input', { id: 'seed', type: 'number', min: 0, max: 999999999, inputMode: 'numeric', 'aria-label': 'Seed',
  title: 'The same seed and locked groups always give the same building',
  onchange: () => setConfig(randomizeConfig(config, locks, Math.abs(Math.floor(Number(seedInput.value))) || 0)) });
const undoButton = el('button', { type: 'button', id: 'undo', title: 'Undo (Ctrl+Z)', onclick: () => travel('undo') }, '↶ Undo');
const redoButton = el('button', { type: 'button', id: 'redo', title: 'Redo (Ctrl+Shift+Z)', onclick: () => travel('redo') }, '↷ Redo');
$('toolbar').append(el('h1', {}, 'Building Generator'),
  el('div', { class: 'bar' }, el('label', { htmlFor: 'seed' }, 'Seed'), seedInput,
    el('button', { type: 'button', class: 'primary', id: 'randomize', onclick: () => setConfig(randomizeConfig(config, locks)) }, 'Randomize')),
  el('div', { class: 'bar' }, undoButton, redoButton));
if (DEMO) {
  $('toolbar').append(el('p', { class: 'note', id: 'demo-note' }, 'Demo: model downloads are off. ',
    el('a', { href: STORE_URL, target: '_blank', rel: 'noopener' }, 'Get the full version')));
}

window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.target.matches('input[type="text"], input[type="number"]')) return;
  const key = e.key.toLowerCase();
  if (key === 'z') { e.preventDefault(); travel(e.shiftKey ? 'redo' : 'undo'); }
  else if (key === 'y') { e.preventDefault(); travel('redo'); }
});

sync();
rebuild();
viewer.frame();

// handle for tests and the console
window.generator = {
  viewer, locks, setConfig,
  style: (id) => setConfig(applyStyle(config, id, locks)),
  get config() { return config; },
  set config(c) { setConfig(c); queued = false; rebuild(); },
  get result() { return current; },
};
