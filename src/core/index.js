// Public API of the generator. Import this from a larger asset suite; it never touches the DOM.
export { generateBuilding, generateShell, disposeBuilding } from './generate.js';
export { GROUPS, ROOFS_FOR_SHAPE, defaultConfig, sanitizeConfig, applyPalette, groupById, defaultLocks } from './schema.js';
export { meshStats } from './mesh.js';
export { PALETTES } from './palettes.js';
export { STYLES } from './styles.js';
export { randomizeConfig, applyStyle } from './randomize.js';
