"""Guest sharing with real browser signatures, in-memory HTTP and simulated WebHID."""
from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
from random import Random
import re
import runpy
from time import time_ns

from playwright.sync_api import expect, sync_playwright


API = 'https://opentility.kamiliscool.com/api/presets'
RELEASE = 'https://api.github.com/repos/foiledgd/attackting/releases/latest'
DESCRIPTION = 'Profile tuning and lighting test'
OTHER_GUEST = 'Guest-A12345DE'


def now():
    return time_ns() // 1_000_000


def item(number, payload, author=OTHER_GUEST):
    return dict(number=number, payload=payload, author=author,
                created='2026-01-01T00:04:05Z', stars=0)


def identity(key):
    return 'Guest-' + hashlib.sha256(bytes.fromhex(key)).hexdigest()[:8].upper()


def test():
    os.chdir(Path(__file__).resolve().parents[1])
    html = Path(os.getenv('ATTACKTING_PAGE', 'dist/Opentility.html')).resolve()
    sample = dict(v=1, kind='keyboard', name='Single key', description='A light touch',
                  patch={'keys': {'14': {'act': 60}}})
    rows = [
        item(9, sample, author='invalid'),
        item(8, dict(sample, name='<b id="untrusted">Fake</b>')),
        item(7, dict(sample, description='<img src=x onerror="window.injected=true">')),
        item(6, dict(sample, patch={'keys': {'14': {'act': 0}}})),
        item(5, dict(sample, patch={'keys': {'14': {'map': [0, 0, 11, 0]}}})),
        item(4, dict(sample, patch={'keys': {}, 'macros': {}})),
        item(3, dict(sample, kind='lighting', patch={'keys': {}, 'light': {'effect': 13}})),
        item(2, sample),
    ]
    errors, requests, packets, published, pending = [], [], [], [], []
    nonces = set()
    offline = False

    def receive(packet):
        # No username, device ID, private material, or profile metadata may
        # accompany the public signature. Only accept an explicit UI action.
        assert pending, 'Unexpected write or automatic retry'
        action, number, lose_reply = pending.pop()
        assert set(packet) == {'message', 'key', 'signature'}
        assert re.fullmatch(r'04[0-9a-f]{128}', packet['key'])
        assert re.fullmatch(r'[0-9a-f]{128}', packet['signature'])
        if packets:
            assert packet['key'] == packets[0]['key'], 'Guest identity changed unexpectedly'
        guest = identity(packet['key'])
        msg = json.loads(packet['message'])
        assert set(msg) == {'action', 'time', 'nonce', 'payload' if action == 'publish' else 'number'}
        assert msg['action'] == action and abs(msg['time'] - now()) < 30000
        assert re.fullmatch(r'[0-9a-f]{32}', msg['nonce']) and msg['nonce'] not in nonces
        nonces.add(msg['nonce'])
        packets.append(packet)
        if action == 'publish':
            payload = msg['payload']
            assert set(payload) <= {'v', 'kind', 'name', 'description', 'patch', 'focus'}
            row = item(number, payload, guest)
            published.append(row)
            if lose_reply:
                # The service saved the preset, but the reply was lost.
                rows.insert(0, row)
                return None
            # Delay public GET visibility until the client has rendered the
            # new card from this response. No refresh should be required.
            return 201, {'item': row, 'now': now()}
        assert msg['number'] == number
        row = next(r for r in rows if r['number'] == number)
        if action == 'remove':
            assert row['author'] == guest
            rows.remove(row)
        else:
            assert action in ('like', 'unlike') and row['author'] != guest
            row['stars'] += 1 if action == 'like' else -1
        return 200, {'ok': True, 'stars': row['stars']}

    def intercept(route):
        req = route.request
        headers = {'Access-Control-Allow-Origin': '*'}
        try:
            sent = req.all_headers()
            assert not {'cookie', 'authorization', 'x-attackting'} & sent.keys()
            if req.method == 'GET' and req.url == RELEASE:
                return route.fulfill(json={'tag_name': 'V5.0'}, headers=headers)
            if req.method == 'GET' and req.url == API + '?page=1':
                requests.append(req.url)
                if offline:
                    return route.abort()
                return route.fulfill(json={'items': rows, 'more': False, 'now': now()}, headers=headers)
            if req.method == 'POST' and req.url == API:
                assert sent['content-type'].split(';')[0] == 'text/plain'
                result = receive(json.loads(req.post_data))
                if result is None:
                    return route.abort('connectionreset')
                status, data = result
                return route.fulfill(status=status, json=data, headers=headers)
            raise AssertionError('Unexpected request: ' + req.method + ' ' + req.url)
        except Exception as e:
            errors.append(repr(e))
            return route.abort()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox', '--disable-webgl'])
        ctx = browser.new_context(viewport={'width': 1390, 'height': 895}, service_workers='block')
        ctx.route(re.compile(r'^https?://'), intercept)
        page = ctx.new_page()
        ctx.on('page', lambda _: errors.append('Unexpected tab or popup'))
        page.add_init_script(runpy.run_path('tests/test-ui.py')['mock'])
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.set_default_timeout(15000)
        q = page.locator
        click = lambda key: q(f'[data-do="{key}"]').first.click()
        shared = lambda: q('[data-filter-cm=shared]').click()
        saved = lambda: q('[data-filter-cm=saved]').click()
        titles = lambda: q('.cm-info strong').all_text_contents()
        writes = lambda: page.evaluate('board.writes.length')
        led = lambda: page.evaluate('board.led')
        post = lambda n: q(f'[data-cm-open="post-{n}"]')

        def check():
            assert not errors, errors
            assert len(ctx.pages) == 1 and page.url == html.as_uri()
            assert not q('input[type="password"], #cm-connect-cli, #cm-signin').count()

        def review(name):
            before = len(packets)
            q('#cm-name').fill(name)
            q('#cm-description').fill(DESCRIPTION)
            click('cm-review')
            expect(q('.cm-review')).to_be_visible()
            expect(q('.cm-review')).to_contain_text(name)
            expect(q('[data-do="cm-back"]')).to_be_visible()
            expect(q('button#cm-post')).to_be_enabled()
            assert not q('.cm-review textarea:visible, .cm-review a[target="_blank"]').count()
            assert len(packets) == before
            check()

        def send(action, number, button, lose_reply=False):
            before = len(packets)
            pending.append((action, number, lose_reply))
            event = page.expect_request if lose_reply else page.expect_response
            with event(lambda r: r.url == API):
                if action == 'publish' and not published:
                    # A rapid second click while the first upload starts is ignored.
                    button.evaluate('el => { el.click(); el.click(); }')
                else:
                    button.click()
            return before

        def publish(number, name, kind, lose_reply=False):
            before = send('publish', number, q('#cm-post'), lose_reply)
            if lose_reply:
                expect(q('#cm-publish-error')).to_be_visible()
                expect(q('#cm-post')).to_be_hidden()
                expect(q('#cm-recheck')).to_be_visible()
            else:
                expect(q('#dialog')).to_be_hidden()
                post(number).wait_for()
                expect(q('[data-filter-cm=shared]')).to_have_attribute('aria-pressed', 'true')
                assert published[-1]['author'] in post(number).inner_text()
                rows.insert(0, published[-1])
            assert not pending and len(packets) == before + 1
            payload = published[-1]['payload']
            assert payload['kind'] == kind and payload['name'] == name
            assert payload['description'] == DESCRIPTION
            check()
            return payload

        def sync():
            expect(q('.syncBadge')).to_have_text('Saved live', timeout=30000)
            check()

        page.goto(html.as_uri())
        click('nav-quick')
        click('connect')
        q('#busy').wait_for(state='hidden', timeout=60000)
        assert not requests and not packets and not writes()
        click('nav-profiles')
        click('cm-browse')
        post(2).wait_for()
        shared()
        assert titles() == [sample['name']]
        assert not q('#untrusted, .cm-tile img').count() and not page.evaluate('window.injected')
        post(2).click()
        assert q('#dialog-title').inner_text() == sample['name']
        expect(q('.cm-detail')).to_contain_text(sample['description'])
        assert not q('[data-do=cm-remove]').count()
        assert not packets and not writes()
        send('like', 2, q('[data-do=cm-like]'))
        expect(q('[data-do=cm-like]')).to_have_attribute('aria-pressed', 'true')
        assert rows[-1]['stars'] == 1
        click('cancel')
        check()
        print('Unsafe posts filtered. A guest liked another author’s preset without a sign-in or a device write.')

        click('cm-share')
        q('#cm-profile').select_option(label='FPS')
        q('#cm-full').check()
        expect(q('#cm-share-info')).to_contain_text('66 keys')
        review('Full board')
        click('cm-back')
        expect(q('#cm-name')).to_have_value('Full board')
        click('cancel')
        assert not published and not writes()
        click('cm-share')
        q('#cm-profile').select_option(label='FPS')
        review('Sprint turn')
        keyboard = publish(10, 'Sprint turn', 'keyboard')
        assert set(keyboard['patch']) == {'keys', 'rate'} and len(keyboard['patch']['keys']) == 4
        q('#cm-search').fill('sPrInt t')
        assert titles() == ['Sprint turn']
        post(10).click()
        q('#cm-save').click()
        click('cm-use')
        assert q('.entryname strong').all_text_contents()[-1] == 'Sprint turn'
        assert q('.chosen [data-choose="device"]').count() == 1
        assert not writes()
        print('Review, cancel, in-app publishing, bookmark and local-only import passed.')

        click('nav-rgb')
        original = led()
        q('#effect').select_option('4')
        sync()
        wave = led()
        assert original[0] == 1 and wave[0] == 4
        click('cm-browse')
        shared()
        assert titles() == []
        click('cm-share')
        review('Night tide')
        light = publish(11, 'Night tide', 'lighting')
        assert led() == wave
        assert set(light['patch']) == {'keys', 'light'} and light['patch']['keys'] == {}
        shared()
        assert titles() == ['Night tide']
        q('[data-cm-save="post-11"]').click()
        click('cm-editor')
        click('undo')
        sync()
        assert led() == original
        click('cm-browse')
        before = writes()
        post(11).click()
        expect(q('#cm-large')).to_be_visible()
        assert before == writes() and led() == original
        click('cm-use')
        sync()
        assert led() == wave and q('#effect').input_value() == '4'
        click('undo')
        sync()
        assert led() == original and q('#effect').input_value() == '1'
        print('Lighting round trip and separate gallery passed. Preview is read-only, apply and undo reached the mock board.')

        offline = True
        page.reload()
        click('nav-profiles')
        assert 'Sprint turn' in q('.entryname strong').all_text_contents()
        click('cm-browse')
        q('#cm-status.cm-warning').wait_for()
        assert q('.cm-tile').count() >= 1
        saved()
        assert titles() == ['Sprint turn']
        click('nav-rgb')
        click('cm-browse')
        saved()
        assert titles() == ['Night tide']
        post(11).click()
        q('#cm-save').click()
        click('cancel')
        assert titles() == [] and len(published) == 2
        offline = False
        shared()
        click('cm-reload')
        post(11).wait_for()
        check()
        print('Bookmarks survive restart and offline use, stay isolated by category and refresh after reconnect.')

        # The same guest should own the earlier posts after reload.
        post(11).click()
        before = len(packets)
        click('cm-remove')
        expect(q('[data-do="confirm"]')).to_be_visible()
        assert len(packets) == before
        send('remove', 11, q('[data-do="confirm"]'))
        expect(post(11)).to_have_count(0)
        assert not any(row['number'] == 11 for row in rows)
        assert len(packets) == before + 1
        check()
        print('The original guest can remove a preset after reload, only after confirming.')

        click('nav-profiles')
        click('cm-browse')
        click('cm-share')
        q('#cm-profile').select_option(label='FPS')
        q('#cm-full').check()
        review('All keys')
        full = publish(12, 'All keys', 'keyboard')
        assert len(full['patch']['keys']) == 66 and not writes()

        # The signed JSON body must preserve every setting on a varied board.
        data = dict(deepcopy(full), name='Varied board')
        rng = Random(13)
        for row in data['patch']['keys'].values():
            row.update(act=rng.randint(360, 600) / 2, rel=rng.randint(10, 330) / 2,
                       press=rng.randint(1, 400) / 2, lift=rng.randint(1, 400) / 2,
                       top=rng.randint(0, 100) / 2, dead=rng.randint(0, 100) / 2)
        rows.insert(0, item(13, data))
        click('cm-reload')
        post(13).click()
        click('cm-use')
        click('cm-browse')
        click('cm-share')
        q('#cm-profile').select_option(label='Varied board')
        q('#cm-full').uncheck()
        review('Long profile')
        long_profile = publish(14, 'Long profile', 'keyboard')
        assert long_profile['patch'] == data['patch']
        assert len(packets[-1]['message']) > 1850 and not writes()
        print('A distinct 66-key profile was published intact.')

        click('cm-share')
        q('#cm-profile').select_option(label='FPS')
        review('Lost acknowledgement')
        publish(15, 'Lost acknowledgement', 'keyboard', lose_reply=True)
        q('#cm-recheck').click()
        post(15).wait_for()
        assert post(15).count() == 1
        assert len(published) == 5 and len(packets) == 7 and not pending and not writes()
        check()
        print('A lost reply was reconciled by refreshing, with no automatic retry or new tab.')

        # Verify every captured signature independently of the application's
        # own verification, importing only the public point seen on the wire.
        assert page.evaluate("""async packets => {
            const bytes = hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16))
            const key = await crypto.subtle.importKey('raw', bytes(packets[0].key),
                {name:'ECDSA',namedCurve:'P-256'}, false, ['verify'])
            for (const p of packets) {
                const ok = await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},
                    key, bytes(p.signature), new TextEncoder().encode(p.message))
                if (!ok) return false
            }
            return true
        }""", packets)
        print('All guest signatures validated using the same public key before and after reload.')
        browser.close()


if __name__ == '__main__':
    test()
