"""Exercise the long-press gear against the same simulated V504 HID as test-ui.py."""
import os
from pathlib import Path
import runpy

from playwright.sync_api import sync_playwright


def test():
    root = Path(__file__).resolve().parents[1]
    os.chdir(root)
    html = Path(os.getenv('ATTACKTING_PAGE', 'dist/Opentility.html')).resolve().as_uri()
    mock = runpy.run_path('tests/test-ui.py')['mock']
    # The fixture already has a W/E SOCD pair. Give W distinct RT and dead-zone
    # values so the drop needs all seven columns, including the RT bit in mode.
    mock += """
    board.cols[7][14] |= 128;
    board.cols[2].writeUInt16LE(9, 28);
    board.cols[3].writeUInt16LE(25, 28);
    board.cols[6].writeUInt16LE(12, 28);
    board.cols[251][14] = 6;
    const send = board.sendFeatureReport;
    board.sendFeatureReport = async function(report, bytes) {
      if (bytes[0] === 0x65 && bytes[4]) this.commitReadIndex = this.reads.length;
      return send.call(this, report, bytes);
    };
    """
    errors = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 1390, 'height': 895})
        page.set_default_timeout(30000)
        page.add_init_script(mock)
        page.on('pageerror', lambda exc: errors.append(exc))
        page.goto(html)
        q = page.locator
        gear = q('#key-gear')
        source = q('#board [data-key="14"]')
        target = q('#board [data-key="20"]')

        def click(command):
            q(f'[data-do="{command}"]').first.click()

        def check():
            q('#busy').wait_for(state='hidden', timeout=60000)
            assert not errors, errors
            if q('dialog').is_visible():
                raise AssertionError(q('dialog').inner_text())

        def count():
            return page.evaluate('board.writes.length')

        def tuning(key):
            # Raw V5 reports use 0.005 mm for distances. Include the full mode
            # byte to detect any accidental change to the existing pair.
            return page.evaluate("""key => {
                const word = op => new DataView(board.cols[op].buffer).getUint16(key * 2, true);
                return [word(0), word(1), word(2), word(3), word(6), board.cols[7][key], board.cols[251][key]];
            }""", key)

        def verify(start, key, columns):
            page.wait_for_function(
                "start => board.writes.length > start || document.querySelector('.syncBadge.error')",
                arg=start,
            )
            q('.syncBadge.verified, .syncBadge.error').wait_for()
            check()
            assert q('.syncBadge').inner_text() == 'Saved live'
            packets = page.evaluate('n => board.writes.slice(n).map(p => p.slice(0, 5))', start)
            assert sorted(p[1] for p in packets) == columns, packets
            assert all(p[0] == 0x65 and p[2:4] == [0, key] for p in packets), packets
            assert [p[4] for p in packets] == [0] * (len(columns) - 1) + [1], packets
            # A green badge alone cannot prove that the edited columns were reread.
            readback = page.evaluate("""board.reads.slice(board.commitReadIndex)
                .filter(p => p[0] === 0xe5).map(p => p[1])""")
            assert set(columns).issubset(readback), readback
            assert page.evaluate('board.cols[9][14] === 20 && board.cols[9][20] === 14')

        def center(button):
            box = button.bounding_box()
            assert box
            return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2

        def hold_and_drag():
            source.scroll_into_view_if_needed()
            page.mouse.move(*center(source))
            page.mouse.down()
            page.wait_for_timeout(650)
            gear.wait_for(state='visible')
            assert '0.465' in gear.inner_text()
            page.mouse.move(*center(target), steps=8)
            assert target.get_attribute('data-gear') == 'accept', gear.inner_text()
            assert not q('#marquee').is_visible()

        click('nav-quick')
        click('connect')
        check()
        assert page.evaluate('board.opened') and count() == 0
        original = tuning(20)
        source.click()
        point = q('[data-value="act"]')
        point.fill('0.465')
        point.press('Enter')
        verify(0, 14, [0, 1])
        configured = [93, 46, 9, 25, 12, 128 | 7, 6]
        assert tuning(14) == configured and tuning(20) == original

        start = count()
        hold_and_drag()
        page.keyboard.press('Escape')
        page.mouse.up()
        gear.wait_for(state='hidden')
        page.wait_for_timeout(500)
        check()
        assert count() == start and tuning(20) == original

        hold_and_drag()
        page.wait_for_timeout(500)
        assert count() == start and tuning(20) == original
        page.mouse.up()
        gear.wait_for(state='hidden')
        columns = [0, 1, 2, 3, 6, 7, 251]
        verify(start, 20, columns)
        assert tuning(14) == tuning(20) == configured

        start = count()
        click('undo')
        verify(start, 20, columns)
        assert tuning(20) == original and tuning(14) == configured
        print('Live gear drag verified: no writes on hover or Escape, one commit, full readback and undo.')
        browser.close()


if __name__ == '__main__':
    test()
