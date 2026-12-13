// Run the actual service in Workerd: Node accepts fetch options that the
// deployed Worker may reject. The controlled outbound response keeps this
// regression independent of DNS, network availability and GitHub rate limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Miniflare } from 'miniflare';

test('release proxy works in the deployed Worker runtime and caches a pinned public response', async () => {
  const calls = [];
  const worker = new Miniflare({
    modules: true, compatibilityDate: '2026-05-15', compatibilityFlags: ['nodejs_compat'],
    script: readFileSync(new URL('../lib/releases.mjs', import.meta.url), 'utf8') + '\nexport default {fetch:serveReleases};',
    outboundService: async request => {
      calls.push({ url: request.url, method: request.method });
      return new Response(JSON.stringify([{ tag_name: 'v6.6.0', name: 'Opentility 6.6', body: 'Worker test notes', assets: [{ url: 'https://example.com' }] }]));
    },
  });
  try {
    const response = await worker.dispatchFetch('http://localhost/api/releases', { headers: { Origin: 'http://127.0.0.1:56868' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:56868');
    assert.match(response.headers.get('cache-control'), /^public, max-age=600/);
    const body = await response.json();
    assert.equal(body[0].tag_name, 'v6.6.0');
    assert.equal(body[0].assets, undefined);
    await worker.dispatchFetch('http://localhost/api/releases');
    assert.deepEqual(calls, [{ url: 'https://api.github.com/repositories/1494181793/releases?per_page=30', method: 'GET' }]);
  } finally { await worker.dispose(); }
});
