"""Functional tests of the embedded keyboard directory, user layouts and remapping."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
with sync_playwright() as runtime:
    b=runtime.chromium.launch(executable_path=os.getenv("CHROMIUM"),args=["--no-sandbox"])
    page=b.new_page(viewport={"width":1430,"height":930})
    errors=[]
    page.on("pageerror",lambda e:errors.append(e.stack))
    page.set_default_timeout(3800)
    page.goto((root/'dist/Opentility.html').as_uri())
    q=page.locator
    def press(id):
        q('[data-do="'+id+'"]').first.click()
    def shot(name):
        if os.getenv("SCREEN_DIR"):
            page.wait_for_timeout(300)
            page.screenshot(path=os.environ["SCREEN_DIR"]+'/'+name+'.png')
    press('device')
    print('Models including universal', q('.model-row').count())
    assert q('.model-row').count()>=400
    shot("directory")
    q('#model-search').fill('aula hero 68')
    assert q('.model-row').count()>=6
    q('.model-row').filter(has_text='HERO 68 HE Pro').click()
    assert q('#u-layout').input_value()=='65'
    assert q('[data-do="nav-rgb"]').is_disabled()
    assert q('.u-keys [data-ut-key]').count()==68
    press('nav-remap')
    q('#digital-bindings [data-ut-key="KeyA"]').click()
    q('[data-rb-cat="Symbols"]').click()
    q('#bindings [aria-label="Copyright"]').click()
    assert q('#digital-bindings [data-ut-key="KeyA"] b').inner_text()=='©'
    press('original');press('device')
    q('[data-brand="Wooting"]').click()
    assert q('.model-row').count()>=10
    assert q('.model-row .model-tag.analog').count()>=8
    q('.model-row').filter(has_text='Wooting 60HE+').click()
    assert 'Wooting 60HE+' in q('#device').inner_text()
    press('device')
    q('[data-brand="market"]').click()
    assert q('.model-row').count()>=100
    q('#model-search').fill('temu')
    assert q('.model-row').count()>=100
    press('custom-new');q('#custom-name').fill('Night Shift <68>')
    q('#custom-size').select_option('65');press('custom-create')
    assert 'Night Shift <68>' in q('#device').inner_text()
    q('#u-edit-layout').click()
    q('[data-u-edit-code="KeyA"]').click()
    q('#u-key-legend').fill('Alpha')
    q('#u-add-code').fill('F13')
    q('#u-add-key').click()
    q('#u-apply-layout').click()
    page.reload()
    assert 'Alpha' in q('[data-ut-key="KeyA"] b').inner_text()
    assert q('[data-ut-key="F13"]').count()==1
    press('nav-remap')
    q('#digital-bindings [data-ut-key="F13"]').click()
    assert q('#extra-source').input_value()=='104'
    press('device');press('via-open')
    def file(data):
        return {'name':'board.json','mimeType':'application/json','buffer':json.dumps(data).encode()}
    q('#via-file').set_input_files(file({'name':'TinyPad','matrix':{'rows':1,'cols':3},'layouts':{'keymap':[['0,0','0,1','0,2']]}}))
    q('#via-pair').set_input_files(file({'layers':[['KC_A','KC_B','KC_C']]}))
    expect(q('#via-status')).to_contain_text('3 distinct key codes')
    q('#via-use').click()
    assert q('.u-keys [data-ut-key]').count()==3
    page.reload()
    assert 'TinyPad' in q('#device').inner_text() and q('[data-ut-key="KeyC"]').count()==1
    press('nav-remap')
    assert q('#digital-bindings .u-cap').count()==3
    press('device');q('[data-brand="Custom"]').click()
    q('[aria-label="Edit TinyPad"]').click();press('custom-remove');press('confirm')
    assert not q('.model-row').filter(has_text='TinyPad').count()
    assert not errors,errors
    print('Brand/market search, lighting lockout, digital remapping, layout designer, VIA import, persistence and deletion passed')
    b.close()
