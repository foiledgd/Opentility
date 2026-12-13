"""Desktop update UI integration. All requests are intercepted, including the local bridge."""
import os
from pathlib import Path
import re
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'http://127.0.0.1:56868'
API = 'https://api.github.com/repositories/1494181793/releases/latest'
RELEASES = 'https://github.com/foiledgd/Opentility/releases'
TOKEN = 'ab' * 16
DIGEST = '01cd' * 16


def release(tag, **asset_changes):
    return dict(tag_name=tag, draft=False, prerelease=False,
                body='## Highlights\n- **Improved** keys\n<img src=x onerror="alert(1)">',
                assets=[dict({'name': 'Opentility.exe', 'state': 'uploaded',
                              'browser_download_url': f'{RELEASES}/download/{tag}/Opentility.exe',
                              'digest': 'sha256:' + DIGEST}, **asset_changes)])


def test():
    html = (ROOT / 'dist/Opentility.html').read_text(encoding='utf-8')
    version = re.search(r'const APP_VERSION\s*=\s*"([\d.]+)"', html)[1]
    major, minor, patch = map(int, version.split('.'))
    newer = f'V{major}.{minor + 10}'
    current = 'v' + (version[:-2] if not patch else version)
    check_calls, bridge_calls, statuses, errors, held = [], [], [], [], []

    def intercept(route):
        req = route.request
        if req.url == ORIGIN + '/' and req.method == 'GET':
            return route.fulfill(content_type='text/html', body=html)
        if req.url == API and req.method == 'GET':
            check_calls.append(req.url)
            if any(k in req.headers for k in ('cookie', 'authorization', 'x-attackting')):
                errors.append('Sensitive headers included in public check')
            held.append(route)
            return
        if req.url == ORIGIN + '/update' and req.method == 'POST':
            if req.headers.get('x-attackting') != TOKEN:
                errors.append('Missing desktop session header')
            bridge_calls.append(req.headers.get('x-update'))
            if statuses:
                status = statuses.pop(0)
                return route.fulfill(json={'ok': status not in ('invalid', 'cancelled'),
                                           'status': status})
        errors.append((req.url, req.method))
        route.abort()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                                     args=['--no-sandbox', '--disable-webgl'])
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
        ctx.route('**/*', intercept)
        page = ctx.new_page()
        page.set_default_timeout(5500)
        page.on('pageerror', lambda e: errors.append(e.stack))
        page.add_init_script(f'window.ATTACKTING_SESSION = "{TOKEN}"')
        q = page.locator
        click = lambda code: q('[data-do="' + code + '"]').first.click()
        later = lambda: q('.update-dialog .dlgfoot [data-do="cancel"]').click()
        status = q('#up-controls [role=status]')

        def answer(data=None, http_status=200):
            for _ in range(150):
                if held:
                    break
                page.wait_for_timeout(20)
            assert len(held) == 1, (check_calls, errors)
            req = held.pop()
            if not http_status:
                req.abort()
            else:
                req.fulfill(status=http_status, json=data or {},
                            headers={'access-control-allow-origin': '*'})

        page.goto(ORIGIN + '/')
        # Hold the network response until we can navigate and edit a profile.
        click('nav-profiles')
        click('new')
        q('#title-input').fill('Still editing')
        answer(release(newer))
        expect(q('#sidebar .version')).to_contain_text(newer[1:])
        expect(q('#title-input')).to_have_value('Still editing')
        assert not q('.update-dialog').count()
        q('#dialog .dlgfoot [data-do="cancel"]').click()
        expect(q('.up-switch strong')).to_have_text([current, 'v' + newer[1:]])
        expect(q('.up-notes')).to_contain_text('<img src=x onerror="alert(1)">')
        assert not q('.up-notes img').count()
        assert q('.update-dialog a').get_attribute('href') == f'{RELEASES}/tag/{newer}'
        assert not bridge_calls and len(check_calls) == 1
        later()
        print('Network pending during editing, dialog deferral, version comparison and safe notes passed')

        click('nav-settings')
        click('up-auto')
        page.reload()
        click('nav-settings')
        expect(q('[data-do="up-auto"]')).to_have_attribute('aria-checked', 'false')
        expect(status).to_contain_text('off')
        page.wait_for_timeout(150)
        assert len(check_calls) == 1, check_calls
        for tag in [current, 'V' + version, f'{major - 1}.99.99']:
            click('up-check')
            answer(release(tag))
            expect(status).to_contain_text('Up to date')
            assert not q('#dialog').is_visible()
        for data in [release('bad/tag'), dict(release(newer), prerelease=True),
                     dict(release(newer), draft=True), release('V65536.0')]:
            click('up-check')
            answer(data)
            expect(status).to_contain_text('No supported stable release')
            assert not q('#dialog').is_visible()
        for code, msg in [(429, 'rate limit'), (0, 'unavailable')]:
            click('up-check')
            answer(http_status=code)
            expect(status).to_contain_text(msg)
        print('Opt-out after reload, manual checks, stable versions, rate limits and offline mode passed')

        next_patch = f'v{major}.{minor}.{patch + 1}'
        for change in [dict(digest=None), dict(digest='sha256:0000'),
                       dict(name='Other.exe'), dict(name='Attackting.exe'), dict(state='open'),
                       dict(browser_download_url='https://example.invalid/Opentility.exe')]:
            click('up-check')
            answer(release(next_patch, **change))
            expect(q('.update-dialog')).to_be_visible()
            assert not q('[data-do="up-install"]').count()
            later()
        assert not bridge_calls

        click('up-auto')
        answer(release(newer))
        start = f'start,{newer},{DIGEST}'
        for outcome, msg in [('invalid', 'failed verification'), ('cancelled', 'Cancelled')]:
            statuses.extend(['confirm', outcome])
            click('up-install')
            expect(q('#up-status')).to_contain_text(msg)
            assert bridge_calls[-2:] == [start, 'status']
            assert not q('#busy').is_visible()
        statuses.extend(['confirm', 'downloading', 'verifying', 'installing', 'installed', 'failed'])
        click('up-install')
        expect(q('#progress')).to_contain_text('Downloading')
        expect(q('#dialog-title')).to_have_text('Update installed')
        expect(q('#up-status')).to_contain_text('restart could not start')
        assert bridge_calls == [start, 'status'] * 2 + [start] + ['status'] * 4 + ['restart']
        assert not q('[data-do="up-install"]').count()
        expect(q('[data-do="up-restart"]')).to_be_visible()
        later()
        assert q('[data-do="up-check"]').is_disabled()
        assert not errors and not held and not statuses, (errors, held, statuses)
        print('Missing and mismatched assets, verification failure, cancellation and simulated install passed')
        browser.close()


if __name__ == '__main__':
    test()
