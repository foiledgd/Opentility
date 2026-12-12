import { serveAccount } from './lib/accounts.mjs';
// The editor and gallery share a shell. The root route sets per-host HID
// permissions and indexing policy, so do not publish a static index.html.
import { GET as editor } from './app/route.ts';
import { statusPage } from './app/status/route.mjs';
import { serve as presets } from './lib/presets.mjs';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/account') {
      return serveAccount(request, env.DB);
    }
    if (pathname === '/api/presets') return presets(request, env.DB);
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });

    let response;
    if (pathname === '/') response = editor(request);
    else if (pathname === '/status') response = await statusPage(env.DB);
    else return env.ASSETS.fetch(request);

    return request.method === 'HEAD' ? new Response(null, response) : response;
  },
};
