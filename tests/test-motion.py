"""Navigation motion must never gate input, replay on edits, or animate reduced-motion users."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright


def test():
    url = (Path(__file__).resolve().parents[1] / 'dist' / 'Opentility.html').as_uri()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                    args=['--no-sandbox', '--disable-webgl'])
        page = browser.new_page(viewport={'width': 1400, 'height': 900}, reduced_motion='no-preference')
        page.route('https://**/*', lambda route: route.abort())
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        page.goto(url)
        # Sample in the same frame as navigation so slow machines don't miss
        # short animations. Only inspect Opentility's own tab transitions.
        page.evaluate("""() => {
          window.moves = () => document.getAnimations().filter(a => a.id === 'attackting-tab')
        }""")
        def click(css, expected=None):
            result = page.evaluate("""async ([css, expected]) => {
              const el = document.querySelector(css)
              if (!el || el.disabled) throw Error('Cannot click ' + css)
              el.click()
              await Promise.resolve()
              const anims = moves()
              return {
                animated: anims.some(a => !expected || a.effect.target.matches(expected)),
                marker: anims.some(a => a.effect.pseudoElement === '::after' &&
                  (!css.includes('cm-') || a.effect.target.matches(
                    '#community-tabs .cm-tab[aria-pressed="true"]'))),
                count: anims.length,
                duration: Math.max(0, ...anims.map(a => a.effect.getComputedTiming().endTime))
              }
            }""", [css, expected])
            if expected:
                assert result['animated'] and result['marker'], (css, result)
                assert 0 < result['duration'] <= 260, result
            else:
                assert not result['count'], (css, result)

        def settle():
            page.evaluate('Promise.allSettled(moves().map(a => a.finished))')
            assert not page.evaluate('moves().length')

        def community_switch(kind, editor, animate=True):
            click('[data-do="cm-browse"]', '#cm-gallery' if animate else None)
            assert page.get_attribute('#panel', 'data-community-view') == kind
            assert page.locator('#overview').is_hidden()
            assert page.locator('#cm-gallery').is_visible()
            click('[data-do="cm-editor"]', editor if animate else None)
            assert page.get_attribute('#panel', 'data-community-view') is None
            assert page.locator('#cm-gallery').count() == 0
            assert page.locator(editor).first.is_visible()
            assert page.locator('#overview').is_visible() == (kind == 'lighting')

        assert not page.evaluate('moves().length')
        assert page.locator('#panel.quick').is_visible()
        click('[data-do="nav-gamepad"]', '#heading')
        click('[data-padcmd="group-1"]', '#pad-assignments')
        click('[data-padcmd="group-0"]', '#pad-assignments')
        click('[data-do="nav-quick"]', '#panel.quick > article')
        assert page.evaluate("""['#board','#case'].every(s =>
          getComputedStyle(document.querySelector(s)).transform === 'none')""")
        click('[data-do="nav-act"]', '#panel.act > article')
        settle()
        click('[data-do="nav-act"]')
        click('[data-do="all"]')
        click('[data-do="nav-snap"]', '.adv-card')
        click('[data-adv="tab-2"]', '.adv-editor')
        click('[data-adv="tab-7"]', '.adv-editor')
        click('[data-do="nav-remap"]', '#panel.remap > article')
        click('[data-do="map-fn"]', '.bind-display')
        click('[data-do="nav-rgb"]', '.light-block')
        click('[data-light="custom"]', '#gradient-studio')
        community_switch('lighting', '#gradient-studio')
        click('[data-light="effects"]', '.light-block')
        community_switch('lighting', '.light-block')
        click('[data-do="nav-profiles"]', '#panel.profiles > article')
        community_switch('keyboard', '#panel.profiles > article')
        click('[data-do="nav-settings"]', '#heading')
        click('[data-do="pref-motion"]')
        assert page.locator('body.still').count() == 1
        click('[data-do="nav-gamepad"]')
        click('[data-padcmd="group-2"]')
        click('[data-do="nav-rgb"]')
        community_switch('lighting', '.light-block', animate=False)
        click('[data-do="nav-settings"]')
        click('[data-do="pref-motion"]')
        click('[data-do="nav-keyboard"]', '#heading')
        page.emulate_media(reduced_motion='reduce')
        settle()
        click('[data-do="nav-profiles"]')
        community_switch('keyboard', '#panel.profiles > article', animate=False)
        click('[data-do="nav-help"]')
        click('[data-do="nav-gamepad"]')
        click('[data-padcmd="group-1"]')
        page.emulate_media(reduced_motion='no-preference')
        click('[data-do="nav-quick"]', '#heading')
        settle()
        assert not errors, errors
        print('App and nested tab motion, both Community galleries, rapid navigation, edit stability and both motion preferences passed.')
        browser.close()


if __name__ == '__main__':
    test()
