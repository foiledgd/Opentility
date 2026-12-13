// Integration between the edition-specific AULA transport and the shared UI.
// Fake HID devices only; this does not certify physical keyboard behaviour.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = name => fs.readFileSync(path.join(__dirname,'../app',name+'.js'),'utf8');
function transport() {
  const device={vendorId:0x2e3c,productId:0xc365,productName:'AULA WIN60 HE',collections:[],opened:false,
    sendFeatureReport(){throw Error('AULA must never use the X68 feature transport');}};
  let opens=0,reads=0,closes=0;
  const source={device,board:{name:'AULA WIN60 HE',brand:'AULA'},aula:{snapshot:null},
    inspect:async()=>{reads++;return null;},close:async()=>{closes++;device.opened=false;}};
  const adapter={filters:[{vendorId:0x2e3c,productId:0xc365,usagePage:0xff1b,usage:0x91}],
    matches:d=>d===device,open:async()=>{opens++;device.opened=true;return source;},
    supportsName:name=>name==='AULA WIN60 HE'};
  const ctx=vm.createContext({navigator:{hid:{getDevices:async()=>[device],requestDevice:async()=>[device]}},
    DOMException,setTimeout,clearTimeout,Uint8Array,DataView});ctx.window=ctx;
  ctx.AulaStandard=adapter;
  for(const name of ['aula','boards','device'])vm.runInContext(src(name),ctx);
  return {ctx,device,source,get opens(){return opens},get reads(){return reads},get closes(){return closes}};
}
test('AULA chooser dispatches to its adapter and reads without using the X68 feature transport',async()=>{
  const f=transport();
  assert.equal(f.ctx.X68Device.accepts(f.device),true);
  const result=await f.ctx.X68Device.choose(d=>d.inspect());
  assert.equal(result,f.source);assert.equal(f.opens,1);assert.equal(f.reads,1);
  assert.ok(f.ctx.X68Device.filters().some(x=>x.vendorId===0x2e3c&&x.productId===0xc365&&x.usagePage===0xff1b));
});
test('AULA reconnect opens the same transport, and a failed initial read closes it',async()=>{
  const f=transport();assert.equal(await f.ctx.X68Device.paired(),f.source);
  await f.source.close();
  await assert.rejects(f.ctx.X68Device.choose(async()=>{throw Error('Invalid device identity')}),/Invalid device identity/);
  assert.equal(f.device.opened,false);assert.equal(f.closes,2);
});
test('Automatic reconnect does not pick between multiple allowed AULA interfaces',async()=>{
  const f=transport();f.ctx.navigator.hid.getDevices=async()=>[f.device,f.device];
  assert.equal(await f.ctx.X68Device.paired(),null);assert.equal(f.opens,0);
});
test('AULA-looking product names alone cannot select a USB transport',async()=>{
  const f=transport(),unknown={...f.device};
  assert.equal(f.ctx.X68Device.accepts(unknown),false);
  await assert.rejects(f.ctx.X68Device.choose(null,null,null,Promise.resolve([unknown])),/No supported/);
  assert.equal(f.opens,0);
});
function capability(source) {
  const ctx=vm.createContext({action:{},document:{addEventListener(){}},source});
  vm.runInContext(src('capabilities'),ctx);
  return vm.runInContext('keyboardCapabilities.inspect(source,false,{act:[1],light:{}},true)',ctx);
}
test('AULA settings do not inherit X68 preview capabilities',()=>{
  const result=capability({aula:{snapshot:{keys:[]},capabilities:{act:true,rapid:true,rgb:true}}});
  assert.equal(result.mode,'Onboard');assert.equal(result.editing,true);
  for(const name of ['act','rapid','rgb','quick','universal'])assert.equal(result.available[name],true,name);
  for(const name of ['snap','fn','remap','rate','performance','dks','macros','travel'])assert.equal(result.available[name],false,name);
  assert.match(result.reason('snap'),/did not verify/);
});
test('AULA capabilities lock again when the last verified snapshot is invalidated',()=>{
  const result=capability({aula:{snapshot:null,capabilities:{act:true,rapid:true,rgb:true,snap:true}}});
  assert.equal(result.mode,'Digital');assert.equal(result.editing,false);
  for(const name of ['quick','act','rapid','rgb','snap'])assert.equal(result.available[name],false,name);
});
function navigation(source) {
  const code=src('actions').slice(src('actions').indexOf('function navigate(target)'),src('actions').indexOf('function deviceDraft()'));
  const ctx=vm.createContext({GALLERY_ONLY:false,community:{leave(){}},padSource:()=>source,
    supportedEditor:()=>false,canMenu:()=>true,view:'universal',page:'keyboard',held:new Set(),selected:new Set([1]),
    document:{body:{classList:{remove(){}}}},$:()=>({scrollTop:10}),render(){},stopPad(){},
    mouseWorkspace:{leave(){}},advTool:{tab:2},advResetTest(){},selection(){},first:()=>1});
  vm.runInContext(code,ctx);return ctx;
}
test('AULA Snap Tap stays on its own screen rather than entering the X68 advanced editor',()=>{
  const ctx=navigation({aula:{snapshot:{keys:[]}}});
  ctx.navigate('snap');assert.equal(ctx.view,'snap');assert.equal(ctx.advTool.tab,2);
  ctx.view='settings';ctx.navigate('keyboard');assert.equal(ctx.view,'quick');
  const old=navigation(null);old.navigate('snap');assert.equal(old.view,'advanced');assert.equal(old.advTool.tab,7);
});
