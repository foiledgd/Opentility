const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../web/hardware.js'),'utf8');
const plain=value=>JSON.parse(JSON.stringify(value));
function setup(){
  const calls=[],lamp={kind:1,name:'RGB keyboard',connected:true,active:false,minimumUpdateInterval:350,lights:[{id:0,rgb:true},{id:1,rgb:true}],
    async setColor(...values){calls.push(['color',...values]);lamp.active=true;},async reset(){calls.push(['reset']);lamp.active=false;},async setFrame(frame){calls.push(['frame',[...frame]]);lamp.active=true;}};
  const maps=[];class InspectableWeakMap extends WeakMap{constructor(){super();maps.push(this);}}
  let selected={lamp};const context={WeakMap:InspectableWeakMap,LampArray:{filters:[],match:()=>false},WootingRGB:{filters:[],match:()=>false},ViaHID:{matches:()=>false},padSource:()=>selected};
  vm.createContext(context);vm.runInContext(source+';globalThis.testAPI=hardwareTools;',context);
  return {api:context.testAPI,lamp,calls,maps,get source(){return selected;},setSource:value=>selected=value};
}
test('keyboard sync capability requires temporary LampArray or verified Wooting SDK, never onboard RGB',()=>{
  const t=setup();assert.equal(t.api.lightingSyncCapability().animated,true);assert.equal(t.calls.length,0);
  t.setSource({rgbLight:{color:'#ff0000'}});assert.equal(t.api.lightingSyncCapability().available,false);
  delete t.lamp.kind;t.lamp.protocol='RGB SDK v3';t.setSource({lamp:t.lamp});assert.equal(t.api.lightingSyncCapability().available,true);assert.equal(t.api.lightingSyncCapability().animated,false);
});
test('lease writes temporary keyboard colour and restores autonomous control once after stop',async()=>{
  const t=setup();let stopped=0;const lease=await t.api.beginLightingSync({animated:true,onStop:()=>stopped++});
  assert.equal(lease.minFrameIntervalMs,350);await lease.write([18,52,86],60);assert.deepEqual(plain(t.calls),[['color',18,52,86,60]]);
  await lease.stop({restore:true});await lease.stop({restore:true});assert.equal(stopped,1);assert.deepEqual(t.calls.at(-1),['reset']);await assert.rejects(lease.write([0,0,0],50),/changed/);
});
test('source replacement never sends colour to a new keyboard, while original lease can return its own device to autonomous control',async()=>{
  const t=setup(),lease=await t.api.beginLightingSync();await lease.write([1,2,3],40);t.setSource({lamp:{...t.lamp,name:'Other keyboard'}});
  await assert.rejects(lease.write([4,5,6],50),/changed/);await lease.stop();assert.equal(t.calls.filter(c=>c[0]==='color').length,1);assert.equal(t.calls.at(-1)[0],'reset');
});
test('untracked active keyboard lighting and animated Wooting sync are rejected without writes',async()=>{
  const t=setup();t.lamp.active=true;await assert.rejects(t.api.beginLightingSync(),/Restore/);assert.deepEqual(t.calls,[]);
  t.lamp.active=false;delete t.lamp.kind;t.lamp.protocol='RGB SDK v2';await assert.rejects(t.api.beginLightingSync({animated:true}),/temporary animated/);assert.deepEqual(t.calls,[]);
});

test('sync before the first editor keeps the editor cache object for a later manual edit',async()=>{
  const t=setup(),lease=await t.api.beginLightingSync();await lease.write([1,2,3],50);
  const editorState=t.maps[0].get(t.source);assert.ok(editorState);
  await lease.stop();assert.equal(t.maps[0].get(t.source),editorState);
  editorState.frame=new Map([[0,[20,40,60]]]);await t.lamp.setFrame(editorState.frame);
  const next=await t.api.beginLightingSync();await next.write([200,100,0],100);await next.stop();
  assert.deepEqual(plain(t.calls.at(-1)),['frame',[[0,[20,40,60]]]]);
});
