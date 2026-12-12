// Synthetic reports for the Wooting configuration interface. No actual USB access.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const src=readFileSync(join(__dirname,'../web','wooting-rgb.js'),'utf8');

function fakeWootingRGB({multi=true,size=multi?32:256,pid=0x1320,layout=0,deny,empty=false}={}) {
  const reportId=multi?1:0,receipt=new Set();
  const report=reportCount=>({reportId,items:[{reportCount,reportSize:8}]});
  return {
    vendorId:0x31e3,productId:pid,opened:false,commands:[],receipt,
    collections:[{usagePage:multi?0xff55:0x1337,featureReports:[report(7)],inputReports:[report(size)]}],
    async open(){this.opened=true;}, async close(){this.opened=false;},
    addEventListener(type,f){if(type==='inputreport')receipt.add(f);},
    removeEventListener(type,f){if(type==='inputreport')receipt.delete(f);},
    async sendFeatureReport(id,bytes) {
      this.commands.push([id,...bytes]);
      const code=bytes[2],reply=new Uint8Array(multi?size:256);
      reply.set([multi?0xd1:0xd0,0xda,code,code===deny?0x66:0x88]);
      if(code===19) {
        reply[4]=9;
        reply[multi?9:10]=layout;
      }
      if(code===50&&!empty) reply.set([3,0,10,1,0],4);
      for(let i=0;i<reply.length;i+=size) {
        const data=new DataView(reply.buffer,i,size);
        for(const f of receipt)f({device:this,reportId,data});
      }
    },
  };
}
function setup() {
  const window=new EventTarget(),hid=new EventTarget();
  vm.runInNewContext(src,{window,navigator:{hid},setTimeout,clearTimeout});
  return {api:window.WootingRGB,hid};
}
test('HE family, firmware modes, page and report layout must all match',async()=>{
  const {api}=setup();
  for(const family of [0x1220,0x1230,0x1300,0x1310,0x1320,0x1340,0x1400,0x1410])
    for(const mode of [0,1,2])assert.ok(api.match(fakeWootingRGB({pid:family+mode})));
  for(const change of [d=>d.vendorId=0x1234,d=>d.productId=0x1323,d=>d.productId=0x1500,
      d=>d.collections[0].usagePage=0xff53,d=>d.collections[0].inputReports=[],
      d=>d.collections[0].featureReports[0].reportId=2,d=>d.collections[0].featureReports[0].items[0].reportCount=6]) {
    const d=fakeWootingRGB();
    change(d);
    assert.equal(api.match(d),false);
    await assert.rejects(api.connect(d));
    assert.deepEqual(d.commands,[]);
  }
});
test('v3 checks configuration and RGB envelope without SDK initialization or setting colours',async()=>{
  const {api}=setup(),d=fakeWootingRGB();
  const s=await api.connect(d);
  assert.equal(s.lights.length,61);
  assert.equal(s.layout,'ANSI');
  assert.equal(s.name,'Wooting 60HE+');
  assert.equal(s.active,false);
  await s.close();
  assert.deepEqual(d.commands,[[1,0xd1,0xda,19,0,0,0,0],[1,0xd1,0xda,50,0,0,0,0]]);
  assert.equal(d.receipt.size,0);
  for (const bad of [{layout:5},{deny:19},{deny:50},{empty:true}]) {
    const failed=fakeWootingRGB(bad);
    await assert.rejects(api.connect(failed));
    assert.equal(failed.opened,false);
    assert.equal(failed.receipt.size,0);
    assert.ok(failed.commands.every(c=>[19,50].includes(c[3])));
  }
});
test('single-key updates use SDK row and column addresses with independent per-key ACKs and colour restoration',async()=>{
  const {api}=setup(),d=fakeWootingRGB(),s=await api.connect(d);
  const id=usage=>s.lights.find(l=>l.key===usage).id;
  await assert.rejects(s.setFrame(new Map([[id(4),[1,2,3]],[999,[0,1,2]]])));
  assert.equal(d.commands.length,2);
  await s.setFrame(new Map([[id(4),[1,2,3]],[id(26),[255,60,140]]]));
  assert.equal(s.active,true);
  await s.reset();
  await s.close();
  assert.deepEqual(d.commands.slice(2),[
    [1,0xd1,0xda,33,0,0,0,0],[1,0xd1,0xda,30,3,2,1,97],[1,0xd1,0xda,30,140,60,255,66],
    [1,0xd1,0xda,32,0,0,0,0],
  ]);
  assert.equal(s.connected,false);
});
test('v2 fragmented and full replies require successful acknowledgements and restore on failure',async()=>{
  for(const size of [64,256]) {
    const d=fakeWootingRGB({pid:0x1300,multi:false,size,layout:1,deny:30}),{api}=setup();
    const s=await api.connect(d);
    assert.equal(s.layout,'ISO');
    await assert.rejects(s.setColor(20,40,80,50,[0]),/declined/);
    assert.deepEqual(d.commands.map(c=>c[3]),[19,33,30,32]);
    assert.deepEqual(d.commands[2],[0,0xd0,0xda,30,40,20,10,32]);
    await s.close();
    assert.equal(d.receipt.size,0);
  }
});
test('cancelled probes detach listeners and never request SDK mode',async()=>{
  const d=fakeWootingRGB(),ctrl=new AbortController(),{api}=setup();
  d.sendFeatureReport=async(id,bytes)=>{d.commands.push([id,...bytes]);ctrl.abort();};
  await assert.rejects(api.connect(d,{signal:ctrl.signal}),/cancelled/);
  assert.equal(d.receipt.size,0);
  assert.equal(d.opened,false);
  assert.deepEqual(d.commands.map(c=>c[3]),[19]);
});
