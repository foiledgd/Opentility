// HID++ protocol fixtures (not physical-device validation).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const source=readFileSync(join(__dirname,'../app/mouse-hid.js'),'utf8');

function setup({fast=false}={}) {
  const window=new EventTarget(),hid=new EventTarget();
  vm.runInNewContext(source,{window,navigator:{hid},setTimeout:fast?(fn,ms)=>setTimeout(fn,Math.min(ms,30)):setTimeout,clearTimeout,TextDecoder});
  return {api:window.MouseHID,hid,window};
}
function fake(options={}) {
  const d=new EventTarget();
  const reports=[{reportId:16,items:[{reportSize:8,reportCount:6}]},{reportId:17,items:[{reportSize:8,reportCount:19}]}];
  Object.assign(d,{
    vendorId:0x046d,productId:0xc08b,productName:'Fixture mouse',opened:false,
    collections:[{usagePage:0xff00,usage:1,inputReports:reports,outputReports:reports}],
    requests:[],writes:[],dpi:800,polling:1,opens:0,closes:0,control:options.control??0,
    colors:[[0,...Array(10).fill(0)],[1,12,34,56,...Array(7).fill(0)]],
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
      const features={5:1,0x2201:2,0x8060:3,0x1000:options.battery?4:0,0x8070:options.rgb?5:0,...options.features};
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
      else if(f===5&&fn===0) out=[options.zoneCount??2,0,0,0,options.rgbFlags??1];
      else if(f===5&&fn===0x10) out=[options.badZone?9:p[0],0,p[0]+1,options.effectCount??2,0];
      else if(f===5&&fn===0x20) out=[p[0],p[1],0,options.noFixed?3:(options.effectIds?.[p[1]]??p[1]),0,0,0,0];
      else if(f===5&&fn===0xe0) out=[p[0],...(this.colors[p[0]]||[0,...Array(10).fill(0)])];
      else if(f===5&&fn===0x70) out=[this.control];
      else if(f===5&&fn===0x80) {this.writes.push(['control',p[0]]);this.control=p[0];out=p;}
      else if(f===5&&fn===0x30) {
        assert.equal(id,17);assert.equal(b.length,19);assert.equal(p[12],0,'no flash flag');
        this.writes.push(['rgb',p[0],...p.slice(1,12)]);
        if(!options.ignoreRGB)this.colors[p[0]]=p.slice(1,12);
        out=p;
      }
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
  assert.equal(api.filters.length,19);
  assert.equal(s.kind,'hidpp');assert.equal(s.name,'Logitech G502 Hero');
  assert.deepEqual(plain(s.capabilities.dpi),{min:100,max:25600,step:50});
  assert.deepEqual(plain(s.capabilities.polling),{values:[1000,500,250,125]});
  assert.equal(s.capabilities.battery,false);assert.equal(s.capabilities.lighting,null);assert.equal(s.capabilities.buttons,null);
  assert.deepEqual(plain(s.state),{dpi:800,polling:1000,battery:null});
  assert.deepEqual(d.writes,[]);
  assert.ok(d.requests.every(r=>r.id===16&&r.b.length===6));
  assert.deepEqual(d.requests[1].b.slice(0,5),[255,0,10,0,5]);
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
  for(const mutate of [d=>d.vendorId=0x1234,d=>d.productId=0xc52b,d=>d.productId=0xc548,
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


test('RGB discovery reads zones, effect indexes and ownership without changing them',async()=>{
  const {api}=setup(),d=fake({rgb:true}),s=await api.connect(d);
  assert.equal(s.capabilities.lighting.readback,true);
  assert.equal(s.capabilities.lighting.zoneCount,2);
  assert.equal(s.capabilities.lighting.brightnessMethod,'rgb-scale');
  assert.equal(s.capabilities.lighting.persistence,'while-connected');
  assert.equal(s.state.lighting.mode,'device-effect');
  assert.deepEqual(d.writes,[]);
  await s.close();assert.deepEqual(d.writes,[]);
});
test('RGB claims control only on apply, reads every zone, and restores effects plus ownership on close',async()=>{
  for(const control of [0,1]) {
    const {api}=setup(),d=fake({rgb:true,control}),original=plain(d.colors),s=await api.connect(d);
    const result=await s.write({lighting:{color:'#804020',brightness:50}});
    assert.equal(result.lighting.color,'#804020');assert.equal(result.lighting.brightness,50);
    assert.equal(result.lighting.verified,true);assert.equal(result.lighting.active,true);
    assert.deepEqual(d.colors.map(x=>x.slice(0,5)),[[1,64,32,16,0],[1,64,32,16,0]]);
    assert.equal(d.control,1);if(!control)assert.deepEqual(d.writes[0],['control',1]);
    else assert.equal(d.writes.filter(x=>x[0]==='control').length,0);
    const snapshot=s.state;snapshot.lighting.color='#ffffff';assert.equal(s.state.lighting.color,'#804020');
    await s.close();assert.equal(d.control,control);assert.deepEqual(d.colors,original);assert.equal(d.opened,false);
    await s.close();
  }
});
test('RGB fields validate atomically and nested values snapshot before queueing',async()=>{
  const {api}=setup(),d=fake({rgb:true,delay:true}),s=await api.connect(d);
  for(const lighting of [null,{},[],{color:'#ffffff',brightness:101},{color:'#fff',brightness:1},
    {color:'#ffffff',brightness:NaN},{color:'#ffffff',brightness:'1'},
    {color:'#ffffff',brightness:1,mode:'wave'},{get color(){return '#ffffff';},brightness:1}])
    await assert.rejects(s.write({dpi:1600,lighting}));
  assert.deepEqual(d.writes,[]);
  const lighting={color:'#112233',brightness:100};const run=s.write({lighting});lighting.color='#ffffff';
  await run;assert.equal(s.state.lighting.color,'#112233');
  await s.write({lighting:{color:'#abcdef',brightness:0}});
  assert.deepEqual(d.colors[0].slice(1,4),[0,0,0]);assert.equal(s.state.lighting.brightness,0);
  await s.close();
});
test('unreadable, monochrome, malformed, unsupported-effect or short-only RGB stays disabled',async()=>{
  for(const options of [{rgbFlags:0},{rgbFlags:3},{rgbFlags:9},{zoneCount:0},{zoneCount:5},
    {badZone:true},{effectCount:0},{effectCount:17},{noFixed:true},{control:2}]) {
    const {api}=setup(),d=fake({rgb:true,...options}),s=await api.connect(d);
    assert.equal(s.capabilities.lighting,null);assert.ok(s.capabilities.dpi);
    await assert.rejects(s.write({lighting:{color:'#123456',brightness:50}}));
    assert.deepEqual(d.writes,[]);await s.close();
  }
  const {api}=setup(),d=fake({rgb:true});d.collections[0].outputReports=d.collections[0].outputReports.slice(0,1);
  const s=await api.connect(d);assert.equal(s.capabilities.lighting,null);assert.deepEqual(d.writes,[]);await s.close();
});
test('RGB readback mismatch stops output and restores original ownership',async()=>{
  const {api}=setup(),d=fake({rgb:true,ignoreRGB:true}),s=await api.connect(d);
  await assert.rejects(s.write({lighting:{color:'#ffffff',brightness:80}}),/RGB did not verify/);
  assert.equal(s.closed,true);await s.close();assert.equal(d.control,0);assert.equal(d.opened,false);
  await assert.rejects(s.write({dpi:1600}),/disconnected/);
});
test('cancellation after control write restores ownership and does not send the requested RGB',async()=>{
  const {api}=setup(),d=fake({rgb:true}),abort=new AbortController(),s=await api.connect(d,{signal:abort.signal});
  const original=d.sendReport.bind(d);let held,release;
  d.sendReport=async(id,data)=>{
    if(data[1]===5 && (data[2]&0xf0)===0x80 && data[3]===1) {
      d.control=1;held=true;await new Promise(resolve=>{release=resolve;});return;
    }
    return original(id,data);
  };
  const write=s.write({lighting:{color:'#ffffff',brightness:100}});
  while(!held)await new Promise(resolve=>setTimeout(resolve,1));
  abort.abort();await assert.rejects(write,/cancelled/);release();await s.close();
  assert.equal(d.control,0);assert.equal(d.opened,false);
  assert.ok(d.writes.filter(x=>x[0]==='rgb').every(x=>x[2]===0 || x.slice(3,6).join(',')==='12,34,56'));
});
test('failed cleanup rejects instead of claiming original lighting was restored',async()=>{
  const {api}=setup({fast:true}),d=fake({rgb:true}),s=await api.connect(d);
  await s.write({lighting:{color:'#ffffff',brightness:100}});
  const original=d.sendReport.bind(d);
  d.sendReport=async(id,data)=>{if(data[1]===5 && (data[2]&0xf0)===0x30)throw Error('unplugged');return original(id,data);};
  await assert.rejects(s.close(),/Could not restore/);assert.equal(d.control,0);assert.equal(d.opened,false);
});

test('a second-zone failure restores the first zone and original control',async()=>{
  const {api}=setup(),d=fake({rgb:true}),original=plain(d.colors),s=await api.connect(d);
  const send=d.sendReport.bind(d);let rejected=false;
  d.sendReport=async(id,data)=>{
    if(!rejected && data[1]===5 && (data[2]&0xf0)===0x30 && data[3]===1) {
      rejected=true;d.emit([data[2],9],255,5);return;
    }
    return send(id,data);
  };
  await assert.rejects(s.write({lighting:{color:'#00ff00',brightness:100}}),/Changes may be partial/);
  await s.close();assert.deepEqual(d.colors,original);assert.equal(d.control,0);
});

test('pagehide attempts restoration, while an untouched connection sends no settings',async()=>{
  for(const apply of [false,true]) {
    const {api,window}=setup(),d=fake({rgb:true}),original=structuredClone(d.colors),s=await api.connect(d);
    if(apply) await s.write({lighting:{color:'#aabbcc',brightness:60}});
    window.dispatchEvent(new Event('pagehide'));
    assert.equal(s.closed,true);await s.close();
    assert.equal(d.control,0);assert.deepEqual(d.colors,original);assert.equal(d.opened,false);
    if(!apply)assert.deepEqual(d.writes,[]);
    const before=d.writes.length;window.dispatchEvent(new Event('pagehide'));
    await Promise.resolve();assert.equal(d.writes.length,before);
  }
});

test('fixed-colour uses the reported effect index instead of assuming effect ID equals index',async()=>{
  const {api}=setup(),d=fake({rgb:true,effectCount:3,effectIds:[0,3,1]}),original=structuredClone(d.colors),s=await api.connect(d);
  await s.write({lighting:{color:'#123456',brightness:100}});
  assert.ok(d.writes.filter(w=>w[0]==='rgb').every(w=>w[2]===2));
  assert.deepEqual(d.colors.map(c=>c.slice(0,5)),[[2,18,52,86,0],[2,18,52,86,0]]);
  await s.close();assert.deepEqual(d.colors,original);
});

function fakeReceiver(options={}) {
  const d=fake();d.productId=options.productId??0xc539;d.slots=new Map();d.requests=[];
  const definitions=options.slots??[{slot:1,wpid:0x4082,name:'G502 LIGHTSPEED'}];
  for(const definition of definitions) {
    const entry={unit:[0x12,0x34,0x56,definition.slot],kind:2,awake:true,...definition};
    entry.mouse=fake({...definition,drop:undefined,features:{3:6,0x1004:definition.unified?7:0,...definition.features}});
    entry.mouse.emit=(params,feature,address,extra={})=>d.emit(params,feature,address,{...extra,deviceIndex:entry.slot});
    d.slots.set(entry.slot,entry);
  }
  Object.defineProperty(d,'routedWrites',{get:()=>[...d.slots.values()].flatMap(entry=>entry.mouse.writes.map(w=>[entry.slot,...w]))});
  d.sendReport=async(id,data)=>{
    const b=Array.from(data),target=b[0],f=b[1],a=b[2],fn=a&0xf0,p=b.slice(3);d.requests.push({id,b});
    if(target===255) {
      assert.equal(f,0x83,'receiver receives read-only register requests');assert.equal(a,0xb5,'register address has no software-ID');
      let reply;
      if(p[0]===3) reply=[3,1,2,3,4,0,options.maxSlots??Math.max(...d.slots.keys(),1)];
      else if(p[0]>=0x20&&p[0]<=0x25) {
        const entry=d.slots.get(p[0]-0x20+1);
        if(entry)reply=[p[0],0,1,entry.wpid>>8,entry.wpid&255,0,0,entry.kind];
      } else throw Error('Unexpected receiver register');
      if(options.registerNoise && reply)d.emit([p[0]^1,...reply.slice(1)],f,a);
      if(reply)d.emit(reply,f,a);else d.emit([a,2],0x8f,f,{reportId:16});
      return;
    }
    const entry=d.slots.get(target);
    if(!entry||!entry.awake) {
      if(!entry?.drop)d.emit([a,entry?9:8],0x8f,f,{deviceIndex:target,reportId:16});
      return;
    }
    if(f===1&&fn===0) return entry.mouse.emit([new TextEncoder().encode(entry.name||'Mouse').length],f,a);
    if(f===1&&fn===0x10) return entry.mouse.emit(Array.from(new TextEncoder().encode(entry.name||'Mouse').slice(p[0],p[0]+16)),f,a);
    if(f===6&&fn===0) {
      const wpid=entry.identityWpid??entry.wpid;
      return entry.mouse.emit(entry.identityInfo??[1,...entry.unit,0,4,wpid>>8,wpid&255,0,0,0,0],f,a);
    }
    if(f===7&&fn===0) return entry.mouse.emit(entry.batteryCaps??[15,2],f,a);
    if(f===7&&fn===0x10) return entry.mouse.emit(entry.batteryData??[70,4,0,0],f,a);
    const routed=new Uint8Array(data);routed[0]=255;
    await entry.mouse.sendReport(id,routed);
  };
  return d;
}

test('LIGHTSPEED receiver discovery routes reads to the paired mouse and uses its name',async()=>{
  const {api}=setup(),d=fakeReceiver({registerNoise:true}),s=await api.connect(d);
  assert.equal(s.name,'G502 LIGHTSPEED');assert.equal(s.transport,'lightspeed');
  assert.deepEqual(plain(s.receiver),{name:'Logitech LIGHTSPEED receiver',productId:0xc539,slot:1,wirelessProductId:'4082'});
  assert.deepEqual(d.routedWrites,[]);assert.equal(s.state.dpi,800);
  assert.ok(d.requests.some(r=>r.b[0]===255&&r.b[1]===0x83&&r.b[2]===0xb5));
  assert.ok(d.requests.filter(r=>r.b[1]!==0x83).every(r=>r.b[0]===1));
  await s.write({dpi:1600,polling:500});assert.deepEqual(d.routedWrites,[[1,'dpi',1600],[1,'polling',2]]);
  await s.close();assert.equal(d.opened,false);
});
test('only exact LIGHTSPEED receiver IDs and required vendor reports are eligible',async()=>{
  const {api}=setup();
  for(const productId of [0xc539,0xc53a,0xc53d,0xc53f,0xc541,0xc545,0xc547,0xc54d]) assert.equal(api.match(fakeReceiver({productId})),true);
  for(const productId of [0xc52b,0xc532,0xc548,0xc534,0xc550])assert.equal(api.match(fakeReceiver({productId})),false);
  const d=fakeReceiver();d.collections[0].inputReports=d.collections[0].inputReports.slice(1);
  await assert.rejects(api.connect(d),/short HID\+\+/);assert.equal(d.opens,0);
});
test('receiver capacity, pairing kind, nonce, mouse type, WPID and stable identity are mandatory',async()=>{
  for(const options of [{maxSlots:0},{maxSlots:7},{slots:[{slot:1,wpid:0x4082,kind:1}]},
    {slots:[{slot:1,wpid:0x4082,badNonce:true}]},{slots:[{slot:1,wpid:0x4082,type:0}]},
    {slots:[{slot:1,wpid:0x4082,identityWpid:0x4093}]},{slots:[{slot:1,wpid:0x4082,unit:[0,0,0,0]}]},
    {slots:[{slot:1,wpid:0x4082,features:{3:0}}]}]) {
    const {api}=setup(),d=fakeReceiver(options);await assert.rejects(api.connect(d));
    assert.equal(d.opened,false);assert.deepEqual(d.routedWrites,[]);
  }
});
test('multiple mice require an explicit exact-slot choice and route all settings only to that mouse',async()=>{
  const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082,name:'First mouse'},{slot:2,wpid:0x4093,name:'Second mouse'}]});
  let choices;
  const s=await api.connect(d,{selectReceiverMouse:async list=>{choices=list;return 2;}});
  assert.equal(Object.isFrozen(choices),true);assert.equal(Object.isFrozen(choices[0]),true);
  assert.deepEqual(plain(choices),[{slot:1,name:'First mouse',wirelessProductId:'4082'},{slot:2,name:'Second mouse',wirelessProductId:'4093'}]);
  assert.equal(s.name,'Second mouse');await s.write({dpi:1200});assert.deepEqual(d.routedWrites,[[2,'dpi',1200]]);await s.close();
  for(const callback of [undefined,async()=>99,async()=>null,async()=>{throw Error('Cancelled');}]) {
    const d=fakeReceiver({slots:[{slot:1,wpid:0x4082},{slot:2,wpid:0x4093}]});
    await assert.rejects(api.connect(d,{selectReceiverMouse:callback}));assert.equal(d.opened,false);assert.deepEqual(d.routedWrites,[]);
  }
});
test('aborting a pending mouse picker closes the receiver without waiting for the picker',async()=>{
  const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082},{slot:2,wpid:0x4093}]}),abort=new AbortController();
  let entered;const waiting=new Promise(r=>entered=r);
  const connecting=api.connect(d,{signal:abort.signal,selectReceiverMouse:()=>{entered();return new Promise(()=>{});}});
  await waiting;abort.abort();await assert.rejects(connecting,/cancelled/);assert.equal(d.opened,false);assert.deepEqual(d.routedWrites,[]);
});
test('empty, keyboard and sleeping slots are skipped; waking a mouse requires a fresh connection',async()=>{
  const {api}=setup({fast:true}),d=fakeReceiver({maxSlots:4,slots:[{slot:1,wpid:0x4082,awake:false,drop:true},{slot:2,wpid:0x1111,kind:1},{slot:4,wpid:0x4093}]});
  const s=await api.connect(d);assert.equal(s.receiver.slot,4);await s.close();
  d.slots.get(4).awake=false;await assert.rejects(api.connect(d),/No awake/);assert.equal(d.opened,false);
  d.slots.get(1).awake=true;const awake=await api.connect(d);assert.equal(awake.receiver.slot,1);await awake.close();
});
test('wrong-index replies and errors cannot resolve or reject another mouse command',async()=>{
  const {api}=setup(),d=fakeReceiver(),base=d.emit;
  d.emit=function(params,f,a,options={}) {
    const target=options.deviceIndex??255;
    if(target===1) {
      base.call(this,[a,9],0x8f,f,{...options,deviceIndex:2,reportId:16});
      base.call(this,params,f,a,{...options,deviceIndex:2});
      base.call(this,params,f,a^1,{...options,deviceIndex:1});
    }
    base.call(this,params,f,a,options);
  };
  const s=await api.connect(d);await s.write({dpi:1800});assert.equal(s.state.dpi,1800);await s.close();
});
test('a replaced mouse with the same WPID cannot receive writes or previous RGB restoration',async()=>{
  const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082,rgb:true}]}),s=await api.connect(d);
  await s.write({lighting:{color:'#123456',brightness:50}});
  const before=d.routedWrites.length;d.slots.get(1).unit=[9,9,9,9];
  await assert.rejects(s.write({dpi:1600}),/changed/);await assert.rejects(s.close(),/Could not restore/);
  assert.equal(d.routedWrites.length,before);assert.equal(d.opened,false);
});
test('LIGHTSPEED RGB restores verified original effects and ownership to the original child only',async()=>{
  const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082,rgb:true},{slot:2,wpid:0x4093}]}),original=structuredClone(d.slots.get(1).mouse.colors);
  const s=await api.connect(d,{selectReceiverMouse:async()=>1});await s.write({lighting:{color:'#abcdef',brightness:70}});
  await s.close();assert.deepEqual(d.slots.get(1).mouse.colors,original);assert.equal(d.slots.get(1).mouse.control,0);
  assert.ok(d.routedWrites.every(w=>w[0]===1));
});
test('link notifications for other slots are ignored; a selected-slot change stops writes and unsafe cleanup',async()=>{
  const {api}=setup(),d=fakeReceiver(),s=await api.connect(d);
  d.emit([0x40,0x82,0x40],0x41,0x10,{deviceIndex:2,reportId:16});assert.equal(s.closed,false);
  d.emit([0x40,0x82,0x40],0x41,0x10,{deviceIndex:1,reportId:16});assert.equal(s.closed,true);
  await assert.rejects(s.write({dpi:1600}),/disconnected/);await s.close();assert.deepEqual(d.routedWrites,[]);
});
test('sleep while connected stops the session and never falls back to receiver address for mouse writes',async()=>{
  const {api}=setup(),d=fakeReceiver(),s=await api.connect(d);d.slots.get(1).awake=false;
  await assert.rejects(s.write({dpi:1600}),/asleep/);await s.close();assert.deepEqual(d.routedWrites,[]);
  assert.ok(d.requests.filter(r=>r.b[0]===255).every(r=>r.b[1]===0x83&&r.b[2]===0xb5));
});
test('UnifiedBattery uses advertised percentages including zero, and labels coarse values without inventing percentages',async()=>{
  for(const [batteryCaps,batteryData,expected] of [[[15,2],[0,1,0,0],{battery:0,batteryApproximate:false,batteryLevel:'critical',batteryStatus:'discharging'}],
    [[15,1],[84,4,1,1],{battery:null,batteryApproximate:true,batteryLevel:'good',batteryStatus:'charging'}]]) {
    const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082,unified:true,batteryCaps,batteryData}]}),s=await api.connect(d);
    assert.equal(s.capabilities.battery,true);for(const key in expected)assert.equal(s.state[key],expected[key]);await s.close();
  }
  const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082,unified:true,batteryData:[255,4,0,0]}]}),s=await api.connect(d);
  assert.equal(s.capabilities.battery,false);assert.equal(s.state.battery,null);await s.close();
});

test('receiver identity failure during refresh ends the session instead of leaving old controls active',async()=>{
  const {api}=setup(),d=fakeReceiver(),s=await api.connect(d);
  d.slots.get(1).unit=[2,4,6,8];await assert.rejects(s.read(),/changed/);
  assert.equal(s.closed,true);await s.close();assert.deepEqual(d.routedWrites,[]);
});
test('link invalidation during RGB restoration rejects pending cleanup and sends no later ownership or zone writes',async()=>{
  const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082,rgb:true}]}),s=await api.connect(d);
  await s.write({lighting:{color:'#aabbcc',brightness:80}});
  const before=d.routedWrites.length,mouse=d.slots.get(1).mouse,emit=mouse.emit;
  let notified=false;
  mouse.emit=(params,f,a,extra)=>{
    if(!notified&&f===5&&(a&0xf0)===0x30) {
      notified=true;d.emit([0x40,0x82,0x40],0x41,0x10,{deviceIndex:1,reportId:16});
    }
    emit(params,f,a,extra);
  };
  await assert.rejects(s.close(),/Could not restore/);assert.equal(d.opened,false);
  const after=d.routedWrites.slice(before);assert.equal(after.length,1);assert.equal(after[0][1],'rgb');
});
test('short replies at feature indexes 0x40 and 0x41 are not treated as receiver notifications',async()=>{
  for(const featureIndex of [0x40,0x41]) {
    const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082,features:{0x8060:featureIndex}}]}),send=d.sendReport;
    d.sendReport=async function(id,data) {
      if(data[0]===1&&data[1]===featureIndex) {
        this.requests.push({id,b:Array.from(data)});
        const fn=data[2]&0xf0;
        if(fn===0)return this.emit([0x8b],featureIndex,data[2],{deviceIndex:1,reportId:16});
        if(fn===0x10)return this.emit([this.slots.get(1).mouse.polling],featureIndex,data[2],{deviceIndex:1,reportId:16});
        if(fn===0x20){this.slots.get(1).mouse.polling=data[3];return this.emit([data[3]],featureIndex,data[2],{deviceIndex:1,reportId:16});}
      }
      return send.call(this,id,data);
    };
    const s=await api.connect(d);await s.write({polling:500});assert.equal(s.closed,false);assert.equal(s.state.polling,500);await s.close();
  }
});
test('malformed unified battery level masks remain unknown instead of being labelled full',async()=>{
  const {api}=setup(),d=fakeReceiver({slots:[{slot:1,wpid:0x4082,unified:true,batteryCaps:[15,1],batteryData:[80,15,255,0]}]}),s=await api.connect(d);
  assert.equal(s.state.battery,null);assert.equal(s.state.batteryLevel,null);assert.equal(s.state.batteryStatus,'unknown');await s.close();
});

test('verified lighting zones can be edited independently with strict snapshot validation',async()=>{
  const {api}=setup(),d=fake({rgb:true}),s=await api.connect(d),original=structuredClone(d.colors);
  assert.deepEqual(plain(s.capabilities.lighting.zones),[{id:0,name:'Zone 1'},{id:1,name:'Zone 2'}]);assert.equal(s.capabilities.lighting.hostEffects,true);
  for(const ids of [[],[2],[0,0],['0']])await assert.rejects(s.write({dpi:1200,lighting:{color:'#123456',brightness:50,zones:ids}}));
  assert.deepEqual(d.writes,[]);
  const changes={lighting:{color:'#123456',brightness:50,zones:[1]}},job=s.write(changes);changes.lighting.zones[0]=0;
  await job;assert.deepEqual(d.colors[0],original[0]);assert.deepEqual(d.colors[1].slice(0,5),[1,9,26,43,0]);
  assert.equal(s.state.lighting.zones[1].color,'#123456');assert.equal(s.state.lighting.zones[0].mode,'device-effect');
  const state=s.state;state.lighting.zones[1].color='#ffffff';assert.equal(s.state.lighting.zones[1].color,'#123456');await s.close();
});
test('lighting checkpoints capture real effects without writes and restore exact zones plus ownership',async()=>{
  const {api}=setup(),d=fake({rgb:true}),s=await api.connect(d),original=structuredClone(d.colors),checkpoint=await s.captureLighting();
  assert.equal(s.capabilities.lighting.checkpoint,true);assert.deepEqual(d.writes,[]);
  await s.write({lighting:{color:'#abcdef',brightness:64,zones:[0]}});await s.restoreLighting(checkpoint);
  assert.deepEqual(d.colors,original);assert.equal(d.control,0);assert.equal(s.state.lighting.zones[0].mode,'device-effect');await s.close();
});
test('a checkpoint cannot be used for another session or replacement receiver child',async()=>{
  const {api}=setup(),d=fake({rgb:true}),a=await api.connect(d),token=await a.captureLighting();
  const other=fake({rgb:true}),b=await api.connect(other);await assert.rejects(b.restoreLighting(token),/another connection/);assert.deepEqual(other.writes,[]);await a.close();
  const receiver=fakeReceiver({slots:[{slot:1,wpid:0x4082,rgb:true}]}),s=await api.connect(receiver),checkpoint=await s.captureLighting();
  await s.write({lighting:{color:'#ffffff',brightness:30}});const before=receiver.routedWrites.length;receiver.slots.get(1).unit=[1,3,5,7];
  await assert.rejects(s.restoreLighting(checkpoint),/changed/);await assert.rejects(s.close());assert.equal(receiver.routedWrites.length,before);
});
