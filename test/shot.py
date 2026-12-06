"""Screenshot the running app with a given config. usage: shot.py out.png '<json patch>' [night] [W H]"""
import json, sys
from playwright.sync_api import sync_playwright

ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

def shoot(shots, url='http://localhost:5173/', size=(1300, 800), touch=False):
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=ARGS)
        page = browser.new_page(viewport={'width': size[0], 'height': size[1]}, has_touch=touch, is_mobile=touch)
        page.on('console', lambda m: m.type in ('error', 'warning') and 'GPU stall' not in m.text and errors.append(m.text))
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)
        page.wait_for_function('window.generator && window.generator.result')
        for shot in shots:
            if shot.get('style'):
                page.evaluate('(id) => window.generator.style(id)', shot['style'])
                page.wait_for_timeout(100)
            page.evaluate('''([patch, night, view]) => {
                const g = window.generator; const c = JSON.parse(JSON.stringify(g.config));
                for (const [k, v] of Object.entries(patch)) c[k] = typeof v === 'object' ? { ...c[k], ...v } : v;
                g.config = c; g.viewer.set('night', night); g.viewer.frame();
                if (view) { const t = g.viewer.controls.target; g.viewer.camera.position.set(t.x + view[0], t.y + view[1], t.z + view[2]); g.viewer.controls.update(); g.viewer.set('grid', g.viewer.opts.grid); }
            }''', [shot.get('patch', {}), shot.get('night', False), shot.get('view')])
            page.wait_for_timeout(shot.get('wait', 900))
            page.screenshot(path=shot['out'])
        browser.close()
    for e in errors:
        print('CONSOLE:', e)
    return errors

if __name__ == '__main__':
    shoot(json.loads(sys.argv[1]))
