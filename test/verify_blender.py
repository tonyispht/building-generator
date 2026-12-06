"""Re-open every exported file in Blender (bpy) and check it against the generator's numbers."""
import json, shutil, sys, zipfile
from pathlib import Path
import bpy
from mathutils import Vector

OUT = Path('test/out/exports')
info = json.loads((OUT / 'info.json').read_text())
SCALE = {'m': 1, 'cm': 100, 'mm': 1000, 'ft': 3.280839895, 'in': 39.37007874}
stats = info['stats']
failures, rows, uvs = [], [], {}


def load(path, opts):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = path.suffix[1:]
    z = opts['up'] == 'z'
    p = str(path)
    if ext in ('glb', 'gltf'):
        bpy.ops.import_scene.gltf(filepath=p)
    elif ext == 'obj':
        bpy.ops.wm.obj_import(filepath=p, up_axis='Z' if z else 'Y', forward_axis='Y' if z else 'NEGATIVE_Z')
    elif ext == 'stl':
        bpy.ops.wm.stl_import(filepath=p)
    elif ext == 'ply':
        bpy.ops.wm.ply_import(filepath=p)
    elif ext == 'usdz':
        bpy.ops.wm.usd_import(filepath=p, apply_unit_conversion_scale=False)
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    lo = Vector(min(p[i] for p in pts) for i in range(3))
    hi = Vector(max(p[i] for p in pts) for i in range(3))
    tris = 0
    corners = set()
    for o in meshes:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        for t in o.data.loop_triangles:
            corners.add(frozenset(tuple(round(c, 3) for c in o.matrix_world @ o.data.vertices[i].co) for i in t.vertices))
    mats = {s.material.name for o in meshes for s in o.material_slots if s.material}
    images = [i for i in bpy.data.images if i.name != 'Render Result' and i.size[0] > 0]
    colors = any(len(o.data.color_attributes) for o in meshes)
    return dict(meshes=meshes, tris=tris, unique=len(corners), lo=lo, hi=hi, mats=mats, images=images, colors=colors, names=[o.name for o in meshes])


def uv_samples(meshes):
    """(rounded position, rounded normal) -> uv for wall faces, to compare formats."""
    out = {}
    for o in meshes:
        if not o.data.uv_layers:
            continue
        uv = o.data.uv_layers[0].data
        for poly in o.data.polygons:
            mat = o.material_slots[poly.material_index].material.name if o.material_slots else ''
            for li in poly.loop_indices:
                v = o.matrix_world @ o.data.vertices[o.data.loops[li].vertex_index].co
                out.setdefault(tuple(round(c, 2) for c in v), set()).add(tuple(round(c, 2) for c in uv[li].uv))
    return out


def check(ok, msg):
    if not ok:
        failures.append(msg)


def blender_dims(ext, up, r):
    """Return (width, depth, height, min_height, centre_x, centre_depth) as Blender sees the file."""
    d = r['hi'] - r['lo']
    c = (r['hi'] + r['lo']) / 2
    # glTF and USD importers convert Y-up themselves; OBJ is converted by our import settings
    converted = ext in ('glb', 'gltf', 'obj', 'usdz')
    if ext in ('glb', 'gltf') and up == 'z':
        return d.x, d.z, d.y, -r['hi'].y, c.x, c.z  # spec-breaking choice: lies on its side
    if converted or up == 'z':
        return d.x, d.y, d.z, r['lo'].z, c.x, c.y
    return d.x, d.z, d.y, r['lo'].y, c.x, c.z


for name, case in info['cases'].items():
    opts, path = case['options'], Path(case['file'])
    folder = path.parent / 'x'
    shutil.rmtree(folder, ignore_errors=True)
    if path.suffix == '.zip':
        zipfile.ZipFile(path).extractall(folder)
        files = sorted(p for p in folder.rglob('*') if p.suffix[1:] == opts['format'])
        manifests = list(folder.glob('manifest.json'))
        manifest = json.loads(manifests[0].read_text()) if manifests else None
    else:
        files, manifest = [path], None
    expected = {}
    if manifest:
        for entry in manifest if isinstance(manifest, list) else [manifest]:
            for f in entry['files']:
                expected[f['file']] = f['triangles']
    n_expected = len(expected) if manifest else 1
    check(len(files) == n_expected, f'{name}: {len(files)} files, expected {n_expected}')
    if name.startswith('batch'):
        check(len(manifest) == case['count'], f'{name}: manifest has {len(manifest)}')
        check(len({e['seed'] for e in manifest}) == case['count'], f'{name}: repeated seeds')
    if name.endswith('_lods'):
        t = [expected[f.name] for f in files if '_LOD' in f.name]
        check(len(t) == 3 and t[0] > t[1] > t[2], f'{name}: LOD triangles {t}')
        check(any('_collision' in f.name for f in files), f'{name}: no collision file')

    for f in files:
        try:
            r = load(f, opts)
        except Exception as e:
            failures.append(f'{name}/{f.name}: failed to open: {e}')
            continue
        label = f'{name}/{f.name}'
        want_tris = expected.get(f.name, stats['triangles'])
        collision = '_collision' in f.name
        # STL has one merged mesh, so Blender drops the contact faces that stacked collision solids share
        if collision and f.suffix == '.stl':
            glb = next(Path(info['cases']['glb_lods']['file']).parent.rglob('x/**/*_collision.glb'), None)
            keep = load(glb, info['cases']['glb_lods']['options'])
            want_tris = keep['unique']
            check(keep['tris'] == expected[f.name], f'{label}: GLB collision has {keep["tris"]} triangles')
            r = load(f, opts)
        check(r['tris'] == want_tris, f'{label}: {r["tris"]} triangles, expected {want_tris}')
        ext, s = f.suffix[1:], SCALE[opts['units']]
        w, d, h, base, cx, cd = blender_dims(ext, opts['up'], r)
        main = not collision and '_LOD1' not in f.name and '_LOD2' not in f.name and not name.startswith('batch')
        if main:
            size = stats['size']
            for got, want, what in ((w, size['x'], 'width'), (d, size['z'], 'depth'), (h, size['y'], 'height')):
                check(abs(got / s - want) < 0.02, f'{label}: {what} {got / s:.2f} m, expected {want:.2f}')
            if opts['pivot']:
                check(abs(base / s) < 0.02 and abs(cx / s) < 0.02 and abs(cd / s) < 0.02, f'{label}: pivot off: base {base / s:.2f}, centre {cx / s:.2f},{cd / s:.2f}')
        if not collision and ext in ('glb', 'gltf', 'obj', 'usdz'):
            check(len(r['mats']) >= 5, f'{label}: only {len(r["mats"])} materials')
            if opts['bake']:
                check(len(r['images']) >= 4, f'{label}: {len(r["images"])} textures loaded')
            else:
                check(len(r['images']) == 0, f'{label}: has textures with bake off')
        if main and ext in ('glb', 'gltf', 'ply'):
            check(r['colors'], f'{label}: vertex colours missing')
        if not opts['merge']:
            check(len(r['meshes']) > 25, f'{label}: only {len(r["meshes"])} objects when unmerged')
        if name in ('glb', 'obj', 'ply', 'usdz'):
            # bring every format into the same space before comparing UVs
            if ext in ('ply', 'usdz') and opts['up'] == 'y':
                for o in r['meshes']:
                    from mathutils import Matrix
                    import math
                    if ext == 'ply':
                        o.matrix_world = Matrix.Rotation(math.pi / 2, 4, 'X') @ o.matrix_world
                bpy.context.view_layer.update()
            uvs[ext] = uv_samples(r['meshes']) if ext != 'ply' else None
            if ext == 'ply':
                attrs = r['meshes'][0].data.uv_layers
                check(len(attrs) == 1, f'{label}: PLY lost UVs')
                uvs[ext] = uv_samples(r['meshes'])
        rows.append(f'{name:16s} {f.name[:48]:48s} tris={r["tris"]:6d} objs={len(r["meshes"]):3d} mats={len(r["mats"]):2d} tex={len(r["images"]):2d} WxDxH={w/s:.2f}x{d/s:.2f}x{h/s:.2f}')

# every UV-carrying format must map the same corner to the same texture coordinate
ref = uvs['glb']
for ext in ('obj', 'ply', 'usdz'):
    common = [k for k in ref if k in uvs[ext]]
    agree = sum(1 for k in common if any(abs(a[0] - b[0]) <= 0.02 and abs(a[1] - b[1]) <= 0.02 for a in ref[k] for b in uvs[ext][k]))
    print(f'UV agreement glb vs {ext}: {agree}/{len(common)}')
    check(len(common) > 500 and agree / len(common) > 0.99, f'UV mismatch glb vs {ext}: {agree}/{len(common)}')

print('\n'.join(rows[:60]))
print(f'... {len(rows)} files opened in Blender {bpy.app.version_string}')
print('FAILURES:' if failures else 'ALL CHECKS PASSED', *failures[:40], sep='\n')
sys.exit(1 if failures else 0)
