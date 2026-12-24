/* Offline protocol tests for app/device.js. Run with node --test tests/test-device.cjs.
   Buffered in-memory HID simulation only. Never opens a USB port. */
const {test} = require('node:test');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {join} = require('node:path');
const source = ['boards.js','r68-side-light.js','device.js'].map(n=>fs.readFileSync(join(__dirname,'../web',n),'utf8')).join('\n');

function mock(id = 2270, revision = 0x303, moved = false, preferences = new Map(), precisionFactor = revision>=0x500?2:1) {
  const board = {
    id, revision, macroBlockReads: revision===0x504 && [2270,2472,2902].includes(id), slot:1, rate:3, led:[1, 2, 4, 7, 42, 144, 241], sideLed:[4,2,3,1,88,99,11], map:Buffer.alloc(512),
    writes:[], reads:[], pending:null, shifted:false, options:{}, kbOption:[1,2,0,2,0],
    vendorId:0x3151, productId:[2370,2901].includes(id)?0x502f:0x502d, productName:' X68HE ', opened:false,
    collections:[{usagePage:65535, usage:2,
      featureReports:[{reportId:0, items:[{reportCount:64,reportSize:8}]}]}],
    cols:{5:Buffer.alloc(128),7:Buffer.alloc(128),9:Buffer.alloc(128).fill(255),10:Buffer.alloc(512)},
    layers:Array.from({length:3},()=>Buffer.alloc(512)),
    fn:Buffer.alloc(512), colors:Buffer.alloc(384), macros:Array.from({length:16},()=>Buffer.alloc(256)),
    open:async function(){ this.opened=true; },
    close:async function(){this.opened=false;},
    async sendFeatureReport(reportId, b) {
      assert.equal(this.opened,true);
      assert.equal(reportId,0);
      assert.equal(b.length,64);
      assert.equal(this.pending,null,'HID requests cannot interleave');
      const [op, arg, cmd, page, last] = b;
      const n = op === 7 || op === 8 ? 9 : 8;
      assert.equal(b.slice(0,n).reduce((acc,x)=>acc+x,0) % 256,255,'header checksum');
      if (op < 128) this.writes.push([...b]); else this.reads.push([...b]);
      const reply = Buffer.alloc(64);
      reply[0]=op;
      if (op===0x8f) {
        reply.writeUInt32LE(this.id,1); reply.writeUInt16LE(this.revision,7);
        if (this.corruptId) this.id++;
      } else if (op===0xe6) {
        if (this.features) reply.set(this.features,1);
      } else if (op===0x80) reply.writeUInt16LE(this.radioVersion || 0,1);
      else if (op===0x84) reply[1]=this.slot;
      else if (op===0x83) reply[2]=this.rate;
      else if (op===0x87) reply.set(this.led,1);
      else if (op===0x88) {
        if (this.sideUnavailable) throw new DOMException("Side lights unavailable", "NetworkError");
        reply.set(this.sideLed,1);
      }
      else if (op===0x89) {
        if (this.optionReplyMode) {
          reply.set(b);
          if (this.optionReplyMode!=='echo') reply.set(this.kbOption,1);
          if (this.optionReplyMode==='stale') reply[7]=0x76;
          if (this.optionReplyMode==='partial') reply[5]=b[5];
        }
        else if (this.kbOption) reply.set(this.kbOption,1);
        else reply.set(b);
      } else if (op===0x09) {
        assert.equal(b[6],0);
        if (!this.ignoreWrite) this.kbOption=Array.from(b.slice(1,6));
        return;
      }
      else if (op===4) {
        assert.ok(arg<4);
        if (!this.ignoreWrite) this.slot=arg;
        return;
      } else if (op===0x8a) {
        assert.equal(arg,this.slot); assert.equal(cmd,255); assert.ok(page < 8); assert.ok(b[4]<=3);
        const layer=b[4]?this.layers[b[4]-1]:this.map;
        layer.copy(reply,0,page*64,page*64+64);
      } else if (op===0x90) {
        assert.equal(cmd,this.slot); assert.equal(page,255); assert.ok(last < 8);
        this.fn.copy(reply,0,last*64,last*64+64);
      } else if (op===0x8c) {
        assert.equal(arg,0); assert.equal(cmd,255); assert.ok(page < 6);
        this.colors.copy(reply,0,page*64,page*64+64);
      } else if (op===0x8b) {
        const idx=this.revision===0x303||this.macroBlockReads?arg:arg/2;
        assert.ok(Number.isInteger(idx)&&idx<16&&cmd<4);
        this.macros[idx].copy(reply,0,cmd*64,cmd*64+64);
      } else if (op===0x10) {
        assert.equal(arg,0);assert.equal(cmd,this.slot);assert.ok(page<128);
        if(!this.ignoreWrite)this.fn.set(b.slice(8,12),page*4);
        return;
      } else if (op===0x0c) {
        assert.equal(arg,0);assert.equal(cmd,255);assert.ok(page<7);
        assert.equal(last,page===6?42:56);assert.equal(b[5],+(page===6));
        if(!this.ignoreWrite)this.colors.set(b.slice(8,8+last),page*56);
        return;
      } else if (op===0x0b) {
        assert.equal(arg%2,0);assert.ok(arg<16&&cmd<5);assert.equal(page,56);
        if(!this.ignoreWrite)this.macros[arg/2].set(b.slice(8,8+Math.min(56,256-56*cmd)),cmd*56);
        return;
      } else if (op===0xe5) {
        const table=this.cols[arg];
        assert.equal(cmd,1); assert.ok(page < table.length/64);
        table.copy(reply,0,page*64,page*64+64);
        if (arg===254 && this.echoPages>0) {
          reply.set(b); this.echoPages--;
        }
        if (this.unstable && page===0) reply[0]=(this.reads.length & 4) > 0 ? 99 : 0;
      } else if (op===0x65) {
        this.staging ??= Object.fromEntries(Object.entries(this.cols).map(([k,v])=>[k,Buffer.from(v)]));
        const table=this.staging[arg];
        assert.ok([0,1,2,3,4,5,6,7,8,9,251,252].includes(arg));
        if (arg===251 || arg===252) {
          assert.equal(cmd,0);
          assert.ok(b.slice(9).every(x=>x===0));
          if (arg===252) assert.equal(last,1);
          else assert.ok(this.revision>=0x400);
        }
        if (arg===8) {
          assert.equal(cmd,0);assert.ok(page<128);
          for(let j=0;j<4;j++) if(!this.ignoreWrite)this.staging[10][128*j+page]=b[8+j];
        } else if (cmd === 0) {
          assert.ok(page<128);
          const width=[5,7,9,251,252].includes(arg) ? 1 : 2;
          if (!this.ignoreWrite) table.set(b.slice(8,8+width),width*page);
        } else {
          assert.equal(cmd,1);
          assert.ok(page < Math.ceil(table.length/56));
          if (last) assert.equal(page+1,Math.ceil(table.length/56));
          if (!this.ignoreWrite) table.set(b.slice(8,8+Math.min(56,table.length-56*page)),56*page);
        }
        if (last) { this.cols=this.staging; this.staging=null; }
        return;
      } else if (op===0x0a) {
        assert.equal(arg,this.slot); assert.ok(cmd<128); assert.notEqual(cmd,moved?65:59);
        assert.deepEqual(Array.from(b.slice(3,6)),[0,0,1]); assert.ok(b[6]<=3);
        const layer=b[6]?this.layers[b[6]-1]:this.map;
        if (!this.ignoreWrite) layer.set(b.slice(8,12),cmd*4);
        return;
      } else if (op===0x07) {
        if (!this.ignoreWrite) this.led=Array.from(b.slice(1,8)); return;
      } else if (op===0x08) {
        if (!this.ignoreWrite && !this.ignoreSideWrite) this.sideLed=Array.from(b.slice(1,8)); return;
      } else if (op===0x03) {
        assert.equal(arg,0); assert.ok(cmd<7);
        if (!this.ignoreWrite) this.rate=cmd;
      } else assert.fail('Unexpected command '+op);
      this.pending=reply;
    },
    async receiveFeatureReport(id) {
      assert.equal(id,0); assert.ok(this.pending);
      const reply=this.pending; this.pending=null;
      const view=Buffer.alloc(70);
      reply.copy(view,3);
      if (this.short) return new DataView(view.buffer,3,63);
      this.shifted=!this.shifted;
      return new DataView(view.buffer,this.shifted ? 2 : 3,this.shifted ? 65 : 64);
    }
  };
  const rows=[
    [41,30,31,32,33,34,35,36,37,38,39,45,46,42,76],
    [43,20,26,8,21,23,28,24,12,18,19,47,48,49,75],
    [57,4,22,7,9,10,11,13,14,15,51,52,0,40,78],
    [225,0,29,27,6,25,5,17,16,54,55,56,229,82],
    moved ? [224,227,226,0,0,0,44,0,0,0,-1,228,80,81,79] : [224,0,227,226,0,0,44,0,0,-1,228,0,80,81,79]
  ];
  rows.forEach((row,r)=>row.forEach((hid,c)=>{
    if (!hid) return;
    const slot=1+6*c+r;
    board.map.set(hid===-1 ? [10,1,0,0]:[0,0,hid,0],slot*4);
  }));
  const scale = precisionFactor;
  board.cols[251]=Buffer.alloc(128).fill(Math.min(30*scale,255));
  board.cols[252]=Buffer.alloc(128);
  board.cols[251][127]=255;
  board.cols[252][127]=255;
  for (const [op,value] of [[0,200],[1,280],[2,50],[3,50],[4,50],[6,30],[254,0]]) {
    board.cols[op]=Buffer.alloc(256);
    for (let i=0;i<128;i++) board.cols[op].writeUInt16LE(value * scale,2*i);
    // Vary the unused slots, including the last two on the last page.
    if (op!==254) for (const idx of [0,6,12,126,127]) board.cols[op].writeUInt16LE(0xab00+idx,2*idx);
  }
  board.cols[254].writeUInt16LE(127*scale,(moved?11:17)*2);
  board.cols[7][14]=7; board.cols[7][20]=7; board.cols[7][126]=123;
  board.cols[9][14]=20; board.cols[9][20]=14;
  const window = {};
  const navigator={hid:{
    getDevices:async()=>board.authorized||[],
    requestDevice:async options=>{ board.options=options; return board.cancel ? [] : board.choices || [board]; }
  }};
  const extras=fs.readFileSync(join(__dirname,'../web/extras.js'),'utf8');
  const localStorage={getItem:key=>preferences.get(key)||null,setItem:(key,value)=>{if(board.blockPreferenceStorage)throw Error('quota');preferences.set(key,value);}};
  vm.runInNewContext(source+'\n'+extras,{window,navigator,localStorage,DOMException,DataView,Uint8Array,structuredClone,
    setTimeout:(fn,ms)=>ms===5000 ? setTimeout(fn,ms) : queueMicrotask(fn), clearTimeout});
  return {board, window, navigator, preferences, X68Boards:window.X68Boards, X68Device:window.X68Device, X68Extras:window.X68Extras, choose:()=>window.X68Device.choose()};
}

for (const [id,version,moved] of [[2270,0x303,false],[2472,0x411,false],[2902,0x504,true],[2902,0x505,false],[2370,0x411,false],[2901,0x505,true]]) {
  test('round trip '+id+' '+version.toString(16)+' moved='+moved,async()=>{
    const {board, choose}=mock(id,version,moved);
    const raw=structuredClone(board.cols);
    const device=await choose();
    assert.equal(device.name,'X68HE'); assert.equal(device.device,board);
    const snap=await device.read();
    assert.equal(board.writes.length,0); assert.equal(device.deviceId,id);
    assert.equal(device.firmware,'V'+version.toString(16));
    assert.equal(snap.map.length,128); assert.equal(snap.act.length,128);
    assert.equal(snap.map[59][0],10); assert.equal(snap.map[17][2],227);
    assert.equal(snap.map[23][2],226); assert.equal(snap.map[65][2],228);
    assert.equal(snap.act[14],200); assert.equal(snap.dead[14],30); assert.equal(snap.mode[14],7);
    assert.equal(snap.rate,1000); assert.equal(snap.slot,1);
    assert.equal((await device.travel())[17],127);
    assert.equal((await device.travelByCode()).MetaLeft,127);
    const target=structuredClone(snap), scale=version>=0x500?2:1;
    target.act[17]=20; target.rel[17]=10; target.dead[17]=5;
    target.press[17]=1/scale; target.lift[17]=80; target.mode[14]|=128;
    target.map[23]=[0,0,61,0]; target.rate=8000;
    target.light={effect:2,speed:4,bright:1,option:0,rainbow:true,rgb:[7,170,255]};
    const logs=[];
    const [changed,travel]=await Promise.all([device.apply(snap,target,t=>logs.push(t)),device.travel()]);
    assert.equal(travel[17],127);
    assert.equal(logs.at(-1),'Verifying keyboard…');
    assert.deepEqual(structuredClone(changed),target);
    assert.equal(board.cols[0].readUInt16LE((moved?11:17)*2),20*scale);
    assert.equal(board.cols[2].readUInt16LE((moved?11:17)*2),1);
    const settings=board.writes.filter(b=>b[0]===0x65);
    assert.equal(settings.length,6);
    assert.ok(settings.every(b=>b[2]===0));
    assert.deepEqual(settings.map(b=>b[4]),[0,0,0,0,0,1]);
    assert.equal(board.cols[7][14],135); assert.equal(board.map[(moved?17:23)*4+2],61);
    assert.equal(board.rate,0); assert.deepEqual(board.led,[2,0,1,8,7,170,255]);
    for(const op of [0,1,2,3,6,7]) assert.deepEqual(new Uint8Array(board.cols[op].slice(-4)),raw[op].slice(-4));
    const restored=await device.apply(changed,snap);
    assert.deepEqual(structuredClone(restored),structuredClone(snap));
    assert.deepEqual(structuredClone(board.cols),raw);
    const count=board.writes.length;
    await device.apply(snap,snap); assert.equal(board.writes.length,count);
    await device.close(); assert.equal(board.opened,false);
    await assert.rejects(device.read(),/disconnected/);
  });
}
test('invalid and cancelled chooser',async()=>{
  const {board,choose}=mock(); board.cancel=true;
  await assert.rejects(choose(),{name:'AbortError'});
  board.cancel=false; board.collections[0].featureReports[0].items[0].reportCount=63;
  await assert.rejects(choose(),/64-byte/); assert.equal(board.opened,false);
});
test('unknown hardware, unsupported scale and conflicting replies cannot write',async()=>{
  for (const changes of [{id:123},{id:65536+2270},{revision:0x205},{revision:0x601},{corruptId:true},{short:true},{unstable:true}]) {
    const {board,choose}=mock(); Object.assign(board,changes);
    const d=await choose(); await assert.rejects(d.read());
    await assert.rejects(d.travel()); assert.equal(board.writes.length,0);
  }
});
test('bad layout or reserved edits cannot write',async()=>{
  const {board,choose}=mock(); const d=await choose(); const s=await d.read();
  for(const edit of [
    b=>b.act[0]=100, b=>b.map[59]=[0,0,4,0], b=>b.light.rgb[1]=256,
    b=>b.mode[14]=128, b=>b.rel[14]=0, b=>b.rate=81,
    b=>b.map[17]=[9,1,20,0], b=>b.map[14]=[0,0,1,0], b=>b.press[14]=0.5,
    b=>b.act[14]=10, b=>b.dead[14]=200, b=>b.lift[14]=201,
    b=>b.slot=2, b=>b.map.pop(), b=>b.press[14]=NaN
  ]) {
    const b=structuredClone(s); edit(b);
    await assert.rejects(d.apply(s,b));
  }
  board.map.fill(0); await assert.rejects(d.read());
  assert.equal(board.writes.length,0);
});
test('stale snapshot and device change are caught during preflight',async()=>{
  const {board,choose}=mock(); const d=await choose(); const s=await d.read();
  const b=structuredClone(s); b.rate=8000;
  board.rate=1; await assert.rejects(d.apply(s,b),/Settings changed/);
  board.rate=3; board.id=2472;
  await assert.rejects(d.apply(s,b),/identity changed/); assert.equal(board.writes.length,0);
});
test('ignored write fails readback and retry is serialized',async()=>{
  const {board,choose}=mock(); const d=await choose(); const s=await d.read();
  const b=structuredClone(s); b.lift[14]=80;
  board.ignoreWrite=true;
  await assert.rejects(d.apply(s,b),/partial/);
  assert.ok(board.writes.every(b=>b[0]===0x65 && b[1]===3));
  board.ignoreWrite=false;
  const first=d.apply(s,b); b.lift[14]=99;
  assert.equal((await first).lift[14],80);
  await assert.rejects(d.apply(s,b),/Settings changed/);
});
test('multi-key writes preserve reserved cells and commit once, including V5 fractions',async()=>{
  const {board,choose}=mock(2902,0x503,true);
  const d=await choose(); const s=await d.read(); const b=structuredClone(s);
  for (const i of [1,7,13,19,25,31,37,43,49,55,61,67,73,79,85,17,23,59,65,89]) {
    b.act[i]=150.5; b.rel[i]=100.5; b.mode[i]|=128;
  }
  const result=await d.apply(s,b);
  assert.deepEqual(structuredClone(result),b);
  assert.equal(board.writes.length,13);
  assert.equal(board.writes.filter(p=>p[4]).length,1);
  assert.ok(board.writes.every(p=>p[0]===0x65 && p[2]===1));
  assert.equal(board.writes.at(-1)[4],1);
  assert.equal(board.cols[7][126],123);
  assert.equal(board.cols[0].readUInt16LE(252),0xab7e);
  await d.close();
  const reconnect=await choose(); const now=await reconnect.read();
  await assert.rejects(reconnect.apply(now,s),/release point/);
  const restored=await reconnect.apply(now,s,undefined,{restore:true});
  assert.deepEqual(structuredClone(restored),structuredClone(s));
});
test('app model presets round-trip without changing unselected keys',async()=>{
  const {board,choose,X68Device,X68Extras}=mock(2902,0x505,true);
  const d=await choose();
  const model=fs.readFileSync(join(__dirname,'../web/model.js'),'utf8');
  const app=vm.createContext({matchMedia:()=>({matches:false}),structuredClone,localStorage:{getItem:()=>null},crypto,devInput:d,X68Device,X68Extras});
  vm.runInContext(model+'\ndev=devInput',app);
  app.pack=JSON.parse(fs.readFileSync(join(__dirname,'fixture.json'),'utf8'));
  const imported=vm.runInContext('profiles.push(safeProfile(pack.profile)); profiles.at(-1).id',app);
  for (const profile of ['default',imported,'fps','typing']) {
    const before=await d.read();
    app.data=structuredClone(before); app.profile=profile;
    const next=structuredClone(vm.runInContext('base=data;current=profile;state()',app));
    const confirmed=await d.apply(before,next);
    assert.deepEqual(structuredClone(confirmed),next);
    if (profile==='default') assert.deepEqual(next,structuredClone(before));
    if (profile===imported) {
      assert.equal(confirmed.act[82],25); assert.equal(confirmed.rel[82],10); assert.equal(confirmed.mode[82],128);
      assert.equal(confirmed.lift[82],65); assert.equal(confirmed.press[82],40);
      assert.equal(confirmed.rate,8000); assert.equal(confirmed.mode[14],7);
      assert.ok(board.writes.filter(p=>p[0]===0x65).every(p=>p[2]===0 && p[3]===82));
    }
  }
});
test('SOCD pairs on moved modifiers, implicit unpairing, RT preservation and slot guard',async()=>{
  const {board,choose,X68Device}=mock(2902,0x505,true);
  const d=await choose();
  let s=await d.read();
  assert.equal(s.snap[14],20);
  const b=structuredClone(s);
  b.mode[17]=128;
  X68Device.setAdvanced(b,17,{kind:7,partner:23});
  assert.equal(b.mode[17],135);
  s=await d.apply(s,b,null,{live:true});
  assert.equal(board.cols[9][11],17); assert.equal(board.cols[9][17],11);
  assert.equal(board.cols[7][11],135); assert.equal(board.cols[7][17],7);
  assert.equal(board.writes.filter(p=>p[0]===0x65&&p[4]).length,1);
  const paired=structuredClone(s);
  X68Device.setAdvanced(paired,17,{kind:7,partner:14});
  assert.equal(paired.snap[23],255); assert.equal(paired.snap[20],255);
  s=await d.apply(s,paired,null,{live:true});
  const unpair=structuredClone(s);X68Device.setAdvanced(unpair,14,{kind:0});
  s=await d.apply(s,unpair,null,{live:true});
  assert.equal(s.mode[17],128); assert.equal(s.mode[14],0); assert.equal(board.cols[9][11],255);
  const count=board.writes.length;
  assert.throws(()=>X68Device.setAdvanced(s,59,{kind:4}),/supported/);
  assert.throws(()=>X68Device.setAdvanced(s,14,{kind:7,partner:14}),/different/);
  assert.throws(()=>X68Device.setAdvanced(s,9,{kind:7,partner:59}),/protected/);
  const invalid=structuredClone(s); invalid.mode[9]=7; invalid.snap[9]=14;
  await assert.rejects(d.apply(s,invalid),/both sides/);
  assert.equal(board.writes.length,count);
});
test('DKS, Mod Tap, toggle, snap and native restoration use the documented sub-layers',async()=>{
  const {board,choose,X68Device}=mock(2902,0x505,true);
  const d=await choose();
  const s=await d.read(); const t=structuredClone(s);
  const maps=[[0,0,5,0],[0,0,6,0],[0,0,7,0],[0,0,8,0]];
  const actions=[11,4,16,64];
  X68Device.setAdvanced(t,17,{kind:2,first:75.5,second:250.5,maps,actions});
  X68Device.setAdvanced(t,23,{kind:3,ms:230,hold:[0,0,224,0],tap:[0,0,9,0]});
  X68Device.setAdvanced(t,65,{kind:4});
  X68Device.setAdvanced(t,45,{kind:5});
  const result=await d.apply(s,t,null,{live:true});
  assert.deepEqual(structuredClone(result),structuredClone(t));
  assert.equal(board.cols[4].readUInt16LE(22),151);
  assert.equal(board.cols[0].readUInt16LE(22),501);
  assert.equal(board.cols[7][11],2); assert.equal(board.cols[7][17],3);
  assert.equal(board.cols[7][71],4); assert.equal(board.cols[7][45],5);
  assert.equal(board.cols[5][17],23);
  assert.equal(board.map[17*4+2],224); assert.equal(board.layers[0][17*4+2],9);
  for(let j=0;j<4;j++){
    assert.equal(board.cols[10][128*j+11],actions[j]);
    assert.equal((j?board.layers[j-1]:board.map)[11*4+2],maps[j][2]);
  }
  assert.ok(board.writes.filter(b=>b[0]===0x65&&b[1]===8).every(p=>p[2]===0));
  const reset=structuredClone(result);
  X68Device.setAdvanced(reset,17,{kind:0});X68Device.setAdvanced(reset,23,{kind:0});
  assert.deepEqual(Array.from(reset.map[17]),[0,0,227,0]);
  assert.deepEqual(Array.from(reset.map[23]),[0,0,226,0]);
  const cleared=await d.apply(result,reset,null,{live:true});
  assert.equal(cleared.mode[17],0); assert.equal(cleared.mode[23],0);
  const restored=await d.apply(cleared,s,null,{restore:true});
  assert.deepEqual(structuredClone(restored),structuredClone(s));
  assert.equal(board.writes.some(b=>b[0]===0x65&&b[1]===251),false);
});
test('advanced capabilities absent: no speculative writes and basic tuning still works',async()=>{
  const {board,choose,X68Device}=mock();
  board.cols[5]=null;board.cols[4]=null;board.cols[9]=null;board.layers[1]=null;
  const d=await choose(); const s=await d.read();
  assert.equal(s.mt,null);assert.equal(s.dks,null);assert.equal(s.layers,null);assert.equal(s.snap,null);
  assert.throws(()=>X68Device.setAdvanced(s,9,{kind:7,partner:21}),/pair settings/);
  assert.throws(()=>X68Device.setAdvanced(s,9,{kind:2}),/DKS/);
  assert.throws(()=>X68Device.setAdvanced(s,9,{kind:3}),/Mod Tap/);
  assert.equal(board.writes.length,0);
  board.ignoreWrite=false;
  const copy=structuredClone(s);
  copy.rate=2000;
  assert.equal((await d.apply(s,copy,null,{live:true})).rate,2000);
});
test('switch slot requires an active matching keyboard and a confirmed, re-read slot',async()=>{
  const {board,choose}=mock();
  const d=await choose(); await assert.rejects(d.switchSlot(0),/Read/);
  await d.read();
  await assert.rejects(d.switchSlot(4),/slot/);
  await assert.rejects(d.switchSlot(-1),/slot/);
  assert.equal((await d.switchSlot(1)).slot,1); assert.equal(board.writes.length,0);
  const s=await d.switchSlot(3);
  assert.equal(s.slot,3);assert.deepEqual(board.writes.map(p=>p.slice(0,2)),[[4,3]]);
  board.ignoreWrite=true;
  await assert.rejects(d.switchSlot(0),/confirm/);
  assert.equal(board.slot,3);
});
test('live writes verify changed dependencies while skipping unrelated macro and colour tables',async()=>{
 const {board,choose}=mock();
 const d=await choose();const s=await d.read();const allReads=board.reads.length;
 const b=structuredClone(s); b.act[82]=20;b.rel[82]=10;
 board.reads.length=0;
 const result=await d.apply(s,b,null,{live:true});
 assert.equal(result.act[82],20);
 assert.ok(board.reads.length<allReads);
 assert.ok(board.reads.every(p=>![0x8b,0x8c,0x90].includes(p[0])));
 assert.equal(board.reads.filter(p=>p[0]===0x8f).length,4);
 const before=board.writes.length;
 board.cols[1].writeUInt16LE(15,82*2);
 const next=structuredClone(result);next.act[82]=30;
 await assert.rejects(d.apply(result,next,null,{live:true}),/Settings changed/);
 assert.equal(board.writes.length,before);
});
for(const revision of [0x303,0x505])test('Fn, colors and verified macros via adapter '+revision.toString(16),async()=>{
 const {board,choose,X68Extras}=mock(2902,revision,true);
 const d=await choose(); const s=await d.read();const t=structuredClone(s);
 t.macros[3]={repeat:2,events:[{hid:4,down:true,delay:30},{hid:4,down:false,delay:170}]};
 t.fn[17]=X68Extras.binding(3,1); t.map[65]=X68Extras.binding(3,0);
 t.colors[23]=[23,123,43]; t.light.effect=13;t.light.rainbow=false;t.light.option=0;
 const result=await d.apply(s,t,null,{live:true});
 assert.deepEqual(structuredClone(result),structuredClone(t));
 assert.deepEqual(board.writes[0].slice(0,2),[0x0b,6]);
 assert.equal(board.fn[11*4],9);assert.equal(board.map[71*4+2],6);assert.equal(board.colors[17*3+1],123);
 const n=structuredClone(result);n.map[9]=X68Extras.binding(3);
 board.macros[3].fill(0);
 const writes=board.writes.length;
 await assert.rejects(d.apply(result,n,null,{live:true}),/Settings changed/);
 assert.equal(board.writes.length,writes);
});
test('revert just one DKS assignment while retaining a later live edit elsewhere',async()=>{
 const {board,choose,X68Device}=mock(2270,0x303,false);
 const d=await choose(); const s=await d.read();
 const target=structuredClone(s);
 X68Device.setAdvanced(target,21,{kind:2,first:60,second:250,maps:[[0,0,5,0],[0,0,6,0]],actions:[11,4,0,0]});
 const written=await d.apply(s,target,null,{live:true});
 const modified=structuredClone(written);
 modified.light.bright=2;
 const second=await d.apply(written,modified,null,{live:true});
 const reverted=structuredClone(s);
 reverted.light.bright=2;
 const result=await d.apply(second,reverted,null,{live:true});
 assert.deepEqual(structuredClone(result),reverted);
 assert.equal(board.cols[7][21],0);
});
test('native keyboard, shortcuts, mouse, media and disabled bindings round-trip on both layers',async()=>{
  const {board,choose,X68Device}=mock(2902,0x505,true);
  const d=await choose(), old=await d.read(), updated=structuredClone(old);
  const mappings=[
    [0,224,6,0],[0,224,41,225],[0,231,115,228],
    [1,0,240,0],[1,0,241,0],[1,0,242,0],[1,0,243,0],[1,0,244,0],
    [3,0,183,0],[3,0,111,0],[3,0,112,0],[3,0,138,1],[3,0,146,1],[3,0,148,1],
    [3,0,33,2],[3,0,35,2],[3,0,36,2],[3,0,37,2],[3,0,38,2],[3,0,39,2],[3,0,42,2],
    [0,0,104,0],[0,0,99,0],[0,0,0,0]
  ];
  const indices=[17,23,65,1,7,13,19,25,31,37,43,49,55,61,67,73,79,85,2,8,26,32,38,44];
  for(const [n, row] of mappings.entries()){
    assert.ok(X68Device.canMap(row));
    updated.map[indices[n]]=row;
    updated.fn[indices[n]]=row;
  }
  const readback=await d.apply(old,updated,null,{live:true});
  assert.deepEqual(structuredClone(readback),updated);
  for (const [idx, v] of [[11,mappings[0]],[17,mappings[1]],[71,mappings[2]]]){
    assert.deepEqual([...board.map.slice(idx*4,idx*4+4)],v);
    assert.deepEqual([...board.fn.slice(idx*4,idx*4+4)],v);
  }
  assert.ok(board.writes.every(p=>[0x0a,0x10].includes(p[0])));
  const restored=await d.apply(readback,old,null,{restore:true});
  assert.deepEqual(structuredClone(restored),structuredClone(old));
});
test('reject unsupported or malformed bindings, and empty DKS or Mod Tap actions',async()=>{
  const {board,choose,X68Device}=mock();
  const d=await choose(), old=await d.read();
  for(const row of [
    null,undefined,[0,0,4],[0,0,-1,0],[0,0,4.3,0],[0,1,6,0],[0,224,6,224],[0,0,6,224],[0,224,225,0],
    [1,0,245,0],[1,0,240,1],[3,1,205,0],[3,0,0,255],[10,2,0,0],[2,129,0,0]
  ]){
    assert.equal(X68Device.canMap(row),false);
    for(const name of ['map','fn']){
      const b=structuredClone(old); b[name][21]=row;
      await assert.rejects(d.apply(old,b,null,{live:true}));
    }
  }
  assert.throws(()=>X68Device.setAdvanced(old,9,{kind:3,ms:200,tap:[0,0,0,0],hold:[0,0,5,0]}),/tap key/);
  assert.throws(()=>X68Device.setAdvanced(old,9,{kind:2,first:50,second:150,actions:[1,0,0,0],maps:[[0,0,0,0]]}),/enabled/);
  assert.equal(board.writes.length,0);
});
for (const [id, rev, moved] of [[2270,0x303,false],[2472,0x405,false],[2902,0x505,true]]) {
  test('top dead zone, switch type and keyboard options '+id+' '+rev.toString(16), async()=>{
    const {board,choose}=mock(id,rev,moved);
    const d=await choose();
    const s=await d.read(), next=structuredClone(s);
    assert.deepEqual(structuredClone(s.options),{system:1,fn:2,anti:0,stab:2,swap:0});
    assert.equal(s.switches[17],0);
    const variable=rev>=0x500;
    if (rev>=0x400) {
      assert.equal(s.top[17],30);
      next.top[17]=variable?0.5:1;
      next.top[65]=100;
    } else {
      assert.equal(s.top,null);
      assert.ok(!board.reads.some(b=>b[0]===0xe5 && b[1]===251));
    }
    next.switches[17]=id===2902 ? 46 : 5;
    next.switches[23]=2;
    next.options={swap:1,stab:4,anti:1,fn:2,system:1};
    const readback=await d.apply(s,next,null,{live:true});
    assert.deepEqual(structuredClone(readback),next);
    assert.deepEqual(board.kbOption,[1,2,1,4,1]);
    const switches=board.writes.filter(b=>b[0]===0x65&&b[1]===252);
    assert.equal(switches.length,2);
    assert.ok(switches.every(b=>b[2]===0&&b[4]===1));
    assert.equal(board.cols[252][moved?11:17],next.switches[17]);
    assert.equal(board.cols[252][moved?17:23],2);
    assert.equal(board.cols[252][127],255);
    if (rev>=0x400) {
      const top=board.writes.filter(b=>b[0]===0x65&&b[1]===251);
      assert.deepEqual(top.map(b=>[b[3],b[4],b[8]]),[[moved?11:17,0,1],[moved?71:65,1,variable?200:100]]);
      assert.equal(board.cols[251][127],255);
    } else {
      assert.ok(!board.writes.some(b=>b[0]===0x65&&b[1]===251));
    }
    assert.deepEqual(structuredClone(await d.apply(readback,s,null,{restore:true})),structuredClone(s));
  });
}
test('reject unrecognized options, unsupported switch types, reserved edits and invalid top steps',async()=>{
  const {board,choose}=mock(2472,0x411);
  const d=await choose(), current=await d.read();
  for (const modify of [
    s=>s.options.system=0, s=>s.options.fn=1, s=>s.options.stab=5, s=>s.options.anti=2,
    s=>s.options.swap=true, s=>s.options=null,
    s=>s.switches[1]=46, s=>s.switches[1]=6, s=>s.switches[127]=3,
    s=>s.top[1]=0.5, s=>s.top[1]=101, s=>s.top[127]=3
  ]) {
    const next=structuredClone(current);
    modify(next);
    await assert.rejects(d.apply(current,next,null,{restore:true}));
  }
  assert.equal(board.writes.length,0);
});
test('unsupported or echoed optional reports disable only their own controls',async()=>{
  const {board,choose}=mock(2902,0x505,true);
  board.cols[251].fill(255);
  board.cols[252].fill(254);
  board.kbOption=null;
  const d=await choose(), s=await d.read();
  assert.equal(s.options,null); assert.equal(s.switches,null); assert.equal(s.top,null);
  for (const field of ['options','top','switches']) {
    const next=structuredClone(s);
    next[field]=field==='options'?{system:0,fn:0,anti:0,stab:0,swap:0}:Array(128).fill(0);
    await assert.rejects(d.apply(s,next,null,{live:true}));
  }
  const next=structuredClone(s);
  next.dead[17]=12.5;
  assert.equal((await d.apply(s,next,null,{live:true})).dead[17],12.5);
  assert.deepEqual(board.writes.map(b=>b.slice(0,4)),[[0x65,6,0,11]]);
});
test('live changes preflight and verify options, keep fields omitted from legacy backups',async()=>{
  const {board,choose}=mock(2902,0x505,true);
  const d=await choose(), s=await d.read(), next=structuredClone(s);
  next.options.anti=1;
  board.kbOption[3]=3;
  await assert.rejects(d.apply(s,next,null,{live:true}),/Settings changed/);
  assert.equal(board.writes.length,0);
  board.kbOption[3]=2;
  const current=await d.read();
  board.ignoreWrite=true;
  await assert.rejects(d.apply(current,next,null,{live:true}),/partial/);
  assert.deepEqual(board.writes[0].slice(0,7),[9,1,2,1,2,0,0]);
  board.ignoreWrite=false;
  const before=await d.read(), saved=structuredClone(before);
  delete saved.top;
  delete saved.switches;
  delete saved.options;
  saved.rate=4000;
  const restored=await d.apply(before,saved,null,{restore:true});
  assert.equal(restored.rate,4000);
  assert.equal(restored.top[17],30);
  assert.equal(restored.switches[17],0);
  assert.equal(restored.options.stab,2);
  assert.deepEqual(board.writes.map(b=>b[0]),[9,3]);
});
test('R68 zero keyboard options require two fresh in-place GET challenges and remain editable',async()=>{
  const {board,choose}=mock(3650,0x502,true);
  board.features=[0xaa,1,0];board.kbOption=[0,0,0,0,0];board.optionReplyMode='inplace';
  const d=await choose(), before=await d.read();
  assert.deepEqual(structuredClone(before.options),{system:0,fn:0,anti:0,stab:0,swap:0});
  assert.equal(board.writes.length,0);
  const queries=board.reads.filter(b=>b[0]===0x89);
  assert.equal(queries.length,10);
  for (const offset of [0,5]) {
    assert.ok(queries.slice(offset,offset+3).every(b=>b.slice(1,6).every(v=>v===0)));
    for (const [n,marker] of [[3,255],[4,254]]) {
      assert.deepEqual(queries[offset+n].slice(1,6),Array(5).fill(marker));
      assert.equal(queries[offset+n][7],255-((0x89+marker*5)&255));
    }
  }
  const next=structuredClone(before);next.options.anti=1;next.options.swap=1;
  const saved=await d.apply(before,next,null,{live:true});
  assert.deepEqual(structuredClone(saved.options),next.options);
  assert.deepEqual(board.kbOption,[0,0,1,0,1]);
  const restored=await d.apply(saved,before,null,{restore:true});
  assert.deepEqual(structuredClone(restored.options),structuredClone(before.options));
  assert.deepEqual(board.writes.map(b=>b[0]),[0x09,0x09]);
  await d.close();
});
test('zero-option challenges reject pure echoes, stale checksums, partial overwrites and non-R68 devices',async()=>{
  for (const [id,mode] of [[3650,'echo'],[3650,'stale'],[3650,'partial'],[2902,'inplace']]) {
    const {board,choose}=mock(id,0x502,true);
    board.features=[0xaa,1,0];board.kbOption=[0,0,0,0,0];board.optionReplyMode=mode;
    const d=await choose(), before=await d.read();
    assert.equal(before.options,null);
    const next=structuredClone(before);next.options={system:0,fn:0,anti:1,stab:0,swap:0};
    await assert.rejects(d.apply(before,next,null,{live:true}),/options.*unavailable/i);
    assert.equal(board.writes.length,0);
    if(id!==3650) assert.ok(board.reads.filter(b=>b[0]===0x89).every(b=>b.slice(1,6).every(v=>v===0)));
    await d.close();
  }
});
test('onboard stabilization 125% is read and preserved, normal edits and known undo remain verified',async()=>{
  const {board,choose}=mock(3650,0x502,true);
  board.features=[0xaa,1,0];board.kbOption=[1,2,0,5,0];
  const d=await choose(), before=await d.read();
  assert.equal(before.options.stab,5);assert.equal(board.writes.length,0);
  const other=structuredClone(before);other.options.anti=1;
  const preserved=await d.apply(before,other,null,{live:true});
  assert.deepEqual(board.kbOption,[1,2,1,5,0]);
  const normal=structuredClone(preserved);normal.options.stab=0;
  const disabled=await d.apply(preserved,normal,null,{live:true});
  assert.equal(disabled.options.stab,0);assert.deepEqual(board.kbOption,[1,2,1,0,0]);
  const undone=await d.apply(disabled,preserved,null,{restore:true});
  assert.equal(undone.options.stab,5);assert.deepEqual(board.kbOption,[1,2,1,5,0]);
  assert.deepEqual(board.writes.map(b=>b[4]),[5,0,5]);
  assert.ok(board.writes.every(b=>b[0]===0x09));
  await d.close();
});
test('new stabilization 125% is forbidden without an observed value, and raw value6 stays unavailable',async()=>{
  const {board,choose}=mock(3650,0x502,true);
  board.features=[0xaa,1,0];
  const d=await choose(), before=await d.read(), forged=structuredClone(before);
  forged.options.stab=5;
  for(const restore of [false,true])
    await assert.rejects(d.apply(before,forged,null,{restore}),/only preserve or restore/);
  assert.equal(board.writes.length,0);
  board.kbOption[3]=6;
  assert.equal((await d.read()).options,null);
  assert.equal(board.writes.length,0);
  await d.close();
});
test('registered keyboard revisions map physical rows to live switch travel and gate all writes',async()=>{
  const {X68Boards}=mock();
  const all=X68Boards.list;
  assert.equal(all.length,50);
  assert.equal(new Set(all.map(b=>b.id)).size,50);
  assert.equal(new Set(all.map(b=>b.layout)).size,21);
  assert.equal(new Set(all.map(b=>b.name)).size,37);
  assert.equal(X68Boards.filters.length,5);
  assert.deepEqual(Array.from(all.filter(b=>b.writable).map(b=>b.id)).sort(),[2270,2370,2472,2901,2902,3650]);
  for(const meta of all) {
    const {board,choose}=mock(meta.id,0x505,meta.codes.Fn===65);
    board.vendorId=meta.vid;
    board.productId=meta.pid;
    board.features=[0xaa,1,0];
    for(let j=0;j<128;j++)board.cols[254].writeUInt16LE(j*2+1,j*2);
    const d=await choose();
    assert.equal(board.reads.length,0);
    assert.ok(board.options.filters.some(f=>f.vendorId===meta.vid && f.productId===meta.pid &&
      f.usage===2 && f.usagePage===65535));
    await assert.rejects(d.travelByCode(),/Identify/);
    const model=await d.identify();
    assert.equal(model,d.board);
    assert.ok(Object.isFrozen(model)&&Object.isFrozen(model.rows)&&Object.isFrozen(model.codes));
    assert.equal(model.id,meta.id);
    assert.equal(model.name,meta.name);
    assert.equal(model.writable,meta.writable);
    assert.equal(d.firmware,'V505');
    assert.equal(d.deviceId,meta.id);
    const fields=Object.entries(model.codes);
    assert.ok(fields.length>=61 && fields.length<=102);
    assert.equal(new Set(Object.values(model.codes)).size,fields.length);
    assert.ok(fields.every(([code,i])=>typeof code==='string'&&Number.isInteger(i)&&i>=0&&i<128));
    assert.deepEqual(Object.keys(model.codes),Array.from(model.rows.flat()));
    assert.ok(model.rows.length===5||model.rows.length===6);
    assert.ok(model.rows.every(row=>Object.isFrozen(row)&&row.length>0));
    assert.ok(board.reads.every(p=>[0x8f,0xe6].includes(p[0])));
    assert.equal(board.reads.filter(p=>p[0]===0x8f).length,2);
    board.reads.length=0;
    const sample=await d.travelByCode();
    assert.deepEqual([sample.KeyW,sample.KeyA,sample.KeyS,sample.KeyD,sample.Space],[14.5,9.5,15.5,21.5,41.5]);
    assert.ok(fields.every(([code,i])=>sample[code]===i+0.5));
    assert.deepEqual(board.reads.map(b=>b.slice(0,4)),[0,1,2,3].map(i=>[0xe5,254,1,i]));
    if(!model.writable) {
      await assert.rejects(d.read(),/read-only/);
      await assert.rejects(d.apply({},{}),/read-only/);
      await assert.rejects(d.switchSlot(1),/read-only/);
      assert.ok(board.reads.every(p=>[0x8f,0xe5].includes(p[0])));
    }
    assert.equal(board.writes.length,0);
    await d.close();
  }
});
for (const pid of [0x502d,0x5029]) for (const [enumValue,factor] of [[0,1],[1,2],[2,10]]) {
  test('R68 V502 full settings, USB '+pid.toString(16)+' precision '+enumValue,async()=>{
    const {board,choose}=mock(3650,0x502,true,new Map(),factor);
    board.productId=pid;board.productName='R68 HE';board.features=[0xaa,enumValue,0];
    // These R68 Fn actions differ from the X68 defaults and must survive edits.
    for (const [slot,action] of [[16,[13,8,0,0]],[22,[13,8,3,0]],[28,[10,24,0,0]]])
      board.fn.set(action,slot*4);
    const rawFn=Buffer.from(board.fn), rawCols=structuredClone(board.cols);
    const d=await choose(), before=await d.read();
    assert.equal(d.board.writable,true);assert.equal(d.board.id,3650);assert.equal(d.board.pid,pid);
    assert.equal(d.firmware,'V502');assert.equal(before.precision,factor);
    assert.equal(before.slot,1);assert.equal(before.rate,1000);
    assert.equal(before.map[17][2],227);assert.equal(before.map[23][2],226);
    assert.deepEqual(Array.from(before.map[59]),[10,1,0,0]);assert.equal(before.map[65][2],228);
    assert.equal(before.act[17],200);assert.equal(before.press[17],50);
    assert.equal(before.top[17],Math.min(30,255/factor));
    assert.ok(before.fn && before.macros?.length===8 && before.colors && before.sideLight);
    assert.equal(board.writes.length,0,'identifying and reading never write');
    const target=structuredClone(before), step=1/factor;
    target.act[17]=10+step;target.rel[17]=5+step;
    target.press[17]=step;target.lift[17]=step;target.dead[17]=step;target.mode[17]=128;
    target.top[17]=step;target.top[23]=Math.min(100,255/factor);
    target.switches[17]=46;target.switches[23]=70;
    target.map[23]=[0,0,61,0];target.rate=8000;
    const saved=await d.apply(before,target,null,{live:true});
    assert.deepEqual(structuredClone(saved),structuredClone(target));
    assert.equal(board.cols[0].readUInt16LE(11*2),10*factor+1);
    assert.equal(board.cols[1].readUInt16LE(11*2),5*factor+1);
    for (const col of [2,3,6]) assert.equal(board.cols[col].readUInt16LE(11*2),1);
    assert.equal(board.cols[251][11],1);assert.equal(board.cols[251][17],Math.min(100*factor,255));
    assert.equal(board.cols[252][11],46);assert.equal(board.cols[252][17],70);
    assert.equal(board.map[17*4+2],61);assert.equal(board.rate,0);
    assert.equal(board.slot,1);assert.ok(!board.writes.some(b=>b[0]===4));
    assert.deepEqual(board.fn,rawFn,'per-key edits preserve the manufacturer Fn actions');
    for (const col of [0,1,2,3,6,7,251,252])
      assert.deepEqual(new Uint8Array(board.cols[col].slice(-2)),rawCols[col].slice(-2),'reserved cells '+col);
    const restored=await d.apply(saved,before,null,{restore:true});
    assert.deepEqual(structuredClone(restored),structuredClone(before));
    assert.deepEqual(structuredClone(board.cols),rawCols);
    const writes=board.writes.length;
    assert.equal((await d.switchSlot(1)).slot,1);assert.equal(board.writes.length,writes);
    assert.equal((await d.switchSlot(3)).slot,3);
    assert.deepEqual(board.writes.at(-1).slice(0,2),[4,3]);
    await d.close();
  });
}
test('R68 precise settings reject fractional wire units, overflow, unsupported switches and stale precision',async()=>{
  const {board,choose}=mock(3650,0x502,true,new Map(),10);
  board.features=[0xaa,2,0];
  const d=await choose(), before=await d.read();
  for (const change of [
    s=>s.top[17]=25.6, s=>s.top[17]=0.05, s=>s.top[17]=-0.1,
    s=>s.act[17]=330.1, s=>s.act[17]=9.9, s=>s.act[17]=10.05,
    s=>s.press[17]=0.05, s=>s.press[17]=0, s=>s.lift[17]=200.1,
    s=>s.dead[17]=0.05, s=>s.switches[17]=71, s=>s.top[127]=0,
  ]) {
    const target=structuredClone(before);change(target);
    await assert.rejects(d.apply(before,target,null,{live:true}));
    assert.equal(board.writes.length,0);
  }
  const target=structuredClone(before);target.rate=8000;
  board.features=[0xaa,1,0];
  await assert.rejects(d.apply(before,target,null,{live:true}),/precision changed/);
  assert.equal(board.writes.length,0);
  await d.close();
});
test('R68 supports independent snap pairs, DKS and Mod Tap in the later modifier matrix',async()=>{
  const {board,choose,X68Device}=mock(3650,0x502,true,new Map(),10);
  board.features=[0xaa,2,0];
  const d=await choose(), before=await d.read(), target=structuredClone(before);
  X68Device.setAdvanced(target,9,{kind:7,partner:21});
  target.mode[17]=128;X68Device.setAdvanced(target,17,{kind:7,partner:23});
  const maps=[[0,0,5,0],[0,0,6,0],[0,0,7,0],[0,0,8,0]], actions=[11,4,16,64];
  X68Device.setAdvanced(target,65,{kind:2,first:75.1,second:250.1,maps,actions});
  X68Device.setAdvanced(target,45,{kind:3,ms:230,hold:[0,0,224,0],tap:[0,0,9,0]});
  const saved=await d.apply(before,target,null,{live:true});
  assert.deepEqual(structuredClone(saved),structuredClone(target));
  for (const [a,b] of [[14,20],[9,21],[11,17]]) {
    assert.equal(board.cols[9][a],b);assert.equal(board.cols[9][b],a);
    assert.equal(board.cols[7][a]&127,7);assert.equal(board.cols[7][b]&127,7);
  }
  assert.equal(board.cols[7][11],135);
  assert.equal(board.cols[4].readUInt16LE(71*2),751);assert.equal(board.cols[0].readUInt16LE(71*2),2501);
  assert.equal(board.cols[7][71],2);assert.equal(board.cols[7][45],3);assert.equal(board.cols[5][45],23);
  for(let j=0;j<4;j++) {
    assert.equal(board.cols[10][128*j+71],actions[j]);
    assert.equal((j?board.layers[j-1]:board.map)[71*4+2],maps[j][2]);
  }
  const restored=await d.apply(saved,before,null,{restore:true});
  assert.deepEqual(structuredClone(restored),structuredClone(before));
  await d.close();
});
for (const revision of [0x502,0x504]) test('R68 macros use standard even slots and preserve native Fn actions on V'+revision.toString(16),async()=>{
  const {board,choose,X68Extras}=mock(3650,revision,true);
  board.features=[0xaa,1,0];
  for (const [slot,action] of [[16,[13,8,0,0]],[22,[13,8,3,0]],[28,[10,24,0,0]]])
    board.fn.set(action,slot*4);
  const rawFn=Buffer.from(board.fn), d=await choose(), before=await d.read();
  assert.equal(d.macroReadFormat,null);assert.equal(before.macroReadFormat,undefined);
  assert.deepEqual([...new Set(board.reads.filter(b=>b[0]===0x8b).map(b=>b[1]))],[0,2,4,6,8,10,12,14]);
  await assert.rejects(d.setMacroReadFormat('block'),/only selectable/);
  assert.equal(board.writes.length,0);
  const target=structuredClone(before);
  target.macros[3]={repeat:2,events:[{hid:4,down:true,delay:30},{hid:4,down:false,delay:170}]};
  target.fn[17]=X68Extras.binding(3,1);target.map[65]=X68Extras.binding(3,0);
  const saved=await d.apply(before,target,null,{live:true});
  assert.deepEqual(structuredClone(saved),structuredClone(target));
  assert.ok(board.writes.filter(b=>b[0]===0x0b).every(b=>b[1]===6));
  assert.deepEqual(board.writes[0].slice(0,2),[0x0b,6]);
  assert.equal(board.fn[11*4],9);assert.equal(board.map[71*4+2],6);
  for(const slot of [16,22,28]) assert.deepEqual(board.fn.subarray(slot*4,slot*4+4),rawFn.subarray(slot*4,slot*4+4));
  await d.apply(saved,before,null,{restore:true});assert.deepEqual(board.fn,rawFn);
  await d.close();
});
test('R68 main and side lighting are independently verified and restore exact indexed side bytes',async()=>{
  const {board,choose,window}=mock(3650,0x502,true);
  board.features=[0xaa,1,0];
  const rawSide=[...board.sideLed], rawMain=[...board.led];
  const d=await choose(), before=await d.read();
  assert.deepEqual(Array.from(before.sideLight.rgb),[255,128,0]);
  const target=structuredClone(before);
  target.sideLight={...target.sideLight,effect:5,speed:0,bright:4,rainbow:false,rgb:[12,34,56]};
  const side=await d.apply(before,target,null,{live:true});
  assert.ok(window.R68SideLight.same(side.sideLight,target.sideLight));
  assert.deepEqual(board.sideLed,[5,0,4,7,12,34,56]);assert.deepEqual(board.led,rawMain);
  assert.deepEqual(board.writes.map(b=>b[0]),[0x08]);
  const mainTarget=structuredClone(side);
  mainTarget.light={effect:2,speed:4,bright:1,option:0,rainbow:false,rgb:[76,54,32]};
  const main=await d.apply(side,mainTarget,null,{live:true});
  assert.deepEqual(board.led,[2,0,1,7,76,54,32]);assert.deepEqual(board.sideLed,[5,0,4,7,12,34,56]);
  assert.deepEqual(board.writes.map(b=>b[0]),[0x08,0x07]);
  const sideUndo=structuredClone(main);sideUndo.sideLight=structuredClone(before.sideLight);
  const reverted=await d.apply(main,sideUndo,null,{live:true});
  assert.deepEqual(board.sideLed,rawSide);assert.deepEqual(board.led,[2,0,1,7,76,54,32]);
  const final=await d.apply(reverted,before,null,{restore:true});
  assert.deepEqual(structuredClone(final),structuredClone(before));assert.deepEqual(board.led,rawMain);
  assert.deepEqual(board.writes.map(b=>b[0]),[0x08,0x07,0x08,0x07]);
  await d.close();
});
test('R68 missing side-light reports leave the full editor working and failed side writes are reported',async()=>{
  const {board,choose}=mock(3650,0x502,true);
  board.features=[0xaa,1,0];board.sideUnavailable=true;
  const d=await choose(), before=await d.read();assert.equal(before.sideLight,null);
  const target=structuredClone(before);target.rate=8000;
  assert.equal((await d.apply(before,target,null,{live:true})).rate,8000);
  board.sideUnavailable=false;
  const current=await d.read(), changed=structuredClone(current);changed.sideLight.bright=1;
  board.ignoreSideWrite=true;
  await assert.rejects(d.apply(current,changed,null,{live:true}),/side lighting.*partial/i);
  assert.deepEqual(board.sideLed,[4,2,3,1,88,99,11]);
  await d.close();
});
test('invalid retained side-light bytes reject the whole write plan before other settings change',async()=>{
  const {board,choose}=mock(3650,0x502,true);
  board.features=[0xaa,1,0];
  const d=await choose(),before=await d.read();
  const originalMain=[...board.led],originalSide=[...board.sideLed];
  for(const raw of [null,[4,2,3,9,1,2,3],[4,2,3,0x17,1,2,3],[4,2,3,7,1,2]]) {
    const target=structuredClone(before);
    target.light.bright=1;target.act[17]=190;
    target.sideLight={...target.sideLight,bright:1,raw};
    await assert.rejects(d.apply(before,target,null,{live:true}),/side lighting/i);
    assert.equal(board.writes.length,0,'invalid side data must not follow an earlier key or main LED write');
    assert.deepEqual(board.led,originalMain);assert.deepEqual(board.sideLed,originalSide);
  }
  await d.close();
});
test('R68 refuses full editing on travel-only usage, malformed precision, or the old modifier matrix',async()=>{
  for (const mutate of [
    b=>b.collections[0].usage=1,
    b=>b.features=[0xaa,3,0],
    b=>b.map.set(mock(3650,0x502,false).board.map),
    b=>b.map.fill(0),
    b=>b.id=9999,
  ]) {
    const {board,choose}=mock(3650,0x502,true);
    board.features=[0xaa,1,0];mutate(board);
    const d=await choose();await assert.rejects(d.read());
    await assert.rejects(d.apply({},{}));assert.equal(board.writes.length,0);
    await d.close();
  }
});
test('R68 USB alternatives are not shared with other models or unverified interfaces',async()=>{
  for (const [id,vid,pid] of [
    [3650,0x3151,0x502f],[3650,0x3151,0x5030],[3650,0x39ab,0x9016],
    [2270,0x3151,0x5029],[9999,0x3151,0x5029],
  ]) {
    const {board,choose}=mock(id,0x505,true);
    board.vendorId=vid;
    board.productId=pid;
    board.productName='R68 HE';
    const d=await choose();
    await assert.rejects(d.identify(),error=>{
      const hex=n=>n.toString(16).toUpperCase().padStart(4,'0');
      assert.ok(error.message.includes(String(id)));
      assert.ok(error.message.includes('V505'));
      assert.ok(error.message.includes(hex(vid)+':'+hex(pid)), 'diagnostic includes actual USB IDs');
      if(id===3650) assert.match(error.message,/R68 HE/);
      return true;
    });
    assert.ok(board.reads.every(b=>b[0]===0x8f),'reject before probing settings or sensors');
    await assert.rejects(d.apply({},{}));
    assert.equal(board.writes.length,0);
    await d.close();
  }
});
test('R68 identity cannot change between supported USB alternatives within a session',async()=>{
  for (const [before,after] of [[0x502d,0x5029],[0x5029,0x502d]]) {
    const {board,choose}=mock(3650,0x505,true);
    board.productId=before;
    const d=await choose();
    await d.identify();
    board.productId=after;
    await assert.rejects(d.identify(),/identity|interface|changed/i);
    assert.equal(d.board.pid,before);
    assert.equal(board.writes.length,0);
    await d.close();
  }
});
test('matrix locations follow each model rather than current key assignments',()=>{
  const {X68Boards:{byId}}=mock();
  for(const [id,code,expected] of [
    [2270,'Fn',59],[2370,'Fn',59],[2901,'Fn',65],[2902,'Fn',65],[2755,'Home',85],
    [2650,'PageDown',88],[2833,'Delete',86],[3796,'ControlRight',71],
    [3957,'IntlBackslash',10],[4298,'MetaLeft',11],[2929,'Fn',83],
    [4436,'Delete',88],[2852,'ShiftRight',82],[2660,'ShiftRight',76],[2356,'F12',72],
    [3737,'Numpad8',98],[3748,'Numpad8',103],[2792,'NumpadDecimal',111]
  ]) assert.equal(byId[id].codes[code],expected);
  assert.ok(!('AltRight' in byId[2633].codes));
  assert.ok(!('F12' in byId[2901].codes));
  assert.ok(!('ArrowUp' in byId[2929].codes));
  assert.ok(!('AudioVolumeUp' in byId[2552].codes));
  assert.ok(!byId[1466]); // Same VID, PID and marketing label as later K85, different driver.
});
test('paired searches authorized interfaces only and never opens an ambiguous device',async()=>{
  const {board,X68Device}=mock();
  assert.equal(await X68Device.paired(),null);
  const unrelated={...board,vendorId:123};
  board.authorized=[unrelated];
  assert.equal(await X68Device.paired(),null);
  const second=mock(2901,0x505,true).board;
  board.authorized=[unrelated,board,second];
  assert.equal(await X68Device.paired(),null);
  assert.equal(board.opened,false);
  assert.equal(second.opened,false);
  board.authorized=[board,unrelated];
  const d=await X68Device.paired();
  assert.equal(d.device,board);
  assert.equal(board.opened,true);
  assert.deepEqual(board.options,{});
  assert.equal(board.writes.length+board.reads.length,0);
  assert.equal((await d.identify()).id,2270);
  await d.close();
});
test('mismatched VID/PID, unsupported firmware and wrong Pro modifier layout cannot change settings',async()=>{
  for(const [id,vid,pid,moved] of [
    [2901,0x3151,0x502d,true],[2901,0x3151,0x502f,false],[2370,0x3151,0x502f,true],
    [3796,0x3151,0x502d,true],[2270,0x39ab,0x9016,false],[1466,0x3151,0x502d,false]
  ]){
    const {board,choose}=mock(id,0x505,moved);
    board.vendorId=vid;board.productId=pid;
    const d=await choose();
    await assert.rejects(d.read());
    await assert.rejects(d.apply({},{}));
    assert.equal(board.writes.length,0);
  }
});
test('sensor precision uses capability report then model-specific legacy rules',async()=>{
  for (const [id,rev,radio,features,expected,writable] of [
    [2370,0x505,0x405,null,101,false],
    [2901,0x505,0x505,null,50.5,true],
    [4328,0x505,0,null,101,false],
    [4456,0x601,0,[0xaa,2,0],10.1,false],
    [2270,0x505,0,[0xaa,0,0],101,true],
    [2472,0x405,0,[0xaa,1,0],50.5,true],
    [2902,0x601,0,[0xaa,1,0],50.5,false],
    [2270,0x405,0,[0xaa,7,0],null,false],
    [4456,0x505,0,null,null,false]
  ]) {
    const {board,X68Boards,choose}=mock(id,rev);
    board.vendorId=X68Boards.byId[id].vid; board.productId=X68Boards.byId[id].pid;
    board.features=features;board.radioVersion=radio;
    board.cols[254].writeUInt16LE(101,28);
    const d=await choose();
    if(expected==null){await assert.rejects(d.identify());continue}
    assert.equal((await d.identify()).writable,writable);
    assert.equal((await d.travelByCode()).KeyW,expected);
    if(!writable) await assert.rejects(d.read(),/read-only/);
    assert.equal(board.writes.length,0);
  }
});
test('travel pacing, echo retries, cancellation recovery and invalid samples',async()=>{
  const {board,choose}=mock();
  const d=await choose();
  await d.identify();
  const delays=[];
  const pacer=async n=>{
    assert.ok(board.pending);
    delays.push(n);
  };
  board.echoPages=1;
  const readback=await d.travelByCode(pacer);
  assert.equal(readback.MetaLeft,127);
  assert.deepEqual(delays,[2,4,4,4,4]);
  await assert.rejects(d.travelByCode(async()=>{throw Error('Stop')}),/Stop/);
  assert.equal(board.pending,null);
  assert.equal((await d.travelByCode(pacer)).MetaLeft,127);
  board.echoPages=3;
  await assert.rejects(d.travelByCode(pacer),/No valid travel/);
  board.cols[254].writeUInt16LE(65535,28);
  await assert.rejects(d.travelByCode(pacer),/No valid travel/);
  assert.equal(board.writes.length,0);
});
test('X68 Pro keeps factory wireless Fn assignments across normal and restore operations',async()=>{
  const {board,choose}=mock(2370,0x505);
  for(const [i,n] of [[8,0],[14,1],[20,2],[26,5]])board.fn.set([14,0,n,0],4*i);
  const d=await choose(), before=await d.read();
  for(const i of [8,14,20,26]) {
    const edited=structuredClone(before);edited.fn[i]=[0,0,41,0];
    await assert.rejects(d.apply(before,edited,null,{live:true}),/wireless/);
    await assert.rejects(d.apply(before,edited,null,{restore:true}),/wireless/);
  }
  assert.equal(board.writes.length,0);
  const next=structuredClone(before);next.fn[21]=[0,0,41,0];
  const confirmed=await d.apply(before,next,null,{live:true});
  assert.deepEqual(structuredClone(confirmed),next);
  assert.equal(board.writes.length,1);
  assert.deepEqual(board.writes[0].slice(0,4),[0x10,0,1,21]);
});

test('X68 lighting decodes preset indices and white instead of stale colour bytes',async()=>{
  const {board,choose}=mock(2902,0x504,true);
  const d=await choose();
  const palette=[[255,0,0],[255,128,0],[255,255,0],[0,255,0],[0,255,255],[0,0,255],[255,0,255],[8,6,4],[8,6,4]];
  for(let i=0;i<9;i++){
    board.led=[4,1,4,32+i,8,6,4];
    const {light:l}=await d.read();
    assert.deepEqual(Array.from(l.rgb),palette[i]);
    assert.equal(l.option,2);assert.equal(l.rainbow,i===8);
  }
  assert.equal(board.writes.length,0);
  const snap=await d.read(), after=structuredClone(snap);
  after.light.rgb=[255,255,255];after.light.rainbow=false;
  const fresh=await d.apply(snap,after,null,{live:true});
  assert.deepEqual(board.led,[4,1,4,39,250,255,250]);
  assert.deepEqual(Array.from(fresh.light.rgb),[255,255,255]);
  assert.equal(fresh.light.rainbow,false);
  assert.equal(board.writes.length,1);
});
test('Each of the 17 colour-capable effects switches from rainbow to literal RGB',async()=>{
  const {board,choose}=mock();
  const d=await choose();
  for(const id of [1,2,4,5,6,7,8,9,10,11,12,14,15,16,17,18,19]){
    board.led=[id,1,4,8,44,115,0];
    const before=await d.read(), b=structuredClone(before);
    b.light.rainbow=false;b.light.rgb=[id,109,33];
    const fresh=await d.apply(before,b,null,{live:true});
    assert.deepEqual(board.led,[id,1,4,7,id,109,33]);
    assert.deepEqual(structuredClone(fresh.light),b.light);
  }
  assert.equal(board.writes.length,17);
});

test('RGB reads reject unstable fields and unknown colour flags before allowing writes',async()=>{
  for(const fault of ['unstable','unknown']) {
    const {board,choose}=mock();
    if(fault==='unknown')board.led[3]=9;
    else {
      const send=board.sendFeatureReport;
      board.sendFeatureReport=async function(id,b){
        await send.call(this,id,b);
        if(b[0]===0x87)this.led[4]^=1;
      };
    }
    const d=await choose();
    await assert.rejects(d.read(),fault==='unknown'?/colour mode/:/lighting changed/);
    assert.equal(board.writes.length,0);
  }
});

test('RGB direction values follow each effect and invalid presets never send a report',async()=>{
  const {board,choose}=mock();
  const d=await choose(), before=await d.read();
  for(const [effect,option] of [[1,1],[2,3],[3,1],[4,4],[7,2],[11,2],[12,2],[15,2],[19,1]]) {
    const next=structuredClone(before);
    Object.assign(next.light,{effect,option});
    await assert.rejects(d.apply(before,next,null,{live:true}),/direction/);
  }
  assert.equal(board.writes.length,0);
  let previous=before;
  for(const [effect,option] of [[4,3],[7,1],[11,1],[12,1],[15,1]]) {
    const next=structuredClone(previous);
    Object.assign(next.light,{effect,option,speed:4,bright:2,rainbow:false,rgb:[13,79,201]});
    previous=await d.apply(previous,next,null,{live:true});
    assert.deepEqual(board.led,[effect,0,2,(option<<4)|7,13,79,201]);
  }
});

test('RGB brightness and speed cover every firmware level and failed confirmation never succeeds',async()=>{
  const {board,choose}=mock(2902,0x505);
  const d=await choose();
  let before=await d.read();
  for(let speed=0;speed<=4;speed++)for(let bright=0;bright<=4;bright++) {
    const next=structuredClone(before);
    Object.assign(next.light,{effect:4,speed,bright,option:2,rainbow:false,rgb:[255,255,255]});
    before=await d.apply(before,next,null,{live:true});
    assert.deepEqual(board.led,[4,4-speed,bright,0x27,250,255,250]);
    assert.deepEqual(Array.from(before.light.rgb),[255,255,255]);
  }
  assert.ok(board.writes.every(b=>b[0]===7),'global lighting never rewrites other settings');
  const next=structuredClone(before), count=board.writes.length;
  next.light.rgb=[22,33,44];
  board.ignoreWrite=true;
  await assert.rejects(d.apply(before,next,null,{live:true}),/did not confirm/);
  assert.equal(board.writes.length,count+1,'failed writes are not automatically repeated');
});

test('all physical RGB positions survive a write, disconnect and read with a shifted matrix',async()=>{
  const {board,choose,window}=mock(2902,0x505,true);
  vm.runInNewContext(fs.readFileSync(join(__dirname,'../web/extras.js'),'utf8'),{window,structuredClone,Uint8Array});
  const d=await choose(), before=await d.read(), next=structuredClone(before);
  const addresses=[1,7,13,19,25,31,37,43,49,55,61,67,73,79,85,2,8,14,20,26,32,38,44,50,56,62,68,74,80,86,3,9,15,21,27,33,39,45,51,57,63,69,81,87,4,16,22,28,34,40,46,52,58,64,70,76,82,5,17,23,41,59,65,77,83,89];
  for(const i of addresses)next.colors[i]=[i,255-i,(i*37)%256];
  Object.assign(next.light,{effect:13,option:0,rainbow:false,rgb:[0,200,200]});
  await d.apply(before,next,null,{live:true});
  assert.equal(board.writes.filter(b=>b[0]===12).length,7);
  assert.equal(board.writes.at(-1)[0],7,'upload the picture before selecting it');
  await d.close();
  const reopened=await choose(), saved=await reopened.read();
  for(const i of addresses)assert.deepEqual(Array.from(saved.colors[i]),next.colors[i],String(i));
  assert.equal(saved.light.effect,13);
  assert.deepEqual(Array.from(saved.colors[0]),Array.from(before.colors[0]),'reserved positions are preserved');
  assert.equal(board.writes.length,8,'reconnect only reads the stored settings');
});

test('WebHID requires a secure window, a permitted browser and a direct chooser gesture',async()=>{
  const {board,window,navigator,X68Device}=mock();
  window.isSecureContext=false;
  await assert.rejects(X68Device.choose(),/HTTPS/);
  window.isSecureContext=true;
  window.document={featurePolicy:{allowsFeature:key=>key!=='hid'}};
  await assert.rejects(X68Device.choose(),/blocks USB/);
  window.document={};
  const request=navigator.hid.requestDevice;
  delete navigator.hid.requestDevice;
  await assert.rejects(X68Device.choose(),/Chrome or Edge/);
  assert.deepEqual(board.options,{});
  navigator.hid.requestDevice=request;
  const choosing=X68Device.choose();
  // Request must happen synchronously, before even the first promise tick.
  assert.ok(board.options.filters.some(f=>f.productId===board.productId &&
    f.vendorId===board.vendorId && f.usage===undefined));
  await (await choosing).close();
});
test('composite selection skips unrelated, locked and mismatched interfaces and checks nested reports',async()=>{
  const {board,X68Device}=mock();
  const unknown=mock().board;
  unknown.vendorId=0x1111;
  const locked=mock().board;
  locked.open=async()=>{throw new DOMException('Busy','NetworkError');};
  const wrong=mock(12345).board;
  const broken=mock().board;
  broken.collections[0].featureReports[0].reportId=2;
  const [vendor]=board.collections;
  vendor.children=[{featureReports:vendor.featureReports}];
  delete vendor.featureReports;
  board.collections=[{usage:7,usagePage:1,children:[vendor]}];
  board.productName='';
  board.choices=[unknown,broken,locked,wrong,board];
  let snapshot;
  const d=await X68Device.choose(async candidate=>{snapshot=await candidate.inspect();});
  assert.equal(d.device,board);
  assert.equal(d.travelAvailable,true);
  assert.equal(snapshot.rate,1000);
  assert.equal(d.readIssue,'');
  assert.equal(unknown.reads.length+broken.reads.length+locked.reads.length,0);
  assert.equal(wrong.opened,false);
  assert.deepEqual(wrong.reads.map(r=>r[0]),[0x8f,0x8f]);
  assert.ok(board.choices.every(device=>device.writes.length===0));
  await d.close();
});
test('explicit selection releases every failed interface and does not trust a product label',async()=>{
  const {board,X68Device}=mock();
  board.productName='Attack Shark X68 HE';
  board.id=1466;
  await assert.rejects(X68Device.choose(d=>d.inspect()),/device 1466.*not verified on USB 3151:502D/);
  assert.equal(board.opened,false);
  assert.equal(board.writes.length,0);
  board.collections=[{usage:6,usagePage:1,featureReports:board.collections[0].featureReports}];
  await assert.rejects(X68Device.choose(),/64-byte/);
  assert.equal(board.reads.length,2);
});
test('travel and optional settings checks are independent and recover on reread',async()=>{
  const {board,choose}=mock();
  const d=await choose();
  board.echoPages=3;
  board.kbOption=null;
  const snapshot=await d.inspect();
  assert.equal(snapshot.options,null);
  assert.equal(snapshot.act[14],200);
  assert.equal(d.travelAvailable,false);
  assert.match(d.readIssue,/travel/i);
  board.kbOption=[1,2,0,2,0];
  assert.ok((await d.inspect()).options);
  assert.equal(d.travelAvailable,true);
  assert.equal(d.readIssue,'');
  board.rate=255;
  assert.equal(await d.inspect(),null);
  assert.match(d.readIssue,/polling/);
  assert.equal(d.travelAvailable,true);
  await assert.rejects(d.switchSlot(0),/Read a supported/);
  await assert.rejects(d.apply(snapshot,snapshot),/Read a supported/);
  board.rate=3;
  assert.equal((await d.inspect()).rate,1000);
  assert.equal(board.writes.length,0);
});
test('travel-only models and secondary vendor usage never query or write settings',async()=>{
  for(const [id,usage] of [[2755,2],[2270,1]]) {
    const {board,choose}=mock(id);
    board.collections[0].usage=usage;
    const d=await choose();
    assert.equal(await d.inspect(),null);
    assert.equal(d.travelAvailable,true);
    assert.equal(d.board.writable,false);
    assert.equal(board.reads.length,7);
    assert.ok(board.reads.every(r=>[0x8f,0xe6].includes(r[0]) || (r[0]===0xe5 && r[1]===254)));
    await assert.rejects(d.apply({},{}),/read-only/);
    board.echoPages=3;
    await assert.rejects(d.inspect(),/travel/i);
    assert.equal(d.travelAvailable,false);
    assert.equal(board.writes.length,0);
  }
});

// Run the actual connect and disconnect actions with minimal UI hooks so that
// failure states can be checked without a browser, USB access or user prompts.
function actionHarness(simulation) {
  const actions=fs.readFileSync(join(__dirname,'../web/actions.js'),'utf8');
  const code=actions.slice(actions.indexOf('async function disconnect('),actions.indexOf('function deviceDialog('));
  const noop=()=>{};
  const state={
    ...simulation, hardwareTools:null, busy:false, testing:false, padSession:{}, dev:null, travelDevice:null,
    dlg:{open:false,close:noop}, prefs:{}, meterBad:null, view:'quick', current:'local',
    profiles:[{id:'local'}], base:{}, traceSamples:[], toast:noop, progress:noop,
    syncReset:noop, freshEdits:noop, deviceDraft:noop, render:noop, stopPad:noop, persist:noop,
    resetUndo:noop, selection:noop, demo:()=>({}), esc:String, btn:id=>'['+id+']',
    modelInfo:()=>({name:state.padSource()?.board.name}),
    padSource:()=>state.dev||state.travelDevice,
    pending:value=>{state.busy=value;},
    modal:(title,html)=>{state.dialog={title,html};},
    canMenu:view=>view!=='quick'||!!state.dev,
    navigate:view=>{state.view=view;},
  };
  vm.runInNewContext(code,state);
  return state;
}
test('connect action explains unavailable USB, an empty chooser and a digital fallback',async()=>{
  const state=actionHarness(mock());
  state.board.cancel=true;
  await state.connect();
  assert.equal(state.busy,false);
  assert.match(state.dialog.title,/No keyboard selected/);
  assert.match(state.dialog.html,/\[connect\]/);
  assert.match(state.dialog.html,/\[cap-digital\]/);
  delete state.navigator.hid;
  await state.connect();
  assert.equal(state.busy,false);
  assert.match(state.dialog.title,/USB unavailable/);
  assert.doesNotMatch(state.dialog.html,/\[connect\]/);
  assert.match(state.dialog.html,/\[cap-digital\]/);
  assert.equal(state.padSource(),null);
  assert.equal(state.board.reads.length+state.board.writes.length,0);
});
test('connect action rechecks without a chooser and discards obsolete editor access',async()=>{
  const state=actionHarness(mock());
  state.board.echoPages=3;
  await state.connect();
  const d=state.dev;
  assert.equal(d.device,state.board);
  assert.equal(state.current,'device');
  assert.equal(state.meterBad,d);
  assert.equal(state.padSession.readError,true);
  state.board.cancel=true;
  state.board.rate=255;
  await state.connect(true);
  assert.equal(state.dev,null);
  assert.equal(state.travelDevice,d);
  assert.equal(state.view,'universal');
  assert.equal(state.current,'local');
  assert.equal(state.meterBad,null);
  assert.equal(state.padSession.readError,false);
  state.board.rate=3;
  await state.connect(true);
  assert.equal(state.dev,d);
  assert.equal(state.base.rate,1000);
  assert.equal(state.travelDevice,null);
  state.board.corruptId=true;
  await state.connect(true);
  assert.equal(state.padSource(),null);
  assert.equal(state.board.opened,false);
  assert.equal(state.busy,false);
  assert.equal(state.board.writes.length,0);
});

test('X68 HE leaves unused thresholds alone while editing colour and activating a single switch',async()=>{
  for(const [id,version,moved] of [[2270,0x303,false],[2472,0x411,false],[2902,0x504,true]]) {
    const {board,choose}=mock(id,version,moved);
    const fn=moved ? 65 : 59;
    for(const op of [0,1]) {
      board.cols[op].writeUInt16LE(0,2*fn);
      board.cols[op].writeUInt16LE(0,2*9);
    }
    board.cols[7][9]=3;
    for(const op of [2,3]) board.cols[op].fill(0);
    const d=await choose();
    const s=await d.inspect();
    assert.equal(s?.act[59],0,d.readIssue);
    assert.equal(s.rel[9],0);
    assert.equal(board.writes.length,0);
    const invalid=structuredClone(s);invalid.mode[15]=128;
    await assert.rejects(d.apply(s,invalid),/Invalid press/);
    assert.equal(board.writes.length,0);
    const colour=structuredClone(s);colour.light.rgb=[8,48,147];
    const after=await d.apply(s,colour);
    assert.deepEqual(board.writes.map(x=>x[0]),[7]);
    const activated=structuredClone(after);
    activated.press[15]=30;activated.lift[15]=30;activated.mode[15]=128;
    const end=await d.apply(after,activated);
    assert.equal(end.press[15],30);
    assert.equal(end.lift[9],0);
    assert.equal(board.cols[0].readUInt16LE(2*fn),0);
    assert.equal(board.cols[2].readUInt16LE(2*15),moved ? 60 : 30);
    await d.close();
  }
});
test('X68 HE rejects blank thresholds when active and diagnoses suspect switch data',async()=>{
  for(const key of [0,1,2,3]) {
    const {board,choose}=mock(2472,0x411);
    board.cols[7][15]=128;
    board.cols[key].writeUInt16LE(0,2*15);
    const d=await choose();
    assert.equal(await d.inspect(),null);
    assert.match(d.readIssue,/Invalid .* at switch 15/);
    assert.equal(d.travelAvailable,true);
    assert.equal(board.writes.length,0);
  }
  const {board,choose}=mock();
  board.cols[0].fill(0);
  const d=await choose();
  assert.equal(await d.inspect(),null);assert.match(d.readIssue,/Empty act/);
  board.cols[0].fill(255);
  assert.equal(await d.inspect(),null);assert.match(d.readIssue,/act .*0xE5\/0/);
  assert.equal(board.writes.length,0);
});
test('X68 HE precision report overrides version through preflight, backup, writes and verification',async()=>{
  for (const [id,revision,factor] of [[2902,0x505,1],[2472,0x401,2],[2270,0x505,1]]) {
    const {board,choose}=mock(id,revision,id===2902);
    board.features=[0xaa,factor-1,0];
    const source=mock(id,factor===1?0x401:0x505,id===2902).board;
    board.cols=source.cols;
    const d=await choose(), s=await d.inspect();
    assert.equal(s?.precision,factor,d.readIssue);assert.equal(s.act[14],200);
    const legacy=structuredClone(s);delete legacy.precision;
    await assert.rejects(d.apply(s,legacy,undefined,{restore:true}),/precision/);
    assert.equal(board.writes.length,0);
    const b=structuredClone(s);b.act[15]=factor===1?35:35.5;b.rel[15]=20;b.top[15]=8;
    const result=await d.apply(s,b,undefined,{live:true});
    assert.equal(result.act[15],b.act[15]);assert.equal(board.cols[0].readUInt16LE(30),b.act[15]*factor);
    assert.equal(board.cols[251][15],8*factor);
    const prior=board.writes.length;
    board.features=[0xaa,2,0];
    await assert.rejects(d.apply(result,s),/precision changed/);
    assert.equal(board.writes.length,prior);
  }
});

test('V504 read format rereads the whole table and remembers an explicit model/firmware preference',async()=>{
  const {board,choose,X68Extras}=mock(2902,0x504,true);
  board.macroBlockReads=true;
  const d=await choose(); await d.read();
  assert.equal(d.macroReadFormat,'block','confirmed V504 compatibility is the initial default');
  const before=await d.setMacroReadFormat('indexed'), target=structuredClone(before);
  target.macros[1]={repeat:1,events:[{hid:4,down:true,delay:40},{hid:4,down:false,delay:40}]};
  await assert.rejects(d.apply(before,target,null,{live:true}),error=>{
    assert.match(error.message,/Macro 2 could not be verified/);
    assert.equal(error.code,'macro_verification_failed');
    assert.equal(error.macroVerification.slot,1);
    assert.equal(error.macroVerification.observed,'empty');
    assert.equal(error.macroVerification.readAddress,2);
    return true;
  });
  const written=board.writes.length;
  const fresh=await d.setMacroReadFormat('block');
  assert.equal(board.writes.length,written,'format selection never sends configuration writes');
  assert.equal(fresh.macroReadFormat,'block');
  assert.deepEqual(structuredClone(fresh.macros[1]),target.macros[1]);
  assert.equal(fresh.macros.filter(m=>m.events.length).length,1,'no duplicate aliases');
  const next=structuredClone(fresh);
  next.macros[2]={repeat:1,events:[{hid:5,down:true,delay:127},{hid:5,down:false,delay:128}]};
  next.map[9]=X68Extras.binding(1);
  const saved=await d.apply(fresh,next,null,{live:true});
  assert.deepEqual(structuredClone(saved.macros),next.macros);
  assert.deepEqual(structuredClone((await d.read()).macros),next.macros,'full read keeps unique slots2/3');
  const writes=board.writes.length;
  const indexed=await d.setMacroReadFormat('indexed');
  assert.equal(board.writes.length,writes);
  assert.deepEqual(structuredClone(indexed.macros[1]),next.macros[2],'all slots use selected scheme');
  await d.close();
  const reopened=await choose();assert.equal(reopened.macroReadFormat,null,'format is unavailable before identity');
  await reopened.read();assert.equal(reopened.macroReadFormat,'indexed','reconnect follows the explicitly selected Standard preference');
});
test('macro read format rejects busy operations, unsupported boards and target-snapshot format changes',async()=>{
  const {choose,board}=mock(2902,0x504,true),d=await choose(),s=await d.read();
  const t=structuredClone(s);t.macros[1]={repeat:1,events:[{hid:4,down:true,delay:20},{hid:4,down:false,delay:20}]};
  const writing=d.apply(s,t,null,{live:true});
  await assert.rejects(d.setMacroReadFormat('block'),/current keyboard operation/);
  const fresh=await writing;
  const changed=structuredClone(fresh);changed.macroReadFormat='indexed';changed.rate=2000;
  const writes=board.writes.length;
  await assert.rejects(d.apply(fresh,changed,null,{live:true}),/read format separately/);
  assert.equal(board.writes.length,writes);
  for(const [id,version] of [[2902,0x505],[2370,0x504]]) {
    const f=mock(id,version),other=await f.choose();await other.read();
    assert.equal(other.macroReadFormat,null);
    await assert.rejects(other.setMacroReadFormat('block'),/only selectable/);
    assert.equal(f.board.writes.length,0);
  }
});

test('V504 compatibility is automatic and explicit choices are scoped to VID/PID/model/firmware',async()=>{
  const f=mock(2902,0x504,true), d=await f.choose();
  const first=await d.read();
  assert.equal(first.macroReadFormat,'block');
  assert.equal(f.preferences.size,0,'the default needs no storage write');
  assert.equal(f.board.writes.length,0);
  await d.setMacroReadFormat('indexed');
  assert.equal(f.preferences.size,1);
  assert.equal(d.macroReadFormatRemembered,true);
  await d.close();
  const standard=await f.choose();await standard.read();assert.equal(standard.macroReadFormat,'indexed');
  await standard.setMacroReadFormat('block');await standard.close();
  const compatibility=await f.choose();await compatibility.read();assert.equal(compatibility.macroReadFormat,'block');
  const other=mock(2270,0x504,false,f.preferences), otherDevice=await other.choose();
  await otherDevice.read();assert.equal(otherDevice.macroReadFormat,'block');
  const newer=mock(2902,0x505,true,f.preferences), newerDevice=await newer.choose();
  await newerDevice.read();assert.equal(newerDevice.macroReadFormat,null);
  assert.equal(f.board.writes.length,0,'choosing or recalling a format never writes to the keyboard');
});
test('unavailable preference storage leaves compatibility default usable and reports unsaved Standard choice',async()=>{
  const f=mock(2902,0x504,true),d=await f.choose();await d.read();
  f.board.blockPreferenceStorage=true;
  await d.setMacroReadFormat('indexed');
  assert.equal(d.macroReadFormat,'indexed');assert.equal(d.macroReadFormatRemembered,false);
  assert.equal(f.preferences.size,0);
  await d.close();const again=await f.choose();await again.read();assert.equal(again.macroReadFormat,'block');
  assert.equal(f.board.writes.length,0);
});
