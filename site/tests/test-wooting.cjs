// Synthetic WebHID reports only. No physical keyboard or USB access.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const read = name => readFileSync(join(__dirname,'../web',name + '.js'), 'utf8');
const bundle = ['boards', 'wooting', 'device'].map(read).join('\n;\n');

function fake(productId=0x1320, version=2, vendorId=0x31e3) {
  const listeners = new Set();
  const size = version === 2 ? 64 : 48;
  const device = {
    vendorId, productId, productName:'Untrusted label', opened:false, openedCount:0, outgoing:0,
    collections:[{usagePage:version===2?0xff53:0xff54, children:[{
      inputReports:[{reportId:0,items:[{reportCount:size,reportSize:8}]}]
    }]}],
    addEventListener(type, fn) {assert.equal(type,'inputreport'); listeners.add(fn);},
    removeEventListener(type, fn) {assert.equal(type,'inputreport'); listeners.delete(fn);},
    async open() {this.openedCount++;this.opened=true;},
    async close() {this.opened=false;},
    async sendFeatureReport() {this.outgoing++;assert.fail('unexpected feature');},
    async receiveFeatureReport() {this.outgoing++;assert.fail('unexpected read');},
    async sendReport() {this.outgoing++;assert.fail('unexpected output');},
    frame(values=[],reportId=0,len=size) {
      const bytes=new Uint8Array(len+4);
      bytes.set(values,2);
      const event={device,reportId,data:new DataView(bytes.buffer,2,len)};
      for(const fn of listeners)fn(event);
    },
    listeners,
  };
  return device;
}
function harness(...devices) {
  const window = {};
  const hid = {
    getDevices:async()=>devices,
    requestDevice:async({filters})=>{hid.filters=filters;return devices;},
  };
  const context = {window, navigator:{hid}, setTimeout:(fn,ms)=>setTimeout(fn,ms===4500?30:ms),clearTimeout};
  vm.runInNewContext(bundle,context);
  return {...window,hid,context};
}
test('USB product families, modes and analog descriptors are independently validated',async()=>{
  const {WootingHID:adapter}=harness();
  const groups = [[0x1100,'One'],[0x1200,'Two'],[0x1210,'Two Lekker Edition'],[0x1220,'Two HE'],
    [0x1230,'Two HE'],[0x1300,'60HE'],[0x1310,'60HE'],[0x1320,'60HE+'],[0x1340,'60HE v2'],
    [0x1400,'80HE'],[0x1410,'80HE+'],[0x1500,'UwU'],[0x1510,'UwU RGB']];
  for(const [pid,name] of groups) for(const mode of [0,1,2]) {
    const raw=fake(pid+mode), source=await adapter.open(raw);
    assert.equal(source.board.name,'Wooting '+name);
    assert.ok(adapter.supportsName(source.board.name));
    assert.ok(adapter.supportsName(name));
    assert.equal(source.board.writable,false);
    assert.equal(source.apply,undefined);
    await source.close();
    assert.equal(raw.outgoing,0);
  }
  const badPage=fake(),badSize=fake();
  badPage.collections[0].usagePage=0xff55;
  badSize.collections[0].children[0].inputReports[0].items[0].reportCount=48;
  for(const raw of [badPage,badSize,fake(0x9990),fake(0x1320,2,0x1111),fake(0xff01,2,0x03eb)]) {
    assert.equal(adapter.matches(raw),false);
    await assert.rejects(adapter.open(raw));
    assert.equal(raw.openedCount,0);
  }
});
test('v2 recognizes key usages and 10-bit depth, clears releases, and paces controller reads',async()=>{
  const raw=fake(), {X68Device,hid}=harness(raw);
  const source=await X68Device.choose();
  assert.ok(hid.filters.some(f=>f.vendorId===0x31e3 && f.usagePage===0xff53));
  const check=source.inspect();
  raw.frame([1,26,0xc1,255, 2,4,0x81,120, 3,7,0x04,100, 4,4,0,60]);
  assert.equal(await check,null);
  assert.equal(source.normalized,true);
  assert.equal(source.travelAvailable,true);
  let ms;
  const v=await source.travelByCode(async n=>{ms=n;});
  assert.equal(ms,4);
  assert.equal(v.KeyW,400);
  assert.ok(Math.abs(v.KeyA-400*482/1023)<1e-6);
  assert.equal(v.KeyD,undefined); // non-keyboard namespace
  raw.frame([],1); // unrelated report
  assert.equal((await source.travelByCode()).KeyW,400);
  raw.frame();
  assert.equal((await source.travelByCode()).KeyW,0);
  const recheck=source.inspect();
  assert.equal(source.travelAvailable,false);
  raw.frame([1,26,0,64]);
  await recheck;
  assert.equal(source.travelAvailable,true);
  raw.frame(Array(64).fill(255));
  await assert.rejects(source.travelByCode());
  raw.frame();
  raw.frame([],0,63);
  await assert.rejects(source.travelByCode());
  await source.close();
  assert.equal(raw.listeners.size,0);
  assert.equal(raw.outgoing,0);
});
test('v1 reads big-endian key codes, with gain only for the original One and Two',async()=>{
  for(const [vid,pid,scale] of [[0x31e3,0x1310,1],[0x03eb,0xff01,1.2],[0x03eb,0xff02,1.2]]) {
    const raw=fake(pid,1,vid),{X68Device}=harness(raw);
    const source=await X68Device.paired();
    raw.frame([0,26,100, 0,225,255, 1,7,80]);
    assert.equal(await source.inspect(),null);
    const v=await source.travelByCode();
    assert.ok(Math.abs(v.KeyW-400*scale*100/255)<1e-6);
    assert.equal(v.ShiftLeft,400);
    assert.equal(v.KeyD,undefined);
    await source.close();
    assert.equal(raw.outgoing,0);
  }
});
test('silent or ambiguous devices do not enable analog input or leave a listener behind',async()=>{
  const raw=fake(), {X68Device}=harness(raw);
  await assert.rejects(X68Device.choose(source=>source.inspect()), /No Wooting analog report/);
  assert.equal(raw.opened,false);
  assert.equal(raw.listeners.size,0);
  assert.equal(await harness(raw,fake()).X68Device.paired(),null);
  assert.equal(raw.outgoing,0);
});
test('controller labels switch from calibrated distance to percentages',()=>{
  const gamepad=read('gamepad');
  const helper=gamepad.slice(gamepad.indexOf('function padRangeValue('),gamepad.indexOf('function padRange('));
  const format = normalized=>vm.runInNewContext(helper+';padRangeValue',{
    padSource:()=>({normalized}),mm:v=>(v/100).toFixed(2)
  });
  assert.equal(format(true)(320,'mm'),'80%');
  assert.equal(format(true)(3,'mm'),'0.75%');
  assert.equal(format(false)(320,'mm'),'3.20 mm');
});
