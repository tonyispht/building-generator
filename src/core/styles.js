// A style is a coherent set of starting values plus the choices randomize may pick from.
const base = {
  floors: { setback: 0, basement: false },
  details: { balconies: 0, columns: 'none', chimneys: 0, chimneyType: 'brick', sign: 'none', signText: 'TAVERN', pipes: 0, vents: 0, railings: false, timber: false, crenellations: false, porch: false, falseFront: false, lights: false, antennas: 0, damage: 0, weathering: 0.15 },
};

const style = (label, set, vary) => ({
  label,
  set: Object.fromEntries(['floors', 'roof', 'windows', 'doors', 'materials', 'details'].map((g) => [g, { ...base[g], ...set[g] }])),
  vary,
});

const mat = (palette, wallTexture, roofTexture, baseTexture = 'stone') => ({ palette, wallTexture, roofTexture, baseTexture });

export const STYLES = {
  modern: style('Modern', {
    floors: { count: 3, height: 3.2, foundation: 0.2 },
    roof: { type: 'flat', overhang: 0.2, parapet: 0.5, pitch: 30 },
    windows: { shape: 'rect', width: 2, height: 1.9, sill: 0.5, spacing: 0.5, frame: 'thin', shutters: false, lighting: 'some' },
    doors: { style: 'glass', width: 1.8, height: 2.4, awning: 'flat', steps: true },
    materials: mat('concrete', 'concrete', 'concrete', 'concrete'),
    details: { balconies: 0.25, railings: true, vents: 3, weathering: 0.05 },
  }, { 'roof.type': ['flat'], 'floors.count': [2, 6], 'floors.setback': [0, 0, 0.8, 1.4], 'details.columns': ['none', 'none', 'front'], 'details.balconies': [0, 0.6], 'materials.palette': ['concrete', 'slate', 'neon'], 'materials.wallTexture': ['concrete', 'plaster', 'panels'], 'doors.style': ['glass', 'double'] }),
  medieval: style('Medieval', {
    floors: { count: 2, height: 2.8, foundation: 0.5 },
    roof: { type: 'gable', pitch: 48, overhang: 0.55, parapet: 0.9 },
    windows: { shape: 'rect', width: 0.8, height: 1.0, sill: 1.0, spacing: 1.2, frame: 'thick', shutters: true, lighting: 'some' },
    doors: { style: 'arched', width: 1.3, height: 2.3, awning: 'none', steps: true },
    materials: mat('timber', 'plaster', 'shingles'),
    details: { timber: true, chimneys: 1, sign: 'hanging', weathering: 0.35 },
  }, { 'roof.type': ['gable', 'gable', 'hip'], 'floors.count': [1, 3], 'details.chimneys': [1, 2], 'materials.roofTexture': ['shingles', 'thatch', 'tiles'], 'materials.palette': ['timber', 'terracotta'], 'details.sign': ['none', 'hanging'], 'windows.shape': ['rect', 'rect', 'arched'] }),
  fantasy: style('Fantasy', {
    floors: { count: 3, height: 3.2, foundation: 0.7 },
    roof: { type: 'spire', pitch: 58, overhang: 0.5, parapet: 0.8 },
    windows: { shape: 'pointed', width: 0.8, height: 1.6, sill: 0.8, spacing: 1.2, frame: 'thick', shutters: false, lighting: 'some' },
    doors: { style: 'arched', width: 1.6, height: 2.7, awning: 'none', steps: true },
    materials: mat('arcane', 'stone', 'slate'),
    details: { crenellations: true, columns: 'entrance', balconies: 0.15, weathering: 0.2 },
  }, { 'roof.type': ['spire', 'spire', 'dome', 'pyramid'], 'floors.count': [2, 5], 'floors.setback': [0, 0.5, 0.8], 'windows.shape': ['pointed', 'arched', 'round'], 'materials.palette': ['arcane', 'slate'], 'materials.wallTexture': ['stone', 'plaster'] }),
  scifi: style('Sci-fi', {
    floors: { count: 3, height: 3.4, foundation: 0.5, setback: 0.7 },
    roof: { type: 'dome', overhang: 0.3, parapet: 0.35, pitch: 30 },
    windows: { shape: 'hexagon', width: 1.4, height: 1.3, sill: 0.9, spacing: 0.9, frame: 'thick', shutters: false, lighting: 'some' },
    doors: { style: 'sliding', width: 1.8, height: 2.5, awning: 'flat', steps: true },
    materials: mat('neon', 'panels', 'panels', 'concrete'),
    details: { lights: true, antennas: 2, pipes: 0.2, vents: 3, railings: true, sign: 'neon', signText: 'DOCK 7', weathering: 0.05 },
  }, { 'roof.type': ['dome', 'flat'], 'floors.count': [2, 6], 'floors.setback': [0, 0.7, 1.2], 'windows.shape': ['hexagon', 'round', 'rect'], 'details.antennas': [1, 4] }),
  industrial: style('Industrial', {
    floors: { count: 2, height: 4, foundation: 0.3 },
    roof: { type: 'flat', overhang: 0.1, parapet: 0.8, pitch: 18 },
    windows: { shape: 'rect', width: 1.8, height: 2.2, sill: 1.0, spacing: 0.8, frame: 'thick', shutters: false, lighting: 'some' },
    doors: { style: 'double', width: 2.4, height: 3, awning: 'flat', steps: true },
    materials: mat('foundry', 'brick', 'corrugated', 'concrete'),
    details: { chimneys: 2, chimneyType: 'stack', pipes: 0.6, vents: 6, weathering: 0.5 },
  }, { 'roof.type': ['flat', 'flat', 'gable'], 'floors.count': [1, 3], 'details.chimneys': [1, 4], 'materials.wallTexture': ['brick', 'brick', 'corrugated'], 'windows.shape': ['rect', 'arched'] }),
  suburban: style('Suburban house', {
    floors: { count: 2, height: 2.8, foundation: 0.45 },
    roof: { type: 'gable', pitch: 33, overhang: 0.45, parapet: 0.4 },
    windows: { shape: 'rect', width: 1.1, height: 1.3, sill: 0.9, spacing: 1.4, frame: 'thick', shutters: true, lighting: 'some' },
    doors: { style: 'panel', width: 1.1, height: 2.3, awning: 'none', steps: true },
    materials: mat('suburb', 'siding', 'shingles', 'brick'),
    details: { porch: true, chimneys: 1, pipes: 0.15, weathering: 0.08 },
  }, { 'roof.type': ['gable', 'hip'], 'floors.count': [1, 2], 'materials.palette': ['suburb', 'slate', 'terracotta'], 'details.porch': [true, true, false], 'doors.awning': ['none', 'sloped'] }),
  western: style('Western', {
    floors: { count: 2, height: 3, foundation: 0.35 },
    roof: { type: 'gable', pitch: 25, overhang: 0.3, parapet: 0.5 },
    windows: { shape: 'rect', width: 0.9, height: 1.5, sill: 0.7, spacing: 1.2, frame: 'thick', shutters: false, lighting: 'some' },
    doors: { style: 'saloon', width: 1.5, height: 2.4, awning: 'none', steps: true },
    materials: mat('frontier', 'planks', 'planks', 'stone'),
    details: { porch: true, falseFront: true, sign: 'board', signText: 'SALOON', chimneys: 1, chimneyType: 'pipe', weathering: 0.4 },
  }, { 'floors.count': [1, 2], 'materials.wallTexture': ['planks', 'siding'], 'roof.type': ['gable', 'flat'], 'doors.style': ['saloon', 'double', 'panel'] }),
  ruins: style('Ruins', {
    floors: { count: 2, height: 3.4, foundation: 0.4 },
    roof: { type: 'gable', pitch: 40, overhang: 0.3, parapet: 0.6 },
    windows: { shape: 'arched', width: 1.0, height: 1.7, sill: 0.8, spacing: 1.3, frame: 'thick', shutters: false, lighting: 'dark' },
    doors: { style: 'arched', width: 1.6, height: 2.5, awning: 'none', steps: true },
    materials: mat('mossy', 'stone', 'slate'),
    details: { damage: 0.5, weathering: 0.85 },
  }, { 'floors.count': [1, 3], 'details.damage': [0.3, 0.7], 'windows.shape': ['arched', 'pointed', 'rect'], 'details.columns': ['none', 'front'], 'materials.wallTexture': ['stone', 'brick'] }),
};

