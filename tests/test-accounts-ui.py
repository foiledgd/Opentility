"""Exercise the packaged Windows UI and portable site against one disposable database.

Build the Windows executable and run npm run build in site/ first. Set SCREEN_DIR
to capture the empty sign-in screen and an account with an encrypted backup.
"""
from pathlib import Path
from secrets import token_hex
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright
import os
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DESKTOP = 'http://127.0.0.1:56868'
ACCOUNT = 'https://opentility.kamiliscool.com/api/account'
HANDLE = 'KeyPilot'


def click(page, action):
    page.locator(f'[data-ac="{action}"]').click()


def message(page, text):
    expect(page.locator('.ac-message')).to_contain_text(text, timeout=12000)


def shot(page, name):
    if os.getenv('SCREEN_DIR'):
        page.evaluate('document.fonts.ready.then(() => true)')
        page.screenshot(path=Path(os.environ['SCREEN_DIR']) / (name + '.png'), animations='disabled')


def test(browser, url):
    username = 'private_' + token_hex(9)
    password, replacement, incorrect = (token_hex(18) for _ in range(3))
    profile = 'Tournament layout' if os.getenv('SCREEN_DIR') else 'Workspace ' + token_hex(9)
    private = (username, password, replacement, incorrect, profile, 'attackting-workspace-3')
    errors = []
    requests = []

    def inspect(req):
        if urlsplit(req.url).path != '/api/account' or req.method != 'POST':
            return
        requests.append(urlsplit(req.url).netloc)
        raw = (req.url + str(req.headers) + (req.post_data or '')).lower()
        if any(secret.lower() in raw for secret in private):
            errors.append('Private login, password or raw workspace in an account request')

    def login(page, secret, reject=False):
        page.locator('#ac-login').fill(username)
        page.locator('#ac-password').fill(secret)
        if reject:
            with page.expect_response(lambda r: urlsplit(r.url).path == '/api/account'):
                click(page, 'signin')
            expect(page.locator('.ac-message.bad')).to_be_visible(timeout=12000)
            expect(page.locator('[data-ac="signin"]')).to_be_enabled()
            expect(page.locator('[data-ac="save"]')).to_have_count(0)
        else:
            click(page, 'signin')
            message(page, 'Signed in')
            expect(page.locator('.ac-body')).to_contain_text('@' + HANDLE)

    def logout(page):
        click(page, 'logout')
        expect(page.locator('[data-ac="signin"]')).to_be_visible()
        expect(page.locator('#ac-password')).to_have_value('')
        storage = page.evaluate('JSON.stringify([localStorage, sessionStorage])')
        assert all(secret not in storage for secret in (password, replacement, incorrect))

    def save(page):
        click(page, 'save')
        click(page, 'save-ok')

    def restore(page):
        click(page, 'load')
        click(page, 'install')
        message(page, 'Restored settings')
        # The canary profile must survive encryption, merging and key rotation.
        names = page.evaluate("JSON.parse(localStorage.getItem('x68.utility.v1')).profiles.map(p => p.name)")
        assert names.count(profile) == 1

    web, desktop = (browser.new_page(viewport={'width': 1440, 'height': 960}, service_workers='block')
                    for _ in range(2))
    for tab in (web, desktop):
        tab.set_default_timeout(12000)
        tab.on('pageerror', lambda err: errors.append(err.stack))
        tab.on('request', inspect)

    # Serve the HTML bytes from the actual executable. Redirect its production
    # account requests to the same local handler, retaining the desktop origin.
    exe = (ROOT / 'dist/Opentility.exe').read_bytes()
    start = exe.index(b'<!doctype html>')
    html = exe[start:exe.index(b'</html>', start) + 7].replace(b'__ATTACKTING_SESSION_TOKEN_000__', b'1' * 32)

    def bridge(route):
        req = route.request
        if req.url == DESKTOP + '/':
            return route.fulfill(body=html, content_type='text/html')
        if req.url == ACCOUNT:
            headers = dict(req.headers)
            assert headers.get('origin') == DESKTOP
            response = desktop.request.fetch(url + '/api/account', method=req.method,
                                             headers=headers, data=req.post_data_buffer, max_redirects=0)
            return route.fulfill(response=response)
        return route.fulfill(json={}, headers={'Access-Control-Allow-Origin': '*'})

    web.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url + '/') else route.abort())
    desktop.route('**/*', bridge)
    try:
        web.goto(url + '/')
        web.locator('#account-open').wait_for()
        web.evaluate("""name => {
            const key = 'x68.utility.v1'
            const data = JSON.parse(localStorage.getItem(key)) || {profiles: []}
            data.profiles.push({id:'private-test', name, patch:{keys:{}}})
            localStorage.setItem(key, JSON.stringify(data))
        }""", profile)
        web.reload()
        web.locator('#account-open').click()
        expect(web.locator('#ac-login')).to_have_value('')
        expect(web.locator('#ac-password')).to_have_value('')
        shot(web, 'sign-in')
        click(web, 'signup')
        web.locator('#ac-login').fill(username)
        web.locator('#ac-password').fill(password)
        web.locator('#ac-repeat').fill(password)
        web.locator('#ac-name').fill(HANDLE)
        click(web, 'register')
        message(web, 'ready')
        save(web)
        message(web, 'saved')
        web.locator('#dialog [data-do="cancel"]').click()
        web.locator('#account-open').click()
        expect(web.locator('[data-ac="load"]')).to_be_visible()
        shot(web, 'account')
        restore(web)
        message(web, 'added 0')
        print('Registration, private backup and duplicate-free restore passed.')

        desktop.goto(DESKTOP + '/')
        desktop.locator('#account-open').click()
        login(desktop, incorrect, reject=True)
        login(desktop, password)
        restore(desktop)
        save(desktop)
        message(desktop, 'saved')
        save(web)
        message(web, 'newer change')
        click(web, 'back')
        click(web, 'refresh')
        expect(web.locator('[data-ac="change"]')).to_be_enabled()
        print('Windows sign-in, wrong-password rejection, restore and backup conflict passed.')

        click(web, 'change')
        web.locator('#ac-current').fill(password)
        web.locator('#ac-password').fill(replacement)
        web.locator('#ac-repeat').fill(replacement)
        click(web, 'rotate')
        message(web, 'changed')
        with desktop.expect_response(lambda r: r.url == ACCOUNT and r.status in (401, 403)):
            click(desktop, 'refresh')
        expect(desktop.locator('[data-ac="signin"]')).to_be_visible()
        logout(web)
        login(web, password, reject=True)
        login(web, replacement)
        restore(web)
        login(desktop, replacement)
        restore(desktop)
        logout(desktop)
        print('Rotation, stale-key rejection, sign-out and backup decryption with the new password passed.')

        web.set_viewport_size({'width': 390, 'height': 844})
        expect(web.locator('.ac-body')).to_be_visible()
        assert web.locator('#dialog').evaluate('el => el.scrollWidth <= el.clientWidth')
        click(web, 'erase')
        click(web, 'erase-ok')
        message(web, 'deleted')
        expect(web.locator('[data-ac="load"]')).to_have_count(0)
        click(web, 'remove')
        web.locator('#ac-current').fill(replacement)
        web.locator('#ac-remove').fill('@' + HANDLE)
        click(web, 'remove-ok')
        message(web, 'deleted')
        login(desktop, replacement, reject=True)
        assert set(requests) == {urlsplit(url).netloc, urlsplit(ACCOUNT).netloc}
        assert not errors, errors
        print('Narrow layout, backup and account deletion, and request privacy checks passed.')
    except Exception:
        for tab in (web, desktop):
            print(tab.url, tab.locator('dialog').all_inner_texts()[:1])
        print(errors)
        raise


if __name__ == '__main__':
    with subprocess.Popen(['node', 'tests/account-fixture.mjs'], cwd=ROOT,
                          stdout=subprocess.PIPE, text=True) as proc:
        try:
            origin = 'http://127.0.0.1:' + str(int(proc.stdout.readline()))
            with sync_playwright() as runtime:
                browser = runtime.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
                try:
                    test(browser, origin)
                finally:
                    browser.close()
        finally:
            proc.terminate()
