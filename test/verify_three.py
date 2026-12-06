"""Re-open every exported file with the three.js loaders in a real browser. Run after verify_blender.py (it unzips)."""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from shot import ARGS

OUT = Path('test/out/exports')
info = json.loads((OUT / 'info.json').read_text())
url = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173/'
SCALE = {'m': 1, 'cm': 100}
failures, count, messages = [], 0, []
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    page = browser.new_page()
    page.on('console', lambda m: m.type in ('error', 'warning') and messages.append(m.text[:160]))
    page.goto(url + 'test/loaders.html')
    page.wait_for_function('window.ready')
    for name, case in info['cases'].items():
        o, path = case['options'], Path(case['file'])
        files = sorted((path.parent / 'x').rglob('*.' + o['format'])) if path.suffix == '.zip' else [path]
        expected = {}
        if path.suffix == '.zip':
            m = json.loads((path.parent / 'x' / 'manifest.json').read_text())
            expected = {f['file']: f['triangles'] for e in (m if isinstance(m, list) else [m]) for f in e['files']}
        for f in files:
            label = f'{name}/{f.name}'
            try:
                r = page.evaluate('u => window.load(u)', '/' + f.as_posix())
            except Exception as e:
                failures.append(f'{label}: {str(e)[:200]}')
                continue
            count += 1
            want = expected.get(f.name, info['stats']['triangles'])
            if r['triangles'] != want:
                failures.append(f'{label}: {r["triangles"]} triangles, expected {want}')
            plain = '_collision' not in f.name
            if plain and o['bake'] and o['format'] in ('glb', 'gltf', 'obj', 'usdz') and r['textures'] < 4:
                failures.append(f'{label}: only {r["textures"]} textures')
            if r['failed']:
                failures.append(f'{label}: failed resources {r["failed"]}')
            if name == o['format']:
                s = info['stats']['size']
                got = [v / SCALE[o['units']] for v in r['size']]
                if any(abs(a - b) > 0.02 for a, b in zip(got, [s['x'], s['y'], s['z']])):
                    failures.append(f'{label}: size {got}')
                print(f'{label}: {r["triangles"]} tris, {r["textures"]} textures, {[round(v, 2) for v in got]}')
    browser.close()
print(f'{count} files loaded with three.js loaders; console: {sorted(set(messages))[:8] or "none"}')
print('FAILURES:' if failures else 'ALL CHECKS PASSED', *failures[:30], sep='\n')
sys.exit(1 if failures else 0)
