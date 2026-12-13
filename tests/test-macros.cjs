/* Macro editor regressions using the real profile model and live queue. No browser or USB. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=['boards','device','extras','model','sync','macros']
  .map(n=>fs.readFileSync(path.join(__dirname,'../app',n+'.js'),'utf8')).join('\n');
function fixture(records = new Map()) {
  const elements=new Map(), errors=[], listeners=new Map();
  const on=(type, fn)=>{ if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn); };
  const node=()=>({addEventListener:on,focus(){},textContent:'',hidden:true,disabled:false,scrollTop:0,scrollHeight:100});
  elements.set('#board',node()); elements.set('#mac-steps',node());
  const dlg={open:false,addEventListener:on,close(){this.open=false;}};
  elements.set('#dialog',dlg);
  let storageBlocked=false;
  const context=vm.createContext({
    structuredClone,crypto:require('node:crypto'),performance:{now:()=>80},
    localStorage:{getItem:k=>records.get(k)||null,setItem:(k,v)=>{if(storageBlocked)throw Error('quota'); records.set(k,v);}},
    document:{addEventListener:on,querySelector:s=>elements.get(s)||null,querySelectorAll:()=>[],hasFocus:()=>true,hidden:false},
    addEventListener:on,matchMedia:()=>({matches:false}),setTimeout:()=>1,clearTimeout(){},
    pending(value){vm.runInContext("busy="+value,context);if(value)dlg.close();},
    dlg,render(){},panels(){},icon:()=>'',btn:()=>'',option:()=>'',
    explain:(title,message)=>errors.push({title,message}),
    modal:(title,body)=>{
      dlg.open=true;dlg.title=title;dlg.body=body;
      for(const key of [...elements.keys()])if(key.startsWith('#mac-')&&key!=='#mac-steps')elements.delete(key);
      for(const [,id] of body.matchAll(/id="(mac-[^"]+)"/g))elements.set('#'+id,node());
      elements.set('[data-macro="stop"]',node());
    },
  });
  context.window=context;
  const run=s=>vm.runInContext(s,context);
  run(source);
  run("let staged=null; function deviceDraft(){draft=blank(); deviceProfile={id:'device',name:'Onboard Profile',focus:[82],patch:draft};}");
  run("base.firmware='V504'; dev={deviceId:2902,apply:async()=>{throw Error('Macro 2 could not be verified. Assignment stopped.')}}; current='device'; view='macros'; macSlot=1;");
  return {run,read:s=>structuredClone(run(s)),records,elements,errors,dlg,blockStorage:()=>{storageBlocked=true;}};
}
const record="{repeat:1,events:macTap(4,40,40)}";
test('new macro is durably kept before a failing live write; reconnect offers draft and restore queues same sequence',async()=>{
  const f=fixture();
  assert.equal(f.run('macCommit('+record+')'),true);
  const wanted=f.read('state().macros[1]');
  assert.deepEqual(f.read('macDrafts()[1]'),wanted);
  assert.deepEqual(f.read('nextTarget.target.macros[1]'),wanted);
  await f.run('pump(true)');
  assert.match(f.read('failedSync'),/Macro 2/);
  assert.deepEqual(f.read('state().macros[1]'),wanted,'failed USB write must not erase visible sequence');
  assert.match(f.run('macDraftNotice(state(),macDrafts())'),/kept on this computer/);
  f.run('syncReset(); deviceProfile.patch=blank();');
  assert.deepEqual(f.read('state().macros[1].events'),[]);
  assert.match(f.run('macrosPanel(state())'),/Local draft available/);
  assert.match(f.run('macDraftNotice(state(),macDrafts())'),/Restore draft/);
  assert.equal(f.read('nextTarget'),null,'recovery is never silently written');
  f.run("macActionClick('restore')");
  assert.deepEqual(f.read('nextTarget.target.macros[1]'),wanted);
  const reloaded=fixture(f.records);
  assert.deepEqual(reloaded.read('macDrafts()[1]'),wanted,'draft also survives new app context');
});
test('recording stop preserves complete sequence before queuing, not individual input events',()=>{
  const f=fixture();
  f.run('macStart(macEmpty()); macRecordEvent(4,true);');
  assert.equal(f.read('nextTarget'),null);
  f.run('macRecordEvent(4,false); macEnd(true);');
  assert.equal(f.read('state().macros[1].events.length'),2);
  assert.deepEqual(f.read('macDrafts()[1]'),f.read('nextTarget.target.macros[1]'));
});
test('storage quota failure is visible and never falsely claims saved or queues hardware writes',()=>{
  const f=fixture(); f.blockStorage();
  assert.equal(f.run('macCommit('+record+')'),false);
  assert.equal(f.read('nextTarget'),null);
  assert.deepEqual(f.read('state().macros[1].events'),[]);
  assert.match(f.errors.at(-1).title,/could not be saved/);
  assert.match(f.errors.at(-1).message,/not been sent/);
  assert.equal(f.run('macDraftNotice(state(),macDrafts())'),'');
});
test('invalid Add text keeps text and dialog open and allows correcting it without doubling events',()=>{
  const f=fixture(); f.run("macActionClick('text')");
  f.elements.get('#mac-text').value='A'.repeat(62);
  f.run("macActionClick('submit')");
  assert.equal(f.dlg.open,true);
  assert.equal(f.elements.get('#mac-text').value,'A'.repeat(62));
  assert.equal(f.elements.get('#mac-input-error').hidden,false);
  assert.equal(f.read('nextTarget'),null);
  f.elements.get('#mac-text').value='Hi';
  f.run("macActionClick('submit')");
  assert.equal(f.dlg.open,false);
  assert.deepEqual(f.read('state().macros[1].events'),f.read("macText('Hi')"));
});
test('invalid Add key keeps selected key/timings and existing sequence',()=>{
  const f=fixture();
  f.run('base.macros[1]={repeat:1,events:Array.from({length:62},()=>macTap(4,1,1)).flat()}; macActionClick("add");');
  f.elements.get('#mac-which').value='5';
  f.elements.set('[data-macro-value="hold"]',{value:'128',min:'1',max:'60000'});
  f.elements.set('[data-macro-value="gap"]',{value:'40',min:'1',max:'60000'});
  f.run("macActionClick('submit')");
  assert.equal(f.dlg.open,true);
  assert.equal(f.elements.get('#mac-which').value,'5');
  assert.equal(f.elements.get('[data-macro-value="hold"]').value,'128');
  assert.equal(f.read('state().macros[1].events.length'),124);
  assert.equal(f.read('nextTarget'),null);
});
test('draft storage is isolated by keyboard revision/profile and slot',()=>{
  const f=fixture();f.run('macCommit('+record+'); macSlot=2; macCommit({repeat:1,events:macTap(5)});');
  assert.equal(f.read('macDrafts()[1].events[0].hid'),4);
  assert.equal(f.read('macDrafts()[2].events[0].hid'),5);
  f.run('dev.deviceId=2270'); assert.deepEqual(f.read('macDrafts()'),{});
  f.run('dev.deviceId=2902; base.firmware="V505"'); assert.deepEqual(f.read('macDrafts()'),{});
  f.run('base.firmware="V504"; current="default"'); assert.deepEqual(f.read('macDrafts()'),{});
});

test('choosing V504 compatibility preserves a paused draft, rereads without writes and keeps selected slot',async()=>{
  const f=fixture();f.run('macCommit('+record+');');await f.run('pump(true)');
  const wanted=f.read('state().macros[1]');
  f.run("dev.macroReadFormat='indexed'; dev.setMacroReadFormat=async format=>{dev.macroReadFormat=format; return {...clone(base),macroReadFormat:format};}");
  assert.equal(await f.run("macSetReadFormat('block')"),true);
  assert.deepEqual(f.read('macDrafts()[1]'),wanted);
  assert.equal(f.read('nextTarget'),null);
  assert.equal(f.read('failedSync'),'');
  assert.equal(f.read('macSlot'),1);
  assert.equal(f.read('base.macroReadFormat'),'block');
  assert.match(f.run('macReadFormatControl()'),/Compatibility/);
  assert.match(f.run('macDraftNotice(state(),macDrafts())'),/Restore draft/);
});
test('format control is absent for unsupported keyboards and refuses a pending live save',async()=>{
  const f=fixture();assert.equal(f.run('macReadFormatControl()'),'');
  f.run("dev.macroReadFormat='indexed'; dev.setMacroReadFormat=async()=>{throw Error('must not run')}; macCommit("+record+");");
  assert.equal(await f.run("macSetReadFormat('block')"),false);
  assert.match(f.errors.at(-1).title,/busy/);
  assert.ok(f.read('nextTarget'));
});

test('macro failure dialog preserves exact draft and offers Compatibility directly from Standard',async()=>{
  const f=fixture();
  f.run("dev.macroReadFormat='indexed'; macCommit("+record+");");await f.run('pump(true)');
  assert.match(f.dlg.body,/Macro 2 is saved as a local draft/);
  assert.match(f.dlg.body,/data-macro="recover-compat"/);
  assert.match(f.dlg.body,/Try Compatibility/);
  assert.doesNotMatch(f.dlg.body,/discards pending changes to the onboard draft/);
  assert.equal(f.read('lastConfirmed'),0);
  const before=f.read('state().macros[1]');
  f.run("let recoveryReads=0; dev.setMacroReadFormat=async format=>{recoveryReads++; dev.macroReadFormat=format; const fresh=clone(base); fresh.macros[1]=clone(failedMacro.record); fresh.macroReadFormat=format;return fresh;};view='rgb';macSlot=0;");
  assert.equal(await f.run("macActionClick('recover-compat')"),true);
  assert.equal(f.read('recoveryReads'),1);
  assert.equal(f.read('view'),'macros');assert.equal(f.read('macSlot'),1);
  assert.deepEqual(f.read('base.macros[1]'),before);
  assert.equal(f.read('nextTarget'),null,'recovery only reads, never resends');
  assert.equal(f.read('lastConfirmed'),0,'a reread must not claim a live save');
  assert.match(f.dlg.title,/read successfully/);
  assert.doesNotMatch(f.dlg.body,/Restore draft/);
});
test('when reread differs, recovery offers an explicit restore without automatically writing',async()=>{
  const f=fixture();f.run("dev.macroReadFormat='block'; macCommit("+record+");");await f.run('pump(true)');
  const wanted=f.read('failedMacro.record');
  assert.doesNotMatch(f.dlg.body,/data-macro="recover-compat"/);
  f.run('dev.read=async()=>clone(base);');
  assert.equal(await f.run("macActionClick('recover-read')"),true);
  assert.equal(f.read('nextTarget'),null);
  assert.match(f.dlg.body,/data-macro="retrydraft"/);
  f.run("macActionClick('retrydraft')");
  assert.deepEqual(f.read('nextTarget.target.macros[1]'),wanted);
});
test('editing a paused macro and a later failed in-flight save never overwrite the newest draft',async()=>{
  const f=fixture();
  f.run('macCommit('+record+'); const firstSave=pump(true); macCommit({repeat:1,events:macTap(5)});');
  await f.run('firstSave');
  assert.equal(f.read('failedMacro.record.events[0].hid'),5);
  assert.equal(f.read('macDrafts()[1].events[0].hid'),5);
  assert.equal(f.run('macCommit({repeat:1,events:macTap(6)})'),true);
  assert.equal(f.read('failedMacro.record.events[0].hid'),6);
  assert.equal(f.read('state().macros[1].events[0].hid'),6);
  assert.equal(f.read('macDrafts()[1].events[0].hid'),6);
  assert.equal(f.read('nextTarget'),null,'paused edits stay local');
  f.run("dev.macroReadFormat='block';dev.read=async()=>clone(base);");
  await f.run("macRecover('read')");
  assert.equal(f.read('macDrafts()[1].events[0].hid'),6);
});
test('failed recovery storage cannot erase the in-editor macro or falsely claim a saved draft',async()=>{
  const f=fixture();f.run('macCommit('+record+');');await f.run('pump(true)');
  const before=f.read('active().patch');
  f.records.delete(f.run('macDraftsKey()'));f.blockStorage();
  assert.doesNotMatch(f.run('macFailureRecovery()'),/is saved as a local draft/);
  assert.match(f.run('macFailureRecovery()'),/could not be saved/);
  assert.equal(await f.run("macRecover('read')"),false);
  assert.deepEqual(f.read('active().patch'),before);
  assert.match(f.errors.at(-1).message,/no keyboard read was started/);
});
test('diagnostics are shown only for macro verification and omit recorded key contents',async()=>{
  const f=fixture();
  f.run("dev.macroReadFormat='block'; dev.apply=async()=>{throw Object.assign(Error('Macro 2 could not be verified. Assignment stopped.'),{code:'macro_verification_failed',macroVerification:{slot:1,firmware:'V504',format:'block',readAddress:1,writeAddress:2,expectedEvents:2,expectedBytes:6,observed:'empty',observedEvents:0,readError:null}})}; macCommit("+record+");");
  await f.run('pump(true)');
  assert.match(f.dlg.body,/Readback details/);assert.match(f.dlg.body,/An empty slot/);
  assert.match(f.dlg.body,/Current read format: Compatibility/);
  assert.doesNotMatch(f.dlg.body,/hid|down|delay/);
  f.run("syncReset();failedSync='USB connection lost';syncInfo();");
  assert.doesNotMatch(f.dlg.body,/Readback details|recover-compat/);
});
