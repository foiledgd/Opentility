"""Exercise the bundled VIA editor using a synthetic USB interface."""
import os, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
DEFINITION = {
    "name": "Demo 65",
    "vendorId": "0xF1BE", "productId": "0x9812",
    "matrix": {"rows": 5, "cols": 15}, "menus": ["qmk_rgblight"],
    "layouts": {"keymap": [
        [f"{row},{col}" for col in range(15)] for row in range(5)
    ]},
}
MOCK = """
const fakeHid = new EventTarget();
const report = [{reportId:0,items:[{reportSize:8,reportCount:32}]}];
window.codes = Array.from({length:150},(_,i)=>i<75?i+4:1);
codes[2]=0x5201;
window.lights = {1:[200],2:[1],3:[80],4:[12,255]};
window.calls=[];
window.prompts=0;
window.board = Object.assign(new EventTarget(),{
  productName:'Demo 65',vendorId:0xF1BE,productId:0x9812,opened:false,
  collections:[{usagePage:0xff60,usage:0x61,inputReports:report,outputReports:report}],
  async open(){this.opened=true;},
  async close(){this.opened=false;},
  async sendReport(id,msg){
    const reply = new Uint8Array(msg);
    calls.push([...reply]);
    const view=new DataView(reply.buffer);
    const [command,a,b,c,d,e]=msg,index=a*75+b*15+c;
    if (command===1) reply.set([0,12],1);
    else if (command===17) reply[1]=2;
    else if (command===18) {
      for(let i=0;i<c/2;i++) view.setUint16(4+2*i,codes[(a*256+b)/2+i]);
    } else if (command===4) view.setUint16(4,codes[index]);
    else if (command===5) { if (!this.ignore) codes[index]=256*d+e; }
    else if (command===8 && a===2) reply.set(lights[b],3);
    else if (command===7 && a===2) lights[b]=b===4?[c,d]:[c];
    else if(command!==9) throw Error('Unknown operation');
    if (!this.silent) {
      this.dispatchEvent(Object.assign(new Event('inputreport'),{reportId:id,data:view}));
    }
  }
});
fakeHid.requestDevice=async filters=>{++prompts;return [board]};
Object.defineProperty(navigator,'hid',{value:fakeHid});
window.unplug=()=>fakeHid.dispatchEvent(Object.assign(new Event('disconnect'),{device:board}));
"""
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1430,'height':930},accept_downloads=True)
    page.set_default_timeout(4200)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script(MOCK)
    page.goto((ROOT/'dist'/'Opentility.html').as_uri())
    q=page.locator
    test=page.evaluate

    def file(data):
        q('#vh-file').set_input_files({'name':'board.json','mimeType':'application/json',
                                      'buffer':json.dumps(data).encode()})

    def start():
        q('[data-do="device"]').first.click()
        q('#dialog [data-do="via-hardware"]').first.click()
        expect(q('#vh-connect')).to_be_enabled()

    def no_writes():
        assert test('calls.every(([cmd])=>![5,7,9].includes(cmd))')

    def connected():
        expect(q('#vh-layer')).to_be_enabled()
        assert test('board.opened')
        assert q('[data-vh-index]').count()==75

    # Searching the built-in registry cannot initiate a USB read or write.
    start()
    q('#vh-search').fill('Keychron Q1V1 ANSI Knob')
    expect(q('#vh-name')).to_have_text('Keychron Q1V1 ANSI Knob')
    assert q('#vh-models option').count()>=1700
    assert test('prompts===0 && calls.length===0')
    q('#vh-clear').click()
    file({'layers':[['KC_A']]})
    expect(q('#vh-status')).to_contain_text('definition')
    file(DEFINITION)
    expect(q('#vh-name')).to_have_text('Demo 65')
    q('#vh-connect').click()
    connected()
    no_writes()
    expect(q('#vh-layer option')).to_have_count(2)
    expect(q('[data-vh-index="0"] b')).to_have_text('A')
    expect(q('[data-vh-index="2"]')).to_have_attribute("aria-disabled","true")
    q('[data-vh-index="0"]').click()
    q('[data-vh-code="5"]').click()
    expect(q('#vh-status')).to_contain_text('Saved live')
    assert test('codes[0]===5 && calls.filter(([c])=>c===5).length===1')
    expect(q('[data-vh-index="0"] b')).to_have_text('B')
    expect(q('#vh-restore')).to_be_enabled()
    with page.expect_download() as download:
        q('#vh-backup').click()
    data=json.loads(download.value.path().read_text())
    assert data['keymap'][0][0]==4 and data['keymap'][0][2]==0x5201 and data['layerCount']==2
    q('#vh-layer').select_option('1')
    q('[data-vh-index="1"]').click()
    q('[data-vh-code="6"]').click()
    expect(q('#vh-status')).to_contain_text('Saved live')
    assert test('codes[76]===6')
    q('#vh-layer').select_option('0')
    q('#vh-undo').click()
    expect(q('#vh-layer')).to_have_value('1')
    assert test('codes[76]===1')
    q('#vh-undo').click()
    expect(q('#vh-layer')).to_have_value('0')
    assert test('codes[0]===4')
    q('[data-vh-code="6"]').click()
    q('#vh-restore').click()
    assert test('codes[0]===4')
    # A changed key on hardware invalidates stale writes.
    test('codes[0]=9')
    q('[data-vh-code="5"]').click()
    expect(q('#vh-status')).to_contain_text('changed')
    expect(q('[data-vh-index="0"] b')).to_have_text('F')
    assert test('codes[0]===9')
    # Lighting uses the same serialized connection.
    light=q('#via-lights [data-vl-field="1"]')
    expect(light).to_be_enabled()
    light.evaluate("(node)=>{node.value='124';node.dispatchEvent(new Event('change',{bubbles:true}))}")
    page.wait_for_function("calls.some(([c])=>c===9)")
    assert test('lights[1][0]===124')
    q('#vh-disconnect').click()
    page.wait_for_function('!board.opened')
    print('Layer editing, readback, original snapshot, undo, restore, conflict checks and light change passed.')
    # Unknown boards need their own matching definition before any HID exchange.
    test('calls.length=0')
    start()
    q('#vh-connect').click()
    expect(q('#vh-summary')).to_contain_text('Definition needed')
    prompt_count=test('prompts')
    file(dict(DEFINITION,vendorId='0x1234'))
    expect(q('#vh-status')).to_contain_text('does not match')
    expect(q('#vh-connect')).to_be_disabled()
    assert test('!board.opened && calls.length===0')
    file(DEFINITION)
    q('#vh-connect').click()
    connected()
    assert test('prompts')==prompt_count
    no_writes()
    test('unplug()')
    expect(q('#vh-connected')).to_have_text('Disconnected')
    expect(q('#vh-layer')).to_be_disabled()
    q('#vh-disconnect').click()
    print('Unknown device, mismatched definition, preselection and loss of USB passed.')
    # A built-in 5×15 matrix is detected straight from Connect Keyboard.
    test('''()=>{
      board.vendorId=39252; board.productId=39280; board.productName='ANGLE65';
      codes.splice(0,75,
        41,30,31,32,33,34,35,36,37,38,39,45,46,0,42,
        43,20,26,8,21,23,28,24,12,18,19,47,48,49,76,
        57,4,22,7,9,10,11,13,14,15,51,52,0,40,75,
        225,0,29,27,6,25,5,17,16,54,55,56,229,82,78,
        224,227,226,0,0,0,44,0,0,0,230,0x5201,80,81,79);
    }''')
    q('[data-do="connect"]').first.click()
    expect(q('#vh-layer')).to_be_enabled()
    expect(q('#vh-board-name')).to_have_text('ANGLE65')
    assert q('[data-vh-index]').count()==66 and test('board.opened')
    no_writes()
    assert test('prompts')==prompt_count+1
    q('[data-vh-index="16"]').click()
    q('[data-vh-code="9"]').click()
    expect(q('#vh-status')).to_contain_text('Saved live')
    if os.getenv("SCREEN_DIR"):
        page.screenshot(path=os.path.join(os.environ["SCREEN_DIR"], "via-editor.png"))
    q('#vh-undo').click()
    page.keyboard.press("Escape")
    page.wait_for_function('!board.opened')
    # Close during a read, then reconnect and ensure no stale handler remains.
    test('board.silent=true; ViaEditor.open(board)')
    page.wait_for_function('board.opened')
    page.keyboard.press("Escape")
    page.wait_for_function('!board.opened')
    test('board.silent=false; board.ignore=true; ViaEditor.open(board)')
    expect(q('#vh-layer')).to_be_enabled()
    q('[data-vh-index="0"]').click()
    q('[data-vh-code="5"]').click()
    expect(q('#vh-connected')).to_have_text('Disconnected')
    expect(q('#vh-layer')).to_be_disabled()
    assert test('codes[0]===41 && !board.opened')
    assert not errors, errors
    print('Built-in USB detection, cancel, close and failed verification passed.')
    browser.close()
