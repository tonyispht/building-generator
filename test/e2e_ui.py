"""Drive the real UI with mouse, keyboard and touch. usage: e2e_ui.py [url]"""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from shot import ARGS

url = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173/'
OUT = Path('test/out')
OUT.mkdir(exist_ok=True)
failures, errors, passed = [], [], 0


def check(ok, msg):
    global passed
    if ok:
        passed += 1
    else:
        failures.append(msg)


def watch(page):
    page.on('console', lambda m: m.type in ('error', 'warning') and 'GPU stall' not in m.text and errors.append(m.text))
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url)
    page.wait_for_function('window.generator && window.generator.result')


def tris(page):
    page.wait_for_timeout(150)
    return page.evaluate('window.generator.result.stats.triangles')


def camera(page):
    page.wait_for_timeout(400)
    return page.evaluate('() => { const v = window.generator.viewer; return { p: v.camera.position.toArray(), t: v.controls.target.toArray() }; }')


def dist(c):
    return sum((a - b) ** 2 for a, b in zip(c['p'], c['t'])) ** 0.5


def moved(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5


def config(page):
    return page.evaluate('window.generator.config')


def open_group(page, gid):
    if not page.evaluate(f"document.querySelector('#group-{gid}').open"):
        page.click(f'#group-{gid} summary', position={'x': 20, 'y': 10})


with sync_playwright() as p:
    browser = p.chromium.launch(args=ARGS)
    page = browser.new_page(viewport={'width': 1300, 'height': 850}, accept_downloads=True)
    watch(page)

    # readout and live preview
    text = page.inner_text('#stats')
    check(all(w in text for w in ('Triangles', 'Vertices', 'Materials', ' m')), f'readout: {text}')
    open_group(page, 'floors')
    before, undo_start = tris(page), config(page)
    page.fill('#group-floors input[type=number][aria-label="Floor count value"]', '5')
    page.press('#group-floors input[type=number][aria-label="Floor count value"]', 'Tab')
    after = tris(page)
    check(config(page)['floors']['count'] == 5 and after > before, f'floor count: {before} -> {after}')

    # undo / redo, buttons and keyboard
    page.click('#undo')
    check(config(page) == undo_start and tris(page) == before, 'undo button')
    page.click('#redo')
    check(config(page)['floors']['count'] == 5, 'redo button')
    page.click('#view')
    page.keyboard.press('Control+z')
    check(config(page)['floors']['count'] == undo_start['floors']['count'], 'ctrl+z')
    page.keyboard.press('Control+Shift+z')
    check(config(page)['floors']['count'] == 5, 'ctrl+shift+z')
    # a slider drag is a single undo step
    box = page.locator('#floors-height').bounding_box()
    start = config(page)['floors']['height']
    page.mouse.move(box['x'] + box['width'] * 0.2, box['y'] + box['height'] / 2)
    page.mouse.down()
    for f in (0.4, 0.6, 0.8):
        page.mouse.move(box['x'] + box['width'] * f, box['y'] + box['height'] / 2, steps=4)
    page.mouse.up()
    check(config(page)['floors']['height'] != start, 'slider drag changes value')
    page.click('#undo')
    check(config(page)['floors']['height'] == start, 'one undo reverts one drag')

    # locks and randomize
    open_group(page, 'footprint')
    page.click('#group-footprint summary .lock')
    kept = config(page)
    changed = False
    for _ in range(4):
        page.click('#randomize')
        now = config(page)
        check(now['footprint'] == kept['footprint'], 'locked footprint survives randomize')
        check(now['interior'] == kept['interior'] and now['complexity'] == kept['complexity'], 'default locks survive randomize')
        changed = changed or now['windows'] != kept['windows']
        tris(page)
    check(changed, 'randomize changes unlocked groups')
    page.fill('#seed', '4242')
    page.press('#seed', 'Enter')
    a = config(page)
    page.click('#randomize')
    page.fill('#seed', '4242')
    page.press('#seed', 'Enter')
    check(config(page) == a, 'same seed gives the same building')
    page.click('#group-footprint summary .lock')

    # preview toggles and camera
    for label, key in (('Wireframe', 'wireframe'), ('Grid', 'grid'), ('1.8 m figure', 'figure'), ('Night', 'night')):
        was = page.evaluate(f'window.generator.viewer.opts.{key}')
        shot0 = page.locator('#view').screenshot()
        page.get_by_role('button', name=label, exact=True).click()
        page.wait_for_timeout(500)
        check(page.evaluate(f'window.generator.viewer.opts.{key}') != was and page.locator('#view').screenshot() != shot0, f'{label} toggle')
        page.get_by_role('button', name=label, exact=True).click()
    page.get_by_role('button', name='Reset camera').click()
    home = camera(page)
    v = page.locator('#view').bounding_box()
    cx, cy = v['x'] + v['width'] / 2, v['y'] + v['height'] / 2
    page.mouse.move(cx, cy); page.mouse.down(); page.mouse.move(cx + 150, cy + 30, steps=8); page.mouse.up()
    orbit = camera(page)
    check(moved(orbit['p'], home['p']) > 1, 'mouse orbit')
    page.mouse.move(cx, cy); page.mouse.down(button='right'); page.mouse.move(cx + 120, cy, steps=8); page.mouse.up(button='right')
    pan = camera(page)
    check(moved(pan['t'], orbit['t']) > 0.5, 'mouse pan')
    page.mouse.wheel(0, 600)
    check(dist(camera(page)) > dist(pan) * 1.05, 'wheel zoom')
    page.get_by_role('button', name='Reset camera').click()
    check(moved(camera(page)['p'], home['p']) < 0.5, 'reset camera')

    # triangle budget
    open_group(page, 'complexity')
    page.select_option('#complexity-level', 'ultra')
    full = tris(page)
    page.fill('#complexity-budget', str(int(full * 0.4)))
    page.press('#complexity-budget', 'Tab')
    check(tris(page) <= int(full * 0.4), f'budget respected ({tris(page)} of {int(full * 0.4)})')
    page.fill('#complexity-budget', '100')
    page.press('#complexity-budget', 'Tab')
    tris(page)
    check(len(page.inner_text('#warnings').strip()) > 0, 'impossible budget warns')
    page.fill('#complexity-budget', '0')
    page.press('#complexity-budget', 'Tab')
    check(tris(page) == full, 'budget off restores detail')

    # format notes
    open_group(page, 'export')
    for fmt, word in (('stl', 'colour'), ('obj', 'weathering'), ('usdz', 'double-sided')):
        page.select_option('#ex-format', fmt)
        check(word in page.inner_text('#drops').lower(), f'{fmt} note: {page.inner_text("#drops")}')
    page.select_option('#ex-format', 'glb')
    page.select_option('#ex-up', 'z')
    check(page.is_visible('#axis-hint'), 'glTF Z-up warning')
    page.select_option('#ex-up', 'y')
    check(not page.is_visible('#axis-hint'), 'warning clears')
    check('FBX is not offered' in page.inner_text('#group-export'), 'FBX note')

    # presets
    open_group(page, 'presets')
    page.click('#group-roof summary .lock')
    saved = config(page)
    with page.expect_download() as d:
        page.click('#preset-save')
    preset = OUT / 'preset.json'
    d.value.save_as(preset)
    page.click('#group-roof summary .lock')
    page.click('#randomize')
    check(config(page) != saved, 'config moved on')
    page.set_input_files('#preset-file', str(preset))
    page.wait_for_timeout(500)
    check(config(page) == saved, 'preset load restores config')
    check(page.evaluate('window.generator.locks.roof') is True, 'preset load restores locks')
    bad = OUT / 'bad.json'
    bad.write_text('{"nope": 1}')
    page.set_input_files('#preset-file', str(bad))
    page.wait_for_timeout(300)
    check('Could not load' in page.inner_text('#preset-status') and config(page) == saved, 'bad preset rejected')
    page.screenshot(path=str(OUT / 'ui-desktop.png'))

    # phone, touch only
    phone = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2).new_page()
    watch(phone)
    cdp = phone.context.new_cdp_session(phone)

    def touch(kind, points):
        cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(points)]})

    def gesture(start, end, steps=8):
        touch('touchStart', start)
        for s in range(1, steps + 1):
            touch('touchMove', [(a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps) for a, b in zip(start, end)])
        touch('touchEnd', [])

    v = phone.locator('#view').bounding_box()
    cx, cy = v['x'] + v['width'] / 2, v['y'] + v['height'] / 2
    check(phone.evaluate('document.documentElement.scrollWidth') <= 390, 'no sideways scroll on phone')
    check(v['height'] > 250 and v['width'] >= 380, f'phone preview size {v}')
    phone.screenshot(path=str(OUT / 'ui-phone.png'))
    home = camera(phone)
    gesture([(cx, cy)], [(cx + 100, cy)])
    orbit = camera(phone)
    check(moved(orbit['p'], home['p']) > 1, 'one-finger orbit')
    gesture([(cx - 30, cy), (cx + 30, cy)], [(cx - 120, cy), (cx + 120, cy)])
    zoom = camera(phone)
    check(dist(zoom) < dist(orbit) * 0.9, f'pinch zoom {dist(orbit):.1f} -> {dist(zoom):.1f}')
    gesture([(cx - 40, cy), (cx + 40, cy)], [(cx - 40, cy + 90), (cx + 40, cy + 90)])
    check(moved(camera(phone)['t'], zoom['t']) > 0.3, 'two-finger pan')
    phone.tap('#group-roof summary')
    phone.select_option('#roof-type', 'flat')
    phone.wait_for_timeout(200)
    check(config(phone)['roof']['type'] == 'flat', 'phone select')
    phone.tap('#randomize')
    tris(phone)
    # every group opens and nothing spills sideways
    for gid in ('footprint', 'floors', 'windows', 'doors', 'materials', 'details', 'interior', 'complexity', 'export', 'presets'):
        if not phone.evaluate(f"document.querySelector('#group-{gid}').open"):
            phone.tap(f'#group-{gid} summary', position={'x': 20, 'y': 10})
    wide = phone.evaluate("[...document.querySelectorAll('#panel *')].filter(e => e.getBoundingClientRect().right > 391).map(e => e.tagName + '#' + e.id).slice(0, 5)")
    check(not wide, f'elements wider than the phone: {wide}')
    phone.locator('#group-export').scroll_into_view_if_needed()
    phone.screenshot(path=str(OUT / 'ui-phone-export.png'))
    browser.close()

check(not errors, f'console: {errors[:5]}')
print(f'{passed} UI checks passed')
print('FAILURES:' if failures else 'ALL CHECKS PASSED', *failures, sep='\n')
sys.exit(1 if failures else 0)
