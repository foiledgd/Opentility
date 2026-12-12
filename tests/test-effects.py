"""Check the rendered keyboard, including timing, without opening a USB device."""
from datetime import datetime, timezone
from pathlib import Path
import os
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PAGE = Path(os.getenv('TEST_PAGE', ROOT / 'dist' / 'Opentility.html')).resolve()
DARK = (40, 43, 46)
RED = (255, 51, 85)


def test():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                     args=['--no-sandbox', '--disable-webgl'])
        page = browser.new_page(viewport={'width': 1440, 'height': 900})
        errors = []
        page.on('pageerror', lambda e: errors.append(e))
        page.clock.install(time=datetime(2026, 1, 1, tzinfo=timezone.utc))
        page.clock.pause_at(datetime(2026, 1, 1, 0, 0, 1, tzinfo=timezone.utc))
        page.goto(PAGE.as_uri())

        def click(selector):
            page.eval_on_selector(selector, 'el => el.click()')

        def change(selector, value):
            page.eval_on_selector(selector, """(el, value) => {
                el.value = value;
                el.dispatchEvent(new Event('change', {bubbles: true}));
            }""", value)

        def caps():
            values = page.eval_on_selector_all('#board .rgb-pixel', r"""els => els.map(el =>
                [+el.parentNode.dataset.key, getComputedStyle(el).backgroundColor.match(/\d+/g).map(Number)]
            )""")
            assert len(values) == 66 and not errors, errors
            return {i: tuple(rgb) for i, rgb in values}

        def mode(fx, rainbow=True, speed=2, direction=0):
            change('#effect', 0)
            change('#effect', fx)
            if fx not in (0, 3, 13):
                if not rainbow:
                    click('[data-color="#ff3355"]')
                elif page.get_attribute('[data-light=rainbow]', 'aria-checked') != 'true':
                    click('[data-light=rainbow]')
            if fx not in (0, 1, 13):
                change('#rgb-speed', speed)
            if fx in (4, 7, 11, 12, 15):
                change('#direction', direction)

        wait = page.clock.fast_forward
        click('[data-do=nav-rgb]')
        mode(0)
        assert set(caps().values()) == {DARK}
        mode(13)
        click('[data-color="#ff3355"]')
        click('#board [data-key="14"]')
        assert caps()[14] == RED and caps()[9] != RED
        mode(1, False)
        assert set(caps().values()) == {RED}
        change('#rgb-bright', 0)
        assert set(caps().values()) == {DARK}
        assert page.is_disabled('[data-light=freeze]')
        change('#rgb-bright', 4)

        for fx in range(1, 20):
            if fx == 13:
                continue
            mode(fx)
            before = caps()
            assert set(before.values()) != {DARK}, fx
            wait(160)
            mid = caps()
            if fx in (1, 8, 19):
                assert before == mid, fx
            else:
                assert before != mid, fx
            click('[data-do=pause]')
            wait(900)
            assert mid == caps(), ('Pause', fx)
            click('[data-light=freeze]')
            assert page.input_value('#effect') == '13', ('Freeze', fx)
            assert caps() == mid, ('Freeze changed rendered colours', fx)
            click('[data-do=pause]')
        print('All 20 slots rendered. Pause and Freeze frame preserved all 66 pixels.')

        for speed in range(5):
            mode(2, False, speed)
            # The Gen2 engine needs 85 visits for a half-breath.
            wait(85 * 12 * (5 - speed))
            assert set(caps().values()) == {DARK}
            wait(85 * 12 * (5 - speed))
            assert set(caps().values()) == {RED}
        mode(3, speed=4)
        assert set(caps().values()) == {(255, 0, 0)}
        wait(1020)
        assert set(caps().values()) == {(0, 255, 0)}
        wait(1020)
        assert set(caps().values()) == {(0, 0, 255)}
        print('All five speed dividers and the Neon spectrum cycle passed.')

        # Track an actual crest from the chosen edge, in both colour modes.
        for rainbow in (True, False):
            for direction, edge, next_key in [(0, 1, 7), (1, 85, 73), (2, 1, 2), (3, 5, 4)]:
                mode(4, rainbow, 4, direction)
                first = caps()
                if direction >= 2:
                    assert first[1] == first[7] == first[85]
                distance = [1, 3, 3.75, 3.75][direction]
                wait(int((48 if rainbow else 24) * distance))
                now = caps()
                assert now[next_key] == first[edge] and now[edge] != first[edge], direction
        for fx, delay in [(7, 600), (11, 150), (12, 150), (15, 150)]:
            mode(fx, False, 4)
            wait(delay)
            first = caps()
            mode(fx, False, 4, 1)
            wait(delay)
            assert first != caps(), fx
        print('Wave followed the selected direction. All alternative paths were distinct.')

        for fx in (5, 14, 8, 19):
            mode(fx, False, 4)
            page.evaluate('document.activeElement.blur()')
            page.keyboard.down('g')
            expected = DARK if fx == 19 else RED
            assert caps()[33] == expected, fx
            if fx in (5, 14):
                wait(50)
                assert caps()[39] == RED
                assert (caps()[32] == DARK) == (fx == 14)
            page.keyboard.up('g')
            wait(1200)
            assert set(caps().values()) == ({RED} if fx == 19 else {DARK}), fx
        mode(8, False, 4)
        click('[data-do=nav-quick]')
        page.keyboard.down('w')
        assert caps()[14] == RED
        page.keyboard.up('w')
        wait(80)
        assert DARK[0] < caps()[14][0] < RED[0]
        wait(100)
        assert caps()[14] == DARK
        click('[data-do=nav-rgb]')
        mode(4)
        change('#rgb-bright', 2)
        wait(731)
        mid = caps()
        click('[data-light=freeze]')
        assert mid == caps() and page.input_value('#rgb-bright') == '2'
        click('[data-do=nav-quick]')
        assert mid == caps()
        assert not errors, errors
        print('Real key events, release fades, Quick Settings and reduced brightness passed.')
        browser.close()


if __name__ == '__main__':
    test()
