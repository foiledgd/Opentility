import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {buildSync} from 'esbuild';
const route = buildSync({entryPoints:['app/route.ts'], bundle:true, format:'esm', write:false, platform:'neutral'}).outputFiles[0].contents;
const {GET} = await import('data:text/javascript;base64,' + Buffer.from(route).toString('base64'));
for (const [domain, isGallery] of [['opentility.kamiliscool.com',false],['presets.kamiliscool.com',true]]) {
  test(domain + ' gets the correct app, privacy and device permissions', async ()=>{
    const r=GET(new Request('https://'+domain+'/'));
    assert.equal(r.status,200);
    const html=await r.text();
    assert.match(html, isGallery ? /<title>Community presets/ : /<title>Opentility · Keyboard and mouse tools/);
    assert.equal(html.includes('data-gallery'), isGallery);
    assert.equal(html.includes('noindex'), isGallery);
    assert.equal(r.headers.has('X-Robots-Tag'), isGallery);
    assert.match(r.headers.get('Permissions-Policy'), isGallery ? /hid=\(\)/ : /hid=\(self\)/);
    assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
    assert.doesNotMatch(html, /@@|humudsaid|chatgpt/i);
    for (const [_,url] of html.matchAll(/(?:href|src)="(\/[^"]+)"/g)) {
      if (existsSync('app' + url + '/route.ts')) continue;
      assert.ok(readFileSync('public'+url).length > 100);
    }
  });
}
test('The web bundle omits gamepad rendering and Windows helper output.', ()=>{
  const dir='public/attackting/';
  const files=readdirSync(dir);
  const entry=readFileSync(dir+files.find(f=>f.startsWith('app-')),'utf8');
  assert.doesNotMatch(entry,/humudsaid|chatgpt|presets\.kamiliscool|ATTACKTING_SESSION|api\.github\.com/i);
  assert.ok(entry.includes('/api/presets'));
  assert.ok(entry.includes('requestDevice'));
  assert.ok(entry.includes('home:"universal"'));
  assert.doesNotMatch(entry, /opentility-gamepad|127\.0\.0\.1:56868|Open Windows helper|nav-gamepad/);
  for (const prefix of ['viewer-', 'controller-']) assert.equal(files.some(f => f.startsWith(prefix)), false);
});

test('Old bookmarks redirect, with an explicit opt-out for profile exports', async () => {
  const host='https://attackting.kamiliscool.com/';
  const redirect=GET(new Request(host));
  assert.equal(redirect.status,308);
  assert.equal(redirect.headers.get('location'),'https://opentility.kamiliscool.com/');
  assert.equal(GET(new Request(host+'?legacy=1')).status,200);
});
