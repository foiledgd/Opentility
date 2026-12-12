import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../dist/worker.mjs';

const request = (path, method = 'GET') => new Request('https://example.test' + path, { method });

test('Worker serves the editor with the browser permissions from its original route', async () => {
  const response = await worker.fetch(request('/'), {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get('permissions-policy'), /hid=\(self\)/);
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(await response.text(), /<title>Opentility/);
  const head = await worker.fetch(request('/', 'HEAD'), {});
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
  assert.equal((await worker.fetch(request('/', 'POST'), {})).status, 405);
});

test('Worker resolves assets using the binding and passes through 404 responses', async () => {
  const env = { ASSETS: { fetch(req) {
    const path = new URL(req.url).pathname;
    return path === '/favicon.svg' ? new Response('<svg/>') : new Response(null, { status: 404 });
  } } };
  assert.equal(await (await worker.fetch(request('/favicon.svg'), env)).text(), '<svg/>');
  assert.equal((await worker.fetch(request('/missing.js'), env)).status, 404);
});

test('Preset API and health checks use D1 and work independently of the editor', async () => {
  const offline = await worker.fetch(request('/status'), {});
  assert.equal(offline.status, 503);
  assert.match(offline.headers.get('permissions-policy'), /hid=\(\)/);
  assert.match(await offline.text(), /Unavailable/);
  assert.equal((await worker.fetch(request('/api/presets'), {})).status, 503);
  assert.equal((await worker.fetch(request('/api/presets', 'OPTIONS'), {})).status, 204);

  const env = { DB: { prepare(sql) {
    assert.match(sql, /FROM presets/i);
    return {
      bind() { return this; },
      all() { return { success: true, results: [] }; },
    };
  } } };
  const up = await worker.fetch(request('/status'), env);
  assert.equal(up.status, 200);
  assert.match(await up.text(), /Online/);
  const response = await worker.fetch(request('/api/presets'), env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).items, []);
});
