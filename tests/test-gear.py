"""Test tap, lift, drag, cancel and undo in Chromium with local profiles."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
os.chdir(root)
errors = []

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1440,'height':920})
    page.on('pageerror', lambda e: (print(e,e.stack),errors.append(e)))
    page.set_default_timeout(4000)
    page.goto(Path('dist/Opentility.html').resolve().as_uri())
    q,mouse,keyboard,wait = page.locator,page.mouse,page.keyboard,page.wait_for_timeout
    gear,hub,card = q('#key-gear'),q('#key-gear .gear-hub'),q('#key-gear .gear-info')
    def shot(name):
        if os.getenv('SHOTS'):
            page.screenshot(path='study/gear-'+name+'.png')
    def key(i):return q(f'#board [data-key="{i}"]')
    def center(el):
        r=el.bounding_box()
        return r['x']+r['width']/2,r['y']+r['height']/2
    def click(item):q('[data-do="'+item+'"]').first.click()
    def val(field='act'):return q(f'[data-value="{field}"]').input_value()
    def hold(i=14):
        mouse.move(*center(key(i)))
        mouse.down()
        gear.wait_for()
        assert not q('#marquee').is_visible()
    def drag(i):
        mouse.move(*center(key(i)),steps=8)
        assert not q('#marquee').is_visible()
    def done():
        mouse.up()
        assert gear.count()==0 and not q('[data-gear]').count()
        assert not errors, errors
    click('nav-quick')
    click('pick')
    q('[data-choose="fps"]').click()
    key(14).click()
    assert val()=='0.50'
    wait(550)
    assert not gear.count()
    hold()
    wait(490)
    print(card.inner_text())
    assert '0.50 mm' in card.inner_text()
    shot('lift')
    drag(62)
    shot('target')
    assert 'Release to copy' in card.inner_text()
    done()
    assert q('.key.chosen').get_attribute('data-key')=='62' and val()=='0.50'
    assert val('press')=='0.20'
    click('undo')
    assert val()=='1.50'
    click('redo')
    assert val()=='0.50'
    click('undo')
    print('Hold and drag, target selection, undo and redo OK')
    hold()
    mouse.up()
    assert gear.is_visible()
    wait(520)
    mouse.move(*center(hub)); mouse.down(); drag(20)
    assert all(abs(a-b)<1 for a,b in zip(center(hub),center(key(20))))
    done()
    assert val()=='0.50'
    click('undo')
    assert val()=='1.50'
    hold()
    drag(20)
    keyboard.press('Escape')
    done()
    key(20).click()
    assert val()=='1.50'
    hold()
    drag(9)
    assert 'match' in card.inner_text()
    done()
    assert q('[data-do=undo]').first.is_disabled()
    hold()
    mouse.move(1,1)
    done()
    assert q('[data-do=undo]').first.is_disabled()
    print('Pick up a parked gear, escape, identical settings and outside cancellation OK')
    page.evaluate('document.activeElement.blur()')
    keyboard.down('w')
    gear.wait_for()
    keyboard.up('w')
    assert gear.is_visible()
    key(20).click()
    assert not gear.count() and val()=='0.50'
    click('undo')
    click('nav-act')
    hold()
    assert 'Rapid Trigger' not in card.inner_text()
    drag(20)
    done()
    assert val()=='0.50'
    click('nav-quick')
    assert not q('[data-value=press]').count()
    click('undo')
    click('nav-rapid')
    hold()
    drag(20);done()
    click('nav-quick')
    assert val()=='1.50' and val('press')=='0.20'
    click('undo')
    print('Physical key, click target, isolated actuation and Rapid Trigger OK')
    click('nav-dead')
    key(14).click()
    r=q('[data-value=dead]')
    r.fill('0.45'); r.press('Enter')
    hold()
    drag(20);done()
    assert val('dead')=='0.45'
    click('undo')
    assert val('dead')=='0.20'
    click('nav-rgb')
    q('[data-light=custom]').first.click()
    q('[data-color="#ff3355"]').click()
    key(14).click()
    q('[data-color="#ff3355"]').click()
    before=page.evaluate('localStorage.getItem("x68.utility.v1")')
    hold()
    assert '#FF3355' in card.inner_text()
    assert before==page.evaluate('localStorage.getItem("x68.utility.v1")')
    drag(20);done()
    assert page.evaluate('JSON.parse(localStorage.getItem("x68.utility.v1")).profiles.find(p=>p.id==="fps").patch.colors[20].join()')=='255,51,85'
    click('undo')
    print('Dead zone, RGB, no paint on lift and undo OK')
    click('nav-quick')
    page.set_viewport_size({'width':1120,'height':645})
    page.emulate_media(reduced_motion='reduce')
    wait(330)
    hold(20);mouse.up()
    assert gear.is_visible()
    assert gear.evaluate("el=>el.getAnimations({subtree:true}).length")==0
    shot('compact')
    x,y=center(card)
    assert x<1120 and y<645
    key(14).click()
    assert not gear.count() and val()=='1.50'
    assert not errors,errors
    print('Reduced motion and compact window OK')
    browser.close()
