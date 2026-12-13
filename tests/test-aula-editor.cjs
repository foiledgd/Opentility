const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../app/aula-editor.js'),'utf8');
function setup(){
  let next=0;const timers=new Map(),context={setTimeout(fn){timers.set(++next,fn);return next;},clearTimeout(id){timers.delete(id);}};
  vm.runInNewContext(source+'\nglobalThis.api=aulaEditor;',context);
  return {api:context.api,timers,async tick(){for(const [id,fn] of [...timers]){timers.delete(id);await fn();}}};
}
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
test('routing requires adapter capability rather than a model name',()=>{
  const {api}=setup();assert.equal(api.handles('quick',{board:{name:'AULA WIN60 HE'}}),false);
  const source={aula:{snapshot:{keys:[]},capabilities:{act:true,rgb:true}}};
  assert.equal(api.handles('quick',source),true);assert.equal(api.handles('rgb',source),true);
  for(const page of ['rapid','snap','remap','macros','performance','dead','gamepad'])assert.equal(api.handles(page,source),false);
  assert.equal(api.handles('quick',{aula:{snapshot:{keys:[]},capabilities:{rgb:true}}}),true);
});
test('numeric controls require finite adapter limits',()=>{
  const {api}=setup();assert.equal(api.limitsFor({},'rapid'),null);
  for(const range of [{min:0,max:4,step:0},{min:4,max:0,step:.01},{min:0,max:Infinity,step:.01}])assert.equal(api.limitsFor({limits:{rapid:range}},'rapid'),null);
  const range={min:.1,max:3.4,step:.01};assert.equal(api.limitsFor({limits:{actuation:range}},'actuation'),range);
});
test('older Pro animated effects keep firmware colours while static and newer firmware allow colour editing',()=>{
  const {api}=setup();assert.equal(api.canEditColor(null),false);
  assert.equal(api.canEditColor({effect:0,dynamicColor:false}),true);
  for(const effect of [1,12,20])assert.equal(api.canEditColor({effect,dynamicColor:false}),false);
  assert.equal(api.canEditColor({effect:12,dynamicColor:true}),true);
  assert.equal(api.canEditColor({effect:12}),true); // Standard adapter has independent colour support.
});
test('rapid slider movement coalesces before USB writes',async()=>{
  const t=setup(),calls=[],writer=t.api.createWriter({valid:()=>true});
  writer.schedule('actuation',async()=>calls.push(.1));writer.schedule('actuation',async()=>calls.push(.2));writer.schedule('actuation',async()=>calls.push(.3));
  assert.deepEqual(calls,[]);assert.equal(t.timers.size,1);await t.tick();assert.deepEqual(calls,[.3]);assert.equal(writer.pending,0);
});
test('a replaced device or closed panel cannot receive queued edits',async()=>{
  for(const mode of ['replace','close']){
    const t=setup(),calls=[];let valid=true;const writer=t.api.createWriter({valid:()=>valid});writer.schedule('rgb',async()=>calls.push('write'));
    if(mode==='replace')valid=false;else writer.close();await t.tick();assert.deepEqual(calls,[]);assert.equal(writer.schedule('late',async()=>calls.push('late')),false);
  }
});
test('jobs serialize and a newer value arriving during a write wins',async()=>{
  const t=setup(),calls=[];let release;const writer=t.api.createWriter({valid:()=>true});
  writer.schedule('actuation',async()=>{calls.push('first');await new Promise(r=>release=r);});const writing=writer.flush();await flush();assert.equal(writer.busy,true);
  writer.schedule('actuation',async()=>calls.push('new'));writer.schedule('rgb',async()=>calls.push('rgb'));assert.deepEqual(calls,['first']);release();await writing;
  assert.deepEqual(calls,['first','new','rgb']);assert.equal(writer.pending,0);assert.equal(writer.busy,false);
});
test('failed writes retain drafts and stop later jobs until explicit retry',async()=>{
  const t=setup(),calls=[],changes=[];let fail=true;const writer=t.api.createWriter({valid:()=>true,changed:state=>changes.push(state)});
  writer.schedule('actuation',async()=>{calls.push('actuation');if(fail)throw Error('Readback mismatch');},()=>calls.push('saved'));
  writer.schedule('rgb',async()=>calls.push('rgb'));await writer.flush();assert.deepEqual(calls,['actuation']);assert.equal(writer.pending,2);assert.equal(writer.error,'Readback mismatch');
  fail=false;await writer.flush();assert.deepEqual(calls,['actuation','actuation','saved','rgb']);assert.equal(writer.error,'');assert.equal(changes.at(-1).busy,false);
});
test('closing while a write is pending drains it but prevents subsequent jobs',async()=>{
  const t=setup(),calls=[];let release;const writer=t.api.createWriter({valid:()=>true});
  writer.schedule('first',async()=>{calls.push('first');await new Promise(r=>release=r);});writer.schedule('second',async()=>calls.push('second'));
  const writing=writer.flush();await flush();assert.equal(writer.discard(),false);const closing=writer.close();release();await Promise.all([writing,closing]);assert.deepEqual(calls,['first']);
});
