"""Exercise the browser picker, authorization recovery and real RGB UI with synthetic HID."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import os
root=Path(__file__).resolve().parents[1]
def fixture(name,start,stop):
    s=(root/'tests'/('test-'+name+'.cjs')).read_text()
    return s[s.index(start):s.index(stop,s.index(start))]
js=fixture('lamp-array','function fakeLamp(','function setup()')+fixture('wooting-rgb','function fakeWootingRGB(','function setup()')
js+=fixture('attack-rgb','function fake(','test(\'all 45')
js+="""
const assert={equal(a,b){if(a!==b)throw Error('Invalid packet')},ok(a){if(!a)throw Error('Packet validation failed')},fail(s){throw Error(s)}};
class Buffer extends Uint8Array{
 static alloc(n){return new Buffer(n)}
 writeUInt16LE(v,i){new DataView(this.buffer).setUint16(i,v,true)}
 writeUInt32LE(v,i){new DataView(this.buffer).setUint32(i,v,true)}
}
window.hid=new EventTarget();
window.previous=[];window.next=[];window.requests=[];
hid.requestDevice=options=>{
  requests.push({activated:navigator.userActivation.isActive,filters:options.filters});
  return Promise.resolve(next);
};
hid.getDevices=async()=>previous;
Object.defineProperty(navigator,'hid',{value:hid,configurable:true});
window.lamp=Object.assign(fakeLamp({count:12,start:2}),{vendorId:123,productId:456});
window.woot=fakeWootingRGB();
window.attack=()=>fake().board;
"""
with sync_playwright() as runtime:
    b=runtime.chromium.launch(executable_path=os.getenv("CHROMIUM"),args=["--no-sandbox"])
    p=b.new_page(viewport={"width":1390,"height":930})
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.add_init_script(js)
    p.set_default_timeout(7000)
    p.goto((root/'dist'/'Opentility.html').as_uri())
    q=p.locator
    def click(a):q('[data-do="'+a+'"]').first.click()
    def picker():
        click('capabilities');q('#dialog [data-do="usb-picker"]').click()
        expect(q('#usb-choose')).to_be_visible()
    def shot(name):
        if os.getenv('SCREEN_DIR'):
            p.wait_for_timeout(360)
            p.screenshot(path=os.environ['SCREEN_DIR']+'/'+name+'.png')
    try:
        click('connect')
        expect(q('#usb-choose')).to_be_visible()
        shot('usb-picker')
        expect(q('#usb-alert')).to_contain_text('no device')
        assert p.evaluate("requests[0].activated && requests[0].filters.some(f=>f.usagePage===0x59)")
        p.evaluate("window.unk={productName:'Wooting 60HE',collections:[],opened:false};next=[unk]")
        q('#usb-all').click()
        expect(q('#usb-alert')).to_contain_text('No verified')
        assert p.evaluate("requests[1].activated && !requests[1].filters.length && !unk.opened")
        p.evaluate('previous=[unk,lamp]')
        q('#usb-refresh').click()
        expect(q('.usb-device')).to_have_count(1)
        q('.usb-device').click()
        expect(q('#hw-result')).to_contain_text('Ready')
        assert p.evaluate('requests.length===2 && lamp.writes.length===0')
        assert q('[data-do="nav-act"]').is_disabled() and q('[data-do="nav-rgb"]').is_enabled()
        assert q('[data-hw-id]').count()==12
        q('[data-hw-id="3"]').click()
        q('[data-hw-paint="#fe5263"]').click()
        expect(q('#hw-result')).to_have_text('Live on keyboard')
        assert p.evaluate('lamp.writes.length===2 && lamp.writes[1][3]===3 && lamp.writes[1][5]===3')
        q('#hw-all').click()
        q('#hw-effect').select_option('lagoon')
        expect(q('#hw-result')).to_have_text('Live on keyboard')
        assert p.evaluate('lamp.writes.length===14')
        q('#hw-undo').click()
        expect(q('#hw-result')).to_have_text('Live on keyboard')
        q('#hw-reset').click()
        expect(q('#hw-result')).to_have_text('Device lighting restored')
        click('disconnect')
        assert p.evaluate('!lamp.opened')
        print('Empty prompt, explicit user activation, unfiltered retry, unknown HID, previously authorized board and 12 RGB lamps passed')
        p.evaluate('next=[woot];previous=[]')
        picker()
        q('#usb-choose').click()
        expect(q('#hw-result')).to_contain_text('Ready')
        assert p.evaluate('woot.commands.every(c=>[19,50].includes(c[3]))')
        q('#hw-effect').select_option('sunset')
        expect(q('#hw-result')).to_have_text('Live on keyboard')
        shot('usb-lighting')
        assert p.evaluate('woot.commands.some(c=>c[3]===30)')
        click('disconnect')
        p.wait_for_function("!woot.opened && woot.commands.at(-1)[3]===32")
        print('Wooting SDK lighting query, per-key gradient and automatic reset passed')
        p.evaluate('window.shark=attack();next=[shark]')
        click('connect')
        expect(q('#hw-result')).to_have_text('Read from keyboard',timeout=14000)
        assert p.evaluate('shark.writes.length===0')
        assert q('[data-do="nav-act"]').is_disabled()
        shot('verified-lighting')
        q('#hw-effect').select_option('2')
        expect(q('#hw-result')).to_have_text('Saved and verified')
        assert p.evaluate('shark.writes.length===1 && shark.led[0]===2')
        q('#hw-undo').click()
        expect(q('#hw-result')).to_have_text('Saved and verified')
        assert p.evaluate('shark.led[0]===4 && shark.led[3]===33')
        p.evaluate('shark.slot=2')
        q('#hw-effect').select_option('1')
        expect(q('#dialog-title')).to_have_text('Lighting paused')
        assert p.evaluate('shark.writes.length===2')
        assert q('[data-do="nav-rgb"]').is_disabled()
        print('Attack Shark USB detection, RGB edit, exact undo, write cutoff on profile change passed')
    except Exception:
        print('Errors',errors,'Dialog',q('dialog').inner_text()[:300])
        raise
    assert not errors,errors
    b.close()
