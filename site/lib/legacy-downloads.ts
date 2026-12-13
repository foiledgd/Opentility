// Published releases stay available without storing every binary in the site.
// Every redirect target is fixed; request queries and origins are never copied.
const published = ['6.4.0', '6.4.1', '6.5.0', '6.6.0', '6.7.0', '6.8.0', '6.9.0', '6.9.1'];
const targets = new Map<string, string>();
for (const version of published) {
  const release = `https://github.com/foiledgd/Opentility/releases/download/v${version}/`;
  targets.set(`/downloads/Opentility-${version}.exe`, release + 'Opentility.exe');
  targets.set(`/downloads/Opentility-${version}-Repo.zip`, release + `Opentility-${version}-Source.zip`);
  if (version !== '6.4.0' && version !== '6.4.1') {
    targets.set(`/downloads/Opentility-${version}-Setup.exe`, release + 'Opentility-Setup.exe');
  }
}

export function legacyDownloadResponse(request: Request): Response | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const target = targets.get(new URL(request.url).pathname);
  if (!target) return null;
  return new Response(null, { status: 308, headers: {
    Location: target,
    'Cache-Control': 'public, max-age=86400',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  } });
}
