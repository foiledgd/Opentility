import { editorFooter, galleryHost, head, oldHost, origin, quiet, brandHost } from '../lib/discovery';
import { overview } from '../lib/overview';
import shell from '../web/generated-shell';
import { googleTagHead, googleTagPolicy } from '../lib/google-tag';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const url = new URL(request.url);
  if (url.hostname === brandHost) return overview(request);
  if (url.hostname === oldHost && url.searchParams.get('legacy') !== '1') {
    return new Response(null, { status: 308, headers: {
      Location: origin+'/',
      'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'
    } });
  }
  const gallery = url.hostname === galleryHost;
  const index = !gallery && url.hostname !== oldHost && !url.searchParams.has('account') && !url.searchParams.has('legacy');
  const meta = gallery ? '<title>Community presets · Opentility</title><meta name="description" content="Browse shared keyboard and lighting presets and preview them in Opentility.">'+quiet : head('home',index);
  const body = shell
    .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n'+googleTagHead(request))
    .replace('@@FLAG@@', gallery ? ' data-gallery' : '')
    .replace('@@HEAD@@', meta)
    .replace('@@HEADING@@', gallery?'':'<h1>Opentility keyboard and mouse tools</h1>')
    .replace('@@INTRO@@', gallery?'':'<article class="wide web-start"><h2>Test your keyboard and mouse</h2><p>Use Key Tester, Mouse and Input Lab without pairing. For onboard settings, connect a wired keyboard in desktop Chrome or Edge. Opentility checks which controls the device exposes before enabling edits.</p><p>Explore custom layouts, remap keys on compatible VIA keyboards and adjust the lighting controls your connected keyboard provides.</p><p>Explore the keyboard directory and setup guides below while the editor loads.</p></article>')
    .replace('@@RESOURCES@@', gallery?'':editorFooter);
  return new Response(body, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': gallery ? 'hid=(), camera=(), microphone=()' : 'hid=(self), camera=(), microphone=()',
      'Content-Security-Policy': googleTagPolicy(request, "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob:; font-src 'self'; img-src 'self' data: blob:"),
      ...(!index ? { 'X-Robots-Tag': 'noindex, nofollow, noarchive' } : {})
    }
  });
}
