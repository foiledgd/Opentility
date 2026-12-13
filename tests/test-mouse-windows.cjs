const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
function setup({origin='http://127.0.0.1:56868',reply}={}) {
  const requests=[],events={},dialogs=[],notices=[];
  let interval;
  const window={ATTACKTING_SESSION:'private-session',addEventListener:(name,callback)=>events[name]=callback};
  const context=vm.createContext({window,location:{origin},TextEncoder,performance:{now:()=>0},
    AbortSignal,setInterval:callback=>{interval=callback;return 1;},clearInterval:()=>{interval=null;},
    view:'mouse',esc:value=>String(value).replaceAll('<','&lt;'),sourceName:code=>'Key '+code,
    modal:(title,html,label,callback)=>dialogs.push({title,html,label,callback}),
    explain:(title,message)=>notices.push({title,message}),toast:(title,message)=>notices.push({title,message}),
    render:()=>{},windowsRemap:{running:()=>false},
    fetch:async(url,options)=>{requests.push({url,options});return reply?reply(url,options):{
      ok:true,json:async()=>({ok:true,active:options.headers['X-Mouse-Actions']!=='stop',status:'active'})};}});
  // The public module attaches its API to the provided browser window.
  const bundledCore=path.join(__dirname,'../app/mouse-core.js');
  vm.runInContext(fs.readFileSync(fs.existsSync(bundledCore)?bundledCore:path.join(__dirname,'../../web/mouse-core.js'),'utf8'),context);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../app/mouse-windows.js'),'utf8'),context);
  const api=vm.runInContext('mouseWindows',context);
  return {api,context,requests,events,dialogs,notices,tick:()=>interval?.()};
}
const mapping=()=>({'3':{type:'key',code:6,modifiers:1},'4':{type:'media',code:205}});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('only the desktop origin and strict fixed button mappings can start',()=>{
  const a=setup();assert.equal(a.api.available(),true);
  assert.equal(a.api.encode(mapping()),'start;3,k,1,6;4,c,205');
  assert.throws(()=>a.api.encode({}),/at least one/);
  assert.throws(()=>a.api.encode({'0':{type:'key',code:6,modifiers:1}}));
  assert.throws(()=>a.api.encode({'3':{type:'key',code:69,modifiers:0}}));
  assert.throws(()=>a.api.encode({'3':{type:'key',code:6,modifiers:1},'4':{type:'key',code:6,modifiers:0}}),/different output/);
  const web=setup({origin:'https://opentility.kamiliscool.com'});
  assert.equal(web.api.available(),false);web.api.review(mapping());assert.equal(web.dialogs.length,0);
});
test('review requires confirmation then starts authenticated output and heartbeat',async()=>{
  const a=setup();a.api.review(mapping());assert.equal(a.requests.length,0);assert.equal(a.dialogs.length,1);
  assert.match(a.dialogs[0].html,/foreground Windows app/);assert.match(a.dialogs[0].html,/F12/);
  await a.dialogs[0].callback();assert.equal(a.api.running(),true);
  assert.equal(a.requests[0].url,'/mouse-actions');assert.equal(a.requests[0].options.method,'POST');
  assert.equal(a.requests[0].options.headers['X-Attackting'],'private-session');
  assert.equal(a.requests[0].options.headers['X-Mouse-Actions'],'start;3,k,1,6;4,c,205');
  a.tick();await settle();assert.equal(a.requests[1].options.headers['X-Mouse-Actions'],'ping');
  a.api.stop();await settle();assert.equal(a.api.running(),false);
  assert.equal(a.requests.at(-1).options.headers['X-Mouse-Actions'],'stop');
});
test('profile edits and navigation cancel unconfirmed and active mappings',async()=>{
  const a=setup();a.api.review(mapping());a.api.stop();await a.dialogs[0].callback();assert.equal(a.requests.length,0);
  a.api.review(mapping());await a.dialogs[1].callback();assert.equal(a.api.running(),true);
  a.api.validate({'3':{type:'key',code:25,modifiers:1}});await settle();assert.equal(a.api.running(),false);
  a.api.review(mapping());a.context.view='settings';await a.dialogs[2].callback();assert.equal(a.api.running(),false);
});
test('failed native acknowledgement stops output without pretending success',async()=>{
  const a=setup({reply:async()=>({ok:true,json:async()=>({ok:false,active:false,status:'blocked'})})});
  a.api.review(mapping());await a.dialogs[0].callback();await settle();
  assert.equal(a.api.running(),false);assert.match(a.notices[0].message,/could not start/);
  assert.equal(a.requests.at(-1).options.headers['X-Mouse-Actions'],'stop');
});
test('confirmation rechecks the current profile and its exact assignments',async()=>{
  const a=setup();let current={id:'first',mappings:mapping()};
  a.context.mouseWorkspace={profile:()=>current};
  a.api.review(current.mappings);current={id:'second',mappings:mapping()};
  await a.dialogs[0].callback();assert.equal(a.requests.length,0);assert.match(a.notices[0].message,/profile changed/);
  a.api.review(current.mappings);current.mappings={'3':{type:'key',code:25,modifiers:1}};
  await a.dialogs[1].callback();assert.equal(a.requests.length,0);
  a.api.review(current.mappings);await a.dialogs[2].callback();assert.equal(a.api.running(),true);
  current={...current,id:'third'};a.api.validate(current.mappings);await settle();assert.equal(a.api.running(),false);
});
test('F12 and pagehide stop active output and a late start is followed by stop',async()=>{
  let resolve;
  const a=setup({reply:async(_url,options)=>{
    if(options.headers['X-Mouse-Actions'].startsWith('start'))await new Promise(done=>{resolve=done;});
    return {ok:true,json:async()=>({ok:true,active:true,status:'active'})};}});
  a.api.review(mapping());const started=a.dialogs[0].callback();await settle();
  a.events.keydown({code:'F12'});resolve();await started;await settle();
  assert.equal(a.api.running(),false);assert.equal(a.requests.at(-1).options.headers['X-Mouse-Actions'],'stop');
  const b=setup();b.api.review(mapping());await b.dialogs[0].callback();b.events.pagehide();await settle();assert.equal(b.api.running(),false);
});
test('automatic mouse bindings recheck approval after a delayed stop',async()=>{
  let finish,allowed=true;
  const a=setup({reply:async(_url,options)=>{
    if(options.headers['X-Mouse-Actions']==='stop')await new Promise(resolve=>finish=resolve);
    return {ok:true,json:async()=>({ok:true,active:true,status:'active'})};}});
  a.context.window.DesktopWorkspace={automationAllowed:()=>allowed};
  a.context.mouseWorkspace={profile:()=>({id:'game',mappings:mapping()})};
  const pending=a.api.startForGame(mapping(),'game');await settle();allowed=false;finish();
  await assert.rejects(pending,/cancelled/);assert.equal(a.api.running(),false);
  assert.equal(a.requests.some(r=>r.options.headers['X-Mouse-Actions'].startsWith('start')),false);
});
test('automatic mode is explicit and clears when stopped',async()=>{
  const a=setup();a.context.window.DesktopWorkspace={automationAllowed:()=>true};
  a.context.mouseWorkspace={profile:()=>({id:'game',mappings:mapping()})};
  await a.api.startForGame(mapping(),'game');assert.equal(a.api.automatic(),true);
  await a.api.stopForGame();assert.equal(a.api.automatic(),false);
});

test('manual confirmation resumes output before starting and never resumes automatically',async()=>{
  const a=setup();let resumed=0;a.context.window.DesktopWorkspace={async resumeManualOutput(){resumed++;assert.equal(a.requests.length,0);},automationAllowed:()=>true};
  a.api.review(mapping());assert.equal(resumed,0);await a.dialogs[0].callback();assert.equal(resumed,1);assert.equal(a.api.running(),true);await a.api.stop();
  a.context.mouseWorkspace={profile:()=>({id:'game',mappings:mapping()})};await a.api.startForGame(mapping(),'game');assert.equal(resumed,1);await a.api.stopForGame();
});

test('F12 or changed mouse profile during resume cancels the manual start',async()=>{
  for(const cancel of ['f12','profile']){
    const a=setup();let finish,current={id:'first',mappings:mapping()};a.context.mouseWorkspace={profile:()=>current};
    a.context.window.DesktopWorkspace={resumeManualOutput:()=>new Promise(resolve=>finish=resolve)};
    a.api.review(mapping());const pending=a.dialogs[0].callback();await settle();assert.equal(a.requests.length,0);
    if(cancel==='f12')a.events.keydown({code:'F12'});else current={id:'second',mappings:mapping()};
    finish();await pending;assert.equal(a.api.running(),false);assert.equal(a.requests.length,0);
  }
});
