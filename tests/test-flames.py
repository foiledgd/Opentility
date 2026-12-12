"""Exercise the Flames overlay with an emulated Gen2 board in the desktop build."""
import os
from pathlib import Path
import runpy
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PAGE = Path(os.getenv('TEST_PAGE', ROOT / 'dist' / 'Opentility.html')).resolve()
mock = runpy.run_path(str(ROOT / 'tests/test-ui.py'))['mock']

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                 args=['--no-sandbox', '--disable-webgl'])
    page = browser.new_page(viewport={'width': 1440, 'height': 900}, reduced_motion='no-preference')
    errors = []
    page.on('pageerror', lambda e: errors.append(e))
    page.add_init_script(mock)
    page.set_default_timeout(9000)
    page.goto(PAGE.as_uri())
    q = page.locator

    def press(action):
        q('[data-do="' + action + '"]').first.click()

    def tool(action):
        q('[data-light="' + action + '"]').first.click()

    def pixels():
        return page.eval_on_selector_all('#board .rgb-pixel',
            'els => els.map(el => el.style.getPropertyValue("--key"))')

    press('nav-rgb')
    press('connect')
    q('#busy').wait_for(state='hidden')
    original = q('#effect').input_value()
    tool('flames')
    assert q('#effect').input_value() == 'flames'
    before = pixels()
    assert len(before) == 66 and len(set(before)) > 8
    page.wait_for_timeout(270)
    assert before != pixels()
    q('#rgb-speed').fill('4')
    q('#rgb-bright').fill('2')
    q('[data-color="#00aaff"]').first.click()
    assert q('#hex').inner_text() == '#00AAFF'
    press('pause')
    frame = pixels()
    page.wait_for_timeout(500)
    assert frame == pixels() and frame != before
    tool('discard-flames')
    assert q('#effect').input_value() == original
    q('#effect').select_option('flames')
    q('#rgb-bright').fill('0')
    assert q('[data-light=freeze]').is_disabled()
    q('#rgb-bright').fill('3')
    page.wait_for_timeout(500)
    assert page.evaluate('board.writes.length') == 0, 'The preview must never write to the keyboard.'
    frame = pixels()
    tool('freeze')
    assert q('#effect').input_value() == '13' and q('#rgb-bright').input_value() == '3'
    assert frame == pixels(), 'Captured colours must match the preview.'
    q('.syncBadge.verified').wait_for()
    assert page.evaluate('board.led[0]') == 13
    press('undo')
    q('.syncBadge.verified').wait_for()
    assert q('#effect').input_value() == original
    assert page.evaluate('board.led[0]') == int(original)
    press('nav-settings')
    press('changelog')
    assert 'Version 6.0' in q('dialog').inner_text()
    assert not errors, errors
    browser.close()
    print('Flames redraw, colour, pause, discard, no preview writes, freeze, undo and changelog passed.')
