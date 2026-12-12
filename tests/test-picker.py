"""Exercise the local binding picker. No USB device or OBS installation needed."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]

with sync_playwright() as tools:
    browser = tools.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1366, 'height': 810})
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto((root / 'dist/Opentility.html').as_uri())
    q = page.locator

    def click(action):
        q(f'[data-do="{action}"]').first.click()

    def category(name):
        q(f'[data-rb-cat="{name}"]').click()

    def tile(name):
        return q(f'#bindings button.actionKey[aria-label="{name}"]')

    def saved():
        return page.evaluate("JSON.parse(localStorage.getItem('opentility.picker.v1')).items")

    click('nav-remap')
    category('Shortcuts')
    q('#picker-system').select_option('mac')
    q('#picker-layout').select_option('de')
    assert tile('Undo').locator('small').inner_text() == 'Cmd + Z'
    tile('Undo').click()
    # QWERTZ generates Z from the key at the QWERTY Y position.
    q('#picker-layout').select_option('us')
    assert q('.rb-current .value').inner_text() == 'Cmd + Y'
    q('#picker-system').select_option('win')
    click('picker-new-shortcuts')
    click('picker-record')
    page.keyboard.press('Control+Shift+k')
    assert q('#picker-combo').inner_text() == 'Ctrl + Shift + K'
    q('#picker-name').fill('Example')
    click('picker-assign')
    assert saved()[0]['value'] == [0, 224, 14, 225]
    assert q('.rb-current .value').inner_text() == 'Ctrl + Shift + K'
    q('[aria-label="Edit Example"]').click()
    click('picker-clear')
    click('picker-save')
    assert q('#picker-error').inner_text()
    q('[data-usage="226"]').click()
    q('[data-usage="27"]').click()
    click('picker-save')
    assert saved()[0]['value'] == [0, 226, 27, 0]
    # Editing the picker should not change existing key assignments.
    assert q('.rb-current .value').inner_text() == 'Ctrl + Shift + K'
    page.reload()
    click('nav-remap')
    category('Shortcuts')
    assert tile('Example').locator('small').inner_text() == 'Alt + X'
    q('[aria-label="Edit Example"]').click()
    click('picker-remove')
    assert not tile('Example').count()

    category('Symbols')
    assert tile('Copyright').inner_text() == '©'
    click('picker-new-symbols')
    q('#picker-text').fill('a\u202eb')
    click('picker-save')
    assert q('#picker-error').inner_text()
    q('#picker-text').fill('<3')
    q('#picker-name').fill('Heart')
    click('picker-save')
    assert tile('Heart').first.inner_text() == '<3'
    category('Emoji')
    assert q('#bindings .rb-glyph').count() > 100
    click('picker-new-emoji')
    q('#picker-text').fill('Hello 👋')
    click('picker-save')
    assert saved()[0]['glyph'] == 'Hello 👋'
    category('Integrations')
    hotkeys = q('#bindings .actionKey small').all_inner_texts()
    assert len(set(hotkeys)) == len(hotkeys) == 14
    click('picker-setup')
    click('cancel')
    q('[aria-label="Edit OBS · Scene 1"]').click()
    q('#picker-name').fill('OBS · Camera')
    click('picker-save')
    assert tile('OBS · Camera').count() == 1 and not tile('OBS · Scene 1').count()
    q('[aria-label="Edit OBS · Camera"]').click()
    click('picker-remove')
    assert tile('OBS · Scene 1').count() == 1
    assert not errors, errors
    browser.close()
    print('Layouts, recording, editing, symbols, emoji and integration hotkeys passed.')
