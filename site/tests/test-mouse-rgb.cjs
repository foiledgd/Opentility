const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../web/mouse-rgb.js'),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
async function flush(){for(let i=0;i<35;i++)await Promise.resolve();}
function setup(initial){
  let now=1000,id=0;const timers=new Map(),storage=new Map(initial||[]),window=new EventTarget(),document=new EventTarget();
  document.querySelector=()=>null;document.hidden=false;
  const calls=[],keyboard={available:false,animated:false},lease={connected:true,minFrameIntervalMs:250,async write(...v){calls.push(['keyboard',...v]);},async stop(options){calls.push(['keyboard-stop',options]);}};
  const context={window,document,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},Date:class extends Date{static now(){return now;}},
    setTimeout:(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id),
    hardwareTools:{lightingSyncCapability:()=>keyboard,async beginLightingSync(options){calls.push(['keyboard-start',options.animated]);return lease;}}};
  vm.runInNewContext(source,context);
  return {api:window.MouseRGB,window,document,context,timers,storage,calls,keyboard,lease,
    async advance(ms){now+=ms;for(const [id,timer] of [...timers])if(timer.at<=now){timers.delete(id);timer.fn();}await flush();}};
}
function mouse(t,options={}){
  const token={},session={connected:true,closed:false,state:{lighting:{mode:'static',color:'#112233',brightness:60}},
    capabilities:{lighting:{color:true,brightness:true,hostEffects:true,checkpoint:true,minFrameIntervalMs:250,readback:true,zones:[{id:0,name:'Logo'},{id:1,name:'Wheel'}],...options}},
    async captureLighting(){t.calls.push(['capture']);return token;},async restoreLighting(value){assert.equal(value,token);t.calls.push(['restore']);}};
  const hooks={connectedSession:()=>session,async write(changes,opts){t.calls.push(['write',plain(changes),opts.quiet]);session.state.lighting={...changes.lighting,mode:'static'};}};
  t.api.mount(session,()=>{},hooks);return {session,hooks};
}
test('settings and palettes sanitize bounds, unknown fields, getters and invalid zone IDs',()=>{
  const t=setup(),{session}=mouse(t);
  assert.deepEqual(plain(t.api.validateLighting(session.capabilities,{color:'#ABCDEF',brightness:0,zones:[1]})),{color:'#abcdef',brightness:0,zones:[1]});
  for(const value of [{color:'#fff',brightness:50},{color:'#123456',brightness:101},{color:'#123456',brightness:50,zones:[]},{color:'#123456',brightness:50,zones:[2]},{color:'#123456',brightness:50,zones:[1,1]},{color:'#123456',brightness:50,mode:'flash'}])assert.throws(()=>t.api.validateLighting(session.capabilities,value));
  let invoked=false;assert.throws(()=>t.api.validateLighting(session.capabilities,{get color(){invoked=true;return '#abcdef';},brightness:50}));assert.equal(invoked,false);
  for(const value of [{mode:'strobe'},{speed:6},{brightness:NaN},{palette:['red']},{palette:Array(7).fill('#123456')},{syncKeyboard:'yes'},{zones:[1,1]}])assert.throws(()=>t.api.sanitizeConfig(value));
});
test('palettes persist without starting output; corrupt storage falls back safely and rendered names are escaped',()=>{
  const t=setup();const palette=t.api.savePalette('<img src=x>',['#AABBCC','#123456']);
  assert.equal(t.calls.length,0);assert.equal(t.timers.size,0);assert.ok(t.api.render(null).includes('&lt;img src=x&gt;'));
  const fresh=setup(t.storage);assert.ok(fresh.api.palettes.some(p=>p.id===palette.id));fresh.api.removePalette(palette.id);assert.equal(fresh.api.palettes.some(p=>p.id===palette.id),false);
  const invalid=setup([['opentility.mouse.rgb.v1','{"version":1,"config":{"mode":"strobe"},"palettes":[]}']]);assert.equal(invalid.api.snapshot().config.mode,'solid');
});
test('sampling generates bounded breathe and palette-interpolated colour cycle frames',()=>{
  const t=setup(),breathe=t.api.sanitizeConfig({mode:'breathe',color:'#123456',brightness:80,speed:2});
  assert.deepEqual(plain(t.api.sample(breathe,0)),{color:'#123456',brightness:80});assert.equal(t.api.sample(breathe,3000).brightness,6);
  const cycle=t.api.sanitizeConfig({mode:'cycle',palette:['#000000','#ffffff'],brightness:50,speed:2});
  assert.equal(t.api.sample(cycle,1500).color,'#808080');assert.equal(t.api.sample(cycle,3000).color,'#ffffff');
});
test('solid colour applies once, validates selected zones and never starts a background timer',async()=>{
  const t=setup(),{session,hooks}=mouse(t);
  await t.api.applyProfile({mode:'solid',color:'#abcdef',brightness:72,zones:[1]},{session,hooks});
  assert.deepEqual(t.calls.filter(c=>c[0]==='write'),[['write',{lighting:{color:'#abcdef',brightness:72,zones:[1]}},true]]);
  assert.equal(t.api.running,false);assert.equal(t.timers.size,0);
});
test('host effects serialize at a modest rate and stop restores the captured session token',async()=>{
  const t=setup(),{session,hooks}=mouse(t);
  await t.api.applyProfile({mode:'breathe',brightness:90},{session,hooks});
  assert.equal(t.api.running,true);assert.equal(t.calls.filter(c=>c[0]==='write').length,1);
  await t.advance(249);assert.equal(t.calls.filter(c=>c[0]==='write').length,1);
  await t.advance(1);assert.equal(t.calls.filter(c=>c[0]==='write').length,2);
  await t.api.stop({restore:true});assert.equal(t.api.running,false);assert.equal(t.timers.size,0);assert.equal(t.calls.at(-1)[0],'restore');
  await t.advance(1000);assert.equal(t.calls.filter(c=>c[0]==='write').length,2);
});
test('effects and keyboard sync remain unavailable without explicit temporary capabilities',async()=>{
  const t=setup(),{session,hooks}=mouse(t,{hostEffects:false,checkpoint:false});
  await assert.rejects(t.api.applyProfile({mode:'cycle'},{session,hooks}),/unavailable/);
  await assert.rejects(t.api.applyProfile({syncKeyboard:true},{session,hooks}),/restore|keyboard/);assert.deepEqual(t.calls,[]);
  const html=t.api.render(session);assert.match(html,/<option value="cycle"[^>]*disabled/);
});
test('sync sends matched mouse and keyboard frames, then restores both sessions',async()=>{
  const t=setup(),{session,hooks}=mouse(t);Object.assign(t.keyboard,{available:true,animated:true});
  await t.api.applyProfile({mode:'cycle',palette:['#112233','#445566'],brightness:60,syncKeyboard:true},{session,hooks});
  assert.ok(t.calls.some(c=>c[0]==='keyboard-start'&&c[1]===true));
  assert.deepEqual(plain(t.calls.find(c=>c[0]==='keyboard').slice(1)),[[17,34,51],60]);
  await t.api.stop({restore:true});assert.ok(t.calls.some(c=>c[0]==='restore'));assert.ok(t.calls.some(c=>c[0]==='keyboard-stop'&&c[1].restore));
});
test('solid-only keyboard sync does not enable animated sync',async()=>{
  const t=setup(),{session,hooks}=mouse(t);Object.assign(t.keyboard,{available:true,animated:false});
  await assert.rejects(t.api.applyProfile({mode:'breathe',syncKeyboard:true},{session,hooks}),/keyboard/);
  await t.api.applyProfile({mode:'solid',syncKeyboard:true},{session,hooks});assert.equal(t.api.running,true);await t.api.stop();
});
test('stop drains a pending frame before restore and prevents queued effect output',async()=>{
  const t=setup(),{session,hooks}=mouse(t);await t.api.applyProfile({mode:'cycle'},{session,hooks});
  let release;hooks.write=async()=>{t.calls.push(['pending']);await new Promise(r=>release=r);t.calls.push(['finished']);};
  await t.advance(250);assert.ok(release);const closing=t.api.stop({restore:true});await flush();assert.equal(t.calls.at(-1)[0],'pending');
  release();await closing;assert.deepEqual(t.calls.slice(-2).map(c=>c[0]),['finished','restore']);assert.equal(t.timers.size,0);
});
test('stopping during checkpoint capture cancels startup without leaving output or stopping a later run',async()=>{
  const t=setup(),{session,hooks}=mouse(t);let release;const token={};session.captureLighting=()=>new Promise(r=>release=()=>r(token));session.restoreLighting=async v=>{assert.equal(v,token);t.calls.push(['restore']);};
  const starting=t.api.applyProfile({mode:'cycle'},{session,hooks});await flush();const rejection=assert.rejects(starting,/cancelled/);const stopping=t.api.stop();release();await rejection;await stopping;
  assert.equal(t.calls.filter(c=>c[0]==='write').length,0);assert.equal(t.api.running,false);
});
test('device replacement, failed frame and hidden page stop effects rather than sending to another device',async()=>{
  for(const reason of ['replace','failure','hidden']){
    const t=setup(),{session,hooks}=mouse(t);await t.api.applyProfile({mode:'cycle'},{session,hooks});
    if(reason==='replace')hooks.connectedSession=()=>({connected:true});
    if(reason==='failure')hooks.write=async()=>{throw Error('USB failure');};
    if(reason==='hidden'){t.document.hidden=true;t.document.dispatchEvent(new Event('visibilitychange'));await flush();}else await t.advance(250);
    assert.equal(t.api.running,false);assert.equal(t.timers.size,0);assert.ok(t.calls.some(c=>c[0]==='restore'));
  }
});
test('a restoration failure is reported and never restarts the effect',async()=>{
  const t=setup(),{session,hooks}=mouse(t);await t.api.applyProfile({mode:'cycle'},{session,hooks});session.restoreLighting=async()=>{throw Error('lost mouse');};
  await assert.rejects(t.api.stop({restore:true}),/incomplete/);assert.equal(t.api.running,false);assert.equal(t.timers.size,0);
});

test('malformed saved palettes are preserved until explicit reset with a recovery copy',async()=>{
  const key='opentility.mouse.rgb.v1',broken='{"version":1,"config":{"mode":"strobe"},"palettes":[]}',t=setup([[key,broken]]),{session,hooks}=mouse(t);
  assert.match(t.api.render(session),/Reset saved RGB/);assert.throws(()=>t.api.savePalette('New',['#123456']),/could not be read/);
  await t.api.applyProfile({color:'#abcdef'},{session,hooks});assert.equal(t.storage.get(key),broken);
  t.api.resetSaved();assert.equal(t.storage.get(key+'.recovery'),broken);assert.equal(JSON.parse(t.storage.get(key)).config.mode,'solid');
  t.api.savePalette('New',['#123456']);assert.equal(JSON.parse(t.storage.get(key)).palettes.length,1);
});
test('a fresh connection can start after an old disconnected session could not restore',async()=>{
  const t=setup(),first=mouse(t);await t.api.applyProfile({mode:'cycle'},first);
  first.session.restoreLighting=async()=>{throw Error('lost old device');};await assert.rejects(t.api.stop());first.session.connected=false;
  const second=mouse(t);await t.api.applyProfile({mode:'breathe'},second);assert.equal(t.api.running,true);await t.api.stop();
});

test('an old restoration failure does not block a fresh connection stop or manual capture',async()=>{
  const t=setup(),first=mouse(t);await t.api.applyProfile({mode:'cycle'},first);
  first.session.restoreLighting=async()=>{throw Error('old restore failed');};
  await assert.rejects(t.api.stop(),/incomplete/);await assert.rejects(t.api.stop(),/incomplete/);
  first.session.connected=false;const second=mouse(t);
  await t.api.stop();const checkpoint=await second.session.captureLighting();assert.ok(checkpoint);
  await t.api.stop();assert.equal(t.api.running,false);
});
test('successful solid colour on a fresh mouse clears the old stop rejection for subsequent edits',async()=>{
  const t=setup(),first=mouse(t);await t.api.applyProfile({mode:'cycle'},first);
  first.session.restoreLighting=async()=>{throw Error('old restore failed');};await assert.rejects(t.api.stop());
  first.session.connected=false;const second=mouse(t);
  await t.api.applyProfile({mode:'solid',color:'#abcdef'},second);assert.equal(t.api.running,false);
  await t.api.stop();await second.hooks.write({dpi:1600},{quiet:false});await t.api.stop();
  assert.equal(t.calls.at(-1)[1].dpi,1600);
});
