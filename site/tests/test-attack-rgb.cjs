// In-memory WebHID tests. Never opens real hardware.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(['boards','r68-side-light','attack-rgb','device'].map(n =>
  fs.readFileSync(path.join(__dirname, '../web', n + '.js'), 'utf8')).join('\n'),
  {window, structuredClone, DataView, Uint8Array, clearTimeout,
   setTimeout:(fn,ms) => ms >= 5000 ? setTimeout(fn,ms) : queueMicrotask(fn)});
const {X68Boards, X68Device, AttackRGB} = window;
function fake(id=3650,usage=2) {
  const b = X68Boards.byId[id];
  const board = {
    vendorId:b.vid, productId:b.pid, id, version:0x505, opened:true, slot:1,
    led:[4, 1, 4, 0x21, 172, 23, 98], reads:[], writes:[],
    collections:[{usagePage:0xffff,usage,
      featureReports:[{reportId:0,items:[{reportCount:64,reportSize:8}]}]}],
    async close() { this.opened=false; },
    async sendFeatureReport(reportId,data) {
      assert.equal(reportId,0);
      assert.equal(data.length,64);
      assert.equal(this.reply,undefined,'requests should never overlap');
      const op=data[0], end=op===7?9:8;
      assert.equal(data.slice(0,end).reduce((n,v)=>n+v,0)%256,255);
      assert.ok(data.slice(end).every(v=>v===0),'unknown packet data');
      if(op<128) {
        assert.equal(op,7,'only a single LED parameter may be written');
        this.writes.push([...data]);
        if(!this.ignore) this.led=Array.from(data.slice(1,8));
        return;
      }
      this.reads.push(op);
      const out=Buffer.alloc(64);
      out[0]=op;
      switch(op) {
        case 0x8f: {
          const count = this.reads.filter(x=>x===0x8f).length;
          out.writeUInt32LE(count === this.mismatchAt ? this.id + 1 : this.id,1);
          out.writeUInt16LE(this.version,7);
          break;
        }
        case 0xe6: out.set([0xaa,this.precision ?? 1,0],1);break;
        case 0x8a: out.fill(0);break; // Unrecognizable keymap. No full editor.
        case 0xe5: assert.equal(data[1],254);out.fill(this.badSensor?255:0);break;
        case 0x84: out[1]=this.slot;break;
        case 0x87:
          out.set(this.led,1);
          if(this.echo) out.set(data);
          if(this.unstable) this.led[5]^=1;
          break;
        default: assert.fail('unexpected read '+op);
      }
      this.reply=out;
    },
    async receiveFeatureReport(reportId) {
      assert.equal(reportId,0);
      const r=this.reply;
      delete this.reply;
      return new DataView(r.buffer,r.byteOffset,r.byteLength);
    }
  };
  if (id===3973) board.led[3]=1;
  return {board,d:new X68Device(board)};
}

test('all 44 additional revisions can edit verified global RGB, with no matrix or sensor writes', async()=>{
  const candidates = X68Boards.list.filter(b=>!b.writable && AttackRGB.supports(b.id));
  assert.equal(candidates.length,44);
  assert.ok(candidates.every(b=>!b.writable));
  assert.ok(AttackRGB.supports(2270) && !AttackRGB.supports(9999));
  for (const b of candidates) {
    const {board,d}=fake(b.id);
    const alt=[2938,2942,2964].includes(b.id);
    const before=[...board.led];
    assert.equal(await d.inspect(),null);
    assert.ok(d.travelAvailable && !d.board.writable);
    assert.equal(board.writes.length,0);
    assert.ok(d.rgbEffects.includes(4));
    assert.equal(d.rgbEffects.length,[3743,3903,3973].includes(b.id)?19:18);
    assert.deepEqual(d.rgbLight.rgb,alt?[0,255,0]:[255,128,0]);
    const target={...d.rgbLight, effect:2, speed:4, bright:3, option:0, rgb:[255,255,255]};
    const readCount=board.reads.filter(x=>x===0x87).length;
    const result=await d.applyRGB(target);
    assert.deepEqual(result,target);
    assert.equal(board.reads.filter(x=>x===0x87).length,readCount+4);
    assert.deepEqual(board.led,[2,0,3,alt?8:7,250,255,250]);
    assert.ok(d.rgbUndo);
    await d.undoRGB();
    assert.deepEqual(board.led,before);
    assert.ok(!d.rgbUndo);
    assert.equal(board.writes.length,2);
    await assert.rejects(d.read(),/read-only/);
    await assert.rejects(d.switchSlot(1),/read-only/);
    await d.close();
    assert.equal(d.rgbLight,null);
  }
});
test('both R68 wired interfaces retain independent RGB edits when the keymap cannot be verified',async()=>{
  for (const pid of [0x502d,0x5029]) {
    const {board,d}=fake(3650);
    board.productId=pid;
    const before=[...board.led];
    assert.equal(await d.inspect(),null);
    assert.equal(d.board.pid,pid);
    assert.equal(d.board.writable,true,'model supports the full editor, but this fixture fails its matrix check');
    assert.equal(d.travelAvailable,true);
    assert.ok(d.rgbLight);
    assert.equal(board.writes.length,0,'connection only reads');
    await assert.rejects(d.read(),/read-only/);
    await assert.rejects(d.apply({},{}),/read-only/);
    await assert.rejects(d.switchSlot(1),/read-only/);
    const target={...d.rgbLight,effect:2,speed:4,bright:3,option:0,rainbow:false,rgb:[11,22,33]};
    assert.deepEqual(await d.applyRGB(target),target);
    assert.deepEqual(board.led,[2,0,3,7,11,22,33]);
    assert.ok(d.rgbUndo);
    await d.undoRGB();
    assert.deepEqual(board.led,before);
    assert.deepEqual(board.writes.map(b=>b[0]),[7,7]);
    assert.equal(d.rgbUndo,false);
    await d.close();
  }
});
test('R68 usage 1 remains travel-only on either accepted USB identity',async()=>{
  for (const pid of [0x502d,0x5029]) {
    const {board,d}=fake(3650,1);
    board.productId=pid;
    assert.equal(await d.inspect(),null);
    assert.equal(d.travelAvailable,true);
    assert.equal(d.rgbLight,null);
    assert.equal(d.rgbEffects.length,0);
    await assert.rejects(d.applyRGB({}),/verified RGB/);
    assert.equal(board.writes.length,0);
    await d.close();
  }
});
test('R68 RGB sessions reject an identity change even between accepted USB alternatives',async()=>{
  for (const [before,after] of [[0x502d,0x5029],[0x5029,0x502d]]) {
    const {board,d}=fake(3650);
    board.productId=before;
    await d.inspect();
    const target={...d.rgbLight,bright:2};
    board.productId=after;
    await assert.rejects(d.applyRGB(target),/identity|interface|changed/i);
    assert.equal(board.writes.length,0);
    assert.equal(d.rgbLight,null);
    assert.equal(d.rgbUndo,false);
    await assert.rejects(d.applyRGB(target),/verified RGB/);
    await d.close();
  }
});
test('alternate palettes, rainbow inversion, options and canonical white', async()=>{
  for(const id of [2650,2938,2942,2964]) {
    const {board,d}=fake(id);
    const alt=id!==2650;
    board.led=[7,0,3,0x14,0,0,0];
    await d.inspect();
    assert.deepEqual(d.rgbLight.rgb,alt?[119,0,255]:[0,255,255]);
    const neon=await d.applyRGB({...d.rgbLight,effect:3,option:0,rgb:[1,2,3]});
    assert.equal(neon.rainbow,true);
    assert.equal(board.led[3],alt?7:8);
    const wave=await d.applyRGB({...d.rgbLight,effect:4,option:3});
    assert.equal(wave.option,3);
    assert.equal(board.led[3],alt?0x37:0x38);
    const off=await d.applyRGB({...d.rgbLight,bright:0});
    assert.equal(off.bright,0);
    assert.equal(AttackRGB.maxOption(3973,4),0);
  }
});
test('failed capability checks never start a lighting session or send edits', async()=>{
  for (const mut of [
    b=>{b.collections[0].usage=1;}, b=>{b.version=0x600;}, b=>{b.echo=true;},
    b=>{b.unstable=true;}, b=>{b.led=[0,0,0,0,0,0,0];}, b=>{b.slot=9;},
    b=>{b.led[0]=13;}, b=>{b.led[1]=5;}, b=>{b.led[2]=6;}, b=>{b.led[3]=11;}
  ]) {
    const {board,d}=fake();
    mut(board);
    assert.equal(await d.inspect(),null);
    assert.equal(d.rgbLight,null);
    assert.equal(d.rgbEffects.length,0);
    await assert.rejects(d.applyRGB({}),/verified RGB/);
    assert.equal(board.writes.length,0);
  }
  const {board,d}=fake();
  board.badSensor=true;
  board.echo=true;
  await assert.rejects(d.inspect(),/travel/);
  assert.equal(d.rgbLight,null);
  assert.ok(board.reads.includes(0x87));
});
test('all six full-editor revisions retain independently verified lighting if keymap or scale is incompatible',async()=>{
  for (const id of [2270,2370,2472,2901,2902,3650]) for (const precision of [0,1]) {
    const {board,d}=fake(id);
    board.precision=precision;
    board.badSensor=true;
    assert.equal(await d.inspect(),null);
    assert.equal(d.travelAvailable,false);
    assert.match(d.readIssue,/travel/i);
    assert.equal(board.reads.includes(0x8a),precision===1 || [2270,2472,2902,3650].includes(id));
    assert.ok(d.rgbLight);
    assert.equal(board.writes.length,0);
    await assert.rejects(d.apply({},{}),/read-only/);
    await assert.rejects(d.switchSlot(1),/read-only/);
    await assert.rejects(d.read(),/read-only/);
    await d.applyRGB({...d.rgbLight,bright:1});
    assert.equal(board.led[2],1);
    await d.undoRGB();
    assert.equal(board.led[2],4);
    assert.deepEqual(board.writes.map(b=>b[0]),[7,7]);
  }
});
test('a failed sensor reading does not suppress an independent stable lighting read',async()=>{
  const {board,d}=fake(3650);
  board.badSensor=true;
  assert.equal(await d.inspect(),null);
  assert.equal(d.travelAvailable,false);
  assert.equal(d.rgbLight.effect,4);
  await d.applyRGB({...d.rgbLight,bright:2});
  assert.equal(board.led[2],2);
  assert.equal(board.writes.length,1);
});
test('an unrecognized revision or transient identity mismatch during read prevents fallback',async()=>{
  for (const mismatchAt of [3,5,7]) {
    const {board,d}=fake(2902);
    board.mismatchAt=mismatchAt;
    await assert.rejects(d.inspect(),/identity/);
    assert.equal(d.rgbLight,null);
    assert.equal(board.writes.length,0);
    await assert.rejects(d.applyRGB({}),/verified RGB/);
  }
  const {board,d}=fake(2270);
  board.version=0x600;
  board.badSensor=true;
  await assert.rejects(d.inspect(),/travel/i);
  assert.ok(!board.reads.includes(0x87));
  assert.equal(d.rgbLight,null);
});
test('invalid edits and no-ops never touch USB, retained state is private',async()=>{
  const {board,d}=fake();
  await assert.rejects(d.applyRGB({}),/verified RGB/);
  await d.inspect();
  const count=board.reads.length;
  for(const patch of [{effect:13},{effect:255},{effect:0},{effect:20},{option:4},{bright:5},
    {speed:0.5},{rainbow:1},{rgb:[-1,255,0]},{rgb:[256,0,0]},{rgb:[]},{rgb:Array(3)}]) {
    await assert.rejects(d.applyRGB({...d.rgbLight,...patch}),/Unsupported/);
  }
  assert.equal(count,board.reads.length);
  const light=d.rgbLight;
  light.rgb[0]=0;
  assert.equal(d.rgbLight.rgb[0],255);
  await d.applyRGB(d.rgbLight);
  assert.equal(board.writes.length,0);
  assert.ok(!d.rgbUndo);
});
test('stale snapshots abort, ignored writes invalidate authorization and recheck is required',async()=>{
  for(const mut of [b=>{b.slot++;},b=>{b.led[3]=7;},b=>{b.id++;},b=>{b.version++;},
    b=>{b.collections[0].usage=1;}, b=>{b.ignore=true;}]) {
    const {board,d}=fake();
    await d.inspect();
    const target={...d.rgbLight,bright:2};
    mut(board);
    await assert.rejects(d.applyRGB(target));
    assert.equal(d.rgbLight,null);
    assert.ok(!d.rgbUndo);
    await assert.rejects(d.applyRGB(target),/verified RGB/);
    assert.equal(board.writes.length,board.ignore?1:0);
  }
});
test('concurrent edits use the HID queue and a recheck invalidates pending edits',async()=>{
  const {board,d}=fake();
  await d.inspect();
  const target={...d.rgbLight,bright:1};
  const pending=d.applyRGB(target);
  target.bright=2;
  await Promise.all([pending,d.travelByCode(),d.applyRGB(target)]);
  assert.deepEqual(board.writes.map(b=>b[3]),[1,2]);
  const recheck=d.inspect();
  const late=d.applyRGB({...d.rgbLight,bright:4});
  await recheck;
  await assert.rejects(late,/verified RGB/);
  assert.equal(board.writes.length,2);
});
