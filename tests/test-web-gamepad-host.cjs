const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const math=fs.readFileSync(path.join(__dirname,'../app/padmath.js'),'utf8');
const source=fs.readFileSync(path.join(__dirname,'../app/web-bridge.js'),'utf8');
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function fixture() {
  let now=1000,approve,resolveStart,delay=false,fail=false;
  const events={},intervals=[],sent=[],calls=[];
  const parent={closed:false,postMessage(data,origin){sent.push({data,origin});}};
  const state={active:0,starting:false,stopping:false,error:''};
  const dlg={open:false,addEventListener(type,fn){this[type]=fn;}};
  const context=vm.createContext({Date:{now:()=>now},
    location:{hash:'#web-gamepad='+'f'.repeat(32)},window:{opener:parent,addEventListener:(type,fn)=>events[type]=fn},
    desktopPad:()=>true,document:{},setInterval:fn=>intervals.push(fn),padSession:state,busy:false,dlg,
    refreshPad(){},navigate(){},modal(title,body,label,fn){calls.push(['approval',title,label]);approve=fn;dlg.open=true;},
    async startPad(){calls.push(['start']);state.starting=true;if(delay)await new Promise(r=>resolveStart=r);state.starting=false;state.active=fail?0:2;if(fail)state.error='Driver unavailable';},
    async stopPad(){calls.push(['stop']);state.active=0;state.starting=false;state.stopping=false;return {ok:true,mode:0};}
  });
  vm.runInContext(math+'; const pcPads={idx:0,maps:[PadMath.defaults()]};',context);
  const original=vm.runInContext('pcPads.maps[0]',context);
  const api=vm.runInContext(source+';webPadHost',context);
  const send=(type,extra={},overrides={})=>events.message({origin:'https://opentility.kamiliscool.com',source:parent,
    data:{channel:'opentility-gamepad',version:1,nonce:'f'.repeat(32),type,...extra},...overrides});
  const config=()=>vm.runInContext("({...PadMath.defaults(),mode:'digital'})",context);
  return {api,send,sent,calls,state,parent,events,intervals,context,original,config,
    approve(){dlg.open=false;approve();},decline(){dlg.open=false;dlg.close();},advance(ms){now+=ms;},
    delayStart(){delay=true;},releaseStart(){resolveStart();},failStart(){fail=true;}};
}
test('host requires matching identity and explicit local approval',async()=>{
  const f=fixture();
  f.send('hello',{}, {origin:'https://evil.example'});f.send('hello',{}, {source:{}});f.send('hello',{nonce:'0'.repeat(32)});
  assert.equal(f.calls.length,0);
  f.send('start',{id:1,config:f.config()});await flush();assert.equal(f.calls.length,0);
  f.send('hello');assert.deepEqual(f.calls[0],['approval','Allow web gamepad control?','Allow this session']);
  assert.equal(f.sent.at(-1).data.type,'ready');f.approve();assert.equal(f.sent.at(-1).data.type,'approved');
  assert.equal(f.state.active,0);assert.equal(f.calls.filter(c=>c[0]==='start').length,0);
  f.send('start',{id:1,config:f.config()});await flush();assert.equal(f.sent.at(-1).data.type,'started');
  assert.equal(f.sent.at(-1).origin,'https://opentility.kamiliscool.com');
  assert.equal(JSON.stringify(f.sent).includes('ATTACKTING_SESSION'),false);
  assert.equal(JSON.stringify(f.sent).includes('X-Pad-Owner'),false);
});
test('malformed and analog maps cannot start output; invalid command types are ignored',async()=>{
  const f=fixture();f.send('hello');f.approve();
  f.send('start',{id:1,config:{...f.config(),mode:'analog'}});await flush();assert.equal(f.sent.at(-1).data.type,'error');
  f.send('start',{id:2,config:{...f.config(),binds:['KeyW']}});await flush();
  assert.equal(f.calls.filter(c=>c[0]==='start').length,0);
  f.send('install',{id:3});f.send('report',{id:4,values:[1]});await flush();
  assert.equal(f.calls.filter(c=>c[0]==='start').length,0);
});
test('host advertises PS4, preserves output choice and confirms the exact controller',async()=>{
  const f=fixture();f.send('hello');f.approve();
  assert.deepEqual(Array.from(f.sent.at(-1).data.controllers),['x360','ds4']);
  f.send('start',{id:1,config:{...f.config(),controller:'ds4'}});await flush();
  assert.equal(vm.runInContext('pcPads.maps[0].controller',f.context),'ds4');
  assert.equal(f.sent.at(-1).data.controller,'ds4');
  assert.equal(f.sent.at(-1).data.type,'started');
  f.send('stop',{id:2});await flush();
  assert.equal(vm.runInContext('pcPads.maps[0]',f.context),f.original);
  f.send('start',{id:3,config:{...f.config(),controller:'dualsense'}});await flush();
  assert.equal(f.sent.at(-1).data.type,'error');assert.equal(f.state.active,0);
});
test('Stop waits for Start, operation replies stay correlated and original preset is restored',async()=>{
  const f=fixture();f.delayStart();f.send('hello');f.approve();
  const cfg=f.config();cfg.ramp=25;f.send('start',{id:1,config:cfg});await flush();
  f.send('stop',{id:2});await flush();assert.equal(f.calls.some(c=>c[0]==='stop'),false);
  f.releaseStart();await flush();
  assert.equal(f.state.active,0);assert.equal(f.sent.at(-1).data.type,'stopped');assert.equal(f.sent.at(-1).data.id,2);
  assert.equal(vm.runInContext('pcPads.maps[0]',f.context),f.original);
  const before=f.calls.length;f.send('start',{id:1,config:cfg});await flush();assert.equal(f.calls.length,before);
});
test('F12/spontaneous stop identifies its run; failures and disconnection never leave a temporary mapping',async()=>{
  const f=fixture();f.send('hello');f.approve();f.send('start',{id:1,config:f.config()});await flush();
  f.state.active=0;f.state.error='F12 stopped output';f.intervals[0]();
  const stopped=f.sent.findLast(x=>x.data.type==='stopped');assert.equal(stopped.data.id,1);assert.match(stopped.data.message,/F12/);
  assert.equal(vm.runInContext('pcPads.maps[0]',f.context),f.original);
  f.send('start',{id:2,config:f.config()});await flush();f.advance(13000);f.intervals[0]();
  assert.equal(f.state.active,0);assert.equal(f.sent.at(-1).data.type,'bye');
  f.send('start',{id:3,config:f.config()});await flush();assert.equal(f.state.active,0);
  const g=fixture();g.failStart();g.send('hello');g.approve();g.send('start',{id:1,config:g.config()});await flush();
  assert.equal(g.sent.at(-1).data.type,'error');assert.equal(vm.runInContext('pcPads.maps[0]',g.context),g.original);
});
test('declining approval and closing either window revoke the session',async()=>{
  const f=fixture();f.send('hello');f.decline();f.send('hello');assert.equal(f.sent.at(-1).data.type,'rejected');
  const g=fixture();g.send('hello');g.approve();g.send('start',{id:1,config:g.config()});await flush();g.parent.closed=true;g.intervals[0]();assert.equal(g.state.active,0);
  const h=fixture();h.send('hello');h.approve();h.send('start',{id:1,config:h.config()});await flush();h.events.pagehide();assert.equal(h.state.active,0);assert.equal(h.sent.at(-1).data.type,'bye');
});
