import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const mathSource=readFileSync(new URL('../web/padmath.js',import.meta.url),'utf8');
const source=readFileSync(new URL('../web/web-pad-bridge.js',import.meta.url),'utf8');
function fixture(blocked=false) {
  let now=1000, config, nonce;
  const listeners={}, intervals=[], sent=[], notices=[];
  const session={active:0,starting:false,error:'',buttons:{}};
  const helper={closed:false,focus(){},postMessage(data,origin){sent.push({data,origin});}};
  const context=vm.createContext({crypto:webcrypto,Uint8Array,Date:{now:()=>now},
    window:{addEventListener:(event,fn)=>listeners[event]=fn,open(url){nonce=url.split('=')[1];return blocked?null:helper;}},
    document:{addEventListener(){}},setInterval:fn=>intervals.push(fn),
    padSession:session,padCfg:()=>config,updatePadConfig:fn=>fn(config),refreshPad(){},
    stopPad(reason){session.active=0;session.starting=false;session.error=reason;},
    explain:(...args)=>notices.push(args),esc:String,windowsLink:()=>'<a>Windows app</a>'});
  vm.runInContext(mathSource,context);config=vm.runInContext('PadMath.defaults()',context);
  const api=vm.runInContext(source+';webPadBridge',context);
  const send=(type,extra={},overrides={})=>listeners.message({origin:'http://127.0.0.1:56868',source:helper,
    data:{channel:'opentility-gamepad',version:1,nonce,type,...extra},...overrides});
  return {api,session,helper,sent,notices,config,send,listeners,intervals,advance(ms){now+=ms;},nonce:()=>nonce};
}
test('exact origin, source and nonce are required; approval never starts output',()=>{
  const f=fixture();f.api.connect();
  assert.match(f.nonce(),/^[a-f0-9]{32}$/);assert.equal(f.sent[0].origin,'http://127.0.0.1:56868');
  f.send('approved',{}, {origin:'https://example.com'});assert.equal(!!f.api.ready(),false);
  f.send('approved',{}, {source:{}});assert.equal(!!f.api.ready(),false);
  f.send('approved',{nonce:'0'.repeat(32)});assert.equal(!!f.api.ready(),false);
  f.send('ready');f.send('approved');assert.equal(!!f.api.ready(),true);assert.equal(f.session.active,0);
  assert.equal(f.sent.some(x=>x.data.type==='start'),false);
  assert.equal(source.includes('ATTACKTING_SESSION'),false);
});
test('only matching native acknowledgement enables output; stale Stop cannot reset new Start',()=>{
  const f=fixture();f.api.connect();f.send('approved');f.api.start();
  const first=f.sent.at(-1).data;assert.equal(first.type,'start');assert.equal(first.config.mode,'digital');
  assert.equal(f.session.active,0);f.send('started',{id:first.id+1,mode:2});assert.equal(f.session.active,0);
  f.send('started',{id:first.id,mode:1});assert.equal(f.session.active,0);
  f.send('started',{id:first.id,mode:2});assert.equal(f.session.active,2);
  f.api.stop();const stop=f.sent.at(-1).data;assert.equal(stop.type,'stop');
  const before=f.sent.length;f.api.start();assert.equal(f.sent.length,before);
  f.send('stopped',{id:first.id});assert.equal(f.api.stopping(),true);
  f.send('stopped',{id:stop.id});assert.equal(f.session.active,0);
  f.api.start();const second=f.sent.at(-1).data;
  f.send('stopped',{id:stop.id});assert.equal(f.session.starting,true);
  f.send('started',{id:second.id,mode:2});assert.equal(f.session.active,2);
  f.send('stopped',{id:second.id,message:'F12 stopped output.'});assert.equal(f.session.active,0);
  assert.match(f.session.error,/F12/);
});
test('analogue-only configurations are refused and popup failures do not claim output',()=>{
  const f=fixture();f.api.connect();f.send('approved');f.config.mode='analog';f.api.start();
  assert.equal(f.sent.some(x=>x.data.type==='start'),false);assert.equal(f.notices[0][0],'Choose Digital input');
  const b=fixture(true);b.api.connect();assert.equal(!!b.api.ready(),false);assert.match(b.api.card(),/blocked/);
});
test('PS4 is refused by older helpers, while capability and exact acknowledgement enable it',()=>{
  const old=fixture();old.config.controller='ds4';old.api.connect();old.send('approved');old.api.start();
  assert.equal(old.sent.some(x=>x.data.type==='start'),false);
  assert.equal(old.notices[0][0],'Update the Windows helper');assert.equal(old.session.active,0);
  const f=fixture();f.config.controller='ds4';f.api.connect();f.send('approved',{controllers:['x360','ds4']});f.api.start();
  const start=f.sent.at(-1).data;assert.equal(start.config.controller,'ds4');
  f.send('started',{id:start.id,mode:2,controller:'ds4'});assert.equal(f.session.active,2);
  const wrong=fixture();wrong.config.controller='ds4';wrong.api.connect();wrong.send('approved',{controllers:['ds4']});wrong.api.start();
  wrong.send('started',{id:wrong.sent.at(-1).data.id,mode:2});
  assert.equal(wrong.session.active,0);assert.equal(wrong.api.ready(),false);
  assert.equal(wrong.sent.at(-1).data.type,'bye');assert.match(wrong.session.error,/selected controller/);
});
test('heartbeat replies, closed windows, timeout and pagehide invalidate the session',()=>{
  const f=fixture();f.api.connect();f.send('approved');f.api.start();const start=f.sent.at(-1).data;
  f.send('started',{id:start.id,mode:2});f.send('heartbeat');assert.equal(f.sent.at(-1).data.type,'heartbeat');
  f.advance(13000);f.intervals[0]();assert.equal(f.session.active,0);assert.equal(!!f.api.ready(),false);
  f.send('started',{id:start.id,mode:2});assert.equal(f.session.active,0);
  f.api.connect();f.send('approved');f.helper.closed=true;f.intervals[0]();assert.equal(!!f.api.ready(),false);
  const g=fixture();g.api.connect();g.listeners.pagehide();assert.equal(g.sent.at(-1).data.type,'bye');
});
