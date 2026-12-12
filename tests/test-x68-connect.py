"""Non-Pro X68 HE connection regressions. Chromium sends only to in-memory USB fixtures."""
import json
import os
import re
from pathlib import Path
from runpy import run_path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
# Use the same feature-report contents and checksums as the full editor tests.
FIXTURE = run_path(str(ROOT / 'tests/test-ui.py'))['mock']
SAMPLES = [(2270, 0x303, False), (2472, 0x411, False), (2902, 0x504, True)]
CHOOSER = """
window.trace = {requests:[], clicked:false};
document.addEventListener('click', event=>{
  if(event.target.closest('#top [data-do="connect"]'))
    trace.clicked=event.isTrusted;
},true);
navigator.hid.getDevices=async()=>[];
navigator.hid.requestDevice=async ({filters})=>{
  trace.requests.push({
    filters, gesture:navigator.userActivation.isActive,
    focused:document.activeElement?.dataset.do,
    busy:!document.getElementById('busy').hidden
  });
  return [window.board];
};
"""


def exercise(browser, device_id, firmware, shifted):
    page = browser.new_page(viewport={'width': 1390, 'height': 895})
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    args = json.dumps([device_id, firmware, shifted])
    fixture = FIXTURE.replace('mock(2902,0x504,true)', f'mock(...{args})')
    page.add_init_script(fixture + CHOOSER)
    page.goto(os.environ.get('OPENTILITY_TEST_URL') or (ROOT / 'dist/Opentility.html').as_uri())
    q = page.locator
    q('#device').click()
    q('#dialog [data-do="cap-digital"]').click()
    expect(q('#profile strong')).to_have_text('Universal keyboard')
    expect(q('[data-do="nav-act"]')).to_be_disabled()
    expect(q('[data-do="nav-rgb"]')).to_be_disabled()
    assert page.evaluate('trace.requests.length === 0 && !board.opened')

    # Use a trusted activation event. A script-injected .click() would miss
    # the chooser timing and focus regressions this test is designed to catch.
    connect = q('#top [data-do="connect"]')
    connect.focus()
    expect(connect).to_be_focused()
    if device_id == 2472:
        connect.click()
    else:
        connect.press('Enter')
    trace = page.evaluate('window.trace')
    assert trace['clicked'] and len(trace['requests']) == 1, trace
    request = trace['requests'][0]
    assert request['gesture'] and request['focused'] == 'connect' and not request['busy'], trace
    assert {'vendorId': 0x3151, 'productId': 0x502D} in request['filters'], request
    q('#busy').wait_for(state='hidden', timeout=45000)
    assert not q('#dialog').is_visible(), q('#dialog').inner_text()
    assert page.evaluate('[board.id, board.revision, board.opened]') == [device_id, firmware, True]
    expect(q('.cap-mode')).to_have_text('Onboard')
    expect(q('#device')).to_contain_text('Attack Shark X68 HE')
    expect(q('#profile strong')).to_have_text('Onboard Profile')
    expect(q('[data-do="nav-quick"]')).to_have_class(re.compile(r'\bactive\b'))
    expect(q('#board .key')).to_have_count(66)
    expect(q('#board')).to_be_visible()
    act, lighting = q('[data-do="nav-act"]'), q('[data-do="nav-rgb"]')
    expect(act).to_be_enabled()
    expect(lighting).to_be_enabled()
    act.click()
    expect(q('[data-value="act"]')).to_have_value('2.00')
    expect(q('#range-act')).to_be_enabled()
    lighting.click()
    swatch = q('[data-color="#ff3355"]')
    expect(swatch).to_be_enabled()
    assert page.evaluate('board.reads.length > 0 && board.writes.length === 0')
    assert page.evaluate('board.led.slice(4)') == [42, 144, 241]

    # One explicit colour change should update the on-device effect, then
    # read it back without writing any unrelated setting.
    swatch.click()
    expect(q('.syncBadge.verified')).to_have_text('Saved live', timeout=20000)
    assert page.evaluate('board.writes.map(b=>b[0])') == [7]
    assert page.evaluate('board.led.slice(4)') == [255, 51, 85]
    expect(q('#hex')).to_have_text('#FF3355')
    assert not errors, errors
    q('#device').click()
    q('#dialog [data-do="disconnect"]').click()
    for _ in range(80):
        if page.evaluate('!board.opened'):
            break
        page.wait_for_timeout(50)
    assert page.evaluate('!board.opened')
    assert not errors, errors
    page.close()
    print(f'X68 HE {device_id} V{firmware:X} passed. Trusted Connect, read-only setup, editor, actuation, live RGB and disconnect.')


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
        for sample in SAMPLES:
            exercise(browser, *sample)
        browser.close()
