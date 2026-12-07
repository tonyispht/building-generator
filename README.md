# Building Generator

Procedural 3D buildings for games, made entirely in the browser. Vite, vanilla JavaScript and Three.js. No backend, no external models or textures.

- **Try the demo:** https://tonyispht.github.io/building-generator/ (model downloads are off)
- **Walk around in it:** https://tonyispht.github.io/building-generator/city/ (an endless city made by the generator)
- **Get it ready to run offline ($10):** https://tonyispht.itch.io/building-generator
- **Or build it yourself** from this source, as below. A normal build is the full app.

Free to build and use, not to resell. The models you make are yours. See [LICENSE.txt](LICENSE.txt).

## Run it

Needs Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev        # open the address it prints, usually http://localhost:5173
```

On a phone on the same Wi-Fi: `npm run dev -- --host`, then open the "Network" address.

To make a static build for any web host:

```bash
npm run build      # output in dist/
npm run preview    # serve that build locally
```

Opening `dist/index.html` straight from disk does not work. Browsers block module scripts on `file://`.

## Using it

- **Preview:** drag to orbit, right-drag to pan, wheel to zoom. On touch: one finger orbits, two fingers pan and pinch.
- **Randomize** changes every unlocked group. Interior and Complexity start locked.
- **Seed:** the same seed with the same locked settings always gives the same building.
- **Undo / redo:** buttons, or Ctrl+Z and Ctrl+Shift+Z.
- **Triangle budget:** detail is stripped in steps until the model fits, and a note says what was removed. If it cannot fit, the note gives the lowest count reached.
- **Presets:** save and load the whole setup, including locks, as JSON.

Some settings only appear when they apply (door placement needs 2+ doors, wing thickness needs a winged footprint). Roof types that do not work on a footprint are greyed out.

## Export

| Format | Keeps | Drops |
|---|---|---|
| GLB / glTF | meshes, UVs, textures, colours, weathering, glass, window glow | nearly nothing |
| OBJ + MTL (zip) | meshes, UVs, textures, material colours | weathering, roughness, metalness, double-sided glass, units |
| PLY | meshes, UVs, one colour per vertex | texture images, materials, transparency, part names |
| STL | triangles only | colour, textures, materials, UVs, parts |
| USDZ | meshes, UVs, textures, materials | double-sided glass; most viewers ignore the weathering |

**FBX is left out.** Three.js has no FBX writer, and a hand-written one could not be verified in Unity. For Unity, use GLB with the glTFast package.

- **Bake textures:** one repeating image per material with the colour included. Off exports plain colours.
- **Pivot:** centre of the base at ground level. A basement sits below zero.
- **glTF with Z-up or non-metre units** breaks the glTF spec, and the UI warns about it. Leave glTF at metres and Y-up.
- **STL** is not guaranteed watertight, so repair it before 3D printing.
- **LOD export:** LOD0, LOD1, LOD2, a collision file, `manifest.json` and (for glTF) `load-example.js`. LOD1 and LOD2 are exterior shells with no interior.
- **Batch:** up to 100 random variations in one zip, one folder each. Locked groups keep your settings.

### In three.js

The LOD zip includes `load-example.js`:

```js
const { lod, world } = await loadBuilding(scene, './buildings/');
// lod: THREE.LOD, already added to the scene
// world: Octree for capsule collision
```

The collision file is a set of convex meshes named `COL_wall_001`, `COL_stair_001` and so on. Use them together as a triangle collider (Octree, three-mesh-bvh), or make one convex hull per mesh (Rapier, cannon-es). Doorways are open and windows are solid. With the interior off, the building is a closed block.

For a building with a basement, cut your terrain away under it, or the ground will block the stairs down.

## Drop the generator into another project

`src/core/` has no UI or DOM code. It needs only `three`.

```js
import { generateBuilding, defaultConfig, applyStyle, randomizeConfig } from './core/index.js';

const config = applyStyle(defaultConfig(), 'medieval');
config.floors.count = 3;

const building = generateBuilding(config);   // { merge: false } keeps separate named parts
scene.add(building.group);
building.stats;        // { triangles, vertices, materials, size }
building.warnings;     // e.g. "too small for stairs"
building.collision();  // THREE.Group of convex pieces
building.lods();       // [lod0, lod1, lod2], each with .group
building.dispose();    // free geometry, materials and textures

const variation = randomizeConfig(config, { footprint: true }, 42);  // locks, seed
```

- `GROUPS` describes every setting (type, range, options), so another UI can be generated from it.
- `sanitizeConfig` turns any input, such as a hand-edited preset, into a valid config.
- `src/export/` turns configs into files with `exportBuilding` and `exportBatch`. It uses a canvas, so it needs a browser, and a bundler that supports Vite's `?raw` import.

## Layout

```
src/core/     the generator (no DOM)
src/export/   file writers, LOD packaging, batch zip
src/ui/       preview and settings panel
test/         automated checks
```

## Tests

```bash
npm test      # geometry, every setting, styles, budgets, LODs, walking the stairs
```

The browser and file checks also need Python:

```bash
pip install playwright bpy usd-core pillow && playwright install chromium
npm run dev                        # leave running in another terminal
python3 test/e2e_ui.py             # mouse, keyboard, emulated touch
python3 test/e2e_export.py         # downloads every format through the UI
python3 test/verify_blender.py     # re-opens them in Blender (run before the next three)
python3 test/verify_three.py       # re-opens them with the three.js loaders
node test/validate.mjs             # Khronos glTF validator
python3 test/verify_usd.py         # Pixar USD library and USDZ alignment
```

## Not tested

- Unity, Unreal and Godot imports.
- USDZ in Apple Quick Look on a real iPhone or iPad.
- A real phone. Touch was tested in an emulated mobile browser.
- Frame rate on low-end hardware. The largest setting (20 floors, 40 × 40 m, Ultra) is about 330,000 triangles and takes a few seconds to build.
- Heavily damaged "ruins" interiors can have missing floors, so not every upper floor is reachable.

## Endless City demo

`city/` is a first-person demo built on `src/core/`: an endless city where every building comes from the generator, with walkable interiors, day and night, fog, shadows, a city-type picker and full screen.

```bash
npm run build:city            # one self-contained file: dist-city/index.html
node city/walk-test.mjs 100   # a robot walks through doors and climbs stairs
node city/floor-test.mjs      # floor edges are visible from the stairwells
```

Left thumb walks and right thumb looks. On a keyboard: WASD, Shift to run, drag to look.
