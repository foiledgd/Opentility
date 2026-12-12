// No USB calls are made. This verifies the offline registry and parser boundary.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const ctx={action:{}};
ctx.window=ctx;
for(const name of ['via-definitions','via-lights','via-hid','via']){
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app',name+'.js'),'utf8'),ctx);
}
const {ViaDefinitions: registry,ViaHID,parseVia}=ctx;
test('every embedded VIA device has a unique exact USB match and valid matrix',()=>{
  const ids=new Set(), names=new Set();
  let lighting=0,rgb=0,total=0;
  assert.equal(registry.list.length,registry.count);
  assert.equal(registry.count,1770);
  for (const name of registry.list) {
    const raw=registry.get(name);
    const id=raw.vendorId*65536+raw.productId;
    assert.equal(raw.name,name);
    assert(!names.has(name.toLowerCase()),name);
    names.add(name.toLowerCase());
    assert(!ids.has(id),name);
    ids.add(id);
    assert.equal(registry.match(raw).name,name);
    const layout=parseVia(raw);
    assert(ViaHID.supports(layout),name);
    assert.equal(layout.usb.vendorId,raw.vendorId);
    assert.equal(layout.usb.productId,raw.productId);
    total+=layout.keys.length;
    if(layout.usb.lights.length) lighting++;
    if(layout.usb.lights.some(n=>n===2||n===3)) rgb++;
  }
  assert.deepEqual({total,lighting,rgb},{total:110538, lighting:981,rgb:896});
});
test('USB matching rejects missing data, nonnumeric IDs and unrelated models',()=>{
  for (const d of [null,{}, {vendorId:0x3434,productId:'257'}, {vendorId:0x3434,productId:0},
     {vendorId:0x3434,productId:0x10000+257},{vendorId:0,productId:1},
     {vendorId:0x1234,productId:0xabcd,productName:'Keychron Q1V1 ANSI Knob'}])
    assert.equal(registry.match(d),null);
  for (const name of [null,{},'zoom65','Keychron Q1','Keychron Q1 HE','AULA HERO 68 HE Pro','__proto__','constructor'])
    assert.equal(registry.get(name),null);
  assert.equal(registry.match({vendorId:0x806c,productId:5}).name,'zoom65 (806C:0005)');
  assert.equal(registry.match({vendorId:0x1ea7,productId:0x8888}).name,'zoom65 (1EA7:8888)');
});
test('Q1 ANSI knob uses real matrix indices including the switch under the knob',()=>{
  const raw=registry.match({vendorId:0x3434,productId:0x0101});
  assert.equal(raw.name,'Keychron Q1V1 ANSI Knob');
  const layout=parseVia(raw);
  assert.equal(layout.usb.rows,6);
  assert.equal(layout.usb.cols,15);
  assert.equal(layout.keys.length,82);
  assert.deepEqual(Array.from(layout.usb.lights),[3]);
  assert.deepEqual(Array.from(layout.keys.filter(k=>k.y===0),k=>[k.x,k.row,k.col]).slice(-2),
    [[14,4,14],[15.25,0,14]]);
  const space=layout.keys.find(k=>k.w===6.25);
  assert.deepEqual([space.row,space.col],[5,6]);
});
test('lighting checks are scoped to the exact SKU, and returned objects are independent',()=>{
  const white=registry.get('keychron c1 pro v2 ansi NON-light');
  const red=registry.get('Redragon K667');
  const mixed=registry.match({vendorId:0xcb00,productId:0x1337});
  assert.deepEqual(Array.from(parseVia(white).usb.lights),[]);
  assert.deepEqual(Array.from(parseVia(red).usb.lights),[3]);
  assert.deepEqual(Array.from(parseVia(mixed).usb.lights),[1,2]);
  assert.equal(registry.get('MonsGeek M1').defaultLayoutOnly,true);
  red.layouts.keymap.length=0;
  red.menus.length=0;
  red.matrix.cols=0;
  const fresh=registry.get('Redragon K667');
  assert.equal(parseVia(fresh).keys.length,82);
  assert.deepEqual(Array.from(parseVia(fresh).usb.lights),[3]);
  assert(Object.isFrozen(registry.list));
});
