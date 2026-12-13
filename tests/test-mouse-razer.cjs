// Protocol fixtures only: no physical-device validation.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,fs.existsSync(path.join(__dirname,'../app/mouse-razer.js'))?'../app/mouse-razer.js':'../app/mouse-razer.js'),'utf8');
const plain=x=>JSON.parse(JSON.stringify(x));
const crc=b=>{let c=0;for(let i=2;i<88;i++)c^=b[i];return c;};
function setup(){const window={},hid=new EventTarget();vm.runInNewContext(source,{window,navigator:{hid},setTimeout:(fn,ms)=>setTimeout(fn,ms===50?1:Math.min(ms,50)),clearTimeout});return {api:window.MouseRazer,hid};}
function fake(options={}) {
  const d=new EventTarget();
  Object.assign(d,{vendorId:0x1532,productId:options.pid??0x005c,opened:false,
    collections:[{usagePage:0xff00,usage:1,featureReports:[{reportId:0,items:[{reportSize:8,reportCount:90}]}]}],
    dpi:800,dpiY:800,polling:1,brightness:new Map([[1,255],[4,128],[16,255],[17,255]]),writes:[],requests:[],opens:0,closes:0,
    async open(){this.opens++;if(options.slowOpen)await new Promise(r=>setTimeout(r,90));this.opened=true;},
    async close(){this.closes++;this.opened=false;},
    async sendFeatureReport(id,data) {
      assert.equal(id,0);assert.equal(data.length,90);assert.equal(data[88],crc(data));
      assert.equal(data[1],63);assert.equal(data[2],0);assert.equal(data[3],0);assert.equal(data[4],0);assert.equal(data[89],0);
      const b=Array.from(data);this.requests.push(b);this.last=b;
      if(b[7]<128){this.writes.push(b);if(!options.ignoreWrites){
        if(b[6]===4&&b[7]===5){this.dpi=b[9]*256+b[10];this.dpiY=b[11]*256+b[12];}
        if(b[6]===0&&b[7]===5)this.polling=b[8];
        if(b[6]===15&&b[7]===4)this.brightness.set(b[9],b[10]);
      }}
      if(options.sendFailure)throw Error('fixture USB failure');
    },
    async receiveFeatureReport(id) {
      assert.equal(id,0);const q=this.last;if(options.blockRead?.(q))return new Promise(()=>{});
      const b=new Uint8Array(90);b.set(q);b[0]=2;
      if(q[6]===0&&q[7]===0x81)b.set([1,6],8);
      else if(q[6]===4&&q[7]===0x85)b.set([0,this.dpi>>8,this.dpi&255,this.dpiY>>8,this.dpiY&255,0,0],8);
      else if(q[6]===0&&q[7]===0x85)b[8]=this.polling;
      else if(q[6]===15&&q[7]===0x84)b.set([1,q[9],this.brightness.get(q[9])??0],8);
      else if(q[7]>=128)throw Error('unexpected fixture getter');
      if(options.status)b[0]=options.status(q);
      if(options.busy&&options.busy(q)){b[0]=1;}
      b[88]=crc(b);
      if(options.damage)options.damage(b,q);
      const prefix=options.prefix?1:0,offset=4,raw=new Uint8Array(90+prefix+offset+3);raw.set(b,offset+prefix);
      return new DataView(raw.buffer,offset,90+prefix);
    },
  });return d;
}

test('exact models and accessible feature descriptor are required before opening',async()=>{
  const {api}=setup();assert.equal(api.filters.length,5);
  for(const pid of [0x005c,0x0060,0x0064,0x0084,0x008c])assert.equal(api.match(fake({pid})),true);
  for(const edit of [d=>d.vendorId=1,d=>d.productId=0x0091,d=>d.collections=[],d=>d.collections[0].usagePage=1,d=>d.collections[0].featureReports[0].items[0].reportCount=89,d=>d.collections[0].featureReports[0].reportId=1]){
    const d=fake();edit(d);assert.equal(api.match(d),false);await assert.rejects(api.connect(d));assert.equal(d.opens,0);
  }
});
test('shared report in a protected collection rejects otherwise valid vendor descriptor',()=>{
  const {api}=setup(),d=fake();d.collections.push({usagePage:1,usage:2,featureReports:[{reportId:0,items:[{reportSize:8,reportCount:90}]}]});assert.equal(api.match(d),false);
});
test('discovery only reads settings and provides truthful colour readback metadata',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);
  assert.equal(s.name,'Razer DeathAdder Elite');assert.equal(s.kind,'razer-feature');assert.equal(s.connected,true);
  assert.deepEqual(plain(s.capabilities.dpi),{min:100,max:16000,step:1});assert.deepEqual(plain(s.capabilities.polling.values),[125,500,1000]);
  assert.equal(s.capabilities.lighting.readback,false);assert.equal(s.capabilities.lighting.brightnessReadback,true);assert.equal(s.capabilities.lighting.persistence,'device');
  assert.equal(s.state.lighting.color,null);assert.equal(s.state.lighting.mode,'unknown');assert.equal(s.state.lighting.mixedBrightness,true);assert.equal(s.state.dpi,800);assert.equal(s.state.polling,1000);
  assert.equal(d.writes.length,0);assert.ok(d.requests.every(b=>b[7]>=128));await s.close();assert.equal(d.opened,false);
});
test('model-specific DPI bounds and lighting zones come from exact PID',async()=>{
  for(const [pid,max,zones] of [[0x005c,16000,2],[0x0060,16000,4],[0x0064,16000,2],[0x0084,20000,2],[0x008c,8500,1]]) {
    const {api}=setup(),d=fake({pid}),s=await api.connect(d);assert.equal(s.capabilities.dpi.max,max);assert.equal(s.capabilities.lighting.zoneCount,zones);
    await assert.rejects(s.write({dpi:max+1}),/range/);assert.equal(d.writes.length,0);await s.close();
  }
});
test('DPI applies equal X/Y and polling changes round-trip through getters',async()=>{
  const {api}=setup(),d=fake({prefix:true}),s=await api.connect(d);const r=await s.write({dpi:1600,polling:500});
  assert.equal(r.dpi,1600);assert.equal(r.dpiY,1600);assert.equal(r.polling,500);
  assert.deepEqual(d.writes[0].slice(5,15),[7,4,5,1,6,64,6,64,0,0]);assert.deepEqual(d.writes[1].slice(5,9),[1,0,5,2]);
  assert.equal(d.requests.at(-1)[7],0x85);await s.close();
});
test('static RGB addresses only model zones and brightness readback must match',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);const r=await s.write({lighting:{color:'#1256Ab',brightness:70}});
  const sets=d.writes.filter(b=>b[6]===15&&b[7]===2);assert.equal(sets.length,2);assert.deepEqual(sets.map(b=>b[9]),[1,4]);
  assert.deepEqual(sets[0].slice(8,17),[1,1,1,0,0,1,18,86,171]);
  assert.equal(r.lighting.color,'#1256ab');assert.equal(r.lighting.brightness,70);assert.equal(r.lighting.verified,false);assert.equal(r.lighting.brightnessVerified,true);assert.equal(r.lighting.mode,'static');
  await s.close();
});
test('all changes validate before a single write and settings are snapshotted',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);
  for(const input of [{dpi:1600,polling:250},{dpi:1600,lighting:{color:'#fff',brightness:50}},{lighting:{color:'#ffffff',brightness:101}},{lighting:{color:'#ffffff',brightness:50,zone:1}},{firmware:1},{},[],{dpi:Infinity}])await assert.rejects(s.write(input));
  let invoked=false;await assert.rejects(s.write({get dpi(){invoked=true;return 1600;}}));assert.equal(invoked,false);
  await assert.rejects(s.write({lighting:{get color(){invoked=true;return '#ffffff';},brightness:50}}));assert.equal(invoked,false);assert.equal(d.writes.length,0);
  const desired={lighting:{color:'#123456',brightness:40}},job=s.write(desired);desired.lighting.color='#ffffff';await job;assert.equal(s.state.lighting.color,'#123456');await s.close();
});
test('unsupported setting reads disable only that capability and do not probe by writing',async()=>{
  const {api}=setup(),d=fake({status:q=>q[6]===15?5:2}),s=await api.connect(d);assert.equal(s.capabilities.lighting,null);assert.ok(s.capabilities.dpi);await assert.rejects(s.write({lighting:{color:'#112233',brightness:50}}));assert.equal(d.writes.length,0);await s.close();
});
test('all unsupported setting reads fail discovery without changing device state',async()=>{
  const {api}=setup(),d=fake({status:q=>q[7]===0x81?2:5});await assert.rejects(api.connect(d),/No editable/);assert.equal(d.writes.length,0);assert.equal(d.opened,false);
});
test('busy replies are re-read without replaying a setting write',async()=>{
  let busy=0;const {api}=setup(),d=fake({busy:q=>q[7]===5&&busy++===0}),s=await api.connect(d);await s.write({dpi:1200});assert.equal(d.writes.length,1);await s.close();
});
test('CRC, transaction, class, command, length and reserved-byte mismatches close discovery',async()=>{
  for(const damage of [b=>b[88]^=1,b=>b[1]=31,b=>{b[6]^=1;b[88]=crc(b);},b=>{b[7]^=1;b[88]=crc(b);},b=>{b[5]++;b[88]=crc(b);},b=>b[89]=1,b=>{b[2]=1;b[88]=crc(b);}]){
    const {api}=setup(),d=fake({damage});await assert.rejects(api.connect(d));assert.equal(d.opened,false);assert.equal(d.writes.length,0);
  }
});
test('write/readback mismatch stops output and rejects queued changes',async()=>{
  const {api}=setup(),d=fake({ignoreWrites:true}),s=await api.connect(d);const a=s.write({dpi:1600}),b=s.write({polling:500});
  const result=await Promise.allSettled([a,b]);assert.ok(result.every(r=>r.status==='rejected'));assert.match(result[0].reason.message,/DPI did not verify.*partial/);assert.equal(d.writes.length,1);assert.equal(s.connected,false);
});
test('brightness mismatch never reports a verified colour or continuing connection',async()=>{
  const {api}=setup(),d=fake({ignoreWrites:true}),s=await api.connect(d);await assert.rejects(s.write({lighting:{color:'#223344',brightness:30}}),/brightness did not verify.*partial/);assert.equal(s.connected,false);assert.equal(s.state.lighting.color,null);
});
test('disconnect while receive is blocked cancels queued output',async()=>{
  const {api,hid}=setup(),d=fake(),s=await api.connect(d);d.receiveFeatureReport=()=>new Promise(()=>{});
  const a=s.write({dpi:1600}),b=s.write({polling:500});await new Promise(r=>setTimeout(r,8));const event=new Event('disconnect');event.device=d;hid.dispatchEvent(event);
  const results=await Promise.allSettled([a,b]);assert.ok(results.every(r=>r.status==='rejected'));assert.equal(d.writes.length,1);assert.equal(s.connected,false);assert.equal(d.opened,false);
});
test('blocked receive times out without sending queued writes',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);d.receiveFeatureReport=()=>new Promise(()=>{});
  const results=await Promise.allSettled([s.write({dpi:1600}),s.write({polling:125})]);assert.ok(results.every(r=>r.status==='rejected'));assert.match(results[0].reason.message,/did not respond/);assert.equal(d.writes.length,1);assert.equal(s.connected,false);
});
test('abort stops connection and rejected open eventually closes without leaking ownership',async()=>{
  const {api}=setup(),d=fake(),controller=new AbortController();controller.abort();await assert.rejects(api.connect(d,{signal:controller.signal}),/cancelled/);assert.equal(d.opens,0);
  const slow=fake({slowOpen:true});await assert.rejects(api.connect(slow),/did not respond/);await new Promise(r=>setTimeout(r,100));assert.equal(slow.opened,false);
});
test('closing cancels waiting work, is idempotent, and reconnect can acquire released ownership',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);await assert.rejects(api.connect(d),/already open/);await s.close();await s.close();const second=await api.connect(d);assert.equal(second.connected,true);await second.close();
});

test('Razer exposes exact static zones and never advertises host effects for persistent commands',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);
  assert.deepEqual(plain(s.capabilities.lighting.zones),[{id:1,name:'Wheel'},{id:4,name:'Logo'}]);assert.equal(s.capabilities.lighting.hostEffects,false);
  const before=d.brightness.get(1);await s.write({lighting:{color:'#123456',brightness:40,zones:[4]}});
  assert.ok(d.writes.every(packet=>packet[9]===4));assert.equal(d.brightness.get(1),before);
  assert.equal(s.state.lighting.zones.find(zone=>zone.id===4).color,'#123456');assert.equal(s.state.lighting.zones.find(zone=>zone.id===1).color,null);
  for(const zones of [[],[2],[4,4],['4']])await assert.rejects(s.write({lighting:{color:'#123456',brightness:50,zones}}));
  await s.close();
});
