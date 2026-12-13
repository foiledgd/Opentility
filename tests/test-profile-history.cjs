const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const src=name=>readFileSync(join(__dirname,'../app',name+'.js'),'utf8');
function fixture(initial=new Map()) {
  const records=new Map(initial), writes=[], events={};let reject=null,clock=10000;
  const localStorage={getItem:key=>records.get(key)??null,removeItem:key=>records.delete(key),setItem(key,value){if(reject?.(key,value))throw Error('quota');records.set(key,value);writes.push(key);}};
  const context={localStorage,crypto:require('node:crypto').webcrypto,TextEncoder,matchMedia:()=>({matches:false}),structuredClone,action:{},
    document:{addEventListener(type,fn){events[type]=fn;},querySelector(){return null;}},
    Date:class extends Date{static now(){return clock;}},
    modal(){},explain(){},btn:(id,label)=>'<button data-do="'+id+'">'+label+'</button>',
    performance:{now:()=>clock},render(){},toast(){},dlg:{close(){}},console};
  const scope=vm.createContext(context);scope.window=scope;
  const run=code=>vm.runInContext(code,scope);
  for(const name of ['model','padmath','presets','extras'])run(src(name));
  run(src('gamepad').split('const canReadTravel')[0]);
  run(src('shell').slice(src('shell').indexOf('const prefsOptions'),src('shell').indexOf('function restorePrefs')));
  run(src('universal').split('const canDesignLayout')[0]);
  run(src('remap').split('function remapOnly')[0]);
  run(src('macros').split('function applyMacros')[0]);
  run(src('sync').split('function syncReset')[0]);
  run(src('mouse-core'));
  run(src('profile-history'));
  return {api:scope.ProfileHistory,scope,run,records,writes,events,setReject:fn=>reject=fn,advance:n=>clock+=n};
}
const key='opentility.profile-history.v1';
const disk='x68.utility.v1';
const mouseKey='opentility.mouse.v1';

test('keyboard history survives restart and excludes account, preference, link and USB data',()=>{
  const f=fixture();f.run(`profiles[0].session='private';profiles[0].linked=true;prefs.accountToken='private';history.push({id:'usb-private'});`);
  assert.equal(f.api.observeKeyboard(f.run('profiles')),true);
  const baseline=f.api.list().find(row=>row.profileId==='default');
  f.advance(1200);f.run("profiles[0].patch={keys:{14:{act:60,rel:25}},macros:{0:{repeat:1,events:[]}}}");
  f.api.observeKeyboard(f.run('profiles'));
  const raw=f.records.get(key);assert.doesNotMatch(raw,/private|accountToken|linked|deviceId|"prefs"/);
  assert.match(raw,/"macros"/);
  const reloaded=fixture(f.records);assert.equal(reloaded.api.list().length,4);
  assert.equal(reloaded.api.list().some(row=>row.id===baseline.id),true);
});

test('selections do not make versions; continuous edits retain baseline and final values',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));
  f.run('profiles[0].focus=[9]');f.api.observeKeyboard(f.run('profiles'));assert.equal(f.api.list().length,3);
  f.run('profiles[0].patch.rate=500');f.api.observeKeyboard(f.run('profiles'));
  f.advance(100);f.run('profiles[0].patch.rate=125');f.api.observeKeyboard(f.run('profiles'));
  const saved=JSON.parse(f.records.get(key)).entries.filter(row=>row.profileId==='default');
  assert.equal(saved.length,2);assert.equal(saved[0].data.patch.rate,125);assert.equal(saved[1].data.patch.rate,undefined);
});

test('history reports changed sections and recovers keyboard copy without selecting or USB',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));
  const baseline=f.api.list().find(row=>row.profileId==='fps');
  f.advance(1200);f.run(`profiles[1].patch.light={effect:1,rgb:[25,60,100]};profiles[1].patch.keys[14].act=100;
    dev={apply(){throw Error('USB write forbidden')}};current='device';const oldBase=base,oldDraft=deviceProfile;`);
  f.api.observeKeyboard(f.run('profiles'));
  assert.deepEqual([...f.api.inspect(baseline.id).differences],['1 key','Lighting effect']);
  const recovered=f.api.restoreCopy(baseline.id);
  assert.equal(f.run('profiles.length'),4);assert.equal(f.run('current'),'device');assert.equal(f.run('base===oldBase && deviceProfile===oldDraft'),true);
  assert.match(recovered.name,/restored/);assert.notEqual(recovered.id,'fps');
  assert.equal(f.run('profiles[3].patch.keys[14].act'),50);
  assert.equal(f.run('profiles[1].patch.keys[14].act'),100);
  assert.equal(JSON.parse(f.records.get(disk)).profiles.length,4);
  assert.equal(f.api.list().some(row=>row.profileId==='fps'&&row.kind==='checkpoint'),true);
});

test('deleted keyboard profile remains recoverable with a new ID and unique name',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));const row=f.api.list().find(row=>row.profileId==='fps');
  f.run("profiles=profiles.filter(row=>row.id!=='fps')");
  assert.match(f.api.inspect(row.id).differences[0],/no longer/);
  const first=f.api.restoreCopy(row.id),second=f.api.restoreCopy(row.id);
  assert.notEqual(first.id,second.id);assert.notEqual(first.name,second.name);
});

test('mouse history retains stages and restores an unselected validated copy',()=>{
  const f=fixture();f.run("var mouse=MouseCore.defaultState();mouse.profiles[0].dpiStages=[400,800,1600];mouse.profiles[0].dpiStage=1;MouseCore.save(mouse)");
  const first=f.api.list().find(row=>row.scope==='mouse');assert.ok(first);
  f.advance(1200);f.run('mouse.profiles[0].accent="#abcdef";MouseCore.save(mouse)');
  const active=f.run('mouse.activeId'),result=f.api.restoreCopy(first.id),stored=JSON.parse(f.records.get(mouseKey));
  assert.equal(stored.activeId,active);assert.equal(stored.profiles.length,2);
  assert.equal(stored.profiles[1].accent,'#ffd45c');assert.deepEqual(stored.profiles[1].dpiStages,[400,800,1600]);
  assert.equal(stored.profiles[1].id,result.id);assert.notEqual(result.id,active);
});

test('record count is bounded while old and newly edited versions stay valid',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));
  for(let n=0;n<110;n++){f.advance(1100);f.run('profiles[0].name="Profile '+n+'"');f.api.observeKeyboard(f.run('profiles'));}
  assert.equal(f.api.list().length,80);assert.ok(Buffer.byteLength(f.records.get(key))<=1500000);
  assert.equal(f.api.list()[0].name,'Profile 109');
});

test('corrupt history is preserved and recording fails visibly',()=>{
  const broken='{"version":1,"entries":[{"session":"secret"}]}';const f=fixture(new Map([[key,broken]]));
  assert.equal(f.api.observeKeyboard(f.run('profiles')),false);assert.equal(f.records.get(key),broken);
  assert.equal(f.api.status().ok,false);assert.match(f.api.status().error,/kept unchanged/);
  assert.throws(()=>f.api.restoreCopy('missing'),/kept unchanged/);
});

test('tampered history is revalidated before restore and never changes profiles',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));const id=f.api.list()[0].id;
  const raw=JSON.parse(f.records.get(key));raw.entries[0].data.patch.keys[14]={act:9999};f.records.set(key,JSON.stringify(raw));
  assert.throws(()=>f.api.restoreCopy(id),/kept unchanged/);assert.equal(f.run('profiles.length'),3);assert.equal(f.records.has(disk),false);
});

test('quota failure rolls back history and preserves current keyboard profiles',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));const id=f.api.list()[0].id,prior=f.records.get(key);
  f.setReject(k=>k===disk);
  assert.throws(()=>f.api.restoreCopy(id),/previous profiles were kept/);
  assert.equal(f.records.get(key),prior);assert.equal(f.run('profiles.length'),3);assert.equal(f.records.has(disk),false);
});

test('recovery refuses changes from another window and active output',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));const id=f.api.list()[0].id;
  f.run('busy=true');assert.throws(()=>f.api.restoreCopy(id),/Finish/);f.run('busy=false');
  f.scope.DesktopWorkspace={beforeHistoryRestore(){throw Error('Pause automatic profiles first');}};
  assert.throws(()=>f.api.restoreCopy(id),/Pause automatic/);delete f.scope.DesktopWorkspace;
  f.records.set(disk,JSON.stringify({profiles:[{id:'external',name:'Elsewhere',patch:{keys:{}},focus:[82]}]}));
  assert.throws(()=>f.api.restoreCopy(id),/another window/);assert.equal(f.run('profiles.length'),3);
});

test('history quota failure never blocks normal profile saving',()=>{
  const f=fixture();f.setReject(k=>k===key);
  assert.equal(f.api.observeKeyboard(f.run('profiles')),false);assert.match(f.api.status().error,/could not be saved/);
  f.run('persist()');assert.equal(f.run('storageOK'),true);assert.ok(f.records.has(disk));
});


test('saving observes versions written by another window instead of overwriting stale history',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));
  const second=fixture(f.records);second.advance(2100);second.run('profiles[1].name="Other window"');second.api.observeKeyboard(second.run('profiles'));
  const external=second.api.list().find(row=>row.name==='Other window');
  f.records.set(key,second.records.get(key));f.advance(3500);f.run('profiles[0].name="This window"');f.api.observeKeyboard(f.run('profiles'));
  assert.equal(f.api.list().some(row=>row.id===external.id),true);
  assert.equal(f.api.list().some(row=>row.name==='This window'),true);
});


test('continuous edits never coalesce a version created in another window',()=>{
  const f=fixture();f.api.observeKeyboard(f.run('profiles'));
  f.advance(100);f.run('profiles[0].patch.rate=500');f.api.observeKeyboard(f.run('profiles'));
  const first=f.api.list()[0];
  const second=fixture(f.records);second.advance(300);second.run('profiles[0].patch.rate=125');second.api.observeKeyboard(second.run('profiles'));
  const external=second.api.list()[0];
  f.records.set(key,second.records.get(key));f.advance(400);f.run('profiles[0].patch.rate=1000');f.api.observeKeyboard(f.run('profiles'));
  assert.equal(f.api.list().some(row=>row.id===first.id),true);
  assert.equal(f.api.list().some(row=>row.id===external.id),true);
  assert.equal(f.api.list().filter(row=>row.profileId==='default').length,4);
});

test('opening history tolerates blocked storage and surfaces an error',()=>{
  const f=fixture();f.scope.localStorage.getItem=()=>{throw Error('Storage disabled');};
  assert.doesNotThrow(()=>f.api.open());assert.equal(f.api.status().ok,false);
  assert.match(f.api.status().error,/could not be checked|could not be read/);
});
