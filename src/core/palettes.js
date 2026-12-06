const P = (id, label, wall, roof, trim, glass, door, accent, base) => ({ id, label, wall, roof, trim, glass, door, accent, base });

export const PALETTES = [
  P('terracotta', 'Terracotta cottage', '#e4d3b0', '#a04b33', '#5a4332', '#6f9bb5', '#6b4327', '#3f6b5a', '#8f8a80'),
  P('slate', 'Slate and cream', '#efe8da', '#4a5663', '#f6f3ec', '#7fa6c2', '#2f4858', '#33566e', '#7d7a75'),
  P('concrete', 'Modern concrete', '#d6d4cf', '#55585c', '#2c2f33', '#7fb4d1', '#33363a', '#d9822b', '#85857f'),
  P('timber', 'Medieval timber', '#e9ddc3', '#7a4a2e', '#3d2a1c', '#8aa39a', '#4e321e', '#7c2f2a', '#8d857a'),
  P('arcane', 'Fantasy violet', '#d9d0e8', '#5b3f8f', '#c9a44c', '#8fe0e6', '#4a2f5e', '#2f8f8a', '#6f6880'),
  P('neon', 'Sci-fi steel', '#aab4bf', '#3b4450', '#262d36', '#52d6ff', '#3a4552', '#2ee6c4', '#59626c'),
  P('foundry', 'Industrial brick', '#9c4f3b', '#4d4a47', '#2f2c2a', '#9ab0b5', '#3f4a46', '#d1a12c', '#6f6a64'),
  P('suburb', 'Suburban blue', '#8fb0c4', '#3d3f45', '#f4f4f0', '#86a8c4', '#8c2f2a', '#f4f4f0', '#a39d93'),
  P('frontier', 'Frontier wood', '#b5834f', '#6a4a32', '#e8d9b5', '#8fa6a6', '#5a3820', '#8f2f24', '#7a6a55'),
  P('mossy', 'Mossy ruin', '#a8a591', '#6b5b47', '#5c584a', '#6d7f78', '#4b3b29', '#59684a', '#75735f'),
];

export const WALL_TEXTURES = [['none', 'None'], ['plaster', 'Plaster'], ['brick', 'Brick'], ['stone', 'Stone blocks'], ['planks', 'Vertical planks'], ['siding', 'Lap siding'], ['concrete', 'Concrete'], ['panels', 'Metal panels'], ['corrugated', 'Corrugated metal']];
export const ROOF_TEXTURES = [['none', 'None'], ['shingles', 'Shingles'], ['tiles', 'Clay tiles'], ['slate', 'Slate'], ['thatch', 'Thatch'], ['corrugated', 'Corrugated metal'], ['concrete', 'Concrete'], ['panels', 'Metal panels']];
export const BASE_TEXTURES = [['none', 'None'], ['stone', 'Stone blocks'], ['brick', 'Brick'], ['concrete', 'Concrete']];
