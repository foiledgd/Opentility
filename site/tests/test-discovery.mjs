import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildSync} from 'esbuild';
const site='https://opentility.kamiliscool.com';
const main='https://kamiliscool.com';
const urls=['/','/keyboards','/guides/connect-keyboard','/guides/attack-shark-x68-he','/guides/via-keyboards','/guides/rgb-lighting','/about'];
const tagUrl='https://www.googletagmanager.com/gtm.js?id=GTM-NQ8NLTB5';
const scriptSources=html=>[...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/g)].map(match=>match[1]);
const policyDirectives=policy=>new Map(policy.split(';').map(value=>value.trim().split(/\s+/)).filter(([name])=>name).map(([name,...sources])=>[name,sources]));
const permitsHost=(sources,host)=>sources.some(source=>source==='https://'+host||source.startsWith('https://*.')&&host.endsWith('.'+source.slice(10)));
async function get(path, host=site, suffix=''){
  const entry='app'+(path==='/'?'':path)+'/route.ts';
  const data=buildSync({entryPoints:[entry],platform:'neutral',bundle:true,write:false,format:'esm'}).outputFiles[0].contents;
  const {GET}=await import('data:text/javascript;base64,'+Buffer.from(data).toString('base64'));
  return GET(new Request(host+path+suffix));
}

test('Only the public tools and guides are listed for discovery',async()=>{
  const xml=await get('/sitemap.xml'), rules=await get('/robots.txt');
  assert.match(xml.headers.get('Content-Type'),/^application\/xml/);
  assert.match(rules.headers.get('Content-Type'),/^text\/plain/);
  assert.ok((await rules.text()).includes('Sitemap: '+site+'/sitemap.xml'));
  assert.deepEqual([...(await xml.text()).matchAll(/<loc>(.+?)<\/loc>/g)].map(m=>m[1]),urls.filter(u=>u!=='/about').map(u=>site+u));
  for (const domain of ['https://presets.kamiliscool.com','https://attackting.kamiliscool.com']){
    assert.doesNotMatch(await (await get('/robots.txt',domain)).text(),/Sitemap/);
    assert.equal((await get('/sitemap.xml',domain)).status,404);
    assert.equal((await get('/keyboards',domain)).status,404);
  }
  for(const query of ['?account=1','?legacy=1']){
    const r=await get('/',site,query);assert.match(r.headers.get('X-Robots-Tag'),/noindex/);
    assert.doesNotMatch(await r.text(),/application\/ld\+json/);
  }
});
test('Public pages link to general guides and ignore request parameters in metadata',async()=>{
  const titles=new Set(),descriptions=new Set();
  for(const path of urls){
    const canonical=path==='/about'?main+'/':site+path;
    const r=await get(path,site,'?utm_source=untrusted-value');
    const html=await r.text();
    assert.equal(r.status,200);
    assert.doesNotMatch(html,/@@|noindex|untrusted-value/);
    assert.equal(html.match(/<h1\b/g)?.length,1);
    assert.equal(html.match(/rel="canonical"/g)?.length,1);
    assert.ok(html.includes('rel="canonical" href="'+canonical+'"'));
    assert.ok(html.includes('property="og:url" content="'+canonical+'"'));
    titles.add(html.match(/<title>(.+?)<\/title>/)[1]);
    descriptions.add(html.match(/name="description" content="(.+?)"/)[1]);
    const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
    assert.ok(data['@graph'].some(n=>n.url===canonical));
    assert.ok(data['@graph'].some(n=>n['@type']===(path==='/'||path==='/about'?'WebSite':'BreadcrumbList')));
    const img=html.match(/property="og:image" content="([^"]+)"/)[1];
    assert.equal(new URL(img).origin,site);
    assert.ok(readFileSync('public'+new URL(img).pathname).length>1000);
    for(const url of urls)if(path!==url && !(path!=='/keyboards'&&url==='/guides/attack-shark-x68-he')){
      const relative=url==='/about'?main+'/':url;
      const absolute=url==='/about'?main+'/':site+url;
      assert.ok(html.includes('href="'+relative+'"')||html.includes('href="'+absolute+'"'),path+' missing '+url);
    }
  }
  assert.equal(titles.size,urls.length);assert.equal(descriptions.size,urls.length);
});
test('Main domain serves the homepage while editor, accounts and guides keep their original URLs',async()=>{
  const response=await get('/',main),html=await response.text();
  assert.equal(response.status,200);
  assert.match(response.headers.get('Permissions-Policy'),/hid=\(\)/);
  assert.ok(html.includes('<body class="overview">'));
  assert.ok(html.includes('rel="canonical" href="'+main+'/"'));
  assert.ok(html.includes('class="web-button" href="'+site+'/">Open web app'));
  assert.ok(html.includes('href="'+site+'/keyboards"'));
  assert.doesNotMatch(html,/href="\/"|data-gallery|id="shell"|noindex/);
  const duplicate=await get('/about',main);
  assert.equal(duplicate.status,308);
  assert.equal(duplicate.headers.get('Location'),main+'/');
  for(const path of urls.filter(u=>u!=='/'&&u!=='/about')){
    const redirect=await get(path,main);
    assert.equal(redirect.status,308);
    assert.equal(redirect.headers.get('Location'),site+path);
  }
  assert.ok((await (await get('/robots.txt',main)).text()).includes('Sitemap: '+main+'/sitemap.xml'));
  const xml=await (await get('/sitemap.xml',main)).text();
  assert.deepEqual([...xml.matchAll(/<loc>(.+?)<\/loc>/g)].map(m=>m[1]),[main+'/']);
});
test('Directory distinguishes previews from hardware editing and has no pairing permission',async()=>{
  const r=await get('/keyboards'),text=await r.text();
  assert.match(r.headers.get('Permissions-Policy'),/hid=\(\)/);
  assert.equal(text.match(/<tr data-brand=/g).length,412);
  assert.equal(text.match(/class="edit"/g).length,10);
  assert.ok(text.includes('<tr data-brand="AULA" data-check="edit rgb"><th scope="row">AULA WIN60 HE'));
  assert.ok(text.includes('<tr data-brand="Attack Shark" data-check="edit travel rgb"><th scope="row">Attack Shark R68 HE'));
  assert.ok(text.includes('3650'));
  assert.ok(text.includes('placeholder="Brand, model or device ID"'));
  for(const term of ['Attack Shark X68 HE','AULA HERO 68 HE','Wooting 60HE+','2270, 2472, 2902','2370, 2901'])assert.ok(text.includes(term),term);
});
test('Homepage explains the app and links to its web and Windows versions without USB access',async()=>{
  const r=await get('/about'), html=await r.text();
  assert.match(r.headers.get('Permissions-Policy'),/hid=\(\)/);
  assert.doesNotMatch(html,/Attack Shark|X68 HE|model-scene|showcase-v[123]\.js/);
  assert.ok(html.includes('Your keys. Your mouse.<br>Your setup.'));
  assert.ok(html.includes('class="windows-logo"'));
  assert.ok(readFileSync('web/browser.js','utf8').includes('https://github.com/foiledgd/Opentility/releases/latest/download/Opentility-Setup.exe'));
  assert.ok(html.includes('href="/downloads/Opentility-7.2.1-Setup.exe"'));
  assert.ok(html.includes('class="web-button" href="'+site+'/">Open web app'));
  assert.ok(html.includes('href="/downloads/Opentility-7.2.1-notes.txt"'));
  assert.equal((await get('/about','https://presets.kamiliscool.com')).status,404);
  assert.equal(r.headers.get('Cache-Control'),'no-store');
  assert.match(html,/href="\/overview-v4.css"/);
  assert.deepEqual(scriptSources(html),[tagUrl]);
});

test('Opentility public pages load the requested Google Tag Manager container once in the head',async()=>{
  for(const [host,path] of [[main,'/'],...urls.map(path=>[site,path])]){
    const response=await get(path,host),html=await response.text();
    assert.equal(response.status,200);
    const head=html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/)?.[1];
    assert.ok(head,host+path+' is missing its head');
    assert.deepEqual(scriptSources(html).filter(src=>src.includes('googletagmanager.com')),[tagUrl],host+path);
    assert.ok(scriptSources(head).includes(tagUrl),host+path+' must load GTM from the head');
    assert.match(head,/<script\b(?=[^>]*\basync\b)[^>]*\bsrc="https:\/\/www\.googletagmanager\.com\/gtm\.js\?id=GTM-NQ8NLTB5"/);
    const initializers=[...head.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(([,attrs,body])=>!attrs.includes('src=')&&body.includes('dataLayer'));
    assert.equal(initializers.length,1,host+path+' must initialize one data layer');
    assert.doesNotMatch(html,/<iframe\b[^>]*googletagmanager/, 'The current head-only install does not need a tracking iframe');
  }
});

test('GTM and Analytics work within the existing restrictive page CSP',async()=>{
  for(const [host,path] of [[main,'/'],[site,'/'],[site,'/keyboards'],[site,'/guides/connect-keyboard']]){
    const response=await get(path,host),html=await response.text();
    const policy=response.headers.get('Content-Security-Policy');
    assert.ok(policy,host+path+' must retain its CSP');
    const directives=policyDirectives(policy),scripts=directives.get('script-src')||[];
    const initializer=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].find(([,attrs,body])=>!attrs.includes('src=')&&body.includes('dataLayer'))?.[2];
    assert.ok(initializer,host+path+' needs a data layer initializer');
    const hash="'sha256-"+createHash('sha256').update(initializer).digest('base64')+"'";
    assert.ok(scripts.includes(hash),host+path+' must authorize the exact initializer bytes');
    assert.ok(scripts.includes("'self'"));
    assert.ok(permitsHost(scripts,'www.googletagmanager.com'));
    assert.ok(!scripts.includes("'unsafe-inline'"));
    assert.ok(!scripts.includes("'unsafe-eval'"));
    assert.ok(!scripts.includes('*')&&!scripts.includes('https:'));
    assert.deepEqual(directives.get('default-src'),["'none'"]);
    assert.deepEqual(directives.get('base-uri'),["'none'"]);
    assert.deepEqual(directives.get('form-action'),["'none'"]);
    assert.deepEqual(directives.get('frame-ancestors'),["'none'"]);
    assert.ok(permitsHost(directives.get('connect-src')||[],'www.google-analytics.com'));
    assert.ok(permitsHost(directives.get('connect-src')||[],'region1.google-analytics.com'));
    assert.equal(response.headers.get('X-Frame-Options'),'DENY');
  }
});

test('Preview, legacy, gallery and Oddstar pages do not load the Opentility analytics container',async()=>{
  const cases=[
    ['https://preview.example','/',''],['https://preview.example','/guides/connect-keyboard',''],
    ['https://presets.kamiliscool.com','/',''],['https://attackting.kamiliscool.com','/','?legacy=1'],
    [main,'/oddstar',''],[site,'/oddstar',''],
  ];
  for(const [host,path,query] of cases){
    const response=await get(path,host,query),html=await response.text();
    assert.equal(response.status,200);
    assert.doesNotMatch(html,/GTM-NQ8NLTB5|googletagmanager\.com|dataLayer/,host+path);
    assert.doesNotMatch(response.headers.get('Content-Security-Policy')||'',/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/,host+path);
  }
});
