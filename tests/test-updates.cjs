/* Exercise the actual desktop updater with deterministic HTTP and DOM doubles.
   No browser, network, hardware or executable writes are used by this suite. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../app/updates.js'), 'utf8');
const API = 'https://api.github.com/repositories/1494181793/releases/latest';
const NAMED_API = 'https://api.github.com/repos/foiledgd/Opentility/releases/latest';
const RELEASES = 'https://github.com/foiledgd/Opentility/releases';
const HASH = '0123456789abcdef'.repeat(4);
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const release = (tag = 'v6.5.0', changes = {}) => ({
  tag_name: tag, draft: false, prerelease: false, body: '## Changes\n- **Useful** update',
  assets: [{name: 'Opentility.exe', state: 'uploaded', digest: 'sha256:' + HASH,
    browser_download_url: RELEASES + '/download/' + tag + '/Opentility.exe'}],
  ...changes,
});
const response = (data, status = 200, headers = {}) => ({
  ok: status >= 200 && status < 300, status,
  headers: {get: name => headers[name] ?? null}, json: async () => data,
});
function fixture(replies = [], { enabled = true, editing = false } = {}) {
  const requests = [], dialogs = [], notices = [], timers = new Map(), frames = [], records = new Map();
  const controls = {innerHTML: ''};
  let serial = 0;
  records.set('attackting.updates.enabled', enabled ? 'on' : 'off');
  const dlg = {open: editing, querySelector: () => ({focus() {}})};
  const context = vm.createContext({
    APP_VERSION: '6.4.0', AbortController, AbortSignal,
    localStorage: {getItem: key => records.get(key), setItem: (key, value) => records.set(key, value)},
    fetch: async (url, options) => {
      requests.push({url, options});
      assert.ok(replies.length, 'unexpected request: ' + url);
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      return typeof reply === 'function' ? reply(options) : reply;
    },
    action: {}, esc: escape, icon: () => '',
    btn: (action, title, _icon, _style, disabled) => '<button data-do="' + action + '"' + (disabled ? ' disabled' : '') + '>' + title + '</button>',
    toggle: () => '', $: selector => selector === '#up-controls' ? controls : null, $$: () => [],
    busy: false, slotChanging: false, syncing: () => false, failedSync: false,
    padLock: () => false, padSession: {listen: -1}, macSession: false, testing: false,
    staged: null, brush: null, held: new Set(), dlg,
    document: {hidden: false, activeElement: null, querySelector: () => null},
    desktopPad: () => true, render() {},
    toast: (...args) => notices.push(args),
    modal: (title, html) => {dialogs.push({title, html}); dlg.open = true;},
    setTimeout: (fn, ms) => {const id = ++serial; timers.set(id, {fn, ms}); return id;},
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: fn => frames.push(fn),
    addEventListener() {},
  });
  context.window = context;
  vm.runInContext(source, context);
  const run = code => vm.runInContext(code, context);
  const fire = ms => {
    for (const [id, timer] of [...timers]) if (timer.ms === ms) {timers.delete(id); timer.fn();}
  };
  const check = () => run("action['up-check']()");
  return {run, check, fire, requests, dialogs, notices, timers, frames, records, dlg,
    card: () => run('updates.card()'), badge: () => run('updates.badge()'), controls};
}

test('launch is deferred; metadata uses the pinned repository with no credentials or bridge calls', async () => {
  const f = fixture([response(release())]);
  f.run('updates.start()');
  assert.equal(f.requests.length, 0, 'startup must never wait on the network');
  f.frames.shift()();
  assert.equal(f.requests.length, 0, 'first paint completes before the check');
  f.fire(0);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.requests.map(r => r.url), [API]);
  const options = f.requests[0].options;
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.redirect, 'error');
  assert.equal(options.cache, 'no-store');
  assert.deepEqual(Object.keys(options.headers), ['Accept']);
  assert.match(f.badge(), /v6\.5 available/);
  assert.equal(f.dialogs.length, 1);
  assert.match(f.dialogs[0].html, /data-do="up-install"/);
  assert.match(fs.readFileSync(path.join(__dirname, '../win/update.h'), 'utf8'), /github-production-release-asset\/1494181793\//,
    'metadata and native downloads must stay pinned to the same repository');
});

test('a missing ID route retries only the canonical repository and preserves strict asset verification', async () => {
  const f = fixture([response({}, 404), response(release())]);
  await f.check();
  assert.deepEqual(f.requests.map(r => r.url), [API, NAMED_API]);
  assert.match(f.dialogs[0].html, /data-do="up-install"/);
  assert.ok(!f.requests.some(r => r.url.includes('/attackting/')));
});

test('404 explains missing releases and offers the correct manual-download location', async () => {
  const f = fixture([response({}, 404), response({}, 404)]);
  await f.check();
  assert.match(f.card(), /No published Opentility release was found/);
  assert.match(f.card(), /href="https:\/\/github.com\/foiledgd\/Opentility\/releases"/);
  assert.match(f.card(), /Download manually/);
  assert.doesNotMatch(f.card(), /Could not reach the latest release/);
  assert.equal(f.dialogs.length, 0);
});

test('rate limits, forbidden requests and server errors remain distinct and do not retry', async () => {
  for (const [status, headers, expected] of [
    [429, {}, /rate limit/],
    [403, {'x-ratelimit-remaining': '0'}, /rate limit/],
    [403, {}, /blocked the update check/],
    [503, {}, /HTTP 503/],
  ]) {
    const f = fixture([response({}, status, headers)]);
    await f.check();
    assert.match(f.card(), expected);
    assert.equal(f.requests.length, 1);
    assert.equal(f.notices.length, 1);
    assert.equal(f.dialogs.length, 0);
  }
});

test('offline, malformed metadata and timeout errors are actionable', async () => {
  const offline = fixture([new TypeError('Failed to fetch')]);
  await offline.check();
  assert.match(offline.card(), /internet connection or download manually/);
  assert.equal(offline.requests.length, 1);
  const malformed = fixture([{...response(), json: async () => {throw new SyntaxError('Invalid JSON');}}]);
  await malformed.check();
  assert.match(malformed.card(), /invalid release information/);
  const timeout = fixture([({signal}) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))]);
  const pending = timeout.check();
  timeout.fire(8500);
  await pending;
  assert.match(timeout.card(), /timed out/);
  assert.equal(timeout.timers.size, 0);
});

test('background failures stay quiet and disabling a running automatic check cancels it', async () => {
  const offline = fixture([new TypeError('Failed to fetch')]);
  offline.run('updates.start()'); offline.frames.shift()(); offline.fire(0);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(offline.card(), /internet connection/);
  assert.equal(offline.notices.length, 0);
  assert.equal(offline.dialogs.length, 0);
  const f = fixture([({signal}) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))]);
  f.run('updates.start()'); f.frames.shift()(); f.fire(0);
  f.run("action['up-auto']()");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.requests[0].options.signal.aborted, true);
  assert.equal(f.notices.length, 0);
  assert.equal(f.dialogs.length, 0);
  assert.match(f.card(), /Automatic checks off/);
  assert.equal(f.timers.size, 0);
  const disabled = fixture([], {enabled: false});
  disabled.run('updates.start()');
  assert.equal(disabled.frames.length, 0);
  assert.equal(disabled.requests.length, 0);
});

test('pending metadata does not block editing and concurrent checks share one request', async () => {
  let reply;
  const f = fixture([() => new Promise(resolve => {reply = resolve;})], {editing: true});
  const pending = f.check();
  await f.check();
  assert.equal(f.requests.length, 1);
  reply(response(release()));
  await pending;
  assert.match(f.badge(), /available/);
  assert.equal(f.dialogs.length, 0);
  f.dlg.open = false;
  f.fire(750);
  assert.equal(f.dialogs.length, 1);
});

test('equal or older versions are up to date; draft, prerelease and invalid tags never offer installs', async () => {
  for (const tag of ['6.4', 'v6.4.0', 'V6.3.99']) {
    const f = fixture([response(release(tag))]);
    await f.check();
    assert.match(f.card(), /Up to date/);
    assert.equal(f.dialogs.length, 0);
  }
  for (const data of [release('v6.5.0-beta'), release('v65536.0'), release('../v6.5'),
    release('v6.5.0', {draft: true}), release('v6.5.0', {prerelease: true})]) {
    const f = fixture([response(data)]);
    await f.check();
    assert.match(f.card(), /No supported stable release/);
    assert.equal(f.dialogs.length, 0);
  }
});

test('automatic install needs the exact repository asset, uploaded state and SHA-256 digest', async () => {
  for (const changes of [
    {name: 'Attackting.exe'}, {state: 'open'}, {digest: null}, {digest: 'sha256:abcd'},
    {browser_download_url: 'https://github.com/foiledgd/attackting/releases/download/v6.5.0/Opentility.exe'},
    {browser_download_url: 'https://example.invalid/Opentility.exe'},
    {browser_download_url: RELEASES + '/download/v6.5.0/Opentility.exe?mirror=true'},
  ]) {
    const data = release(); Object.assign(data.assets[0], changes);
    const f = fixture([response(data)]);
    await f.check();
    assert.equal(f.dialogs.length, 1);
    assert.doesNotMatch(f.dialogs[0].html, /data-do="up-install"/);
    assert.match(f.dialogs[0].html, /download the update manually/);
    assert.equal(f.requests.length, 1, 'a metadata check must never download or install');
  }
});

test('release notes cannot inject executable HTML or replace the trusted release URL', async () => {
  const f = fixture([response(release('v6.5.0', {
    html_url: 'https://attacker.invalid',
    body: '<img src=x onerror="alert(1)">\n<script>alert(2)</script>\n- **Fixed** keys',
  }))]);
  await f.check();
  const html = f.dialogs[0].html;
  assert.doesNotMatch(html, /<img|<script|attacker\.invalid/);
  assert.match(html, /&lt;img/);
  assert.match(html, /<b>Fixed<\/b>/);
  assert.match(html, /href="https:\/\/github.com\/foiledgd\/Opentility\/releases\/tag\/v6.5.0"/);
});
