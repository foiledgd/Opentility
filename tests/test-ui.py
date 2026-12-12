"""Exercise the offline UI with a simulated WebHID. Never opens a physical device.
Set CHROMIUM to a Chromium executable, or install the Playwright Chromium engine.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os, tempfile, json
root=Path(__file__).resolve().parents[1]
os.chdir(root)
mock=Path('tests/test-device.cjs').read_text()
mock=mock[mock.index('function mock('):mock.index('  const window = {};')]
mock+="""
return board;
}
window.board=mock(2902,0x504,true);
const hid=new EventTarget();
hid.requestDevice=async ()=>[board];
Object.defineProperty(navigator, "hid", { value:hid, configurable:true });
"""
mock="""
const assert={equal:(a,b)=>{if(a!==b)throw Error('Simulated HID assertion '+a+' vs '+b)}, ok:x=>{if(!x)throw Error('Bad request')}, notEqual:(a,b)=>{if(a===b)throw Error('Mirrored Fn')}, deepEqual:(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b)),fail:s=>{throw Error(s)}};
class Buffer extends Uint8Array{
 static alloc(n){return new Buffer(n)}
 static from(v){return new Buffer(v)}
 writeUInt16LE(v,i){new DataView(this.buffer).setUint16(i,v,true)}
 writeUInt32LE(v,i){new DataView(this.buffer).setUint32(i,v,true)}
 copy(out,i,a=0,b=this.length){out.set(this.slice(a,b),i)}
}
"""+mock
err=[]
def test():
 with sync_playwright() as p, tempfile.TemporaryDirectory() as t:
  b=p.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
  w=b.new_page(viewport={'width':1390,'height':895})
  w.set_default_timeout(20000)
  w.add_init_script(mock)
  w.on('pageerror',lambda e: (print('ERROR',e,e.stack),err.append(e)))
  w.goto(Path('dist/Opentility.html').resolve().as_uri())
  q=w.locator
  click=lambda a:q('[data-do="'+a+'"]').first.click()
  def num(k,n):
   r=q('[data-value="'+k+'"]');r.fill(str(n));r.press('Enter')
  val=lambda k: q('[data-value="'+k+'"]').input_value()
  def shot(id):
   if os.getenv('SHOTS'):w.wait_for_timeout(240);w.screenshot(path='study/'+id+'.png')
  def check():
   q('#busy').wait_for(state='hidden',timeout=60000)
   if q('dialog').is_visible():raise AssertionError(q('dialog').inner_text())
   assert not err
  click('nav-quick')
  assert q('.key').count()==66
  assert val('act')=='1.50' and q('#profile strong').inner_text()=='Default'
  click('nav-profiles')
  assert 'Sample Pack' not in q('#panel').inner_text()
  q('#file').set_input_files('tests/fixture.json');click('confirm')
  assert q('#profile strong').inner_text()=='Default'
  q('.entryname').filter(has_text='Sample Pack').click()
  assert val('act')=='0.25' and val('lift')=='0.65' and val('press')=='0.40'
  print('66 keys, blank default and optional preset values OK')
  q('[data-key="41"]').click();click('move-settings');click('confirm')
  assert val('act')=='0.25' and val('lift')=='0.65' and q('.key.chosen').get_attribute('data-key')=='41'
  click('undo');assert q('.key.chosen').get_attribute('data-key')=='82'
  num('press',.135)
  assert val('press')=='0.135'
  click('undo');assert val('press')=='0.40'
  click('redo');assert val('press')=='0.135'
  click('undo')
  r=q('#range-act');rect=r.bounding_box()
  w.mouse.click(rect['x']+2,rect['y']+rect['height']/2)
  assert 1.6<=float(val('act'))<=1.9
  click('undo')
  assert val('act')=='0.25'
  click('nav-rapid');shot('rapid')
  click('split');assert q('#range-lift').count()==0
  click('undo');assert val('lift')=='0.65'
  click('rt');assert q('#range-press').count()==0
  click('undo')
  click('nav-act');shot('act')
  q('[data-key="14"]').click();q('[data-key="9"]').click(modifiers=['Control'])
  assert q('.chosen.key').count()==2
  click('all');assert q('.chosen.key').count()==66
  click('none');assert not q('.chosen.key').count()
  a=q('[data-key="8"]').bounding_box();d=q('[data-key="26"]').bounding_box()
  w.mouse.move(a['x']+10,a['y']+15);w.mouse.down();w.mouse.move(d['x']+20,d['y']+20,steps=8);w.mouse.up()
  assert q('.key.chosen').count()==4
  click('nav-dead');num('dead',.25);assert val('dead')=='0.25';click('undo')
  print('Per-key edit, undo/redo, drag selection, toggles OK')
  click('nav-profiles');shot('profiles')
  click('new');q('#title-input').fill('Play test');click('confirm')
  num('act',.45);w.reload();click('nav-quick');assert val('act')=='0.45'
  click('nav-remap');q('#assign').select_option(label='F5')
  assert 'F5' in q('.value').inner_text()
  click('original');assert 'Up arrow' in q('.value').inner_text()
  click('nav-rgb');q('#effect').select_option('1');q('[data-color="#ff3355"]').click();shot('rgb')
  assert q('#hex').inner_text()=='#FF3355'
  click('nav-test');w.keyboard.press('g');assert q('#count').inner_text()=='1'
  w.keyboard.down('Space');assert q('#held').inner_text()=='1';w.keyboard.up('Space');click('clear-test')
  assert q('#tested').inner_text()=='0 / 66'
  click('nav-profiles')
  with w.expect_download() as download:
   q('.chosen .entryactions [data-do="export"]').click()
  f=Path(t)/'test.json';download.value.save_as(f);assert json.loads(f.read_text())['profile']['name']=='Play test'
  q('.chosen .entryactions [data-do="delete"]').click();click('confirm')
  q('#file').set_input_files(f);q('#profile strong').filter(has_text='Play test').wait_for()
  assert val('act')=='0.45'
  print('Profile creation, persistence, remap, RGB, tester, import/export OK')
  click('pick');q('dialog [data-choose]').filter(has_text='Sample Pack').click()
  assert val('act')=='0.25'
  click('connect');check()
  print('Connected in simulation',q('#device').inner_text())
  assert w.evaluate('board.writes.length')==0
  def verified():
   q(".syncBadge.verified, .syncBadge.error").wait_for()
   check()
   assert q('.syncBadge').inner_text()=='Saved live'
  click('pick');q('dialog [data-choose]').filter(has_text='Sample Pack').click();verified()
  assert w.evaluate('board.cols[0][164]')==50 and w.evaluate('board.rate')==0
  print('Read-only connect, profile activation and verified live write passed')
  click('nav-test');click('live');q('#reading').filter(has_text='1.27').wait_for();click('live')
  click('nav-settings');shot('settings');click('backup-0');click('confirm');check()
  assert w.evaluate('board.cols[0][164]')==144 and w.evaluate('board.rate')==3
  print('Live analog, local backup and restore passed')
  click('nav-snap')
  adv=lambda x:q('[data-adv="'+x+'"]').first.click()
  adv('enable');verified();shot('pair')
  assert w.evaluate('(board.cols[7][9]&127)===7 && board.cols[9][9]===21 && board.cols[9][21]===9')
  click('undo');verified()
  assert w.evaluate('board.cols[7][9]===0 && board.cols[7][14]===7')
  click('redo');verified()
  assert w.evaluate('board.cols[9][9]===21')
  print('Verified A+D, undo and redo, existing W+E pair preserved')
  for mode in [2,3,4]:
   adv('tab-'+str(mode));q('[data-key="41"]').click()
   adv('enable');verified()
   assert w.evaluate('(board.cols[7][41]&127)')==mode
   adv('enable');verified()
   assert w.evaluate('board.cols[7][41]')==0
  print('Dynamic Keystroke, Mod Tap and Toggle applied and cleared')
  click('nav-macros')
  mc=lambda cmd:q('[data-macro="'+cmd+'"]').first.click()
  q('[data-key="26"]').click()
  start=w.evaluate('board.writes.length')
  mc('record');w.keyboard.press("g");w.wait_for_timeout(350)
  assert w.evaluate('board.writes.length')==start
  mc('stop');mc('bind');verified()
  assert w.evaluate('board.map[26*4]===9 && board.macros[0][0]===1')
  mc('unbind');verified()
  assert w.evaluate('board.map[26*4]===0')
  print('Macro recording, bind and unbind verified')
  click('nav-remap')
  q('[data-key="41"]').click();click('map-fn')
  q('#assign').select_option(label='F5');verified()
  assert w.evaluate('board.fn[41*4+2]')==62
  click('map-main');click('shortcut');click('confirm');verified()
  assert w.evaluate('board.map[41*4+1]===224 && board.map[41*4+2]===6')
  click('original');verified()
  print('Main and Fn assignment roundtrip passed')
  click('nav-rgb');q('[data-light="custom"]').first.click()
  q('[data-color="#ff3355"]').click();q('[data-light="fill-wasd"]').click()
  verified()
  assert w.evaluate('board.led[0]===13&&board.colors[3*9]===255&&board.colors[3*14+1]===51')
  print('Custom RGB profile verified')
  click('nav-profiles');q('[data-slot="2"]').click();check()
  assert w.evaluate('board.slot===2')
  print('Slot switched')
  click('nav-dead');num('top',.125);verified()
  assert w.evaluate('board.cols[251][82]===25')
  click('nav-performance');click('anti');q('#stab').select_option('3');click('swap');verified()
  assert w.evaluate('board.kbOption.join()')=='1,2,1,3,1'
  q('#switch-type').select_option('46');click('confirm');verified()
  assert w.evaluate('board.cols[252][82]===46')
  click('undo');verified()
  assert w.evaluate('board.cols[252][82]===0')
  print('Top dead zone, performance options, switch change and undo verified')
  click('nav-quick')
  before=w.evaluate('board.writes.length')
  w.evaluate("""()=>{const e=document.querySelector('#range-act');
   for(let i=20;i<=50;i+=5){e.value=String(i); e.dispatchEvent(new Event('input',{bubbles:true}));}}""")
  w.wait_for_timeout(400);assert w.evaluate('board.writes.length')==before
  w.evaluate("""document.querySelector('#range-act').dispatchEvent(new Event('change',{bubbles:true}))""")
  verified();assert w.evaluate('board.cols[0][164]===100')
  assert w.evaluate('board.writes.length')<=before+2
  print('Slider writes grouped on release')
  num('act',.56)
  q('.syncBadge.saving').filter(has_text='Saving').wait_for()
  num('act',.62);num('act',.65);verified()
  assert w.evaluate('board.cols[0][164]===130')
  print('Overlapping edits kept the newest value')
  w.evaluate("board.ignoreWrite=true")
  num('act',0.68);q('.syncBadge.error').wait_for()
  assert 'paused' in q('dialog').inner_text()
  assert w.evaluate('board.cols[0][164]===130')
  w.evaluate('board.ignoreWrite=false')
  q('dialog [data-do="reread"]').click();check();assert val('act')=='0.65'
  print('Failed verification paused and readback recovery passed')
  click('nav-help');click('licenses');click('cancel')
  click('device');click('disconnect')
  assert not w.evaluate('board.opened')
  check();b.close()
if __name__=='__main__':test()
