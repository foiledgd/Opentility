// Pure protocol fixtures. No USB access or physical keyboard writes.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const window = {};
runInNewContext(readFileSync(join(__dirname,'../app/r68-side-light.js'),'utf8'),{window});
const api = window.R68SideLight;
const plain = value => JSON.parse(JSON.stringify(value));
function packet(header,data=[],checksum=7) {
  const bytes=new Uint8Array(64);bytes.set(header);
  bytes[checksum]=255-(bytes.slice(0,checksum).reduce((a,b)=>a+b,0)&255);
  bytes.set(data,checksum+1);return bytes;
}
function fixture(raw=[4,2,3,1,99,88,77]) {
  const state={raw:[...raw],reads:0,writes:[],echo:false,unstable:false,ignore:false};
  const io={packet,
    async transfer(header,delay) {
      assert.deepEqual(Array.from(header),[0x88]);assert.equal(delay,12);state.reads++;
      if(state.echo)return packet(header);
      const out=new Uint8Array(64);out[0]=state.command??0x88;out.set(state.raw,1);
      if(state.unstable && state.reads%2===0)out[2]^=1;
      return state.short?out.slice(0,63):out;
    },
    async send(report,delay) {
      assert.equal(report.length,64);assert.equal(report[0],0x08);assert.equal(delay,100);
      assert.equal(report.slice(0,9).reduce((a,b)=>a+b,0)%256,255);
      assert.ok(report.slice(9).every(n=>n===0));
      state.writes.push(Array.from(report));
      if(!state.ignore)state.raw=Array.from(report.slice(1,8));
    },
  };
  return {state,io};
}
const edit = (patch={}) => ({effect:4,speed:3,bright:4,option:0,rainbow:false,rgb:[11,22,33],...patch});

test('side lighting uses its six independent effect IDs and direct speed without changing main RGB',async()=>{
  assert.deepEqual(Array.from(api.effects,e=>e.id),[0,1,2,3,4,5]);
  assert.ok(Object.isFrozen(api.effects)&&api.effects.every(Object.isFrozen));
  for(const effect of [0,1,2,3,4,5])for(const speed of [0,3]) {
    const {io,state}=fixture();
    const target=edit({effect,speed});
    const saved=await api.write(io,target);
    assert.deepEqual(state.raw,[effect,speed,4,effect===3?8:7,11,22,33]);
    assert.equal(state.reads,2);assert.equal(state.writes.length,1);
    assert.ok(api.same(target,saved));
  }
});
test('indexed palette and wire white decode without replacing retained bytes',async()=>{
  const palette=[[255,0,0],[255,128,0],[255,255,0],[0,255,0],[0,255,255],[0,0,255],[255,0,255]];
  for(let mode=0;mode<7;mode++) {
    const {io,state}=fixture([2,1,4,mode,91,92,93]);
    const snapshot=await api.read(io);
    assert.deepEqual(plain(snapshot.rgb),palette[mode]);
    assert.deepEqual(plain(api.encode(snapshot)),state.raw);
    assert.equal(state.writes.length,0);
  }
  const {io,state}=fixture([1,0,4,7,250,255,250]);
  const snapshot=await api.read(io);
  assert.deepEqual(plain(snapshot.rgb),[255,255,255]);
  assert.deepEqual(plain(api.encode(edit({rgb:[255,255,255]}))),[4,3,4,7,250,255,250]);
  assert.ok(api.same(snapshot,{...snapshot,rgb:[250,255,250]}));
  const raw=snapshot.raw;snapshot.raw[1]=1;
  assert.equal(state.raw[1],0,'readback is an owned copy');
  raw[1]=0;
});
test('undo can restore indexed flags and unused RGB bytes exactly after an edit',async()=>{
  const initial=[5,1,3,2,17,18,19],{io,state}=fixture(initial);
  const snapshot=await api.read(io);
  const changed={...snapshot,bright:2};
  await api.write(io,changed);
  assert.deepEqual(state.raw,[5,1,2,7,255,255,0]);
  await api.write(io,snapshot);
  assert.deepEqual(state.raw,initial);
  assert.equal(state.writes.length,2);
});
test('neon forces rainbow and literal rainbow retains RGB parameter bytes',async()=>{
  const {io,state}=fixture();
  await api.write(io,edit({effect:3,rainbow:false}));
  assert.equal(state.raw[3],8);
  assert.equal((await api.read(io)).rainbow,true);
  await api.write(io,edit({effect:2,rainbow:true,rgb:[222,111,33]}));
  assert.deepEqual(state.raw,[2,3,4,8,222,111,33]);
});
test('unsupported effects, speed, direction, malformed colours and invalid retained fields fail before a write',async()=>{
  for(const patch of [{effect:6},{effect:14},{effect:-1},{speed:4},{speed:1.5},{bright:5},{bright:-1},
    {option:1},{option:undefined},{rainbow:1},{rgb:[0,1]},{rgb:[256,1,2]},{rgb:Array(3)},
    {raw:[4,2,3,9,1,2,3]},{raw:[4,2,3,0x17,1,2,3]},{raw:[4,2,3,7,1,2]},
    {raw:null}]) {
    const {io,state}=fixture();
    await assert.rejects(api.write(io,edit(patch)));
    assert.equal(state.writes.length+state.reads,0);
  }
  assert.equal(api.same(edit(),edit({speed:4})),false);
});
test('changing a field invalidates retained bytes and raw cannot override edited settings',async()=>{
  const target=edit({raw:[1,1,2,0,44,55,66]});
  assert.deepEqual(plain(api.encode(target)),[4,3,4,7,11,22,33]);
  const raw=api.encode(target);raw[0]=99;
  assert.equal(target.raw[0],1);
});
test('reads reject echoes, wrong commands, short reports, unstable replies and unsupported side modes',async()=>{
  for(const mutate of [s=>{s.echo=true;},s=>{s.command=0x87;},s=>{s.short=true;},s=>{s.unstable=true;},
    s=>{s.raw[0]=6;},s=>{s.raw[1]=4;},s=>{s.raw[2]=5;},s=>{s.raw[3]=9;},s=>{s.raw[3]=0x18;}]) {
    const {io,state}=fixture();mutate(state);
    await assert.rejects(api.read(io));assert.equal(state.writes.length,0);
  }
  const off=fixture([0,0,0,0,0,0,0]);
  assert.equal((await api.read(off.io)).effect,0,'legitimate all-zero Off parameters are not an echo');
});
test('ignored writes and semantically similar but different raw readback fail exact verification',async()=>{
  const first=fixture();first.state.ignore=true;
  await assert.rejects(api.write(first.io,edit()),/did not confirm/);
  assert.equal(first.state.writes.length,1);assert.equal(first.state.reads,2);
  const second=fixture(),send=second.io.send;
  second.io.send=async(...args)=>{await send(...args);second.state.raw[3]=0;};
  await assert.rejects(api.write(second.io,edit({rgb:[255,0,0]})),/did not confirm/);
});
