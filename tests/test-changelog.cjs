const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const sourceDir = fs.existsSync(join(__dirname, '../app/changelog.js')) ? 'app' : 'web';
const source = fs.readFileSync(join(__dirname,'..',sourceDir,'changelog.js'),'utf8');
const version = sourceDir === 'web'
  ? fs.readFileSync(join(__dirname,'../scripts/build-browser.mjs'),'utf8').match(/APP_VERSION\s*:\s*['"]([^'"]+)['"]/)[1]
  : fs.readFileSync(join(__dirname,'../win/app.rc'),'utf8').match(/VALUE "ProductVersion", "([0-9.]+)"/)[1];
const release = (tag, body = '', prerelease = false) => ({tag_name:tag,name:tag,body,prerelease,published_at:'2026-12-12T12:00:00Z'});
function fixture(fetcher = async () => {throw Error('Offline');}, overrides = {}) {
  const context = vm.createContext({ APP_VERSION:version, fetch:fetcher, AbortController, setTimeout, clearTimeout,
    desktopPad:()=>false,
    desktopReleaseHistoryEndpoints:()=>['https://opentility.kamiliscool.com/api/releases','https://api.github.com/repositories/1494181793/releases?per_page=30'],
    document:{addEventListener(){}}, action:{}, dlg:{open:false}, $:()=>null,
    esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
    btn:()=>'', modal(){}, ...overrides });
  vm.runInContext(source,context);
  return vm.runInContext('changelog',context);
}
const response = data => ({ok:true,headers:{get:()=>null},text:async()=>JSON.stringify(data)});
test('public notes exclude drafts, bad tags and duplicate versions; metadata is bounded', () => {
  const log = fixture();
  const entries = log.normalize([release('v6.5.0','Macro repair'),release('v6.5.0'),{...release('v6.4.0'),draft:true},
    release('<script>'),release('v6.6.0-beta.1','Preview',true)]);
  assert.equal(entries.length,2);
  assert.equal(entries[1].prerelease,true);
  assert.equal(entries[0].date,'2026-12-12');
  assert.throws(()=>log.normalize({}),/unexpected/);
  assert.equal(log.normalize([release('v6.5.0','x'.repeat(50000))])[0].body.length,40000);
});
test('search matches all terms across versions and notes and respects stable/pre-release filters', () => {
  const log = fixture();
  const entries = log.normalize([release('v6.5.0','Macro repair'),release('v6.6.0-beta.1','Macro and RGB',true)]);
  assert.equal(log.filter(entries,'macro 6.5','stable').length,1);
  assert.equal(log.filter(entries,'macro','beta').length,1);
  assert.equal(log.filter(entries,'macro','all').length,2);
  assert.equal(log.filter(entries,'macro missing','all').length,0);
});
test('history uses pinned endpoints, fallback and cache; no notes become executable markup', async () => {
  const calls=[];
  const log = fixture(async (url,options) => {
    calls.push({url,options});
    if(calls.length===1) throw Error('Network');
    return response([release('v'+version,'<img src=x onerror=alert(1)>')]);
  }, {desktopPad:()=>true});
  await log.load();
  assert.equal(calls.length,2);
  assert.equal(calls[0].url,'https://opentility.kamiliscool.com/api/releases');
  assert.match(calls[1].url,/repositories\/1494181793\/releases\?per_page=30$/);
  assert.equal(calls[0].options.credentials,'omit');
  assert.match(log.resultHTML(),/&lt;img/);
  assert.doesNotMatch(log.resultHTML(),/<img/);
  await log.load(); assert.equal(calls.length,2);
  await log.load(true); assert.equal(calls.length,3);
});
test('web stays on the same origin without loosening CSP and includes current support notes', async () => {
  const urls=[];
  const log=fixture(async url=>{urls.push(url);throw Error('Offline');});
  await log.load();
  assert.deepEqual(urls,['/api/releases']);
  assert.match(log.resultHTML(),/Faster support requests/);
  assert.match(log.resultHTML(),/saved receipt without waiting/);
  assert.match(log.resultHTML(),/manager inbox/);
  assert.match(log.resultHTML(),/Provider acceptance does not confirm inbox delivery/);
  assert.match(log.resultHTML(),/Gamepad and software shortcuts remain Windows-app features/);
  assert.match(log.resultHTML(),/retain settings and accounts/);
  assert.doesNotMatch(source,/api\.github\.com/);
});
test('network errors show a useful in-app fallback instead of a raw fetch exception', async () => {
  const log=fixture(async()=>{throw new TypeError('Failed to fetch');});
  await log.load();
  assert.match(log.resultHTML(),/Check your connection/);
  assert.doesNotMatch(log.resultHTML(),/Failed to fetch/);
});
test('parallel opens share a request and included current notes survive an offline failure', async () => {
  let count=0, finish;
  const log = fixture(()=>{count++;return new Promise(resolve=>{finish=resolve;});});
  const first=log.load(), second=log.load();
  assert.equal(first,second);
  finish(response([])); await first;
  assert.equal(count,1);
  assert.match(log.resultHTML(),/Current/);
  const offline=fixture();
  await offline.load();
  assert.match(offline.resultHTML(),/Offline/);
  assert.match(offline.resultHTML(),/Included notes/);
  assert.match(offline.resultHTML(),/Retry/);
});
test('oversized or malformed responses preserve working notes and allow retry', async () => {
  for (const reply of [{ok:true,headers:{get:()=>3000000},text:async()=>''}, response({}), {ok:false,status:429}]) {
    const log=fixture(async()=>reply);
    await log.load();
    assert.match(log.resultHTML(),/Included notes/);
    assert.match(log.resultHTML(),/Retry/);
  }
});
test('slow metadata requests abort and leave an in-app retry instead of a stuck loading state', async () => {
  const log=fixture((_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{
    const error=Error('Aborted'); error.name='AbortError'; reject(error);
  })), {setTimeout:fn=>{queueMicrotask(fn);return 1;},clearTimeout(){}});
  await log.load();
  assert.match(log.resultHTML(),/too long to respond/);
  assert.match(log.resultHTML(),/Retry/);
  assert.doesNotMatch(log.resultHTML(),/Checking release history/);
});
