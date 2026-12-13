// A public, read-only view of one repository's release metadata. Request data
// never chooses a target URL, an installation asset, or an upstream credential.
const endpoint = 'https://api.github.com/repositories/1494181793/releases?per_page=30';
const desktopOrigin = 'http://127.0.0.1:56868';
const maximumBytes = 2000000;
const lifetime = 10 * 60 * 1000;

export function normalizeReleases(raw) {
  if (!Array.isArray(raw)) throw Error('invalid');
  const seen = new Set();
  return raw.slice(0, 30).flatMap(item => {
    if (!item || item.draft || typeof item.tag_name !== 'string' || item.tag_name.length > 100 ||
        !/^v?\d+\.\d+(?:\.\d+)?(?:[-+][a-zA-Z0-9.-]+)?$/i.test(item.tag_name)) return [];
    const key = item.tag_name.replace(/^v/i, '').toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ tag_name: item.tag_name,
      name: typeof item.name === 'string' ? item.name.slice(0, 180) : item.tag_name,
      prerelease: item.prerelease === true,
      published_at: typeof item.published_at === 'string' && Number.isFinite(Date.parse(item.published_at))
        ? new Date(item.published_at).toISOString() : null,
      body: typeof item.body === 'string' ? item.body.slice(0, 40000) : 'No release notes were provided.' }];
  });
}

async function readBounded(response, signal) {
  if (Number(response.headers.get('content-length')) > maximumBytes) {
    response.body?.cancel().catch(() => {});
    throw Error('size');
  }
  const reader = response.body?.getReader();
  if (!reader) throw Error('invalid');
  const stop = () => { reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', stop, { once: true });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw Error('timeout');
      if (done) break;
      length += value.byteLength;
      if (length > maximumBytes) { stop(); throw Error('size'); }
      text += decoder.decode(value, { stream: true });
    }
    return normalizeReleases(JSON.parse(text + decoder.decode()));
  } finally {
    signal.removeEventListener('abort', stop);
    reader.releaseLock();
  }
}

export function createReleaseService({ fetcher = (...args) => fetch(...args), now = () => Date.now(), timeoutMs = 6000,
  diagnose = (event, detail) => console.warn('[release-history]', event, detail),
} = {}) {
  let cached = null, expires = 0, pending = null;
  async function refresh() {
    const abort = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => { abort.abort(); reject(Error('timeout')); }, timeoutMs);
    });
    try {
      const data = await Promise.race([timeout, (async () => {
        let response;
        try {
          response = await fetcher(endpoint, {
            // Workerd supports manual/follow redirects. Inspecting a 3xx
            // ourselves keeps the upstream pinned without a Node-only mode.
            method: 'GET', redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: abort.signal,
            headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Opentility-release-history' },
          });
        } catch (error) {
          // Only transport errors are logged, never request headers, bodies,
          // release content, user data or authentication material.
          diagnose('network', { name: String(error?.name || 'Error').slice(0, 40),
            message: String(error?.message || 'Request failed').replace(/https?:\/\/\S+/g, '[upstream]').slice(0, 180) });
          throw error;
        }
        if (!response.ok) {
          diagnose('upstream-status', response.status);
          response.body?.cancel().catch(() => {});
          throw Error(response.status === 403 || response.status === 429 ? 'limit' : 'upstream');
        }
        return readBounded(response, abort.signal);
      })()]);
      cached = JSON.stringify(data);
      expires = now() + lifetime;
      return cached;
    } finally { clearTimeout(timer); }
  }
  return async function serve(request) {
    const headers = { 'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store', Vary: 'Origin',
      ...(request.headers.get('Origin') === desktopOrigin ? { 'Access-Control-Allow-Origin': desktopOrigin } : {}),
    };
    if (request.method !== 'GET') return new Response(JSON.stringify({ error: 'method' }), {
      status: 405, headers: { ...headers, Allow: 'GET' },
    });
    try {
      if (!cached || now() >= expires) {
        if (!pending) pending = refresh().finally(() => { pending = null; });
        await pending;
      }
      const seconds = Math.max(0, Math.min(600, Math.floor((expires - now()) / 1000)));
      headers['Cache-Control'] = `public, max-age=${seconds}, s-maxage=${seconds}`;
      return new Response(cached, { headers });
    } catch (error) {
      const kind = error?.message;
      return new Response(JSON.stringify({ error: kind === 'limit' ? 'rate_limited' : kind === 'timeout' ? 'timeout' : 'unavailable' }),
        { status: kind === 'timeout' ? 504 : 503, headers });
    }
  };
}

export const serveReleases = createReleaseService();
