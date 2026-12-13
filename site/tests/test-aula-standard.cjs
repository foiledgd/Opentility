// Synthetic W669 report fixtures based on the documented WIN Standard captures.
// No browser, USB device, firmware flashing or physical persistence test.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'../web/aula-standard.js'),'utf8');
function fixture({model='60',identity,high=false,mode=0}={}){
  const ctx=vm.createContext({setTimeout,clearTimeout,Uint8Array,DataView,Promise});ctx.window=ctx;vm.runInContext(code,ctx);
  const listeners=new Set(),raw=new Map(),writes=[];
  const max=high?3400:340,travel=high?2000:200,sensitivity=high?100:10;
  const key=id=>{if(!raw.has(id))raw.set(id,{mode:id===68?mode:0,travel,release:travel,press:sensitivity,lift:sensitivity});return raw.get(id)};
  const light=[8,4,4,200,100,50,10,20,30,3,1,0];
  const d={vendorId:0x2e3c,productId:0xc365,productName:'AULA WIN'+model+' HE',opened:false,ignoreWrites:false,
    collections:[{usagePage:0xff1b,usage:0x91,inputReports:[{reportId:1,items:[{reportCount:63,reportSize:8}]}],outputReports:[{reportId:1,items:[{reportCount:63,reportSize:8}]}]}],
    async open(){this.opened=true},async close(){this.opened=false},
    addEventListener(event,fn){if(event==='inputreport')listeners.add(fn)},removeEventListener(event,fn){listeners.delete(fn)},
    async sendReport(id,b){
      assert.equal(this.opened,true);assert.equal(id,1);assert.equal(b.length,63);
      const r=new Uint8Array(63);r[0]=b[0];
      if(b[0]===13){const value=identity||('W669,34,KB,SI,SI282'+(model==='68'?'8':'5')+'KZHEARGB,V3.17.07');r[4]=value.length;r.set([...value].map(c=>c.charCodeAt(0)),5);}
      else if(b[0]===1){r[4]=17;r[17]=127;r[18]=high?1:0;}
      else if(b[0]===10){r[4]=8;r.set([2,1,0,8,0xa5,0x5a,4,4],5);}
      else if(b[0]===23){writes.push(Array.from(b));r[4]=0;}
      else if(b[0]===7&&b[1]===1){r[4]=12;r.set(light,5);}
      else if(b[0]===7){writes.push(Array.from(b));if(!d.ignoreWrites)light.splice(0,12,...b.slice(5,17));return;}
      else if(b[0]===33&&b[5]===4){r[4]=6;r.set([4,max&255,1,1,max>>8,high?80:8],5);}
      else if(b[0]===33&&b[5]===5){const row=b[6],col=b[7],k=key(row*22+col);r[4]=12;r[5]=5;r.set([k.mode,k.travel&255,k.release&255,k.press&255,k.lift&255,k.travel>>8,k.release>>8,k.press>>8,k.lift>>8,row,col],6);}
      else if(b[0]===33&&[0,12,13].includes(b[5])){
        writes.push(Array.from(b));
        if(!d.ignoreWrites)for(let col=0;col<22;col++)for(let row=0;row<6;row++)if(b[6+col]&(1<<row))Object.assign(key(row*22+col),{mode:b[5],travel:b[28]+256*b[32],release:b[29]+256*b[33],press:b[30]+256*b[34],lift:b[31]+256*b[35]});
        return;
      }else throw Error('Unexpected command '+[...b].slice(0,8));
      queueMicrotask(()=>{for(const fn of listeners)fn({device:d,reportId:1,data:new DataView(r.buffer)})});
    }
  };
  return {api:ctx.AulaStandard,device:d,raw,key,writes,light,listeners};
}
async function connect(f){const source=await f.api.open(f.device);await source.inspect();return source;}
test('Standard model descriptor and firmware identity must both match, without settings writes on connect',async()=>{
  for(const model of ['60','68']){
    const f=fixture({model}),s=await connect(f);
    assert.equal(s.board.name,'AULA WIN'+model+' HE');assert.equal(s.aula.snapshot.keys.length,model==='60'?61:68);
    assert.equal(s.aula.capabilities.act,true);assert.equal(s.aula.capabilities.rapid,true);assert.equal(s.aula.capabilities.rgb,true);
    assert.equal(s.aula.capabilities.snap,false);assert.equal(s.travelAvailable,false);assert.equal(f.writes.length,0);
    const fn=s.aula.snapshot.keys.find(k=>k.code==='Fn');assert.equal(fn.editable,false);
    await s.close();assert.equal(f.device.opened,false);assert.equal(f.listeners.size,0);
  }
  const f=fixture();f.device.collections[0].outputReports[0].items[0].reportCount=64;
  assert.equal(f.api.matches(f.device),false);await assert.rejects(f.api.open(f.device),/not a supported/);
});
test('Standard rejects an unknown firmware identity even when product name and USB IDs look right',async()=>{
  const f=fixture({identity:'W669,34,KB,SI,SI9999KZHEARGB,V3.17.07'});
  await assert.rejects(connect(f),/not a verified/);assert.equal(f.device.opened,false);assert.equal(f.writes.length,0);
});
test('Per-key actuation and independent Rapid Trigger values use the physical matrix bit and read back',async()=>{
  const f=fixture(),s=await connect(f),key=s.aula.snapshot.keys.find(k=>k.code==='KeyA');
  await s.aula.setKeys([key.id],{actuation:0.4,rt:{enabled:true,press:0.1,release:0.2}});
  const p=f.writes[0];assert.equal(p[0],33);assert.equal(p[5],13);assert.equal(p[8],8);
  assert.equal(p.slice(6,28).reduce((a,b)=>a+Number(b!==0),0),1);
  assert.deepEqual(p.slice(28,36),[40,40,10,20,0,0,0,0]);
  const got=s.aula.snapshot.keys.find(k=>k.id===key.id);assert.equal(got.actuation,0.4);assert.equal(got.rt.release,0.2);
  assert.equal(f.raw.get(key.id).release,40);await s.close();
});
test('High precision units are read from the controller instead of inferred from its name',async()=>{
  const f=fixture({high:true}),s=await connect(f),key=s.aula.snapshot.keys.find(k=>k.code==='KeyA');
  assert.equal(s.aula.snapshot.limits.actuation.step,0.001);
  await s.aula.setKeys([key.id],{actuation:0.405});
  assert.equal(f.raw.get(key.id).travel,405);assert.equal(s.aula.snapshot.keys.find(k=>k.id===key.id).actuation,0.405);
  await s.close();
});
test('Fn, unknown modes and out-of-range fields cannot be written',async()=>{
  const f=fixture({mode:7}),s=await connect(f),snap=s.aula.snapshot;
  assert.equal(snap.keys.find(k=>k.code==='KeyA').editable,false);
  await assert.rejects(s.aula.setKeys([s.board.codes.Fn],{actuation:1}),/cannot be edited/);
  await assert.rejects(s.aula.setKeys([68],{actuation:1}),/cannot be edited/);
  await assert.rejects(s.aula.setKeys([69],{actuation:9}),/outside/);
  await assert.rejects(s.aula.setKeys([69],{top:0.1}),/Unsupported/);
  assert.equal(f.writes.length,0);await s.close();
});
test('Lighting edits preserve secondary colour and direction, then verify the entire payload',async()=>{
  const f=fixture(),s=await connect(f);
  await s.aula.setLighting({rgb:[1,2,3],rainbow:false});
  assert.deepEqual(f.light,[8,4,4,1,2,3,10,20,30,3,0,0]);
  assert.deepEqual(Array.from(s.aula.snapshot.lighting.rgb),[1,2,3]);
  await assert.rejects(s.aula.setLighting({effect:255}),/supported/);
  assert.deepEqual(f.writes.map(p=>p[0]),[23,7]);
  assert.deepEqual(f.writes[0].slice(0,7),[23,0,0,0,2,0,0]);
  await assert.rejects(s.aula.setLighting({on:false}),/Invalid/);
  assert.equal(f.writes.length,2);await s.close();
});
test('A failed read-back stops later writes and preserves the last verified snapshot',async()=>{
  const f=fixture(),s=await connect(f);f.device.ignoreWrites=true;
  await assert.rejects(s.aula.setKeys([68],{actuation:0.5}),/could not be verified/);
  assert.equal(s.aula.snapshot.keys.find(k=>k.id===68).actuation,2);
  const count=f.writes.length;
  await assert.rejects(s.aula.setLighting({brightness:2}),/Reconnect/);
  assert.equal(f.writes.length,count);await s.close();
});
test('Closing a source prevents queued or subsequent settings writes',async()=>{
  const f=fixture(),s=await connect(f);await s.close();
  await assert.rejects(s.aula.setKeys([68],{actuation:1}),/disconnected/i);
  assert.equal(f.writes.length,0);
});

test('Manual inspection refreshes external changes without applying any settings',async()=>{
  const f=fixture(),s=await connect(f);
  Object.assign(f.key(68),{travel:75,release:75});f.light[1]=2;
  await s.inspect();
  assert.equal(s.aula.snapshot.keys.find(k=>k.id===68).actuation,0.75);
  assert.equal(s.aula.snapshot.lighting.brightness,2);assert.equal(f.writes.length,0);
  f.light[1]=99;await assert.rejects(s.inspect(),/Unsupported lighting/);
  assert.equal(s.aula.capabilities.act,false);assert.equal(s.aula.capabilities.rgb,false);
  await s.close();
});
