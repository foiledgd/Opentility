const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {webcrypto}=require('node:crypto');
const math=fs.readFileSync(path.join(__dirname,'../app/padmath.js'),'utf8');
const source=fs.readFileSync(path.join(__dirname,'../app/gamepad.js'),'utf8').split('let liveSampleBusy = false;')[0];
const flush=async()=>{for(let i=0;i<14;i++)await Promise.resolve();};
function fixture() {
  const sent=[],timers=[];let pendingStart=null,holdStart=false,failStop=false;
  const context=vm.createContext({crypto:webcrypto,Uint8Array,
    localStorage:{getItem(){return null;}},location:{origin:'http://127.0.0.1:56868'},
    window:{ATTACKTING_SESSION:'a'.repeat(32),addEventListener(){}},document:{hidden:false},
    dev:null,travelDevice:null,view:'gamepad',busy:false,failedSync:false,syncing:()=>false,dlg:{open:false},
    panels(){},state(){return {};},paintPose(){},explain(){},toast(){},
    setTimeout:fn=>timers.push(fn),AbortSignal:{timeout:()=>undefined},
    async fetch(url,options){
      const op=options.headers['X-Pad'];sent.push({op,owner:options.headers['X-Pad-Owner']});
      if(op.startsWith('2,')&&holdStart)await new Promise(r=>pendingStart=r);
      if(op==='0'&&failStop)throw Error('Request timed out');
      const mode=op==='0'?0:2;return {ok:true,json:async()=>({ok:true,mode,status:mode?'digital':'off'})};
    }
  });
  const api=vm.runInContext(math+';'+source+';({startPad,stopPad,padSession})',context);
  return {api,sent,hold(){holdStart=true;},release(){holdStart=false;pendingStart();},failStop(){failStop=true;},allowStop(){failStop=false;}};
}
test('stop serializes after an in-flight start and prevents another start until stop acknowledgement',async()=>{
  const f=fixture();f.hold();const start=f.api.startPad();await flush();
  assert.equal(f.sent.length,1);assert.match(f.sent[0].owner,/^[a-f0-9]{32}$/);
  const stop=f.api.stopPad();assert.equal(f.api.padSession.stopping,true);
  f.api.startPad();await flush();assert.equal(f.sent.length,1);
  f.release();await start;await stop;
  assert.deepEqual(f.sent.map(x=>x.op.split(',')[0]),['2','0']);
  assert.equal(f.sent[0].owner,f.sent[1].owner);assert.equal(f.api.padSession.active,0);assert.equal(f.api.padSession.stopping,false);
});
test('a new run rotates owner even after an unconfirmed stop, isolating late stop requests',async()=>{
  const f=fixture();await f.api.startPad();assert.equal(f.api.padSession.active,2);
  const first=f.sent.find(x=>x.op.startsWith('2,')).owner;
  f.failStop();const stop=await f.api.stopPad();assert.equal(stop.ok,false);assert.match(f.api.padSession.error,/F12/);
  f.allowStop();await f.api.startPad();
  const starts=f.sent.filter(x=>x.op.startsWith('2,'));assert.equal(starts.length,2);assert.notEqual(starts[1].owner,first);
  assert.equal(f.sent.find(x=>x.op==='0').owner,first);
  await f.api.stopPad();
});
