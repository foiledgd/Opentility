const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const source=readFileSync(join(__dirname,'../app/mouse-hardware.js'),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
function setup() {
  const window={};
  vm.runInNewContext(source,{window});
  const calls=[];
  const raw={
    name:'Fixture Mouse',rgbCount:3,active:false,connected:true,
    async setColor(...values){calls.push(values);this.active=true;},
    async close(){calls.push('close');this.active=false;this.connected=false;},
  };
  // Modules can be defined after the wrapper: getters deliberately defer lookup.
  window.LampArray={filters:[{usagePage:89,usage:1}],match:d=>d.lamp===true,
    async connect(d,options){calls.push({options});return raw;}};
  window.MouseHID={filters:[{vendorId:1133}],match:d=>d.hid===true,
    async connect(d,options){calls.push('hid');return {kind:'hidpp',options};}};
  return {api:window.MouseHardware,window,raw,calls};
}
test('mouse chooser routes only actual adapters and forces explicit mouse-kind probing',async()=>{
  const {api,window,calls}=setup();
  assert.deepEqual(plain(api.filters),[{vendorId:1133},{usagePage:89,usage:1}]);
  const filter=api.filters; filter[0].vendorId=0;
  assert.equal(api.filters[0].vendorId,1133);
  assert.equal(api.match({brand:'Logitech'}),false);
  await assert.rejects(api.connect({brand:'Logitech'}),/no supported configuration/);
  assert.equal(calls.length,0);
  assert.equal((await api.connect({hid:true})).kind,'hidpp');
  const session=await api.connect({lamp:true,hid:true},{expectedKind:1});
  assert.equal(session.kind,'lamp-array');
  assert.equal(calls.at(-1).options.expectedKind,2);
  assert.equal(session.capabilities.dpi,null);
  assert.equal(session.capabilities.polling,null);
  assert.equal(session.capabilities.lighting.readback,false);
  assert.equal(session.capabilities.lighting.persistence,'while-connected');
  assert.equal(session.capabilities.lighting.lampCount,3);
  assert.equal(session.state.lighting,null);
  assert.equal((await session.read()).lighting,null);
  window.LampArray.connect=async()=>{throw Error('not a mouse');};
  const count=calls.length;
  await assert.rejects(api.connect({lamp:true,hid:true}),/not a mouse/);
  assert.equal(calls.length,count); // No fallback probing after wrong LampArray kind.
  await session.close();
});
test('only bounded static RGB commands can change mouse lighting; reads do not invent verification',async()=>{
  const {api,calls}=setup(),session=await api.connect({lamp:true});
  const start=calls.length;
  for(const command of [null,[],{}, {dpi:800},{lighting:{}},
    {lighting:{color:'#ffffff',brightness:50},dpi:800},
    {lighting:{color:'#ffffff',brightness:50,mode:'wave'}},
    {lighting:{color:'red',brightness:50}},
    {lighting:{color:'#ffffff',brightness:100.1}},
    {lighting:{color:'#ffffff',brightness:-1}},
    {lighting:{color:'#ffffff',brightness:NaN}},
    {lighting:{color:'#ffffff',brightness:'50'}},
  ]) await assert.rejects(session.write(command));
  assert.equal(calls.length,start);
  const state=await session.write({lighting:{color:'#AA00FF',brightness:70}});
  assert.deepEqual(calls.at(-1),[170,0,255,70]);
  assert.deepEqual(plain(state.lighting),{color:'#aa00ff',brightness:70,mode:'static',verified:false,active:true});
  state.lighting.color='#000000';
  assert.equal((await session.read()).lighting.color,'#aa00ff');
  assert.equal((await session.read()).lighting.verified,false);
  await session.write({lighting:{color:'#000000',brightness:0}});
  assert.deepEqual(calls.at(-1),[0,0,0,0]);
  await session.close();
  await session.close();
  assert.equal(calls.filter(c=>c==='close').length,1);
  assert.equal(session.state.lighting.active,false);
  await assert.rejects(session.read(),/disconnected/);
  await assert.rejects(session.write({lighting:{color:'#ffffff',brightness:50}}),/disconnected/);
});
test('queued mouse colour writes snapshot inputs and never report failed or disconnected writes as sent',async()=>{
  const {api,raw,calls}=setup(),s=await api.connect({lamp:true});
  const changes={lighting:{color:'#010203',brightness:99}};
  const first=s.write(changes);
  changes.lighting.color='#ffffff';
  const second=s.write({lighting:{color:'#040506',brightness:44}});
  await Promise.all([first,second]);
  assert.deepEqual(calls.slice(-2),[[1,2,3,99],[4,5,6,44]]);
  raw.setColor=async()=>{raw.active=false;throw Error('write failed');};
  await assert.rejects(s.write({lighting:{color:'#ffffff',brightness:5}}),/write failed/);
  assert.equal(s.state.lighting.color,'#040506');
  assert.equal(s.state.lighting.active,false);
  raw.connected=false;
  await assert.rejects(s.read(),/disconnected/);
  await assert.rejects(s.write({lighting:{color:'#ffffff',brightness:5}}),/disconnected/);
  await s.close();
});
test('closing cancels queued writes before they reach the device',async()=>{
  const {api,calls}=setup(),s=await api.connect({lamp:true});
  const pending=s.write({lighting:{color:'#010203',brightness:99}});
  const finished=s.close();
  await assert.rejects(pending,/disconnected/);
  await finished;
  assert.equal(calls.filter(Array.isArray).length,0);
  assert.equal(s.connected,false);
});

test('Razer routing uses verified descriptors and never falls back after a device rejects discovery',async()=>{
  const {api,window,calls}=setup();
  const controller={kind:'razer',capabilities:{dpi:{min:100,max:16000,step:1}}};
  window.MouseRazer={filters:[{vendorId:0x1532,productId:0x0064}],
    match:device=>device.verifiedRazer===true,
    connect:async(device,options)=>{calls.push({razer:device,options});return controller;}};
  assert.equal(api.match({brand:'Razer',productId:0x0064}),false);
  assert.equal(api.match({verifiedRazer:true}),true);
  assert.ok(api.filters.some(f=>f.vendorId===0x1532&&f.productId===0x0064));
  const abort=new AbortController();
  assert.equal(await api.connect({verifiedRazer:true},{signal:abort.signal}),controller);
  assert.equal(calls.at(-1).options.signal,abort.signal);
  window.MouseRazer.connect=async()=>{throw Error('Invalid mouse report checksum');};
  const before=calls.length;
  await assert.rejects(api.connect({verifiedRazer:true}),/checksum/);
  assert.equal(calls.length,before);
});

test('LampArray exposes programmable lamp IDs and writes only selected lamps with snapshotted IDs',async()=>{
  const {api,raw,calls}=setup();raw.lights=[{id:0,rgb:true},{id:1,rgb:false},{id:2,rgb:true}];raw.minimumUpdateInterval=320;
  const s=await api.connect({lamp:true});assert.deepEqual(plain(s.capabilities.lighting.zones),[{id:0,name:'Lamp 1'},{id:2,name:'Lamp 3'}]);assert.equal(s.capabilities.lighting.minFrameIntervalMs,320);
  for(const zones of [[],[1],[2,2],['2']])await assert.rejects(s.write({lighting:{color:'#abcdef',brightness:50,zones}}));
  const desired={lighting:{color:'#123456',brightness:40,zones:[2]}},job=s.write(desired);desired.lighting.zones[0]=0;await job;
  assert.deepEqual(plain(calls.at(-1)),[18,52,86,40,[2]]);
  await s.write({lighting:{color:'#aabbcc',brightness:80,zones:[0]}});assert.equal(s.state.lighting.zones.find(zone=>zone.id===2).color,'#123456');
  const snapshot=s.state;snapshot.lighting.zones[0].color='#ffffff';assert.equal(s.state.lighting.zones[0].color,'#aabbcc');await s.close();
});
test('LampArray checkpoints restore previously sent frames or autonomous mode without claiming readback',async()=>{
  const {api,raw,calls}=setup();raw.lights=[{id:0,rgb:true},{id:1,rgb:true}];
  raw.reset=async()=>{calls.push('reset');raw.active=false;};raw.setFrame=async frame=>{calls.push(['frame',plain([...frame])]);raw.active=true;};
  const s=await api.connect({lamp:true}),original=await s.captureLighting();assert.equal(s.capabilities.lighting.checkpoint,true);
  await s.write({lighting:{color:'#123456',brightness:100,zones:[0]}});const previous=await s.captureLighting();
  await s.write({lighting:{color:'#ffffff',brightness:100,zones:[1]}});await s.restoreLighting(previous);
  assert.deepEqual(calls.at(-1),['frame',[[0,[18,52,86]]]]);assert.equal(s.state.lighting.verified,false);
  await s.restoreLighting(original);assert.equal(calls.at(-1),'reset');assert.equal(s.state.lighting,null);
  await assert.rejects(s.restoreLighting({}),/another connection/);await s.close();
});
