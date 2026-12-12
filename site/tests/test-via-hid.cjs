// Byte-level VIA tests using a simulated QMK keyboard, no hardware needed.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const source = readFileSync(join(__dirname,'../web/via-hid.js'),'utf8');
function mock({protocol=12, layers=2, timeout=50}={}) {
  const usb = {vendorId:0x1234, productId:0xabcd, rows:4, cols:10, lights:[1,2,3]};
  const cells = usb.rows * usb.cols;
  const keys = Array.from({length:cells-1}, (_,i)=>({row:Math.floor(i/usb.cols),col:i%usb.cols}));
  const via = {usb,keys};
  const codes = Array.from({length:cells*layers}, (_,i)=>i%92+4);
  codes[2]=0x5201; codes[3]=0; codes[4]=1;
  const lights = new Map([[11,[255]],[21,[230]],[22,[3]],[23,[12]],[24,[43,143]],[31,[76]]]);
  const report = [{reportId:0,items:[{reportSize:8,reportCount:32}]}];
  const listeners = new Map();
  const events = {
    addEventListener(name, fn) {
      assert.ok(!listeners.has(name));
      listeners.set(name, fn);
    },
    removeEventListener(name, fn) { assert.equal(listeners.get(name),fn); listeners.delete(name); },
  };
  const calls=[], prompts=[];
  const device = {
    ...events, vendorId:usb.vendorId, productId:usb.productId, opened:false,
    collections:[{usagePage:0xff60,usage:0x61,children:[{inputReports:report,outputReports:report}]}],
    async open(){ this.opened = true; },
    async close(){ this.opened = false; },
    async sendReport(id, msg) {
      assert.equal(id,0);
      assert.equal(msg.byteLength,32);
      assert.ok(this.opened);
      calls.push([...msg]);
      const reply = new Uint8Array(msg);
      const [cmd,a,b,c,d,e] = msg;
      const key = a*cells+b*usb.cols+c;
      const ch = a*10+b;
      switch (cmd) {
        case 1: reply.set([0,protocol],1); break;
        case 17: reply[1]=layers; break;
        case 18: {
          assert.ok(c<=28 && c>0 && c%2===0);
          const offset = (a*256+b)/2;
          for(let i=0;i<c/2;i++) new DataView(reply.buffer).setUint16(4+i*2,codes[offset+i]);
          break;
        }
        case 4: reply.set([codes[key]>>8,codes[key]&255],4); break;
        case 5: if (!device.ignore) codes[key]=(d<<8)|e; break;
        case 8: if(lights.has(ch)) reply.set(lights.get(ch),3); else if(a===3) reply[0]=255; break;
        case 7: lights.set(ch,b===4?[c,d]:[b===1?Math.floor(c/10)*10:c]); break;
        case 9: break;
        default: assert.fail('Unexpected command '+cmd);
      }
      if (device.hook?.(reply)) return;
      const frame = new Uint8Array(40);
      frame.set(reply,4);
      listeners.get('inputreport')?.({reportId:0,data:new DataView(frame.buffer,4,32)});
    },
  };
  const hid = {...events, devices:[device], async requestDevice(filter){prompts.push(filter);return this.devices;}};
  const api = new Function('window','navigator','setTimeout',source+';return window.ViaHID;')(
    {}, {hid}, (fn,n)=>setTimeout(fn,Math.min(n,timeout)));
  return {api,via,codes,lights,device,hid,calls,prompts,listeners};
}
test('VIA limits discovery to raw QMK, then reads all key layers without writing',async()=>{
  const {api,via,device,calls,codes,prompts,listeners}=mock({layers:5,protocol:13});
  const selected=await api.pick();
  assert.equal(selected,device);
  assert.deepEqual(prompts,[{filters:[{usagePage:0xff60,usage:0x61}]}]);
  assert.equal(device.opened,false);
  assert.equal(calls.length,0);
  const progress=[];
  const s=await api.connect(via,{device:selected,onProgress:(i,n)=>progress.push([i,n])});
  assert.deepEqual(progress.at(-1),[200,200]);
  assert.equal(prompts.length,1);
  assert.equal(s.protocol,13);
  assert.equal(s.layerCount,5);
  assert.equal(s.connected,true);
  assert.deepEqual(s.keymap.flat(),codes);
  assert.ok(Object.isFrozen(s.keymap[0]) && Object.isFrozen(s.keymap));
  assert.ok(calls.every(m=>[1,4,17,18].includes(m[0])));
  assert.ok(calls.some(m=>m[0]===18 && m[1]===1));
  await s.close();
  assert.equal(device.opened,false);
  assert.equal(s.connected,false);
  assert.equal(listeners.size,0);
  await assert.rejects(s.readKey(0,0,0),/disconnect/);
});
test('VIA rejects absent definitions, product mismatch, layouts without positions and suspicious descriptors',async()=>{
  const {api,via,device,hid,calls,prompts}=mock();
  for(const bad of [null,{}, {keys:via.keys}, {...via,keys:[]},{...via,keys:[via.keys[0],via.keys[0]]},
    {...via,keys:[{row:0,col:10}]},{...via,vendorProductId:20},{...via,usb:{...via.usb,rows:64,cols:64}},
    {...via,usb:{...via.usb,productId:0}}]) {
    assert.equal(api.supports(bad),false);
    await assert.rejects(api.connect(bad));
  }
  assert.equal(prompts.length,0);
  for (const bad of [{...device,vendorId:1},{...device,productId:1},{...device,collections:[]},
    {...device,collections:[{...device.collections[0],usage:9}]},
    {...device,collections:[{...device.collections[0],usagePage:1}]}]) {
    await assert.rejects(api.connect(via,{device:bad}), /matching/);
  }
  hid.devices=[];
  assert.equal(await api.pick(),null);
  await assert.rejects(api.connect(via), /No VIA/);
  hid.devices=[device,device];
  await assert.rejects(api.connect(via), /matching/);
  hid.devices=[device];
  const raw=device.collections[0].children[0];
  for(const outputReports of [[],[...raw.inputReports,...raw.inputReports],
    [{reportId:0,items:[{reportSize:8,reportCount:64}]}],
    [{reportId:3,items:[{reportSize:8,reportCount:32}]}]]) {
    raw.outputReports=outputReports;
    assert.equal(api.matches(device),false);
    await assert.rejects(api.connect(via), /matching/);
  }
  assert.equal(calls.length,0);
  assert.deepEqual(prompts.at(-1),{filters:[{vendorId:0x1234,productId:0xabcd,usagePage:0xff60,usage:0x61}]});
});
test('VIA requires known protocol, bounded layers and matching buffered and direct reads',async()=>{
  for(const opts of [{protocol:0},{protocol:7},{protocol:14},{layers:0},{layers:33},{layers:2}]) {
    const {api,via,calls,device,listeners}=mock(opts);
    if(opts.layers===2) device.hook = msg=>{if(msg[0]===4) msg[5]++;};
    await assert.rejects(api.connect(via),/protocol|layer count|matrix/);
    assert.equal(listeners.size,0);
    assert.ok(!device.opened);
    assert.ok(calls.every(m=>[1,4,17,18].includes(m[0])));
  }
});
test('VIA verifies individual writes, snapshots originals, and allows undo and restoration of original transparent keys',async()=>{
  const {api,via,device,calls,codes}=mock({protocol:8});
  const s=await api.connect(via);
  const before=s.backup();
  assert.equal(s.canUndo,false);
  await assert.rejects(s.undo(),/No VIA edits/);
  assert.equal(await s.setKey(1,0,2,229,46),229);
  assert.deepEqual(calls.slice(-3).map(m=>m.slice(0,6)),[[4,1,0,2,0,0],[5,1,0,2,0,229],[4,1,0,2,0,0]]);
  assert.equal(s.keymap[1][2],229);
  assert.equal(before.keymap[1][2],46);
  assert.equal(s.canUndo,true);
  assert.deepEqual(await s.undo(),{layer:1,row:0,col:2,code:46});
  assert.equal(codes[42],46);
  assert.equal(s.canUndo,false);
  await s.setKey(0,0,4,7,1);
  assert.equal(await s.restoreKey(0,0,4,7),1);
  await s.setKey(0,0,3,90,0);
  await s.undo();
  assert.equal(codes[3],0);
  await s.setKey(0,0,3,70,0);
  await s.restoreKey(0,0,3,70);
  assert.deepEqual(s.keymap,s.backup().keymap);
  assert.equal(await s.readLight(2,1),null);
  await s.close();
  assert.equal(device.opened,false);
});
test('VIA protects special keycodes, unknown positions, missing expected codes and stale concurrent edits',async()=>{
  const {api,via,calls,codes}=mock();
  const s=await api.connect(via);
  const count=calls.length;
  for(const code of [0,1,2,3,102,116,135,223,232,65535,0x5201,'4',NaN,4.3,null]) {
    assert.equal(api.assignable(code),false);
    await assert.rejects(s.setKey(0,0,0,code,4));
  }
  for(const pos of [[-1,0,0],[1,4,0],[0,0,10],[0,3,9],[0.5,0,0],[2,0,0]]) {
    await assert.rejects(s.setKey(...pos,9,4));
    await assert.rejects(s.readKey(...pos));
  }
  await assert.rejects(s.setKey(0,0,2,7,0x5201),/protected/);
  await assert.rejects(s.setKey(0,0,0,40));
  assert.equal(calls.length,count);
  assert.equal(await s.setKey(0,0,0,4,4),4);
  assert.ok(!s.canUndo);
  codes[0]=71;
  await assert.rejects(s.setKey(0,0,0,70,4),/changed/);
  assert.equal(s.keymap[0][0],71);
  assert.equal(calls.filter(m=>m[0]===5).length,0);
  const results=await Promise.allSettled([s.setKey(0,0,0,9,71),s.setKey(0,0,0,10,71)]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected']);
  codes[0]=10;
  await assert.rejects(s.undo(),/changed/);
  assert.equal(codes[0],10);
  assert.equal(calls.filter(m=>m[0]===5).length,1);
  await s.close();
});
test('VIA readback mismatch, interrupted writes, unexpected echoes and disconnects invalidate the session',async()=>{
  for(const fault of ['stale','disconnect','echo','timeout','error','short']) {
    const {api,via,device,listeners,calls}=mock({timeout:15});
    const errors=[];
    const s=await api.connect(via,{onDisconnect:msg=>errors.push(msg)});
    device.ignore=fault==='stale';
    device.hook=m=>{
      if(m[0]===4) {
        if(fault==='disconnect') listeners.get('disconnect')({device});
        if(fault==='echo') m[2]++;
        if(fault==='short') listeners.get('inputreport')({reportId:0,data:new DataView(new ArrayBuffer(1))});
        if(fault==='error') throw Error('USB error');
        return fault==='timeout';
      }
    };
    await assert.rejects(s.setKey(0,0,1,8,5));
    assert.ok(!s.connected && !device.opened);
    assert.equal(listeners.size,0);
    assert.equal(errors.length,1);
    assert.equal(calls.filter(m=>m[0]===5).length,fault==='stale'?1:0);
    await assert.rejects(s.setKey(0,0,1,8,5),/disconnect/);
  }
});
test('VIA cancellation shuts down pending reads and late opens without leaving listeners',async()=>{
  const {api,via,device,calls,listeners}=mock({timeout:10});
  const c=new AbortController();
  c.abort();
  await assert.rejects(api.connect(via,{signal:c.signal}),/cancelled/);
  let finish;
  device.open=()=>new Promise(resolve=>{finish=()=>{device.opened=true;resolve();};});
  await assert.rejects(api.connect(via),/timed out/);
  finish();
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(!device.opened);
  assert.equal(calls.length,0);
  assert.equal(listeners.size,0);
  const abort=new AbortController();
  device.open=async()=>{device.opened=true;};
  device.hook=()=>{abort.abort();return true;};
  await assert.rejects(api.connect(via,{signal:abort.signal}),/cancelled/);
  assert.equal(listeners.size,0);
  assert.ok(!device.opened);
});
test('VIA lighting requires matching declared channels and two consistent responses',async()=>{
  const {api,via,calls,lights}=mock();
  const s=await api.connect(via);
  const count=calls.length;
  assert.equal(await s.readLight(0,3),null);
  assert.equal(await s.readLight(4,3),null);
  assert.equal(await s.readLight(1,2),null);
  assert.equal(await s.saveLight(1),false);
  await assert.rejects(s.setLight(2,1,[20],[230]));
  assert.equal(calls.length,count);
  assert.equal(await s.readLight(3,2),null);
  lights.delete(24);
  assert.equal(await s.readLight(2,4),null);
  assert.deepEqual(calls.slice(-2).map(m=>m.slice(0,5)),[[8,2,4,213,213],[8,2,4,167,167]]);
  await assert.rejects(s.setLight(2,4,[32,190],[0,0]));
  assert.deepEqual(await s.readLight(2,2),[3]);
  await assert.rejects(s.setLight(2,2,[2],[3]));
  assert.deepEqual(await s.readLight(2,1),[230]);
  for(const value of [[1,1],[-1],[256],[3.1],['6'],{length:1}])
    await assert.rejects(s.setLight(2,1,value,[230]));
  lights.set(21,[240]);
  await assert.rejects(s.setLight(2,1,[0],[230]),/changed/);
  assert.equal(calls.filter(m=>[7,9].includes(m[0])).length,0);
  await s.close();
});
test('VIA lighting honors quantization, verifies writes and only saves changed, current settings',async()=>{
  const {api,via,calls,lights}=mock();
  via.usb.lights=[2];
  const s=await api.connect(via);
  assert.equal(await s.readLight(1,1),null);
  assert.deepEqual(await s.readLight(2,1),[230]);
  assert.deepEqual(await s.setLight(2,1,[217],[230]),[210]);
  const current=await s.readLight(2,4);
  assert.deepEqual(await s.setLight(2,4,[80,90],current),[80,90]);
  assert.equal(await s.saveLight(2),true);
  assert.equal(await s.saveLight(2),false);
  assert.deepEqual(await s.setLight(2,4,[81,90],[80,90]),[81,90]);
  lights.set(24,[82,90]);
  await assert.rejects(s.saveLight(2),/changed/);
  assert.equal(calls.filter(m=>m[0]===9).length,1);
  assert.deepEqual(calls.filter(m=>m[0]===7).map(m=>m.slice(0,5)),[[7,2,1,217,0],[7,2,4,80,90],[7,2,4,81,90]]);
  await s.close();
});
test('VIA lighting stops before committing when a colour does not read back',async()=>{
  const {api,via,device,lights,calls}=mock();
  const s=await api.connect(via);
  const expected=await s.readLight(2,4);
  device.hook=msg=>{if(msg[0]===7) lights.set(24,[50,50]);};
  await assert.rejects(s.setLight(2,4,[10,20],expected),/verify/);
  assert.ok(!s.connected);
  await assert.rejects(s.saveLight(2));
  assert.equal(calls.filter(m=>m[0]===9).length,0);
});
