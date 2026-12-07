import { buildFull, buildShell } from './builder.js';
import { gridData } from './collision.js';
import { texturePixels, TILE_METRES } from '../src/core/textures.js';

const buffers = (o) => Object.values(o).filter(ArrayBuffer.isView).map((a) => a.buffer);

onmessage = ({ data: { id, kind, config } }) => {
  try {
    if (kind === 'textures') {
      const out = {};
      for (const name of Object.keys(TILE_METRES)) out[name] = texturePixels(name).slice();
      postMessage({ id, result: out }, buffers(out));
    } else if (kind === 'shell') {
      const r = buildShell(config);
      postMessage({ id, result: r }, buffers(r));
    } else {
      const { meshes, collision, info } = buildFull(config);
      const grid = gridData(collision);
      postMessage({ id, result: { meshes, collision, grid, info } }, [collision.buffer, ...buffers(grid), ...meshes.flatMap(buffers)]);
    }
  } catch (e) {
    postMessage({ id, error: String(e?.stack || e) });
  }
};
