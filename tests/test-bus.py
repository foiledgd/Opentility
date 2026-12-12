"""Check the Windows resources and exercise gamepad setup on Linux.

Run after building dist/Opentility.exe. Like test-desktop.py this needs exclusive
use of port 56868. Never executes the PE files or connects to a real device.
Set CHROMIUM to an executable or install the Playwright Chromium browser.
"""
from hashlib import sha256
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import re
from struct import unpack_from
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PORT = 56868
ORIGIN = f'http://127.0.0.1:{PORT}'


def rcdata(exe):
    """Read numeric RCDATA resources from the launcher's PE32+ image."""
    pe, = unpack_from('<I', exe, 0x3c)
    assert exe[:2] == b'MZ' and exe[pe:pe + 4] == b'PE\0\0'
    sections, = unpack_from('<H', exe, pe + 6)
    optional, = unpack_from('<H', exe, pe + 20)
    assert unpack_from('<H', exe, pe + 24)[0] == 0x20b
    rsrc, = unpack_from('<I', exe, pe + 24 + 112 + 8 * 2)

    def offset(rva):
        for i in range(sections):
            address, size, raw = unpack_from('<III', exe, pe + 24 + optional + 40 * i + 12)
            if address <= rva < address + size:
                return raw + rva - address
        raise AssertionError(f'Invalid resource address {rva:#x}')

    base = offset(rsrc)

    def directory(entry):
        assert entry & 0x80000000
        start = base + (entry & 0x7fffffff)
        named, ids = unpack_from('<HH', exe, start + 12)
        return dict(unpack_from('<II', exe, start + 16 + 8 * i) for i in range(named + ids))

    files = {}
    for key, languages in directory(directory(0x80000000)[10]).items():
        record, = directory(languages).values()
        rva, length = unpack_from('<II', exe, base + record)
        start = offset(rva)
        files[key] = exe[start:start + length]
    return files


def check_auth(token):
    assert re.fullmatch('[a-f0-9]{32}', token)
    headers = {'Origin': ORIGIN, 'Sec-Fetch-Site': 'same-origin', 'X-Attackting': token}

    def request(command, change=None, method='POST', body=b''):
        fields = {**headers, 'X-Pad': command, **(change or {})}
        connection = HTTPConnection('127.0.0.1', PORT, timeout=5)
        try:
            connection.request(method, '/pad', body, {k: v for k, v in fields.items() if v is not None})
            response = connection.getresponse()
            return response.status, response.read()
        finally:
            connection.close()

    bad_token = ('1' if token[0] == '0' else '0') + token[1:]
    for command in ('7', '8'):
        for change in ({'X-Attackting': None}, {'X-Attackting': bad_token},
                       {'Origin': 'https://example.invalid'}, {'Sec-Fetch-Site': 'cross-site'},
                       {'Host': 'localhost'}):
            assert request(command, change)[0] == 404
        assert request(command, method='GET')[0] == 404
        assert request(command, body=b'1')[0] == 404
        status, data = request(command + ',0')
        assert status == 200 and json.loads(data)['ok'] is False
    status, data = request('7')
    assert status == 200 and json.loads(data) == {'ok': True, 'mode': 0, 'status': 'absent'}
    print('Unauthorized and malformed setup requests rejected, driver still absent')


def check_setup(browser):
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    page.set_default_timeout(6500)
    errors, calls = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda r: calls.append(r.headers.get('x-pad'))
            if r.url == ORIGIN + '/pad' else None)
    page.goto(ORIGIN + '/')
    q = page.locator
    setup = q('[data-padcmd="setup"]')
    if not setup.is_visible():
        q('#rail [data-do="nav-gamepad"]').first.click()
    setup.wait_for()
    assert not calls, calls
    check_auth(page.evaluate('window.ATTACKTING_SESSION'))

    def response_for(command):
        return page.expect_response(lambda r: r.url == ORIGIN + '/pad'
                                    and r.request.headers.get('x-pad') == command)

    def expect_result(response, status, mode=0):
        assert response.status == 200
        assert response.json() == {'ok': True, 'mode': mode, 'status': status}

    with response_for('7') as probe:
        setup.click()
    expect_result(probe.value, 'absent')
    q('#bus-status[data-state="absent"]').wait_for()
    assert q('#bus-install').is_enabled()
    with response_for('7') as probe:
        q('#bus-check').click()
    expect_result(probe.value, 'absent')
    assert calls == ['7', '7'], calls

    with response_for('7') as auto_probe:
        with response_for('8') as launch:
            q('#bus-install').click()
        expect_result(launch.value, 'installing')
        q('#bus-status[data-state="installing"]').wait_for()
        assert q('#bus-install').is_hidden() and q('#bus-check').is_disabled()
    expect_result(auto_probe.value, 'installed')
    q('#bus-status[data-state="installed"]').wait_for()
    with response_for('7') as probe:
        q('#bus-check').click()
    expect_result(probe.value, 'installed')
    assert q('#bus-install').is_hidden()
    q('dialog [data-do="cancel"]').first.click()

    q('[data-padcmd="start"]').click()
    q('[data-padcmd="stop"]').wait_for()
    with response_for('7') as probe:
        setup.click()
    expect_result(probe.value, 'installed', mode=2)
    q('#bus-status[data-state="installed"]').wait_for()
    q('dialog [data-do="cancel"]').first.click()
    with response_for('0'):
        page.keyboard.press('F12')
    q('[data-padcmd="start"]').wait_for()
    assert calls.count('8') == 1, calls
    assert not errors, errors
    print('One explicit setup launch, installed recheck, digital output and F12 passed')


def main():
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'dist' / 'Opentility.exe'
    files = rcdata(path.read_bytes())
    for key, filename, digest in (
        (102, 'ViGEmClient.dll', '00303f99e1968d523fbd08a7c691d60d145b7335059ec593947841d124c10875'),
        (103, 'ViGEmBus_1.22.0_x64_x86_arm64.exe',
         '89220a7865076b342892f98865f3499fb7c4cfd673159e89d352c360fd014c6a'),
    ):
        assert sha256(files[key]).hexdigest() == digest, filename
        assert files[key] == (ROOT / 'win' / 'lib' / filename).read_bytes()
        print(f'RCDATA {key}: {filename} matches source and SHA-256 {digest}')
    assert files[101].count(b'__ATTACKTING_SESSION_TOKEN_000__') == 1

    with tempfile.TemporaryDirectory() as folder, sync_playwright() as playwright:
        html = Path(folder, 'page.html')
        html.write_bytes(files[101])
        bridge = Path(folder, 'bridge')
        subprocess.run(['cc', '-O2', '-std=c11', ROOT / 'tests/test-bridge.c',
                        '-lm', '-o', bridge], check=True)
        proc = subprocess.Popen([bridge, html], stdout=subprocess.PIPE)
        try:
            assert proc.stdout.readline().strip() == b'Ready'
            browser = playwright.chromium.launch(
                executable_path=os.getenv('CHROMIUM'),
                args=['--no-sandbox'])
            try:
                check_setup(browser)
            finally:
                browser.close()
        finally:
            proc.terminate()
            proc.wait()


if __name__ == '__main__':
    main()
