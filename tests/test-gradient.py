"""Colour Studio, using only the existing simulated USB keyboard in Chromium."""
import os
import runpy
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def test():
    mock = runpy.run_path(str(ROOT / 'tests' / 'test-ui.py'))['mock']
    page = Path(os.environ.get('TEST_PAGE', ROOT / 'dist' / 'Opentility.html')).resolve()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
        window = browser.new_page(viewport={'width': 1440, 'height': 900})
        window.set_default_timeout(20000)
        errors = []
        window.on('pageerror', lambda error: errors.append(error))
        window.add_init_script(mock)
        window.goto(page.as_uri())
        find = window.locator

        def command(name):
            find('[data-do="' + name + '"]').first.click()

        def verified():
            find('.syncBadge.verified, .syncBadge.error').wait_for()
            assert not errors, errors
            assert find('.syncBadge').inner_text() == 'Saved live'

        def key(i):
            return find(f'[data-key="{i}"] span').first.evaluate(
                '(el) => el.style.getPropertyValue("--key")'
            )

        def table():
            return window.evaluate('Array.from(board.colors)')

        def writes():
            return window.evaluate('board.writes.length')

        command('nav-rgb')
        command('connect')
        find('#busy').wait_for(state='hidden')
        assert writes() == 0
        find('[data-light="custom"]').first.click()
        verified()

        before, count, esc = table(), writes(), key(1)
        find('#gs-theme-2').hover()
        assert key(1) != esc
        find('#gs-zone').hover()
        assert key(1) == esc
        find('#gs-zone').select_option('1')
        window.wait_for_timeout(1600)
        assert table() == before and writes() == count
        print('Hover and zone selection caused no hardware writes')

        find('#gs-theme-1').click()
        verified()
        wasd = table()
        assert wasd[27:30] == [129, 26, 255] and wasd[63:66] == [255, 195, 66]
        assert writes() == count + 7
        changed = {i // 3 for i, (a, b) in enumerate(zip(before, wasd)) if a != b}
        assert changed == {9, 14, 15, 21}
        command('undo')
        verified()
        assert table() == before
        command('redo')
        verified()
        assert table() == wasd
        print('One seven-packet RGB transfer, WASD only, undo and redo verified')

        find('#gs-reverse').click()
        find('#gs-stop-0').fill('#009090')
        find('#gs-direction').select_option('1')
        verified()
        assert table()[42:45] == [0, 144, 144]
        find('#gs-zone').select_option('2')
        find('#gs-stamp').click()
        verified()
        assert table()[246:249] == [0, 144, 144]

        find('#gs-zone').select_option('0')
        find('#gs-theme-4').click()
        verified()
        count, full = writes(), table()
        find('#gs-spread').evaluate(
            """el => {
              for (const n of [80, 55, 35]) {
                el.value = n;
                el.dispatchEvent(new Event('input', {bubbles: true}));
              }
            }"""
        )
        window.wait_for_timeout(1600)
        assert writes() == count and table() == full
        find('#gs-spread').dispatch_event('change')
        verified()
        assert table() != full and writes() == count + 7
        command('undo')
        verified()
        assert table() == full and not errors, errors
        print('Custom stops, direction, re-stamping, grouped slider and undo verified')
        browser.close()


if __name__ == '__main__':
    test()
