"""End-to-end binding and chooser tests on the actual embedded application with a mock Win32 bridge."""
from pathlib import Path
import os, tempfile, subprocess, runpy
from playwright.sync_api import sync_playwright,expect

os.chdir(Path(__file__).resolve().parents[1])
mock=runpy.run_path("tests/test-ui.py")["mock"]
exe=Path('dist/Opentility.exe').read_bytes()
with tempfile.TemporaryDirectory() as root, sync_playwright() as pw:
    html=Path(root,'app.html')
    html.write_bytes(exe[exe.index(b'<!doctype html>'):exe.index(b'</html>')+7])
    binary=Path(root,'bridge')
    subprocess.run(['cc','-O2','-std=c11','tests/test-bridge.c','-lm','-o',str(binary)],check=True)
    proc=subprocess.Popen([binary,html],stdout=subprocess.PIPE)
    try:
        assert proc.stdout.readline().strip()==b'Ready'
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
        w=browser.new_page(viewport={'width':1460,'height':950})
        w.set_default_timeout(4500)
        w.add_init_script(mock+'\nwindow.selectLate=null;hid.requestDevice=()=>new Promise(res=>window.selectLate=()=>res([board]));')
        w.route('https://**/*',lambda r:r.abort())
        errors=[]; packets=[]
        w.on('pageerror',lambda e:errors.append(str(e)))
        w.on('request',lambda r:packets.append(r.headers.get('x-actions','')) if r.url.endswith('/actions') else None)
        w.goto('http://127.0.0.1:56868/')
        q=w.locator
        def click(x): q(f'[data-do="{x}"]').first.click()
        def cat(x): q(f'[data-rb-cat="{x}"]').click()
        def choose(x): q(f'#bindings .actionKey[aria-label="{x}"]').first.click()
        def select(x): q(f'#board [data-key="{x}"]').click()
        def profile(x):
            click('pick')
            q(f'#dialog [data-choose="{x}"]').click()
            click('nav-remap')
        def stored(): return w.evaluate("JSON.parse(localStorage.getItem('x68.utility.v1'))")
        click('connect'); q('.usb-wait button').click()
        expect(q('#dialog-title')).to_have_text('No keyboard selected')
        w.evaluate('selectLate()')
        click('cancel')
        assert w.evaluate('board.reads.length+board.writes.length')==0
        click('nav-remap'); select(14)
        click('remap-try'); choose('Copy')
        w.keyboard.press('w')
        expect(q('#remap-result')).to_contain_text('Ctrl + C')
        click('remap-discard')
        assert q('.rb-current .value').inner_text()=='W'
        click('remap-try');cat('Symbols');choose('Copyright');click('remap-apply')
        assert stored()['profiles'][0]['patch']['companion']['26']['text']=='©'
        assert not packets
        click('remap-link');click('confirm')
        profile('fps');click('remap-link');click('confirm')
        select(14)
        assert q('.rb-current .value').inner_text()=='©'
        cat('Mouse');choose('Move right')
        data=stored()
        assert all(x['patch']['companion']['26']['x']==14 for x in data['profiles'][:2])
        assert data['profiles'][1]['patch']['keys']['14']['act']==50
        assert not data['profiles'][0]['patch']['keys'].get('14',{}).get('act')
        click('undo')
        assert stored()['shared']['companion']['26']['text']=='©'
        click('redo');click('remap-link');click('original')
        profile('default'); select(14)
        assert 'Move' in q('.rb-current .value').inner_text()
        click('rb-start');assert not packets;click('confirm')
        expect(q('[data-do="rb-stop"]')).to_be_visible()
        assert packets[0]=='start;26,v,14,0',packets
        click('original');expect(q('[data-do="rb-start"]')).to_be_disabled()
        w.wait_for_function("document.querySelector('.rb-chip')===null")
        assert 'stop' in packets
        click('capabilities');click('cap-digital')
        assert q('[data-do="nav-rapid"]').is_disabled()
        click('nav-remap')
        assert q('[data-do="map-fn"]').is_disabled()
        q('#extra-source').select_option(label='F5')
        cat('Emoji');choose('Thumbs up like')
        assert stored()['shared']['companion']['62']['text']=='👍'
        w.reload();click('nav-remap');expect(q('.rb-chip').first).to_contain_text('👍')
        click('rb-start');click('confirm');expect(q('[data-do="rb-stop"]')).to_be_visible()
        assert 'start;62,t,d83ddc4d' in packets,packets
        click('rb-stop')
        w.evaluate('navigator.hid.requestDevice=async()=>[board]')
        click('connect')
        expect(q('#device')).to_contain_text('Connected',timeout=10000)
        click('nav-remap');select(41);click('remap-try');cat('Shortcuts');choose('Paste')
        w.wait_for_timeout(500)
        assert w.evaluate('board.writes.length')==0
        click('remap-apply')
        expect(q('#sync-status')).to_contain_text('Saved live',timeout=8500)
        assert w.evaluate('board.map[41*4+1]===224 && board.map[41*4+2]===25')
        assert not errors,errors
        print('Chooser cancel and late result, trial, global linking, undo, host activation/stop, digital mode, emoji, and X68 live write passed')
        browser.close()
    finally:
        proc.terminate()
        proc.wait(timeout=3)
