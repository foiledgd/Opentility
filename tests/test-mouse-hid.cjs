// HID++ protocol fixtures (not physical-device validation).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const source=readFileSync(join(__dirname,'../app/mouse-hid.js'),'utf8');

function setup({fast=false}={}) {
  const window={},hid=new EventTarget();
  vm.runInNewContext(source,{window,navigator:{hid},setTimeout:fast?(fn,ms)=>setTimeout(fn,Math.min(ms,30)):setTimeout,clearTimeout});
  return {api:window.MouseHID,hid};
}
function fake(options={}) {
  const d=new EventTarget();
  const reports=[{reportId:16,items:[{reportSize:8,reportCount:6}]},{reportId:17,items:[{reportSize:8,reportCount:19}]}];
  Object.assign(d,{
    vendorId:0x046d,productId:0xc08b,productName:'Fixture mouse',opened:false,
    collections:[{usagePage:0xff00,usage:1,inputReports:reports,outputReports:reports}],
    requests:[],writes:[],dpi:800,polling:1,opens:0,closes:0,
    async open(){this.opened=true;this.opens++;},
    async close(){this.opened=false;this.closes++;},
    emit(params,feature,address,{deviceIndex=255,reportId=17,offset=4,length}={}) {
      const n=length??(reportId===16?6:19),raw=new Uint8Array(n+offset+3);
      raw.set([deviceIndex,feature,address,...params].slice(0,n),offset);
      const e=new Event('inputreport'); e.reportId=reportId;e.data=new DataView(raw.buffer,offset,n);
      this.dispatchEvent(e);
    },
    async sendReport(id,data){
      const b=Array.from(data),f=b[1],fn=b[2]&0xf0,a=b[2],p=b.slice(3);
      this.requests.push({id,b});
      assert.equal(b[0],255);
      assert.ok((a&15)>0);
      if(options.drop?.(f,fn)) return;
      const features={5:1,0x2201:2,0x8060:3,0x1000:options.battery?4:0,...options.features};
      let out=[];
      if(f===0&&fn===0x10) out=[options.protocol??2,0,options.badNonce?0:p[2]];
      else if(f===0&&fn===0) out=[features[p[0]*256+p[1]]||0,0,0];
      else if(f===1&&fn===0x20) out=[options.type??3];
      else if(f===2&&fn===0) out=[options.sensors??1];
      else if(f===2&&fn===0x10) out=options.dpiList||[0,0,100,0xe0,50,0x64,0];
      else if(f===2&&fn===0x20) out=[0,options.defaultDpi?0:this.dpi>>8,options.defaultDpi?0:this.dpi&255,3,32];
      else if(f===2&&fn===0x30){
        this.writes.push(['dpi',p[1]*256+p[2]]);
        if(!options.ignoreWrites)this.dpi=p[1]*256+p[2];
        out=options.zeroWriteEcho?[0,0,0]:p;
      } else if(f===3&&fn===0) out=[options.rateMask??0x8b];
      else if(f===3&&fn===0x10) out=[this.polling];
      else if(f===3&&fn===0x20){this.writes.push(['polling',p[0]]); if(!options.ignoreWrites)this.polling=p[0];out=p;}
      else if(f===4&&fn===0) out=[67,20,0];
      else throw Error('Unexpected fixture command '+f+':'+fn);
      if(options.error?.(f,fn)){this.emit([a,9],255,f);return;}
      if(options.noise) {
        this.emit([0,0,0],f,a,{deviceIndex:1});
        this.emit([0,0,0],f,a^1);
        this.emit([0,0,0],f,a,{length:5});
        this.emit([0,0,0],f,a,{reportId:19});
      }
      if(options.delay) await new Promise(r=>setTimeout(r,2));
      this.emit(out,f,a);
    },
  });
  return d;
}
const plain=o=>JSON.parse(JSON.stringify(o));

test('known wired mouse uses read-only discovery and exact HID++ report framing',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);
  assert.equal(api.filters.length,11);
  assert.equal(s.kind,'hidpp');assert.equal(s.name,'Logitech G502 Hero');
  assert.deepEqual(plain(s.capabilities.dpi),{min:100,max:25600,step:50});
  assert.deepEqual(plain(s.capabilities.polling),{values:[1000,500,250,125]});
  assert.equal(s.capabilities.battery,false);assert.equal(s.capabilities.lighting,null);assert.equal(s.capabilities.buttons,null);
  assert.deepEqual(plain(s.state),{dpi:800,polling:1000,battery:null});
  assert.deepEqual(d.writes,[]);
  assert.ok(d.requests.every(r=>r.id===16&&r.b.length===6));
  assert.deepEqual(d.requests[1].b.slice(0,5),[255,0,2,0,5]);
  await s.close();assert.equal(d.opened,false);
});
test('DPI and polling changes are individually read back; protocol-v0 zero echo is accepted only after real readback',async()=>{
  const {api}=setup(),d=fake({zeroWriteEcho:true}),s=await api.connect(d);
  const before=d.requests.length;
  assert.deepEqual(plain(await s.write({dpi:1600,polling:500})),{dpi:1600,polling:500,battery:null});
  assert.deepEqual(d.writes,[['dpi',1600],['polling',2]]);
  assert.deepEqual(d.requests.slice(before).map(r=>[r.b[1],r.b[2]&0xf0]),[[2,48],[2,32],[3,32],[3,16]]);
  const state=s.state;state.dpi=9000;assert.equal(s.state.dpi,1600);
  await s.close();
});
test('all fields validate before any write; unsafe or unsupported settings are rejected',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);
  for(const value of [{dpi:99},{dpi:151},{dpi:25650},{dpi:NaN},{dpi:'800'},{dpi:800,polling:4000},{battery:100},{rgb:'#f00'},[],{},null])
    await assert.rejects(s.write(value));
  assert.deepEqual(d.writes,[]); assert.equal(s.closed,false);
  await s.close();
});
test('unknown devices, receivers, shared protected reports and bad lengths are rejected before open',async()=>{
  const {api}=setup();
  for(const mutate of [d=>d.vendorId=0x1234,d=>d.productId=0xc52b,d=>d.productId=0xc539,
    d=>d.productId=0xc31c,d=>d.collections[0].usagePage=1,
    d=>d.collections[0].outputReports=[{reportId:17,items:[{reportSize:8,reportCount:20}]}],
    d=>d.collections[0].inputReports=[],
    d=>d.collections.push({usagePage:1,usage:2,outputReports:[{reportId:16,items:[{reportSize:8,reportCount:6}]}]})]) {
    const d=fake();mutate(d);assert.equal(api.match(d),false);await assert.rejects(api.connect(d));assert.equal(d.opens,0);
  }
});
test('mouse type, protocol version and nonce are mandatory even for known PID',async()=>{
  for(const options of [{protocol:1},{badNonce:true},{type:0},{type:7},{features:{5:0}}]) {
    const {api}=setup(),d=fake(options);await assert.rejects(api.connect(d));assert.equal(d.opened,false);assert.deepEqual(d.writes,[]);
  }
});
test('absent or malformed capabilities stay disabled without pretending a setting is supported',async()=>{
  for(const options of [{features:{0x2201:0,0x8060:0}}, {sensors:2,rateMask:0},
    {dpiList:[0,0,100,0xe0,50,0x64,1],rateMask:0},
    {dpiList:[0,0,100,0,0,0,200],rateMask:0},
    {error:(f)=>f===2||f===3}]) {
    const {api}=setup(),d=fake(options),s=await api.connect(d);
    assert.equal(s.capabilities.dpi,null);assert.equal(s.capabilities.polling,null);
    await assert.rejects(s.write({dpi:800}));assert.deepEqual(d.writes,[]);await s.close();
  }
});
test('explicit DPI values only accept the device list',async()=>{
  const {api}=setup(),d=fake({dpiList:[0,1,144,3,32,6,64]}),s=await api.connect(d);
  assert.deepEqual(plain(s.capabilities.dpi.values),[400,800,1600]);
  await assert.rejects(s.write({dpi:1200}));await s.write({dpi:400});assert.equal(s.state.dpi,400);await s.close();
});
test('long-only interfaces use a 19-byte output payload',async()=>{
  const {api}=setup(),d=fake();d.collections[0].outputReports=d.collections[0].outputReports.slice(1);
  const s=await api.connect(d);assert.ok(d.requests.every(r=>r.id===17&&r.b.length===19));await s.write({dpi:1200});await s.close();
});
test('wrong device, old software ID, malformed length and unrelated reports cannot resolve a request',async()=>{
  const {api}=setup(),d=fake({noise:true}),s=await api.connect(d);
  await s.write({dpi:1800,polling:125});assert.equal(s.state.dpi,1800);assert.equal(s.state.polling,125);await s.close();
});
test('operation queue keeps concurrent writes and readbacks together',async()=>{
  const {api}=setup(),d=fake({delay:true}),s=await api.connect(d);
  const result=await Promise.all([s.write({dpi:1200}),s.write({dpi:2400}),s.read()]);
  assert.deepEqual(result.map(r=>r.dpi),[1200,2400,2400]);await s.close();
});
test('readback mismatch closes the session and prevents subsequent writes',async()=>{
  const {api}=setup(),d=fake({ignoreWrites:true}),s=await api.connect(d);
  await assert.rejects(s.write({dpi:1600,polling:500}),/did not verify/);
  assert.equal(s.closed,true);await assert.rejects(s.write({dpi:1600}),/disconnected/);
  assert.deepEqual(d.writes,[['dpi',1600]]);await s.close();
});
test('timeout closes transport instead of reusing a stale response for another request',async()=>{
  const {api}=setup({fast:true}),d=fake({drop:(f,fn)=>f===2&&fn===32});
  await assert.rejects(api.connect(d),/did not respond/);assert.equal(d.opened,false);assert.deepEqual(d.writes,[]);
});
test('disconnect rejects a pending command, clears listeners and stops queued writes',async()=>{
  const {api,hid}=setup(),d=fake(),s=await api.connect(d);
  d.sendReport=async()=>{};
  const running=s.read(),later=s.write({dpi:1600});
  await Promise.resolve();await Promise.resolve();
  const e=new Event('disconnect');e.device=d;hid.dispatchEvent(e);
  await assert.rejects(running,/disconnected/);await assert.rejects(later,/disconnected/);assert.equal(s.closed,true);await s.close();
});
test('optional battery is read only when feature exists, and data views honor their byte offset',async()=>{
  const {api}=setup(),d=fake({battery:true}),s=await api.connect(d);
  assert.equal(s.capabilities.battery,true);assert.equal(s.state.battery,67);await s.close();
});
test('an owned or already-open interface cannot be connected twice',async()=>{
  const {api}=setup(),d=fake(),s=await api.connect(d);await assert.rejects(api.connect(d),/already open/);await s.close();
});
test('queued writes snapshot own values immediately and ignore inherited fields',async()=>{
  const {api}=setup(),d=fake({delay:true}),s=await api.connect(d);
  const changes={dpi:1200},write=s.write(changes);changes.dpi=2400;
  await write;assert.equal(s.state.dpi,1200);
  const inherited=Object.create({dpi:9999});inherited.polling=500;
  await s.write(inherited);assert.equal(s.state.dpi,1200);assert.equal(s.state.polling,500);
  await assert.rejects(s.write({get dpi(){return 1600;}}),/plain values/);
  await s.close();
});
test('a stalled device close is bounded but retains ownership until it settles',async()=>{
  const {api}=setup({fast:true}),d=fake(),s=await api.connect(d);
  let finish;d.close=()=>new Promise(resolve=>{finish=()=>{d.opened=false;resolve();};});
  await s.close();assert.equal(s.closed,true);await assert.rejects(api.connect(d),/already open/);
  finish();await Promise.resolve();await Promise.resolve();
});
test('DPI zero selects the reported default instead of disabling a valid sensor',async()=>{
  const {api}=setup(),d=fake({defaultDpi:true}),s=await api.connect(d);
  assert.equal(s.state.dpi,800);assert.equal(s.capabilities.dpi.max,25600);await s.close();
});
test('zero or misplaced DPI step markers are not accepted as capabilities',async()=>{
  for(const dpiList of [[0,0,100,0xe0,0,0x64,0],[0,0xe0,50,0,100,0x64,0],[0,0,100,0,200,0xe0,50]]) {
    const {api}=setup(),d=fake({dpiList}),s=await api.connect(d);
    assert.equal(s.capabilities.dpi,null);await assert.rejects(s.write({dpi:800}));await s.close();
  }
});
