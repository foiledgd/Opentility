"""Check selective profile merges with Playwright and the simulated WebHID device."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
import runpy


def test():
    root = Path(__file__).resolve().parents[1]
    os.chdir(root)
    html = Path(os.getenv('ATTACKTING_PAGE', 'dist/Opentility.html')).resolve().as_uri()
    mock = runpy.run_path('tests/test-ui.py')['mock']
    errors = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
        w = browser.new_page(viewport={'width': 1390, 'height': 895})
        w.add_init_script(mock)
        w.on('pageerror', lambda error: errors.append(error))
        w.set_default_timeout(12000)
        w.goto(html)
        q = w.locator
        click = lambda command: q('[data-do="' + command + '"]').first.click()
        target = lambda: w.evaluate("JSON.parse(localStorage.getItem('x68.utility.v1')).profiles[0].patch")
        def check():
            q('#busy').wait_for(state='hidden')
            assert not errors, errors
            if q('dialog').is_visible():
                raise AssertionError(q('dialog').inner_text())
        def verified():
            q('.syncBadge.verified, .syncBadge.error').wait_for()
            check()
            assert q('.syncBadge').inner_text() == 'Saved live'
        click('nav-profiles')
        click('copy-settings')
        assert q('dialog [data-do="confirm"]').is_disabled()
        q('[data-tr="act"]').check()
        assert q('#tr-preview summary').inner_text() == 'Review 8 settings'
        click('cancel')
        click('copy-settings')
        q('[data-tr="act"]').check()
        click('confirm')
        check()
        assert target()['keys']['14'] == {'act': 50, 'rel': 25}
        assert '82' not in target()['keys']
        click('undo')
        prev = target()
        assert '14' not in prev['keys']
        click('redo')
        assert target()['keys']['14']['act'] == 50
        click('undo')
        print('Section filtering, cancel, local copy, undo and redo passed')

        w.evaluate("""() => {
          const key='x68.utility.v1', store=JSON.parse(localStorage.getItem(key));
          store.profiles[0].patch.keys[82]={lift:80};
          store.profiles.push({id:'source', name:'Test <em>RGB</em>',focus:[82],patch:{
            keys:{14:{act:80,rel:20,rt:true,press:14,lift:27,dead:18,top:10},82:{map:[0,0,44,0],fn:[0,0,13,0]},16:{map:[9,0,0,0]}},
            advanced:{9:{kind:7,partner:21},21:{kind:7,partner:9},14:{kind:7,partner:15},15:{kind:7,partner:14},45:{kind:3,tap:[0,0,15,0],hold:[0,0,19,0],ms:200}},
            light:{effect:13,option:0,bright:3,speed:1,rainbow:false,rgb:[0,200,200]},colors:{82:[11,22,33]},
            options:{anti:1,stab:2},rate:2000}});
          localStorage.setItem(key,JSON.stringify(store));
        }""")
        w.reload()
        click('nav-profiles')
        click('copy-settings')
        q('#tr-from').select_option(label='Test <em>RGB</em>')
        assert q('[data-tr]').count() == 8
        assert not q('#tr-from em').count()
        q('#tr-all').click()
        assert q('#tr-preview').is_visible()
        assert q('#tr-skipped').is_visible()
        if os.getenv('SHOTS'):
            w.screenshot(path='study/copy/panel.png')
        click('confirm')
        check()
        result = target()
        assert result['light']['effect'] == 13 and result['colors']['82'] == [11,22,33]
        assert result['advanced']['9']['partner'] == 21 and result['advanced']['45']['kind'] == 3
        assert result['keys']['82']['fn'][2] == 13 and result['keys']['82']['lift'] == 80
        assert '16' not in result['keys'] and result['rate'] == 2000
        click('undo')
        prev['keys']['82'] = {'lift':80}
        assert target() == prev
        print('All sections, SOCD pair, Mod Tap, macro protection and atomic undo passed')

        click('connect')
        check()
        click('copy-settings')
        q('#tr-from').select_option(label='Test <em>RGB</em>')
        q('[data-tr="lighting"]').check()
        q('[data-tr="advanced"]').check()
        assert 'W, S' in q('#tr-skipped').text_content()
        assert w.evaluate('board.writes.length') == 0
        click('confirm')
        verified()
        assert w.evaluate('board.led[0]===13 && board.colors[82*3]===11 && board.rate===3')
        assert w.evaluate('board.cols[9][9]===21 && board.cols[9][21]===9 && board.cols[9][14]===20')
        assert w.evaluate('board.cols[7][45]===3 && board.cols[7][14]===7')
        click('undo')
        verified()
        assert w.evaluate('board.led[0]===1 && board.colors[82*3]===0 && board.cols[7][45]===0')
        assert w.evaluate('board.cols[7][9]===0 && board.cols[7][14]===7 && board.cols[9][14]===20')
        print('Read-only preview, live write, unaffected pair and verified onboard undo passed')
        browser.close()


if __name__ == '__main__':
    test()
