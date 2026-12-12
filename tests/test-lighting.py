"""Browser-level colour regression checks on the offline build and simulated WebHID."""
from pathlib import Path
import runpy,os
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
mock=runpy.run_path(str(root/'tests/test-ui.py'))['mock']
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox','--disable-webgl'])
 w=b.new_page(viewport={'width':1440,'height':900})
 errors=[]
 w.on('pageerror',lambda e:(print(e,e.stack),errors.append(e)))
 w.add_init_script(mock)
 w.set_default_timeout(16000)
 w.goto((root/'dist/Opentility.html').as_uri())
 q=w.locator
 def nav(name):q('[data-do="'+name+'"]').first.click()
 def tool(name):q('[data-light="'+name+'"]').first.click()
 def pick(num):q('#effect').select_option(str(num))
 def swatch(hex):q('[data-color="'+hex+'"]').first.click()
 def typed(hex):
  tool('hex');q('#rgb-hex-input').fill(hex);q('#rgb-hex-input').press('Enter')
 def color():return q('#hex').inner_text()
 def rain():return q('[data-light="rainbow"]').get_attribute('aria-checked')=='true'
 def verified():
  q('.syncBadge.verified,.syncBadge.error').wait_for()
  assert not errors and not q('.syncBadge.error').count(),q('dialog').inner_text()
 nav('nav-rgb')
 assert rain()
 typed('#00CBB2');assert not rain()
 q('#rgb-bright').fill('0');pick(0);pick(4);swatch('#ff3355')
 assert q('#rgb-bright').input_value()=='4'
 assert not rain()
 pick(1);swatch('#ff3355');pick(4);swatch('#3855ed');pick(1)
 assert color()=='#FF3355'
 w.reload();nav('nav-rgb');pick(4)
 assert color()=='#3855ED'
 tool('rainbow');assert rain()
 q('#rgb-custom').fill('#012345')
 assert color()=='#012345' and not rain()
 tool('copy');pick(1);assert color()=='#FF3355'
 tool('paste');assert color()=='#012345' and q('#effect').input_value()=='4'
 nav('undo');assert color()=='#FF3355'
 typed('fc3');assert color()=='#FFCC33'
 for fx in [1,2,4,5,6,7,8,9,10,11,12,14,15,16,17,18,19]:
  pick(fx);swatch('#00aaff');assert color()=='#00AAFF' and not rain()
  assert q('#effect').input_value()==str(fx)
  swatch('#ff3355')
  assert color()=='#FF3355'
  colors=w.eval_on_selector_all('#board .rgb-pixel','es=>es.map(e=>e.style.getPropertyValue("--key"))')
  assert any(x!='rgb(40,43,46)' for x in colors),fx
 pick(3);swatch('#ff8033');assert q('#effect').input_value()=='2' and color()=='#FF8033'
 pick(0);swatch('#00aaff');assert q('#effect').input_value()=='1'
 tool('freeze');assert q('#effect').input_value()=='13'
 assert q('#gs-zone').is_visible()
 nav('undo');assert q('#effect').input_value()=='1'
 print('17 colour presets, off, Neon, RGB copy, freeze, custom, HEX and persistence passed')
 w.evaluate('board.led=[4,1,4,24,2,99,100]')
 nav('connect');q('#busy').wait_for(state='hidden');assert rain()
 assert w.evaluate('board.writes.length')==0
 typed('ffffff');verified()
 assert w.evaluate('board.led')==[4,1,4,23,250,255,250]
 assert color()=='#FFFFFF'
 pick(5);swatch('#37d682');verified()
 assert w.evaluate('board.led')==[5,1,4,7,55,214,130],w.evaluate('board.led')
 pick(4);verified()
 assert w.evaluate('board.led')==[4,1,4,23,250,255,250]
 before=w.evaluate('board.writes.length')
 box=q('#colour-plane').bounding_box()
 left=box['x'];top=box['y']
 w.mouse.move(left+25,top+2);w.mouse.down()
 w.mouse.move(left+box['width']*.7,top+box['height']*.4,steps=6)
 w.wait_for_timeout(500)
 assert w.evaluate('board.writes.length')==before
 w.mouse.up(); verified()
 assert w.evaluate('board.writes.length')==before+1
 assert color()=='#'+''.join('%02X'%d for d in w.evaluate('board.led.slice(4)'))
 nav('undo');verified()
 assert color()=='#FFFFFF'
 assert not errors
 print('Verified correct hardware mode, RGB, white encoding and grouped picker writes')
 b.close()
