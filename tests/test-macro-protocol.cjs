/* Real macro serializer/readback through an in-memory HID adapter. No USB. */
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const code = fs.readFileSync(path.join(__dirname, '../app/extras.js'), 'utf8');
const tap = (hid = 4, delay = 40) => ({repeat: 1, events: [
  {hid, down: true, delay}, {hid, down: false, delay},
]});
function setup({linear = false, firmware = 'V504', deviceId = 2902, format = 'indexed', strictFinal = false} = {}) {
  const ctx = vm.createContext({structuredClone});
  ctx.window = ctx;
  vm.runInContext(code, ctx);
  const e = ctx.X68Extras;
  const bytes = Array.from({length:16}, () => Buffer.alloc(256));
  const reads = [], writes = [];
  const io = {
    deviceId, macroReadFormat: format,
    slots: Array.from({length:128}, (_,i) => i), pause: async () => {},
    packet(header, payload) { const out = Buffer.alloc(64); out.set(header); out.set(payload,8); return out; },
    async send(packet) {
      writes.push(Buffer.from(packet));
      if (io.ignoreWrite) return;
      assert.equal(packet[0], 0x0b);
      assert.equal(packet[1] % 2, 0);
      const target = linear ? packet[1] / 2 : packet[1];
      const offset = packet[2] * 56;
      if (strictFinal) {
        if (packet[2] === 0) io.staged = Buffer.alloc(256);
        const payload = packet.subarray(8, 8 + Math.min(56,256-offset));
        if (packet[2] > 0 && packet[4] && payload.every(v => v === 0)) return;
        io.staged.set(payload, offset);
        if (packet[4]) bytes[target].set(io.staged);
      } else bytes[target].set(packet.subarray(8, 8 + Math.min(56,256-offset)), offset);
    },
    async stable(header, count, decode, valid) {
      reads.push([...header]);
      if (writes.length && io.transientReads > 0) {
        io.transientReads--;
        throw Object.assign(Error('USB read stalled'), {name: 'NetworkError'});
      }
      if (writes.length && io.deny) throw Object.assign(Error('USB permission lost'), {name:'NotAllowedError'});
      let raw;
      if (header[0] === 0x8b) raw = bytes[header[1]];
      else if (header[0] === 0x90) raw = Buffer.alloc(512);
      else if (header[0] === 0x8c) raw = Buffer.alloc(384);
      else assert.fail('unexpected command');
      const value = decode(Uint8Array.from(raw));
      assert.equal(raw.length, count * 64);
      if (!valid(value)) throw Error('Invalid reply');
      return value;
    },
  };
  function state() { return structuredClone({firmware, slot:0, map:Array.from({length:128}, () => [0,0,0,0]), ...e.blank()}); }
  const read = async (ref, operations) => { const s = state(); await e.read(io, s, ref, operations); return structuredClone(s); };
  const write = (s, i = 1) => e.write(io, {key:'macros', i}, s);
  function seed(index, record) {
    const out = bytes[index]; out.fill(0); out[0] = record.repeat & 255; out[1] = record.repeat >>> 8;
    let n=2;
    for(const event of record.events) {
      out[n++]=event.hid;
      if (event.delay <= 127) out[n++]=(event.down?128:0)|event.delay;
      else { out[n++]=event.down?128:0; out[n++]=event.delay&255; out[n++]=event.delay>>>8; }
    }
  }
  return {e, io, bytes, reads, writes, state, read, write, seed};
}
for (const [firmware, linear, format] of [
  ['V303',true,'indexed'], ['V504',false,'indexed'], ['V504',true,'block'], ['V505',false,'indexed'],
]) test('Macro 2 exact bytes, partial reads and edits on '+firmware+' '+format, async () => {
  const f=setup({linear,firmware,format});
  const before=await f.read(), target=structuredClone(before);
  target.macros[1]=tap(4,128); target.macros[1].repeat=9;
  await f.write(target);
  assert.equal(f.writes.length,1);
  assert.deepEqual([...f.writes[0].subarray(0,5)], [11,2,0,56,1]);
  assert.deepEqual([...f.writes[0].subarray(8,22)], [9,0,4,128,128,0,4,0,128,0,0,0,0,0]);
  const fresh=await f.read(before,[{key:'macros',i:1}]);
  assert.deepEqual(fresh.macros[1],target.macros[1]);
  assert.deepEqual(fresh.macros[0],before.macros[0]);
  assert.deepEqual(fresh.macros[2],before.macros[2]);
  assert.deepEqual(f.reads.at(-1),[139,linear?1:2]);
  const next=structuredClone(fresh); next.macros[1]=tap(5,60000);
  await f.write(next);
  assert.deepEqual((await f.read(fresh,[{key:'macros',i:1}])).macros[1],next.macros[1]);
});
test('an adjacent matching macro never authorizes a failed write or changes selected read format',async()=>{
  const f=setup(), target=f.state(); target.macros[1]=tap(); f.seed(1,tap()); f.io.ignoreWrite=true;
  await assert.rejects(f.write(target),/could not be verified/);
  assert.equal(f.writes.length,1);
  assert.ok(f.reads.every(r=>r[1]===2),'only the selected address is used for verification');
  assert.equal(f.io.macroReadFormat,'indexed');
});
test('temporary macro read failures retry without duplicate writes, permission revocation stops',async()=>{
  const f=setup(), target=f.state(); target.macros[1]=tap(); f.io.transientReads=2;
  await f.write(target); assert.equal(f.writes.length,1);
  const bad=setup(), wanted=bad.state(); wanted.macros[1]=tap(); bad.io.deny=true;
  await assert.rejects(bad.write(wanted),/permission lost/);
  assert.equal(bad.writes.length,1);
});
test('explicit block format does not apply to other board families or firmware',async()=>{
  for(const args of [{firmware:'V505'},{deviceId:2370}]) {
    const f=setup({...args,format:'block'}), target=f.state(); target.macros[1]=tap();
    await f.write(target);
    assert.ok(f.reads.every(r=>r[1]===2));
  }
});
for (const length of [56,112,168,224]) test('macro '+length+' byte boundary commits on last populated page and removes previous tail',async()=>{
  const f=setup({strictFinal:true}), target=f.state();
  const events=Array.from({length:(length-4)/4},()=>tap(4,1).events).flat();
  events[0].delay=128;
  target.macros[1]={repeat:1,events};
  assert.equal(f.e.encodedLength(target.macros[1]),length);
  const previous={repeat:1,events:Array.from({length:62},()=>tap(5,1).events).flat()};
  f.seed(2,previous);
  await f.write(target);
  assert.equal(f.writes.length,length/56);
  assert.equal(f.writes.at(-1)[4],1);
  assert.ok(f.writes.at(-1).subarray(8).some(v=>v!==0),'never append a blank commit page');
  assert.deepEqual((await f.read())["macros"][1],target.macros[1]);
  target.macros[1]={repeat:1,events:[]};await f.write(target);
  assert.equal(f.writes.at(-1)[2],0);
  assert.ok(f.writes.at(-1).subarray(8).every(v=>v===0),'clearing is one intentional zero page');
});

test('verification failure carries readback diagnostics without macro key or timing content',async()=>{
  for(const format of ['indexed','block']) {
    const f=setup({format}), target=f.state();target.macros[1]=tap(12,321);f.io.ignoreWrite=true;
    let error;try{await f.write(target);}catch(e){error=e;}
    assert.equal(error.code,'macro_verification_failed');
    const details=structuredClone(error.macroVerification);
    assert.equal(details.slot,1);assert.equal(details.firmware,'V504');assert.equal(details.format,format);
    assert.equal(details.readAddress,format==='block'?1:2);assert.equal(details.writeAddress,2);
    assert.equal(details.expectedEvents,2);assert.equal(details.expectedBytes,10);assert.equal(details.observed,'empty');
    assert.equal(details.observedEvents,0);
    assert.doesNotMatch(JSON.stringify(details),/hid|delay|321|raw|events":/);
  }
});
