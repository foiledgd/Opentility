"""Exercise the exact embedded HTML and C loopback controller interface
with a simulated native driver and WebHID device. Linux and Chromium.
Run after building both dist/Opentility.html and dist/Opentility.exe."""
from pathlib import Path
import tempfile,subprocess,os,runpy,sys
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
os.chdir(root)
mock=runpy.run_path("tests/test-ui.py")['mock']
with tempfile.TemporaryDirectory() as t:
 exe=Path('dist/Opentility.exe').read_bytes()
 start=exe.index(b'<!doctype html>')
 end=exe.index(b'</html>',start)+7
 page=exe[start:end]
 assert page.count(b'__ATTACKTING_SESSION_TOKEN_000__')==1 and b"window.ATTACKTING_SESSION" in page
 source=Path(t,'app.html');source.write_bytes(page)
 binary=Path(t,'bridge')
 subprocess.run(['cc','-O2','-std=c11','tests/test-bridge.c','-lm','-o',str(binary)],check=True)
 proc=subprocess.Popen([binary,source],stdout=subprocess.PIPE)
 try:
  assert proc.stdout.readline().strip()==b'Ready'
  errors=[];calls=[];failed=[]
  with sync_playwright() as p:
   b=p.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
   w=b.new_page(viewport={'width':1440,'height':900})
   w.set_default_timeout(6500)
   w.add_init_script(mock+'\nhid.getDevices=async()=>[window.board];')
   w.on('pageerror',lambda e:(print(e,e.stack),errors.append(e)))
   w.on('request',lambda r:calls.append(r.headers.get('x-pad','')) if r.url.endswith('/pad') else None)
   w.on('response',lambda r:failed.append(r.status) if r.url.endswith('/pad') and not r.ok else None)
   w.route('https://**/*',lambda r:r.fulfill(
       json=[] if '/issues' in r.request.url else {'tag_name':'v5.0'},
       headers={'Access-Control-Allow-Origin':'*'}))
   w.goto('http://127.0.0.1:56868/')
   q=w.locator
   cmd=lambda c:q('[data-padcmd="'+c+'"]').first.click()
   click=lambda c:q('[data-do="'+c+'"]').first.click()
   def check():
    w.wait_for_timeout(80);assert not errors
    if q('dialog').is_visible():raise AssertionError(q('dialog').inner_text())
    if q('.pad-alert').count():raise AssertionError(q('.pad-alert').first.inner_text())
   def screen(n):
    if os.getenv('SHOTS'):
     w.wait_for_timeout(300);w.screenshot(path='study/desk-'+n+'.png')
   assert q('#rail .active').get_attribute('data-do')=='nav-keyboard'
   assert q('[data-do="nav-universal"].active').count()==1
   assert q('#uni-test [data-ut-key]').count()==104
   click('nav-gamepad')
   assert q('#pad-model').is_visible()
   assert q('#pad-preset option').all_text_contents()==['Standard','Racing','Platformer']
   assert q('[data-do="import"]').is_enabled()
   assert q('#rail .active').get_attribute('data-do')=='nav-gamepad'
   assert 'ViGEmBus' in q('.pad-platform').inner_text()
   assert not calls
   w.keyboard.down('w')
   expect(q('#pct-lx')).to_have_text('100%')
   w.keyboard.up('w')
   expect(q('#pct-lx')).to_have_text('0%')
   cmd('group-1');q('[data-padbind="20"]').click();w.keyboard.press('g')
   assert q('[data-padbind="20"] kbd').inner_text()=='G'
   w.reload();click('nav-gamepad');cmd('group-1');assert q('[data-padbind="20"] kbd').inner_text()=='G'
   cmd('start');check();q('[data-padcmd="stop"]').wait_for()
   assert q('[data-do="import"]').is_disabled()
   assert any(r.startswith('2,') and r.split(',')[21]=='71' for r in calls)
   w.wait_for_timeout(1200);assert '4' in calls
   w.keyboard.press('F12');q('[data-padcmd="start"]').wait_for()
   assert '0' in calls
   print('Digital controller started, mapping persisted, heartbeat and F12 passed')
   click('device');assert q('.model-row').count()>=400
   q('#model-search').fill('x85');screen('pick')
   q('.model-row').filter(has_text='X85 PRO').first.click();check()
   q('#uni-test').wait_for();w.keyboard.press('w')
   assert q('#u-unique').inner_text().startswith('1')
   assert q('[data-do="nav-remap"]').is_enabled()
   assert q('[data-do="nav-act"]').is_disabled()
   assert q('[data-do="nav-act"]').get_attribute('aria-disabled')=='true'
   screen('universal')
   click('nav-settings')
   q('[data-pref="autosave"]').select_option('650')
   q('[data-pref="accent"]').select_option('mint')
   click('pref-showNumbers')
   with w.expect_download() as dl:click('export-workspace')
   out=Path(t,'s.json');dl.value.save_as(out)
   q('#workspace-file').set_input_files(out);click('confirm');check()
   print('Model search, standard digital test, workspace export and import passed')
   click('nav-gamepad')
   w.evaluate("board.id=2755;board.cols[254].writeUInt16LE(380,2*14)")
   click('connect');q('#busy').wait_for(state='hidden');check()
   q('#pad-min').wait_for()
   q('#pad-priority').select_option('depth')
   assert q('#pad-priority').input_value()=='depth'
   w.evaluate('board.cols[254].writeUInt16LE(320,2*15)')
   assert w.evaluate('board.writes.length')==0 and q('[data-do="nav-act"]').is_disabled()
   cmd('start');check();q('[data-padcmd="stop"]').wait_for();w.wait_for_timeout(700)
   check()
   reports=[r for r in calls if r.startswith('3,')]
   print('Sample reports',reports[:2])
   assert len(reports)>=3 and any(int(r.split(',')[5])>17000 for r in reports)
   assert not failed
   screen('analog')
   click('nav-universal');w.wait_for_timeout(300);check()
   assert calls[-1]=='0' and w.evaluate('board.writes.length')==0
   click('device');q('dialog [data-do="disconnect"]').click()
   assert not w.evaluate('board.opened')
   print('Read-only X68 Max, analog bridge and stop on page change passed')
   w.evaluate('board.id=2902;board.cols[254].writeUInt16LE(640,2*14)')
   click('nav-gamepad');click('connect');q('#busy').wait_for(state='hidden',timeout=20000);check()
   cmd('start');check();w.wait_for_timeout(350)
   assert q('#pct-lx').inner_text()=='100%' and w.evaluate('board.writes.length')==0
   cmd('stop');click('nav-quick');check()
   assert q('.key').count()==66
   assert q('[data-key="82"] em').inner_text()
   click('nav-settings');click('pref-autoConnect')
   w.reload();q('#busy').wait_for(state='hidden',timeout=20000)
   assert w.evaluate('board.opened && board.writes.length===0')
   assert not errors and not failed
   print('X68 HE analog, 2D quick settings label and opt-in read-only reconnect passed')
   b.close()
 finally:
  proc.terminate();proc.wait()
