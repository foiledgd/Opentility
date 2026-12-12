import shell from '../web/generated-shell';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const url = new URL(request.url);
  if (url.hostname === 'attackting.kamiliscool.com' && url.searchParams.get('legacy') !== '1') {
    return new Response(null, { status: 307, headers: {
      Location: 'https://opentility.kamiliscool.com/',
      'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'
    } });
  }
  const gallery = url.hostname === 'presets.kamiliscool.com';
  const body = shell
    .replace('@@FLAG@@', gallery ? ' data-gallery' : '')
    .replace('@@ROBOTS@@', gallery ? '<meta name="robots" content="noindex, nofollow, noarchive">' : '')
    .replace('@@TITLE@@', gallery ? 'Community presets · Opentility' : 'Opentility · Keyboard configurator')
    .replace('@@SUMMARY@@', gallery
      ? 'Browse shared keyboard and lighting presets and preview them in Opentility.'
      : 'Detect supported keyboard controls over USB. Edit VIA keymaps, RGB lighting and compatible magnetic keyboards.');
  return new Response(body, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': gallery ? 'hid=(), camera=(), microphone=()' : 'hid=(self), camera=(), microphone=()',
      'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob:; font-src 'self'; img-src 'self' data: blob:",
      ...(gallery ? { 'X-Robots-Tag': 'noindex, nofollow, noarchive' } : {})
    }
  });
}
