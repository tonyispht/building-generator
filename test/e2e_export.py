"""Drives the real UI to download every format and option, into test/out/exports/."""
import json, shutil, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from shot import ARGS

OUT = Path('test/out/exports')
FORMATS = ['glb', 'gltf', 'obj', 'stl', 'ply', 'usdz']
BASE = {'format': 'glb', 'units': 'm', 'up': 'y', 'pivot': True, 'merge': True, 'bake': True, 'lods': False, 'collision': False}

cases = {f: {'format': f} for f in FORMATS}
cases.update({f'{f}_lods': {'format': f, 'lods': True} for f in FORMATS})
cases.update({f'{f}_cm_zup': {'format': f, 'units': 'cm', 'up': 'z'} for f in FORMATS})
cases.update({'glb_nobake': {'bake': False}, 'obj_nobake': {'format': 'obj', 'bake': False}, 'glb_unmerged': {'merge': False},
              'obj_unmerged': {'format': 'obj', 'merge': False}, 'glb_nopivot': {'pivot': False}, 'glb_collision': {'collision': True}})

shutil.rmtree(OUT, ignore_errors=True)
OUT.mkdir(parents=True)
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    page = browser.new_page(viewport={'width': 1300, 'height': 900}, accept_downloads=True)
    page.on('console', lambda m: m.type in ('error', 'warning') and 'GPU stall' not in m.text and errors.append(m.text))
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173/')
    page.wait_for_function('window.generator && window.generator.result')
    page.evaluate("window.generator.style('medieval')")
    page.wait_for_timeout(500)
    page.click('#group-export summary')
    info = {'stats': page.evaluate('window.generator.result.stats'), 'config': page.evaluate('window.generator.config'), 'cases': {}}

    def set_options(opts):
        o = {**BASE, **opts}
        for key in ('format', 'units', 'up'):
            page.select_option(f'#ex-{key}', o[key])
        for key in ('pivot', 'merge', 'bake', 'lods', 'collision'):
            page.set_checked(f'#ex-{key}', o[key])
        return o

    def grab(button, folder):
        with page.expect_download(timeout=180000) as d:
            page.click(button)
        target = OUT / folder / d.value.suggested_filename
        target.parent.mkdir(exist_ok=True)
        d.value.save_as(target)
        return str(target)

    for name, opts in cases.items():
        o = set_options(opts)
        info['cases'][name] = {'options': o, 'file': grab('#export-one', name), 'warning': page.inner_text('#drops')}
    for name, fmt, n in (('batch_glb', 'glb', 8), ('batch_obj', 'obj', 3)):
        o = set_options({'format': fmt})
        page.fill('#batch-count', str(n))
        info['cases'][name] = {'options': o, 'file': grab('#export-batch', name), 'count': n}
    browser.close()
(OUT / 'info.json').write_text(json.dumps(info, indent=1))
print(len(info['cases']), 'downloads; console messages:', errors or 'none')
