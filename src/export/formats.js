// One writer per format. Each takes a prepared model and returns [{ name, data }].
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate';
import { encodePNG } from './png.js';
import { color, averageBrightness } from './prepare.js';

export const FORMATS = {
  glb: {
    label: 'GLB (binary glTF)',
    drops: 'Drops almost nothing: meshes, UVs, textures, colours, weathering, glass transparency and window glow all survive. Preview lights and sky are not part of the model.',
    metresOnly: true,
  },
  gltf: {
    label: 'glTF (JSON, self-contained)',
    drops: 'Keeps the same data as GLB. Buffers and images are embedded as text, so files are about a third larger.',
    metresOnly: true,
  },
  obj: {
    label: 'OBJ + MTL (zip)',
    drops: 'Drops weathering (vertex colours), roughness, metalness and the double-sided flag on glass (panes may only show from outside). With bake off, plain colours can look lighter in Blender than in three.js. Window glow is written as Ke, which many tools ignore. No units are stored in the file.',
  },
  stl: {
    label: 'STL (shape only)',
    drops: 'STL has no colour, no textures, no materials, no UVs and no separate parts: it is bare triangles. Meant for 3D printing and blockouts; walls and roofs are not guaranteed watertight.',
  },
  ply: {
    label: 'PLY (vertex colours)',
    drops: 'Drops texture images, materials, glass transparency, glow and part names. Each vertex keeps one flat colour (including weathering); UVs are kept.',
  },
  usdz: {
    label: 'USDZ (AR / Apple)',
    drops: 'Drops the double-sided flag on glass (panes only show from outside). Weathering is stored as display colour, which most viewers ignore in favour of the material.',
  },
};

function withCanvasTextures(model) {
  // the three.js glTF and USDZ writers want drawable images rather than raw pixels
  for (const t of model.textures) {
    const canvas = document.createElement('canvas');
    canvas.width = t.width;
    canvas.height = t.height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(t.pixels), t.width, t.height), 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.name = t.name;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    t.material.map = texture;
  }
}

// userData holds a reference to the source material; writers must not serialise it
const strip = (group) => group.traverse((o) => { if (o.isMesh) delete o.material.userData.source; });

async function gltf(model, name, binary) {
  withCanvasTextures(model);
  strip(model.group);
  const out = await new GLTFExporter().parseAsync(model.group, { binary, onlyVisible: false });
  const data = binary ? new Uint8Array(out) : strToU8(JSON.stringify(out));
  return [{ name: `${name}.${binary ? 'glb' : 'gltf'}`, data }];
}

const num = (v) => {
  const r = Math.round(v * 1e5) / 1e5;
  return Object.is(r, -0) ? 0 : r;
};

function obj(model, name, { bake = true } = {}) {
  const lines = [`# Building Generator`, `mtllib ${name}.mtl`];
  const mats = new Map();
  let v = 1;
  for (const mesh of model.group.children) {
    const { position, normal, uv } = mesh.geometry.attributes;
    const index = mesh.geometry.index.array;
    const m = mesh.material;
    mats.set(m.name, m);
    lines.push(`o ${mesh.name}`);
    for (let i = 0; i < position.count; i++) lines.push(`v ${num(position.getX(i))} ${num(position.getY(i))} ${num(position.getZ(i))}`);
    if (uv) for (let i = 0; i < uv.count; i++) lines.push(`vt ${num(uv.getX(i))} ${num(1 - uv.getY(i))}`);
    for (let i = 0; i < normal.count; i++) lines.push(`vn ${num(normal.getX(i))} ${num(normal.getY(i))} ${num(normal.getZ(i))}`);
    lines.push(`usemtl ${m.name}`);
    for (let i = 0; i < index.length; i += 3) {
      lines.push(`f ${[0, 1, 2].map((k) => { const n = index[i + k] + v; return uv ? `${n}/${n}/${n}` : `${n}//${n}`; }).join(' ')}`);
    }
    v += position.count;
  }

  const files = [];
  const mtl = ['# Building Generator'];
  for (const m of mats.values()) {
    const c = m.color.clone().convertLinearToSRGB();
    let t = model.textures.find((x) => x.material === m);
    // Apps disagree on whether Kd is linear or sRGB (three.js and Blender differ), images don't:
    // when baking, plain colours become small swatch textures too.
    if (!t && bake) {
      const pixels = new Uint8Array(64);
      for (let i = 0; i < 64; i += 4) pixels.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i);
      t = { name: `${m.name}_colour`, pixels, width: 4, height: 4 };
      c.setRGB(1, 1, 1);
    }
    mtl.push(`newmtl ${m.name}`, `Kd ${num(c.r)} ${num(c.g)} ${num(c.b)}`, 'Ks 0 0 0', `d ${num(m.transparent ? m.opacity : 1)}`, 'illum 2');
    if (m.emissive?.getHex()) {
      const e = m.emissive.clone().convertLinearToSRGB();
      mtl.push(`Ke ${num(e.r)} ${num(e.g)} ${num(e.b)}`);
    }
    if (t) {
      mtl.push(`map_Kd textures/${t.name}.png`);
      files.push({ name: `textures/${t.name}.png`, data: encodePNG(t.pixels, t.width, t.height) });
    }
    mtl.push('');
  }
  return [{ name: `${name}.obj`, data: strToU8(`${lines.join('\n')}\n`) }, { name: `${name}.mtl`, data: strToU8(mtl.join('\n')) }, ...files];
}

function stl(model, name) {
  const view = new STLExporter().parse(model.group, { binary: true });
  return [{ name: `${name}.stl`, data: new Uint8Array(view.buffer) }];
}

function ply(model, name) {
  const meshes = model.group.children;
  const vertices = meshes.reduce((s, m) => s + m.geometry.attributes.position.count, 0);
  const faces = meshes.reduce((s, m) => s + m.geometry.index.count / 3, 0);
  const header = ['ply', 'format binary_little_endian 1.0', 'comment Building Generator', `element vertex ${vertices}`,
    ...['x', 'y', 'z', 'nx', 'ny', 'nz', 's', 't'].map((p) => `property float ${p}`),
    ...['red', 'green', 'blue'].map((p) => `property uchar ${p}`),
    `element face ${faces}`, 'property list uchar int vertex_indices', 'end_header', ''].join('\n');
  const head = strToU8(header);
  const out = new Uint8Array(head.length + vertices * 35 + faces * 13);
  out.set(head);
  const view = new DataView(out.buffer);
  let o = head.length;
  const f = (v) => { view.setFloat32(o, v, true); o += 4; };
  for (const mesh of meshes) {
    const { position, normal, uv, color: shade } = mesh.geometry.attributes;
    const source = mesh.material.userData.source || mesh.material;
    const k = averageBrightness(source.map);
    const base = source.color;
    for (let i = 0; i < position.count; i++) {
      f(position.getX(i)); f(position.getY(i)); f(position.getZ(i));
      f(normal.getX(i)); f(normal.getY(i)); f(normal.getZ(i));
      f(uv ? uv.getX(i) : 0); f(uv ? 1 - uv.getY(i) : 0);
      const s = shade ? shade.getX(i) : 1;
      for (const c of [base.r, base.g, base.b]) view.setUint8(o++, Math.round(Math.min(1, color.toSRGB(c * k * s)) * 255));
    }
  }
  let offset = 0;
  for (const mesh of meshes) {
    const index = mesh.geometry.index.array;
    for (let i = 0; i < index.length; i += 3) {
      view.setUint8(o++, 3);
      for (let k = 0; k < 3; k++) { view.setInt32(o, index[i + k] + offset, true); o += 4; }
    }
    offset += mesh.geometry.attributes.position.count;
  }
  return [{ name: `${name}.ply`, data: out }];
}

// USDZ is an uncompressed zip whose file data must start on 64-byte boundaries.
function alignedZip(files) {
  const entries = {};
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const start = offset + 30 + strToU8(name).length;
    let pad = (64 - (start % 64)) % 64;
    if (pad > 0 && pad < 4) pad += 64;
    entries[name] = pad ? [data, { level: 0, extra: { 0x1986: new Uint8Array(pad - 4) } }] : [data, { level: 0 }];
    offset = start + pad + data.length;
  }
  return zipSync(entries, { level: 0 });
}

async function usdz(model, name, { units, up }) {
  withCanvasTextures(model);
  strip(model.group);
  // USD has no per-material double-sided switch in this writer
  model.group.traverse((o) => { if (o.isMesh) o.material.side = THREE.FrontSide; });
  const raw = await new USDZExporter().parseAsync(model.group, { maxTextureSize: 1024 });
  const files = unzipSync(new Uint8Array(raw));
  // the three.js writer always declares metres and Y-up; make the header tell the truth
  const metres = { m: '1', cm: '0.01', mm: '0.001', ft: '0.3048', in: '0.0254' }[units];
  for (const [file, data] of Object.entries(files)) {
    if (!file.endsWith('.usda')) continue;
    files[file] = strToU8(strFromU8(data).replace('metersPerUnit = 1\n', `metersPerUnit = ${metres}\n`).replace('upAxis = "Y"', `upAxis = "${up.toUpperCase()}"`));
  }
  return [{ name: `${name}.usdz`, data: alignedZip(files) }];
}

export function writeFormat(format, model, name, options) {
  switch (format) {
    case 'glb': return gltf(model, name, true);
    case 'gltf': return gltf(model, name, false);
    case 'obj': return obj(model, name, options);
    case 'stl': return stl(model, name);
    case 'ply': return ply(model, name);
    case 'usdz': return usdz(model, name, options);
    default: throw new Error(`Unknown format ${format}`);
  }
}
