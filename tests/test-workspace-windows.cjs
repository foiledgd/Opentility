const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../app',name+'.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const mappings=()=>({'3':{type:'key',code:6,modifiers:1}});
const rule=(changes={})=>({id:'game-one',name:'Game one',exe:'game.exe',profileId:'game-profile',dpi:true,polling:true,bindings:true,lighting:{color:'#abcdef',brightness:65},...changes});
function fixture({origin='http://127.0.0.1:56868',rules=[rule()],claimSeq=0,dpiSupported=true}={}) {
  let clock=10000,interval=null,current='baseline',bound=false,failStatus=false,paused=false,watching=false;
  const commands=[],requests=[],calls=[],dialogs=[],notices=[],listeners={},nodes=[],gates=new Map(),rejections=new Set(),fields=new Map(),timeouts=new Map(),observers=new Set();let nextTimer=0;
  const notifyDialog=()=>{for(const observer of [...observers])observer.fn();};
  const dialog={open:false,close(){this.open=false;notifyDialog();}};
  const native={claimSeq,sequence:claimSeq,events:[],foreground:{exe:'',self:false},overlay:{enabled:false,scale:100,opacity:85,corner:3},quitRequested:false};
  const disk=new Map([['opentility.windows-tools.v1',JSON.stringify({version:1,rules,overlay:{scale:100,opacity:85,corner:3}})]]);
  let hardware={dpi:800,polling:1000,lighting:{color:'#112233',brightness:40}};
  const nativeSequence=()=>Math.max(native.sequence,native.claimSeq,...native.events.map(event=>event.seq));
  const pauseNative=()=>{native.sequence=nativeSequence()+1;native.events=[{seq:native.sequence,type:'pause'}];paused=true;watching=false;bound=false;};
  const fire=(name,event={})=>{for(const fn of listeners[name]||[])fn(event);};
  const context={console,crypto:require('node:crypto').webcrypto,TextEncoder,AbortSignal,location:{origin},ATTACKTING_SESSION:'test-session',action:{},
    Date:class extends Date{static now(){return clock;}},localStorage:{getItem:key=>disk.get(key)??null,setItem:(key,value)=>disk.set(key,value)},
    setInterval(fn){interval=fn;return 1;},clearInterval(){interval=null;},
    setTimeout(fn,delay){const id=++nextTimer;timeouts.set(id,{fn,delay});return id;},clearTimeout(id){timeouts.delete(id);},
    MutationObserver:class {constructor(fn){this.fn=fn;}observe(){observers.add(this);}disconnect(){observers.delete(this);}},
    addEventListener(name,fn){(listeners[name]??=[]).push(fn);},
    document:{querySelectorAll(){return nodes;},addEventListener(name,fn){(listeners['document:'+name]??=[]).push(fn);}},
    esc:value=>String(value),btn:()=>'',option:()=>'',$:selector=>fields.get(selector)||null,
    modal:(title,html,label,callback)=>{
      fields.clear();dialog.open=true;dialogs.push({title,html,label,callback});
      if(html.includes('workspace-game-form')){fields.set('#workspace-game-exe',{value:''});fields.set('[data-do="workspace-use-app"]',{textContent:'Detect active app'});fields.set('#workspace-detection-status',{textContent:''});}
      notifyDialog();
    },explain:(title,message)=>notices.push({title,message}),dlg:dialog,
    windowsRemap:{stop(){calls.push('stop-keyboard-bindings');}},
    fetch:async(url,options)=>{
      const command=options.headers['X-Workspace'];requests.push({url,options});commands.push(command);calls.push('native:'+command);
      const gateKey=gates.has(command)?command:command.startsWith('resume;')&&gates.has('resume')?'resume':null;
      if(gateKey){const gate=gates.get(gateKey);gates.delete(gateKey);await gate;}
      if(rejections.delete(command))throw Error('Native transport unavailable');
      if(command==='claim'){native.sequence=native.claimSeq;return {ok:true,json:async()=>({ok:true,latestSeq:native.claimSeq})};}
      if(command==='resume'||command.startsWith('resume;')){
        if(command==='resume'||Number(command.slice(7))!==nativeSequence())return {ok:true,json:async()=>({ok:false,status:'paused',message:'Windows tools were paused. Review again.'})};
        paused=false;
      }
      if(command==='pause')pauseNative();
      if(command==='watch;1')watching=true;
      if(command==='watch;0')watching=false;
      if(command.startsWith('status;')) {
        if(failStatus){failStatus=false;throw Error('Native transport unavailable');}
        const ack=Number(command.slice(7));
        native.sequence=nativeSequence();
        const payload={ok:true,latestSeq:native.sequence,paused,watching,tray:true,quitRequested:native.quitRequested,
          foreground:watching&&!paused?clone(native.foreground):{exe:'',self:false},overlay:clone(native.overlay),events:native.events.filter(event=>event.seq>ack).map(clone)};
        return {ok:true,json:async()=>payload};
      }
      if(command==='foreground')return {ok:true,json:async()=>({ok:true,foreground:clone(native.foreground)})};
      return {ok:true,json:async()=>({ok:true})};
    }};
  context.window=context;
  const scope=vm.createContext(context);
  vm.runInContext(source('mouse-core'),scope);vm.runInContext(source('workspace-core'),scope);
  const profiles=[scope.MouseCore.defaultProfile({id:'baseline',name:'Desktop mouse',dpi:800,polling:1000}),
    scope.MouseCore.defaultProfile({id:'game-profile',name:'Game mouse',dpi:1600,dpiStage:2,polling:500,mappings:mappings()})];
  const profile=()=>profiles.find(item=>item.id===current);
  const session={captureLighting:async()=>{calls.push('capture-lighting');return clone(hardware.lighting);},restoreLighting:async lighting=>{calls.push('restore-lighting');hardware.lighting=clone(lighting);}};
  const mouse={listProfiles:()=>profiles.map(clone),profile,
    state:()=>({profile:clone(profile()),connected:true,busy:false,capabilities:{dpi:dpiSupported,polling:true,lighting:{color:true,readback:true}}}),
    connectedSession:()=>session,
    captureDeviceSettings:async()=>{calls.push('capture-device');return {settings:clone(hardware)};},
    selectProfile(id){assert.ok(profiles.some(p=>p.id===id));current=id;calls.push('select:'+id);fire('opentility-mouse-profile');},
    applyDeviceSettings:async(changes,options)=>{assert.equal(options.expectedSession,session);assert.equal(options.expectedProfileId,current);calls.push('apply-device');hardware={...hardware,...clone(changes)};},
    restoreDeviceSettings:async snapshot=>{calls.push('restore-device');hardware=clone(snapshot.settings);},
    selectDpiStage:async(index,{apply})=>{assert.equal(apply,true);profile().dpiStage=index;profile().dpi=profile().dpiStages[index];hardware.dpi=profile().dpi;calls.push('stage:'+index);fire('opentility-mouse-profile');}};
  scope.mouseWorkspace=mouse;
  scope.mouseWindows={running:()=>bound,encode:rows=>JSON.stringify(scope.MouseCore.sanitizeMappings(rows)),
    async stopForGame(){calls.push('stop-mouse-bindings');bound=false;},
    async startForGame(rows,id){assert.equal(scope.DesktopWorkspace.automationAllowed(id,rows),true);calls.push('start-mouse-bindings');bound=true;}};
  scope.MouseRGB={async stop(options){assert.equal(options.restore,true);calls.push('stop-rgb');}};
  vm.runInContext(source('workspace-windows'),scope);
  const api=scope.DesktopWorkspace;
  async function start(){api.start();await settle();}
  async function confirm(){scope.action['workspace-enable']();const dialog=dialogs.at(-1);assert.equal(dialog?.label,'Enable');await dialog.callback();await settle();}
  async function tick(elapsed=1000){clock+=elapsed;await interval?.();await settle();}
  async function activate(){await confirm();native.foreground={exe:'game.exe',self:false};await tick(100);await tick(700);assert.equal(api.state().active?.id,'game-one');}
  const revision=kind=>Number(commands.filter(command=>command.startsWith(kind+';')).at(-1)?.split(';')[1].split(',')[0]);
  return {api,scope,commands,requests,calls,dialogs,notices,native,profiles,fire,pauseNative,start,confirm,tick,activate,revision,fields,
    async finishCountdown(){const jobs=[...timeouts.values()];timeouts.clear();for(const job of jobs){assert.equal(job.delay,3000);await job.fn();}await settle();},
    current:()=>current,hardware:()=>clone(hardware),bound:()=>bound,breakTransport:()=>{failStatus=true;},
    rejectCommand(command){rejections.add(command);},
    holdCommand(command){let release;gates.set(command,new Promise(resolve=>{release=resolve;}));return release;}};
}

test('saved game rules stay paused until an explicit reviewed enable in the installed app',async()=>{
  const f=fixture();await f.start();
  assert.equal(f.api.state().enabled,false);assert.equal(f.current(),'baseline');assert.equal(f.calls.includes('apply-device'),false);
  assert.equal(f.commands.some(command=>command.startsWith('resume;')||command==='watch;1'),false);
  assert.ok(f.requests.every(request=>request.url==='/workspace'&&request.options.headers['X-Attackting']==='test-session'&&/^[a-f0-9]{32}$/.test(request.options.headers['X-Workspace-Owner'])));
  f.scope.action['workspace-enable']();assert.equal(f.api.state().enabled,false);assert.equal(f.commands.includes('watch;1'),false);
  await f.dialogs.at(-1).callback();assert.equal(f.api.state().enabled,true);assert.equal(f.commands.includes('watch;1'),true);
  assert.throws(()=>f.api.beforeHistoryRestore(),/Pause/);
  const browser=fixture({origin:'https://opentility.kamiliscool.com'});await browser.start();assert.equal(browser.commands.length,0);
});

test('exact game activation waits for dwell and restores device, lighting and local profile on exit',async()=>{
  const f=fixture();await f.start();await f.confirm();
  f.native.foreground={exe:'prefix-game.exe',self:false};await f.tick();await f.tick();assert.equal(f.current(),'baseline');
  f.native.foreground={exe:'game.exe',self:false};await f.tick(100);await f.tick(600);assert.equal(f.current(),'baseline');
  await f.tick(60);assert.equal(f.current(),'game-profile');assert.equal(f.bound(),true);
  assert.deepEqual(f.hardware(),{dpi:1600,polling:500,lighting:{color:'#abcdef',brightness:65}});
  f.native.foreground={exe:'opentility.exe',self:true};await f.tick(1000);assert.equal(f.current(),'game-profile');
  f.native.foreground={exe:'desktop.exe',self:false};await f.tick(100);assert.equal(f.current(),'game-profile');await f.tick(700);
  assert.equal(f.current(),'baseline');assert.equal(f.bound(),false);assert.equal(f.api.state().active,null);
  assert.deepEqual(f.hardware(),{dpi:800,polling:1000,lighting:{color:'#112233',brightness:40}});
  assert.equal(f.calls.filter(call=>call==='capture-device').length,1);
});

test('tray events reject stale revisions and apply only the current profile and DPI roster',async()=>{
  const f=fixture();await f.start();const profileRevision=f.revision('roster'),dpiRevision=f.revision('dpi');
  f.native.events=[{seq:1,type:'profile',revision:profileRevision-1,index:1},{seq:2,type:'dpi',revision:dpiRevision-1,index:3}];await f.tick();
  assert.equal(f.current(),'baseline');assert.equal(f.calls.some(call=>call.startsWith('stage:')),false);
  f.native.events.push({seq:3,type:'profile',revision:profileRevision,index:1});await f.tick();assert.equal(f.current(),'game-profile');
  f.native.events.push({seq:4,type:'dpi',revision:dpiRevision,index:3});await f.tick();assert.equal(f.calls.some(call=>call.startsWith('stage:')),false);
  f.native.events.push({seq:5,type:'dpi',revision:f.revision('dpi'),index:3});await f.tick();assert.equal(f.hardware().dpi,3200);
});

test('claim adopts the native sequence and a restarted bridge can deliver new low-sequence events',async()=>{
  const f=fixture({claimSeq:40});await f.start();assert.ok(f.commands.includes('status;40'));
  f.native.events=[{seq:45,type:'overlay',index:1}];await f.tick();assert.equal(f.api.state().overlay.enabled,true);
  f.breakTransport();await f.tick();assert.equal(f.api.state().connected,false);
  f.native.claimSeq=0;f.native.events=[];await f.confirm();await f.tick();assert.equal(f.commands.filter(command=>command.startsWith('status;')).at(-1),'status;0');
  f.native.events=[{seq:1,type:'overlay',index:1}];await f.tick();assert.equal(f.api.state().overlay.enabled,true);
  assert.ok(f.commands.filter(command=>command.startsWith('roster;')).length>=2);
});

test('native transport loss stops bindings and restores captured hardware instead of keeping game output',async()=>{
  const f=fixture();await f.start();await f.activate();f.breakTransport();await f.tick();
  assert.equal(f.api.state().connected,false);assert.equal(f.api.state().enabled,false);assert.equal(f.bound(),false);assert.equal(f.current(),'baseline');
  assert.deepEqual(f.hardware(),{dpi:800,polling:1000,lighting:{color:'#112233',brightness:40}});
  assert.ok(f.calls.includes('restore-device'));assert.ok(f.calls.includes('restore-lighting'));assert.doesNotThrow(()=>f.api.beforeHistoryRestore());
});

test('a canceled enable confirmation cannot restart automation after Pause all',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-enable']();const pending=f.dialogs.at(-1).callback;
  await f.api.pauseAll();const cut=f.commands.length;await pending();await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.commands.slice(cut).includes('watch;1'),false);assert.equal(f.bound(),false);
});

test('enable and output permission are bound to the exact reviewed mouse assignments',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-enable']();const pending=f.dialogs.at(-1).callback;
  f.profiles[1].mappings['3'].code=25;await pending();assert.equal(f.api.state().enabled,false);assert.equal(f.commands.includes('watch;1'),false);
  await f.confirm();assert.equal(f.api.automationAllowed('game-profile',f.profiles[1].mappings),true);
  f.profiles[1].mappings['3'].code=6;assert.equal(f.api.automationAllowed('game-profile',f.profiles[1].mappings),false);
  f.fire('opentility-mouse-profile');await settle();assert.equal(f.api.state().enabled,false);assert.equal(f.api.automationAllowed('game-profile',mappings()),false);
});

test('tray exit restores the active device before acknowledging native quit',async()=>{
  const f=fixture();await f.start();await f.activate();const cut=f.calls.length;
  f.native.quitRequested=true;f.native.events=[{seq:1,type:'quit'}];await f.tick();
  const after=f.calls.slice(cut);assert.ok(after.includes('restore-device'));assert.ok(after.includes('native:quit'));
  assert.ok(after.indexOf('restore-device')<after.indexOf('native:quit'));assert.equal(f.current(),'baseline');assert.equal(f.bound(),false);assert.equal(f.api.state().enabled,false);
});


test('unverified DPI capability removes tray stages and rejects otherwise current stage events',async()=>{
  const f=fixture({dpiSupported:false});await f.start();const menu=f.commands.filter(command=>command.startsWith('dpi;')).at(-1);
  assert.match(menu,/^dpi;[0-9]+,8$/);f.native.events=[{seq:1,type:'dpi',index:0,revision:f.revision('dpi')}];await f.tick();
  assert.equal(f.hardware().dpi,800);assert.equal(f.calls.some(call=>call.startsWith('stage:')),false);
});

test('a manual edit cancels enable already awaiting native acknowledgement',async()=>{
  const f=fixture();await f.start();const release=f.holdCommand('resume');
  f.scope.action['workspace-enable']();const pending=f.dialogs.at(-1).callback();await settle();
  await f.api.beforeManualMouseEdit();release();await pending;await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.commands.includes('watch;1'),false);assert.equal(f.bound(),false);
});

test('assignment fingerprints are checked again after asynchronous native acknowledgement',async()=>{
  const f=fixture();await f.start();const release=f.holdCommand('resume');
  f.scope.action['workspace-enable']();const pending=f.dialogs.at(-1).callback();await settle();
  f.profiles[1].mappings['3'].code=25;release();await pending;await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.commands.includes('watch;1'),false);
});

test('native Pause all cancels an unconfirmed enable dialog',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-enable']();const pending=f.dialogs.at(-1).callback;
  f.native.events=[{seq:1,type:'pause'}];await f.tick();await pending();await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.commands.includes('watch;1'),false);
});


test('manual mouse edits stop automation without rolling back the user-controlled state',async()=>{
  const f=fixture();await f.start();await f.activate();const cut=f.calls.length;
  await f.api.beforeManualMouseEdit();await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.bound(),false);assert.equal(f.current(),'game-profile');
  assert.equal(f.hardware().dpi,1600);assert.equal(f.calls.slice(cut).includes('restore-device'),false);
  assert.ok(f.commands.includes('watch;0'));assert.doesNotThrow(()=>f.api.beforeHistoryRestore());
});


test('transport loss invalidates an outstanding enable review',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-enable']();const pending=f.dialogs.at(-1).callback;
  f.breakTransport();await f.tick();const cut=f.commands.length;await pending();await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.commands.slice(cut).includes('watch;1'),false);
});

test('leaving the page invalidates an outstanding enable review',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-enable']();const pending=f.dialogs.at(-1).callback;
  f.fire('pagehide');await settle();const cut=f.commands.length;await pending();await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.commands.slice(cut).includes('watch;1'),false);
});


test('Manage games never starts foreground watching on open, close, or replacement',async()=>{
  const f=fixture();await f.start();const cut=f.commands.length;
  f.scope.action['workspace-games']();await settle();assert.equal(f.dialogs.at(-1).title,'Game profiles');
  await f.tick();assert.equal(f.commands.slice(cut).some(command=>command==='watch;1'||command==='foreground'),false);
  f.scope.dlg.close();await f.tick();f.scope.action['workspace-games']();f.scope.action['workspace-overlay']();await f.tick();
  assert.equal(f.commands.slice(cut).some(command=>command==='watch;1'||command==='foreground'),false);
  assert.equal(f.api.state().enabled,false);
});

test('explicit game detection waits for switching apps then reads one foreground executable',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-games']();const input=f.fields.get('#workspace-game-exe');
  f.scope.action['workspace-use-app']();await settle();assert.equal(f.commands.includes('foreground'),false);
  assert.match(f.fields.get('#workspace-detection-status').textContent,/3 seconds/);
  f.native.foreground={exe:'MY GAME.EXE',self:false};await f.finishCountdown();
  assert.equal(input.value,'my game.exe');assert.equal(f.commands.filter(command=>command==='foreground').length,1);
  assert.equal(f.commands.includes('watch;1'),false);assert.equal(f.api.state().enabled,false);
});

test('closing or replacing the game form and explicit cancel stop the detection countdown',async()=>{
  for(const mode of ['done','dismiss','replace','cancel']){
    const f=fixture();await f.start();f.scope.action['workspace-games']();f.scope.action['workspace-use-app']();
    if(mode==='done')await f.dialogs.at(-1).callback();
    else if(mode==='dismiss')f.scope.dlg.close();
    else if(mode==='replace')f.scope.action['workspace-overlay']();
    else f.scope.action['workspace-use-app']();
    await f.finishCountdown();assert.equal(f.commands.includes('foreground'),false,mode);
    assert.equal(f.commands.includes('watch;1'),false,mode);
  }
});

test('late detection cannot populate a reopened form or replace manually entered text',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-games']();const original=f.fields.get('#workspace-game-exe');
  f.scope.action['workspace-use-app']();const release=f.holdCommand('foreground'),pending=f.finishCountdown();await settle();
  f.scope.dlg.close();f.scope.action['workspace-games']();const reopened=f.fields.get('#workspace-game-exe');reopened.value='chosen.exe';
  f.native.foreground={exe:'late-game.exe',self:false};release();await pending;
  assert.equal(original.value,'');assert.equal(reopened.value,'chosen.exe');
  assert.equal(f.commands.filter(command=>command==='foreground').length,1);assert.equal(f.commands.includes('watch;1'),false);
});

test('one-shot detection reports the app itself without guessing a previously active game',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-games']();const input=f.fields.get('#workspace-game-exe');input.value='chosen.exe';
  f.scope.action['workspace-use-app']();f.native.foreground={exe:'opentility.exe',self:true};await f.finishCountdown();
  assert.equal(input.value,'chosen.exe');assert.match(f.fields.get('#workspace-detection-status').textContent,/No game detected/);
  assert.equal(f.commands.includes('watch;1'),false);
});


test('manual executable entry during a detection request is preserved',async()=>{
  const f=fixture();await f.start();f.scope.action['workspace-games']();const input=f.fields.get('#workspace-game-exe');
  f.scope.action['workspace-use-app']();const release=f.holdCommand('foreground'),pending=f.finishCountdown();await settle();
  input.value='manual.exe';f.native.foreground={exe:'detected.exe',self:false};release();await pending;
  assert.equal(input.value,'manual.exe');assert.match(f.fields.get('#workspace-detection-status').textContent,/entry was kept/);
});


test('native sequence rejects a delayed enable resume after an unobserved F12 pause',async()=>{
  const f=fixture();await f.start();const release=f.holdCommand('resume');
  f.scope.action['workspace-enable']();const pending=f.dialogs.at(-1).callback();await settle();
  assert.ok(f.commands.includes('resume;0'));f.pauseNative();release();await pending;await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.commands.includes('watch;1'),false);assert.equal(f.bound(),false);
  await f.tick();await f.confirm();assert.ok(f.commands.includes('resume;1'));assert.equal(f.api.state().enabled,true);
});


test('Pause all restores locally controlled hardware even when the native pause request fails',async()=>{
  const f=fixture();await f.start();await f.activate();f.rejectCommand('pause');
  await f.api.pauseAll();await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.bound(),false);assert.equal(f.current(),'baseline');
  assert.deepEqual(f.hardware(),{dpi:800,polling:1000,lighting:{color:'#112233',brightness:40}});
  assert.equal(f.api.automationAllowed('game-profile',mappings()),false);assert.ok(f.calls.includes('restore-device'));
});

test('manual resume restores and disables game automation before guarded native resume',async()=>{
  const f=fixture();await f.start();await f.activate();const before=f.commands.length;
  await f.api.resumeManualOutput();assert.equal(f.api.state().enabled,false);assert.equal(f.current(),'baseline');assert.equal(f.bound(),false);
  assert.deepEqual(f.hardware(),{dpi:800,polling:1000,lighting:{color:'#112233',brightness:40}});
  assert.deepEqual(f.commands.slice(before).slice(-2),['watch;0','resume;0']);
});

test('Pause and F12 invalidate delayed manual resume before output starts',async()=>{
  for(const key of ['pause','f12']){
    const f=fixture();await f.start();const release=f.holdCommand('watch;0');const starting=f.api.resumeManualOutput();await settle();
    const paused=key==='pause'?f.api.pauseAll():f.fire('keydown',{code:'F12'});release();
    await assert.rejects(starting,/cancelled/);await paused;await settle();assert.equal(f.commands.some(command=>command.startsWith('resume;')),false);assert.ok(f.commands.includes('pause'));
  }
});


test('holding F12 does not repeat Pause all requests',async()=>{
  const f=fixture();await f.start();await f.activate();
  f.fire('keydown',{code:'F12',repeat:true});await settle();
  assert.equal(f.api.state().enabled,true);assert.equal(f.commands.filter(command=>command==='pause').length,0);
  f.fire('keydown',{code:'F12',repeat:false});await settle();
  assert.equal(f.api.state().enabled,false);assert.equal(f.commands.filter(command=>command==='pause').length,1);
});
