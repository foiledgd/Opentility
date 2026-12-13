import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReleaseService, normalizeReleases } from '../lib/releases.mjs';

const release = (tag, more = {}) => ({ tag_name: tag, body: 'A release note', published_at: '2026-12-13T00:00:00Z', ...more });
const request = (method = 'GET', origin = '', query = '') => new Request('https://opentility.kamiliscool.com/api/releases' + query,
  { method, headers: origin ? { Origin: origin } : {} });
const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });

test('normalization bounds thirty public notes and removes arbitrary links, draft and duplicate data', () => {
  const result = normalizeReleases([release('v6.6.0', { draft: true }), release('v6.5.0', { assets: [{ url: 'https://example.com' }], body: 'x'.repeat(50000) }),
    release('6.5.0'), release('<bad>'), release('v6.6.0-beta.1', { prerelease: true, published_at: 'bad' })]);
  assert.equal(result.length, 2);
  assert.equal(result[0].body.length, 40000);
  assert.equal(result[0].assets, undefined);
  assert.equal(result[1].prerelease, true);
  assert.equal(result[1].published_at, null);
  assert.equal(normalizeReleases(Array.from({ length: 40 }, (_, i) => release('v6.0.' + i))).length, 30);
  assert.throws(() => normalizeReleases({}), /invalid/);
});
test('request input cannot select an upstream or leak cookies; only verified desktop origin gets CORS', async () => {
  const calls = [];
  const serve = createReleaseService({ fetcher: async (...args) => { calls.push(args); return json([release('v6.6.0')]); } });
  const response = await serve(request('GET', 'http://127.0.0.1:56868', '?url=https://example.com&repo=evil'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:56868');
  assert.equal(response.headers.get('access-control-allow-credentials'), null);
  assert.equal(calls[0][0], 'https://api.github.com/repositories/1494181793/releases?per_page=30');
  assert.equal(calls[0][1].credentials, 'omit');
  assert.equal(calls[0][1].redirect, 'manual');
  assert.equal(calls[0][1].method, 'GET');
  assert.equal(calls[0][1].headers.Authorization, undefined);
  for (const origin of ['', 'https://opentility.kamiliscool.com', 'https://evil.example', 'http://localhost:56868', 'null'])
    assert.equal((await serve(request('GET', origin))).headers.get('access-control-allow-origin'), null);
  assert.equal(response.headers.get('vary'), 'Origin');
});
test('all non-GET methods are rejected before fetching, including HEAD and preflight', async () => {
  let fetched = false;
  const serve = createReleaseService({ fetcher: () => { fetched = true; throw Error('must not fetch'); } });
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) {
    const response = await serve(request(method));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET');
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  assert.equal(fetched, false);
});
test('ten-minute public cache counts down, deduplicates concurrent reads, and refreshes after expiry', async () => {
  let clock = 1000, calls = 0, finish;
  const serve = createReleaseService({ now: () => clock, fetcher: () => {
    calls++;
    if (calls === 1) return new Promise(resolve => { finish = resolve; });
    return Promise.resolve(json([release('v6.7.0')]));
  } });
  const a = serve(request()), b = serve(request());
  finish(json([release('v6.6.0')]));
  const [first, second] = await Promise.all([a, b]);
  assert.equal(calls, 1);
  assert.equal(first.headers.get('cache-control'), 'public, max-age=600, s-maxage=600');
  assert.equal((await second.json())[0].tag_name, 'v6.6.0');
  clock += 200000;
  assert.equal((await serve(request())).headers.get('cache-control'), 'public, max-age=400, s-maxage=400');
  assert.equal(calls, 1);
  clock += 400001;
  assert.equal((await (await serve(request())).json())[0].tag_name, 'v6.7.0');
  assert.equal(calls, 2);
});
test('declared and streamed oversized bodies, invalid JSON and wrong shapes cannot populate cache', async () => {
  const replies = [
    () => new Response('[]', { headers: { 'content-length': '2000001' } }),
    () => new Response('x'.repeat(2000001)),
    () => new Response('not json'),
    () => json({ data: [] }),
    () => new Response('rate limit', { status: 429 }),
    () => new Response('', { status: 302, headers: { Location: 'https://example.com/other-repo' } }),
  ];
  for (const make of replies) {
    let calls = 0;
    const serve = createReleaseService({ fetcher: async () => ++calls === 1 ? make() : json([release('v6.6.0')]) });
    const failed = await serve(request());
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get('cache-control'), 'no-store');
    assert.equal((await serve(request())).status, 200);
    assert.equal(calls, 2);
  }
});
test('timeout aborts the upstream and a hanging body stream within a bounded request', async () => {
  let upstreamSignal;
  const waiting = createReleaseService({ timeoutMs: 10, fetcher: async (_url, options) => {
    upstreamSignal = options.signal;
    return new Promise(() => {});
  } });
  assert.equal((await waiting(request())).status, 504);
  assert.equal(upstreamSignal.aborted, true);
  let cancelled = false;
  const hangingBody = createReleaseService({ timeoutMs: 10, fetcher: async () => new Response(new ReadableStream({
    start() {}, cancel() { cancelled = true; },
  })) });
  assert.equal((await hangingBody(request())).status, 504);
  assert.equal(cancelled, true);
});
