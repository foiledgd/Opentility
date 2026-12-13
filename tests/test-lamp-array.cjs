// HID LampArray synthetic reports and descriptor validation. No USB device required.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const src = readFileSync(join(__dirname,'../app','lamp-array.js'),'utf8');

function fakeLamp(options={}) {
  const {count=4, kind=1, output=false, flat=false, prefix=true, padded=false,
    start=0, interval=0, channels, programmable, badId=false, repeat=false, badSize=false}=options;
  const item=(reportSize,...usages)=>({reportSize,reportCount:usages.length,
    usages:usages.map(u=>0x590000+u)});
  const child=(usage,reportId,items,out=false)=>({usage,usagePage:0x59,
    [out?'outputReports':'featureReports']:[{reportId,items}]});
  const children=[
    child(2,11,[item(16,3),item(32,4,5,6,7,8)]),
    child(0x20,12,[item(16,0x21)]),
    child(0x22,13,[item(16,0x21),item(32,0x23,0x24,0x25,0x27,0x26),item(8,0x28,0x29,0x2a,0x2b,0x2c,0x2d)]),
    child(0x60,15,[item(8,0x55),item(16,0x61,0x62),item(8,0x51,0x52,0x53,0x54)],output),
    child(0x70,16,[item(8,0x71)]),
  ];
  const top={usagePage:0x59,usage:1,children:flat?[]:children};
  if (flat) for(const key of ['featureReports','outputReports'])
    top[key]=children.flatMap(c=>c[key]||[]);
  let index=start;
  return {
    collections:[top],productName:'Fixture 68',opened:false,writes:[],reads:[],
    async open(){this.opened=true;},
    async close(){this.opened=false;},
    async receiveFeatureReport(id) {
      this.reads.push(id);
      const n=id===11?22:28;
      const bytes=new Uint8Array(6+(padded?28:n)+Number(prefix));
      if(prefix) bytes[3]=badId?99:id;
      const d=new DataView(bytes.buffer,3+Number(prefix),n);
      if (id===11) {
        d.setUint16(0,count,true);
        d.setUint32(14,kind,true);
        d.setUint32(18,interval,true);
      } else if(id===13) {
        d.setUint16(0,index,true);
        d.setUint32(2,index*18000,true);
        d.setUint32(6,13500,true);
        d.setUint32(18,1,true);
        const levels=channels?.[index]||[255,255,255,1];
        levels.forEach((v,i)=>d.setUint8(22+i,v));
        d.setUint8(26,programmable?.[index]??1);
        d.setUint8(27,index+4);
        if(!repeat) index=(index+1)%count;
      } else throw Error('Unexpected feature query');
      return new DataView(bytes.buffer,3,bytes.length-6-(badSize?3:0));
    },
    async sendFeatureReport(id,data){this.writes.push(['feature',id,...data]);},
    async sendReport(id,data){this.writes.push(['output',id,...data]);},
  };
}
function setup() {
  const window=new EventTarget(),hid=new EventTarget();
  vm.runInNewContext(src,{window,navigator:{hid},setTimeout,clearTimeout});
  return {api:window.LampArray,window,hid};
}

test('numbered LampArray inspection is read-only and accepts a full cycle starting at any ID',async()=>{
  for(const options of [{start:2},{prefix:false,flat:true},{padded:true}]) {
    const raw=fakeLamp(options),{api}=setup(),updates=[];
    assert.equal(api.filters[0].usagePage,89);
    assert.equal(api.filters[0].usage,1);
    assert.ok(api.match(raw));
    const s=await api.connect(raw,{onProgress:(n,total)=>updates.push([n,total])});
    assert.equal(s.name,'Fixture 68');
    assert.equal(s.count,4);
    assert.equal(s.rgbCount,4);
    assert.equal(s.lights[2].x,36000);
    assert.equal(s.lights[2].key,6);
    assert.equal(s.active,false);
    assert.deepEqual(raw.reads,[11,13,13,13,13]);
    assert.deepEqual(updates,[[4,4]]);
    await s.close();
    assert.deepEqual(raw.writes,[]);
    assert.equal(raw.opened,false);
  }
});

test('unrelated devices, ambiguous reports and unknown field order are rejected before opening',async()=>{
  const {api}=setup();
  for (const mutate of [
    d=>d.collections[0].usagePage=1,
    d=>d.collections[0].usage=3,
    d=>d.collections[0].children[3].featureReports[0].items[0].reportSize=9,
    d=>d.collections[0].children[3].featureReports[0].items[1].usages.reverse(),
    d=>d.collections[0].children[4].featureReports[0].reportId=11,
    d=>d.collections[0].children[4].featureReports[0].reportId=0,
    d=>d.collections[0].children[4].featureReports[0].items[0].isConstant=true,
    d=>d.collections[0].children.pop(),
    d=>d.collections.push({usagePage:0xffaa,featureReports:[{reportId:16}]}),
  ]) {
    const raw=fakeLamp();
    mutate(raw);
    raw.open=()=>assert.fail('invalid descriptor opened');
    await assert.rejects(api.connect(raw),/report layout/);
    assert.deepEqual(raw.writes,[]);
  }
});
test('no mode changes on non-keyboards, missing RGB channels, corrupt replies or failed inspection',async()=>{
  const {api}=setup();
  for(const options of [
    {kind:2},{count:0},{count:513},{repeat:true},{badId:true},{badSize:true},
    {count:1,channels:[[255,0,255,1]]},{count:1,programmable:[0]},{count:1,programmable:[2]},
  ]) {
    const d=fakeLamp(options);
    await assert.rejects(api.connect(d));
    assert.equal(d.opened,false);
    assert.deepEqual(d.writes,[]);
    if(options.kind===2) assert.deepEqual(d.reads,[11]);
  }
});

test('area selection ignores fixed lamps, applies hardware brightness levels and releases control',async()=>{
  const {api}=setup(),d=fakeLamp({channels:[[15,15,15,3]],programmable:[1,0,1,1]});
  const s=await api.connect(d);
  assert.equal(s.rgbCount,3);
  assert.equal(s.lights[1].rgb,false);
  for(const invalid of [
    ()=>s.setColor(0,0,-1),()=>s.setColor(1,256,3),()=>s.setColor(0,0,0,101),
    ()=>s.setColor(0,0,0,100,[1]),()=>s.setColor(0,0,0,100,[8]),
    ()=>s.setFrame(new Map([[2,[1,NaN,3]]])),()=>s.setFrame(new Map()),
  ]) await assert.rejects(invalid());
  assert.equal(s.active,false);
  assert.deepEqual(d.writes,[]);
  await s.setColor(255,128,0,50);
  assert.deepEqual(d.writes,[
    ['feature',16,0],['feature',15,0,0,0,0,0,8,4,0,3],['feature',15,1,2,0,3,0,128,64,0,1],
  ]);
  assert.equal(s.active,true);
  await s.reset();
  await s.close();
  assert.deepEqual(d.writes[3],['feature',16,1]);
  assert.equal(d.writes.length,4);
  assert.equal(s.connected,false);
  await assert.rejects(s.setColor(1,2,3),/disconnected/);
});

test('per-key RGB frame joins adjacent identical ranges, commits once and uses declared output IDs',async()=>{
  const {api}=setup(),d=fakeLamp({flat:true,output:true}),s=await api.connect(d);
  const frame=new Map([[2,[5,6,7]],[0,[0,0,0]],[1,[5,6,7]]]);
  await s.setFrame(frame);
  await s.close();
  assert.deepEqual(d.writes,[
    ['feature',16,0],['output',15,0,0,0,0,0,0,0,0,0],['output',15,1,1,0,2,0,5,6,7,1],['feature',16,1],
  ]);
});

test('disconnect, abort, release after output error and serialization',async()=>{
  const {api,hid}=setup(),d=fakeLamp(),cancel=new AbortController();
  cancel.abort();
  await assert.rejects(api.connect(d,{signal:cancel.signal}),/cancelled/);
  const hanging=fakeLamp(),ctrl=new AbortController();
  hanging.receiveFeatureReport=()=>new Promise(()=>{});
  const inspection=api.connect(hanging,{signal:ctrl.signal});
  setTimeout(()=>ctrl.abort(),5);
  await assert.rejects(inspection,/cancelled/);
  assert.equal(hanging.opened,false);
  let disconnected=0;
  const s=await api.connect(d,{onDisconnect:()=>++disconnected});
  await assert.rejects(api.connect(d),/already in use/);
  await Promise.all([s.setColor(1,2,3),s.setColor(4,5,6)]);
  assert.deepEqual(d.writes.map(w=>w[1]),[16,15,15]);
  const original=d.sendFeatureReport;
  d.sendFeatureReport=async function(id,data){
    if(id===15)throw Error('device busy');
    await original.call(this,id,data);
  };
  await assert.rejects(s.setColor(7,8,9),/device busy/);
  assert.deepEqual(d.writes.at(-1),['feature',16,1]);
  assert.equal(s.active,false);
  hid.dispatchEvent(Object.assign(new Event('disconnect'),{device:d}));
  await s.close();
  assert.equal(disconnected,1);
  assert.equal(d.opened,false);
});

test('Windows flattened usage fields and anonymous constant padding preserve ID-specific lengths',async()=>{
  const {api}=setup(),d=fakeLamp({flat:true,padded:true});
  for(const r of d.collections[0].featureReports) {
    const bits=r.items.reduce((n,item)=>n+item.reportCount*item.reportSize,0);
    if(bits<224) r.items.push({reportCount:1,reportSize:224-bits,isConstant:true,usages:[]});
  }
  const s=await api.connect(d);
  await s.setColor(255,96,30);
  await s.close();
  assert.ok(d.writes.every(w=>w.length===30));
  assert.deepEqual(d.writes[1].slice(0,11),['feature',15,1,0,0,3,0,255,96,30,1]);
  assert.ok(d.writes[1].slice(11).every(x=>x===0));
});

test('mouse lighting requires an explicit mouse kind and preserves keyboard isolation',async()=>{
  const {api}=setup();
  for(const [kind,expectedKind] of [[1,2],[2,1],[0,2],[3,2]]) {
    const raw=fakeLamp({kind});
    await assert.rejects(api.connect(raw,{expectedKind}),/identify itself/);
    assert.deepEqual(raw.reads,[11]);
    assert.deepEqual(raw.writes,[]);
    assert.equal(raw.opened,false);
  }
  for(const expectedKind of [0,3,'2',null,NaN]) {
    const raw=fakeLamp({kind:2});
    raw.open=()=>assert.fail('unsupported kind opened');
    await assert.rejects(api.connect(raw,{expectedKind}),/device kind/);
  }
  const raw=fakeLamp({kind:2,interval:2000,programmable:[1,0,1,1]});
  raw.productName='Fixture Mouse';
  const s=await api.connect(raw,{expectedKind:2});
  assert.equal(s.kind,2);
  assert.equal(s.minimumUpdateInterval,2);
  assert.equal(s.name,'Fixture Mouse');
  assert.equal(s.rgbCount,3);
  assert.deepEqual(raw.writes,[]);
  await s.setColor(10,20,30,50);
  assert.deepEqual(raw.writes,[
    ['feature',16,0],['feature',15,0,0,0,0,0,5,10,15,1],
    ['feature',15,1,2,0,3,0,5,10,15,1],
  ]);
  await s.close();
  assert.deepEqual(raw.writes.at(-1),['feature',16,1]);
});
