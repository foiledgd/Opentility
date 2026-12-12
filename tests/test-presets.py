"""Optional presets, persistence and v4 migration. Uses the fake USB device only."""
import json
import os
from pathlib import Path
import runpy
import tempfile
from playwright.sync_api import sync_playwright


def test():
    root = Path(__file__).resolve().parents[1]
    os.chdir(root)
    html = Path(os.getenv('ATTACKTING_PAGE', 'dist/Opentility.html')).resolve()
    pack = Path('tests/fixture.json')
    data = json.loads(pack.read_text())
    assert data['profile']['name'] not in html.read_text()
    errors = []
    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 1390, 'height': 895})
        page.add_init_script(runpy.run_path('tests/test-ui.py')['mock'])
        page.on('pageerror', lambda err: errors.append(err))
        page.set_default_timeout(12000)
        page.goto(html.as_uri())
        q = page.locator
        click = lambda command: q('[data-do="' + command + '"]').first.click()
        cmd = lambda command: q('[data-padcmd="' + command + '"]').first.click()
        pad_names = lambda: q('#pad-preset option').all_text_contents()
        profiles = lambda: q('.entryname strong').all_text_contents()
        def choose(file=pack):
            with page.expect_file_chooser() as picker:
                click('import')
            picker.value.set_files(file)
            q('dialog').wait_for()
        def screenshot(name):
            if os.getenv('SHOTS'):
                page.screenshot(path='study/' + name + '.png')
        factory = ['Standard', 'Racing', 'Platformer']
        click('nav-gamepad')
        assert pad_names() == factory
        choose()
        screenshot('pack')
        q('#pack-keyboard').uncheck()
        q('#pack-gamepad').uncheck()
        assert q('dialog [data-do="confirm"]').is_disabled()
        click('cancel')
        assert pad_names() == factory
        choose()
        q('#pack-keyboard').uncheck()
        click('confirm')
        assert pad_names() == factory + ['Sample Pack']
        assert q('#pad-preset').input_value() == '3'
        cmd('group-1')
        screenshot('padextra')
        q('[data-padbind="20"]').click()
        page.keyboard.press('g')
        assert q('[data-padbind="20"] kbd').inner_text() == 'G'
        page.reload()
        click('nav-gamepad')
        cmd('group-1')
        assert q('[data-padbind="20"] kbd').inner_text() == 'G'
        cmd('reset')
        click('confirm')
        assert q('[data-padbind="20"] kbd').inner_text() != 'G'
        click('nav-profiles')
        assert profiles() == ['Default', 'FPS', 'Typing Profile']
        click('connect')
        q('#busy').wait_for(state='hidden', timeout=60000)
        choose()
        q('#pack-gamepad').uncheck()
        click('confirm')
        assert profiles()[-1] == 'Sample Pack'
        assert page.evaluate('board.writes.length') == 0
        print('Independent imports, cancel, reset, persistence and read-only import passed')
        click('nav-settings')
        with page.expect_download() as dl:
            click('export-workspace')
        file = Path(tmp, 'workspace.json')
        dl.value.save_as(file)
        workspace = json.loads(file.read_text())
        assert workspace['pads']['maps'][3] == data['gamepad']['map']
        click('nav-gamepad')
        click('remove-pad')
        click('confirm')
        assert pad_names() == factory and q('#pad-preset').input_value() == '0'
        click('nav-settings')
        q('#workspace-file').set_input_files(file)
        click('confirm')
        click('nav-gamepad')
        assert pad_names() == factory + ['Sample Pack']
        invalid = json.loads(pack.read_text())
        invalid['gamepad']['map']['binds'][14] = 'F12'
        choose({'name': 'invalid.json', 'mimeType': 'application/json',
                'buffer': json.dumps(invalid).encode()})
        assert 'Import failed' in q('dialog').inner_text()
        click('cancel')
        assert pad_names() == factory + ['Sample Pack']
        print('Removal, workspace round-trip and invalid binding rejection passed')

        pack = Path('Extras/Geometry-Dash.json')
        if not pack.is_file():
            assert not errors, errors
            print('Optional v4 migration check requires the original pack')
            browser.close()
            return

        def legacy(edited):
            old = json.loads(pack.read_text())
            old['profile']['id'] = 'gd'
            if edited:
                old['profile']['patch']['keys']['82']['act'] = 44
                old['gamepad']['map']['binds'][20] = 'KeyG'
            page.evaluate("""([keys,pads]) => {
              localStorage.setItem('x68.utility.v1',JSON.stringify(keys));
              localStorage.setItem('attackting.pc.gamepad.3',JSON.stringify(pads));
            }""", [{'current': 'gd', 'profiles': [old['profile'], *workspace['profiles'][1:3]]},
                   {'idx': 3, 'maps': [*workspace['pads']['maps'][:3], old['gamepad']['map']]}])
            page.reload()
            click('nav-gamepad')
        legacy(False)
        assert pad_names() == factory
        click('nav-profiles')
        assert profiles() == ['Default', 'FPS', 'Typing Profile'], profiles()
        legacy(True)
        assert pad_names() == factory + ['Custom gamepad']
        cmd('group-1')
        assert q('[data-padbind="20"] kbd').inner_text() == 'G'
        click('nav-quick')
        assert q('[data-value="act"]').input_value() == '0.44'
        print('v4 migration retires untouched presets and preserves customizations')
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    test()
