"""Exercise share codes between two isolated copies of the local app with all HTTP blocked."""
import base64
import gzip
import json
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
APP = Path(os.getenv('ATTACKTING_PAGE', ROOT / 'dist' / 'Opentility.html')).resolve().as_uri()
DESCRIPTION = 'Offline test • Éclair ✨'


def unpack(code):
    assert re.fullmatch(r'AT1\.[A-Za-z0-9_-]+', code)
    data = code[4:]
    raw = base64.urlsafe_b64decode(data + '=' * (-len(data) % 4))
    if raw.startswith(b'\x1f\x8b'):
        raw = gzip.decompress(raw)
    return json.loads(raw)


def test():
    errors = []

    def block(route):
        req = route.request
        # The update check and the public gallery may try anonymous reads.
        # Nothing from a copied or previewed preset should go over the wire.
        if (req.method != 'GET' or req.post_data or 'AT1.' in req.url
                or any(h in req.headers for h in ('authorization', 'cookie', 'x-attackting'))):
            errors.append('Unexpected network activity during offline sharing')
        route.abort('internetdisconnected')

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                     args=['--no-sandbox', '--disable-webgl'])

        def instance():
            ctx = browser.new_context(viewport={'width': 1360, 'height': 860}, service_workers='block')
            ctx.route(re.compile(r'^https?://'), block)
            page = ctx.new_page()
            ctx.on('page', lambda _: errors.append('A new tab opened'))
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.set_default_timeout(6000)
            page.add_init_script("""
                window.testCopies = [];
                window.denyCopy = false;
                window.testReads = 0;
                Object.defineProperty(navigator, 'clipboard', { value: {
                    writeText: async text => {
                        if (window.denyCopy) throw new DOMException('Denied', 'NotAllowedError');
                        window.testCopies.push(text);
                    },
                    readText: async () => { ++window.testReads; return ''; }
                }});
            """)
            page.goto(APP)
            return page

        def click(page, key):
            page.locator(f'[data-do="{key}"]').first.click()

        def check(page, copies):
            assert page.url == APP and len(page.context.pages) == 1
            assert page.evaluate('testCopies.length') == copies
            assert page.evaluate('testReads') == 0
            assert not page.locator('#cm-token, #cm-connect-cli, #cm-connect-token, '
                                    '#dialog input[type="password"], #dialog a[target="_blank"]').count()
            assert not errors, errors

        def review(name, copies, full=False):
            click(sender, 'cm-share')
            if full:
                sender.locator('#cm-profile').select_option(label='FPS')
                sender.locator('#cm-full').check()
            sender.locator('#cm-name').fill(name)
            sender.locator('#cm-description').fill(DESCRIPTION)
            click(sender, 'cm-review')
            expect(sender.locator('.cm-review')).to_contain_text(name)
            expect(sender.locator('[data-do="cm-code-copy"]')).to_be_enabled()
            check(sender, copies)

        def close(page):
            if page.locator('#dialog').is_visible():
                page.keyboard.press('Escape')
                expect(page.locator('#dialog')).to_be_hidden()

        def preview(code, name=None):
            click(receiver, 'cm-code-open')
            area = receiver.locator('textarea#cm-code-input')
            expect(area).to_have_value('')
            area.fill(code)
            click(receiver, 'cm-code-preview')
            if name is None:
                expect(receiver.locator('#cm-code-error')).to_have_text(re.compile(r'\S'))
                assert not receiver.locator('.cm-detail').is_visible()
                close(receiver)
            else:
                expect(receiver.locator('#dialog-title')).to_have_text(name)
                expect(receiver.locator('.cm-detail')).to_contain_text(DESCRIPTION)
                expect(receiver.locator('[data-do="cm-use"]')).to_be_enabled()
            check(receiver, 0)

        sender = instance()
        click(sender, 'nav-profiles')
        click(sender, 'cm-browse')
        review('Silent sprint', 0, full=True)
        click(sender, 'cm-code-copy')
        # Wait without compiling a script in the page's CSP-protected world.
        for _ in range(120):
            if sender.evaluate('testCopies.length') == 1:
                break
            sender.wait_for_timeout(50)
        assert sender.evaluate('testCopies.length') == 1
        full_code = sender.evaluate('testCopies[0]')
        keyboard = unpack(full_code)
        assert keyboard['kind'] == 'keyboard' and keyboard['name'] == 'Silent sprint'
        assert len(keyboard['patch']['keys']) == 66
        assert not set(keyboard['patch']).intersection({'macros', 'map', 'bindings', 'serial'})
        check(sender, 1)
        close(sender)

        click(sender, 'nav-rgb')
        sender.locator('#effect').select_option('1')
        sender.locator('[data-color="#ff3355"]').first.click()
        click(sender, 'cm-browse')
        review('Red sky', 1)
        sender.evaluate('window.denyCopy = true')
        click(sender, 'cm-code-copy')
        output = sender.locator('#cm-code-output')
        expect(output).to_be_visible()
        assert output.evaluate('el => el.readOnly')
        light_code = output.input_value()
        lighting = unpack(light_code)
        assert lighting['kind'] == 'lighting' and lighting['name'] == 'Red sky'
        assert lighting['patch']['light']['rgb'] == [255, 51, 85]
        check(sender, 1)
        close(sender)
        sender.context.close()
        print('Full keyboard copy and read-only fallback after clipboard denial passed.')

        receiver = instance()
        click(receiver, 'nav-rgb')
        original = receiver.locator('#effect').input_value()
        assert original != '1'
        click(receiver, 'cm-browse')
        preview('AT1.invalid_payload_12345')
        preview(full_code)  # The wrong gallery must not apply keyboard settings.
        preview(light_code, 'Red sky')
        close(receiver)
        click(receiver, 'cm-editor')
        expect(receiver.locator('#effect')).to_have_value(original)
        click(receiver, 'cm-browse')
        preview(light_code, 'Red sky')
        click(receiver, 'cm-use')
        expect(receiver.locator('#effect')).to_have_value('1')
        expect(receiver.locator('#hex')).to_have_text('#FF3355')
        click(receiver, 'undo')
        expect(receiver.locator('#effect')).to_have_value(original)
        check(receiver, 0)

        click(receiver, 'nav-profiles')
        names = receiver.locator('.entryname strong')
        before = names.all_text_contents()
        assert 'Silent sprint' not in before
        click(receiver, 'cm-browse')
        preview(light_code)
        preview(full_code, 'Silent sprint')
        click(receiver, 'cm-use')
        expect(names).to_have_text(before + ['Silent sprint'])
        check(receiver, 0)
        print('Offline paste, wrong-gallery rejection, preview, lighting undo and local profile import passed.')
        browser.close()


if __name__ == '__main__':
    test()
