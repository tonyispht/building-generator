// Builds download-ready packages from configs. Uses the core; knows nothing about the UI.
import { zipSync, strToU8 } from 'fflate';
import { generateBuilding, randomizeConfig, meshStats } from '../core/index.js';
import { exportMatrix, prepareModel, disposeModel } from './prepare.js';
import { writeFormat, FORMATS } from './formats.js';
import loaderExample from './load-example.js?raw';

export { FORMATS };
export { UNITS } from './prepare.js';

export const DEFAULT_EXPORT = { format: 'glb', units: 'm', up: 'y', pivot: true, merge: true, bake: true, lods: false, collision: false };

export const baseName = (config) => `building_${config.style.preset}_${config.seed}`;

/** All files for one building. `folder` prefixes the paths inside a zip. */
async function buildingFiles(config, options, name) {
  const result = generateBuilding(config, { merge: options.merge });
  const files = [];
  const info = { name, seed: result.config.seed, config: result.config, warnings: result.warnings, size_m: result.stats.size, files: [] };
  try {
    const lods = options.lods ? result.lods() : [result];
    const matrix = exportMatrix(lods[0].group, options);
    const parts = lods.map((l, i) => ({ group: l.group, name: options.lods ? `${name}_LOD${i}` : name, bake: options.bake }));
    let collision = null;
    if (options.collision || options.lods) {
      collision = result.collision();
      parts.push({ group: collision, name: `${name}_collision`, bake: false });
    }
    for (const part of parts) {
      const model = prepareModel(part.group, matrix, { bake: part.bake });
      const written = await writeFormat(options.format, model, part.name, options);
      files.push(...written);
      info.files.push({ file: written[0].name, ...(({ triangles, vertices, materials }) => ({ triangles, vertices, materials }))(meshStats(part.group)) });
      disposeModel(model);
    }
    collision?.traverse((o) => o.isMesh && o.geometry.dispose());
  } finally {
    result.dispose();
  }
  return { files, info };
}

const zip = (files) => zipSync(Object.fromEntries(files.map((f) => [f.name, f.data])), { level: 6 });

/** @returns { filename, data } - a single file where possible, otherwise a zip. */
export async function exportBuilding(config, options) {
  const o = { ...DEFAULT_EXPORT, ...options };
  const name = baseName(config);
  const { files, info } = await buildingFiles(config, o, name);
  if (files.length === 1) return { filename: files[0].name, data: files[0].data, info };
  files.push({ name: 'manifest.json', data: strToU8(JSON.stringify(info, null, 2)) });
  if (o.lods && (o.format === 'glb' || o.format === 'gltf')) {
    files.push({ name: 'load-example.js', data: strToU8(loaderExample.replaceAll('NAME', name).replaceAll('.glb', `.${o.format}`)) });
  }
  return { filename: `${name}_${o.format}.zip`, data: zip(files), info };
}

/** `count` random variations of the current building (locked groups stay put), as one zip. */
export async function exportBatch(config, locks, count, options, { startSeed = Math.floor(Math.random() * 1e6), onProgress } = {}) {
  const o = { ...DEFAULT_EXPORT, ...options };
  const files = [], manifest = [];
  for (let i = 0; i < count; i++) {
    const variation = randomizeConfig(config, locks, startSeed + i);
    const name = `${String(i + 1).padStart(String(count).length, '0')}_${baseName(variation)}`;
    const { files: own, info } = await buildingFiles(variation, o, name);
    files.push(...own.map((f) => ({ name: `${name}/${f.name}`, data: f.data })));
    manifest.push(info);
    onProgress?.(i + 1, count);
    await new Promise((r) => setTimeout(r, 0)); // let the page paint
  }
  files.push({ name: 'manifest.json', data: strToU8(JSON.stringify(manifest, null, 2)) });
  return { filename: `buildings_batch_${count}_${o.format}.zip`, data: zip(files), manifest };
}
