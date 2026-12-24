// Event fixtures for the independent side LED controls; no USB or browser required.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const clone=value=>JSON.parse(JSON.stringify(value));
function fixture(overrides={}) {
  const listeners={},edits=[];
  const light={effect:4,speed:2,bright:3,option:0,rainbow:false,rgb:[22,33,44],raw:[4,2,3,7,22,33,44]};
  let snapshot={slot:1,light:{effect:9,rgb:[50,60,70]},sideLight:light,...overrides};
  let root;
  const context={window:{},document:{
    addEventListener(name,fn){listeners[name]=fn;},
    querySelector(){return root;},
  },dev:{deviceId:3650,board:{writable:true},device:{opened:true}},
  current:'device',view:'rgb',base:clone(snapshot),busy:false,slotChanging:false,failedSync:null,
  state:()=>clone(snapshot),
  edit(fn){const patch={};fn(patch);edits.push(clone(patch));snapshot={...snapshot,...clone(patch)};},
  option:(value,label,now)=>'<option value="'+value+'" '+(value===now?'selected':'')+'>'+label+'</option>',
  };
  runInNewContext(readFileSync(join(__dirname,'../app/r68-side-light.js'),'utf8')+'\n'+
    readFileSync(join(__dirname,'../app/r68-side-light-ui.js'),'utf8')+'\nglobalThis.sideUI=sideLighting;',context);
  const nodes={
    '[data-side-light-preview]':{style:{}},
    '[data-side-light-value="bright"]':{textContent:''},
    '[data-side-light-value="speed"]':{textContent:''},
    '[data-side-light-hex]':{textContent:''},
  };
  function mount() {
    const html=context.sideUI.panel(snapshot);
    const token=html.match(/data-side-light-panel="(\d+)"/)?.[1];
    root=token?{dataset:{sideLightPanel:token},querySelector:selector=>nodes[selector]}:null;
    return html;
  }
  function target(field,value,options={}) {
    const attached=root;
    return {dataset:{sideLight:field},tagName:field==='effect'?'SELECT':'INPUT',
      type:field==='colour'?'color':field==='rainbow'?'checkbox':'range',
      value:String(value),checked:!!value,disabled:false,isConnected:true,
      closest:()=>attached,style:{setProperty(name,value){this[name]=value;}},...options};
  }
  function dispatch(event,field,value,options={}) {
    const element=typeof field==='object'?field:target(field,value,options);
    listeners[event]({target:element});return element;
  }
  return {context,edits,nodes,mount,target,dispatch,get snapshot(){return snapshot;},
    set snapshot(value){snapshot=value;},get root(){return root;}};
}

test('only a connected verified R68 full snapshot exposes side controls',()=>{
  const f=fixture();
  assert.match(f.mount(),/Side lighting/);
  for(const mutate of [c=>{c.dev=null;},c=>{c.dev.device.opened=false;},
    c=>{c.dev.board.writable=false;},c=>{c.dev.deviceId=2902;},c=>{c.current='local';},
    c=>{delete c.base.sideLight;},c=>{c.base.sideLight.speed=4;}]) {
    const missing=fixture();mutate(missing.context);assert.equal(missing.mount(),'');
  }
  assert.equal(fixture({sideLight:null}).mount(),'');
  assert.equal(fixture({sideLight:{...f.snapshot.sideLight,effect:14}}).mount(),'');
});
test('panel lists only the six R68 side effects and exact discrete bounds',()=>{
  const f=fixture(),html=f.mount();
  for(const label of ['Off','Static','Breathing','Neon','Wave','Snake'])assert.match(html,new RegExp('>'+label+'</option>'));
  assert.equal((html.match(/<option /g)||[]).length,6);
  assert.match(html,/id="r68-side-bright"[^>]*min="0" max="4" step="1"/);
  assert.match(html,/id="r68-side-speed"[^>]*min="0" max="3" step="1"/);
  assert.match(html,/data-side-light-value="bright">75%/);
  assert.match(html,/data-side-light-value="speed">3 \/ 4/);
  assert.doesNotMatch(html,/onclick|onchange|oninput/);
});
test('drag previews locally and one released edit copies semantic fields without raw or main lighting',()=>{
  const f=fixture();f.mount();
  const slider=f.dispatch('input','bright',2);
  assert.equal(f.edits.length,0);assert.equal(f.nodes['[data-side-light-value="bright"]'].textContent,'50%');
  assert.equal(slider.style['--fill'],'50%');
  f.dispatch('change',slider);
  assert.deepEqual(f.edits,[{sideLight:{effect:4,speed:2,bright:2,option:0,rainbow:false,rgb:[22,33,44]}}]);
  assert.deepEqual(f.snapshot.light,{effect:9,rgb:[50,60,70]});
  assert.equal('raw' in f.edits[0].sideLight,false);
});
test('colour edits select a fixed colour and rainbow edits preserve RGB',()=>{
  const f=fixture();f.snapshot.sideLight.rainbow=true;f.mount();
  f.dispatch('input','colour','#AABBCC');
  assert.equal(f.edits.length,0);assert.equal(f.nodes['[data-side-light-hex]'].textContent,'#AABBCC');
  f.dispatch('change','colour','#AABBCC');
  assert.deepEqual(f.edits[0].sideLight.rgb,[170,187,204]);assert.equal(f.edits[0].sideLight.rainbow,false);
  f.mount();f.dispatch('change','rainbow',true);
  assert.equal(f.edits[1].sideLight.rainbow,true);assert.deepEqual(f.edits[1].sideLight.rgb,[170,187,204]);
});
test('Neon cycles automatically; Off and Static disable controls the effect does not use',()=>{
  const f=fixture();f.mount();f.dispatch('change','effect',3);
  assert.equal(f.edits[0].sideLight.rainbow,true);
  const neon=f.mount();
  assert.match(neon,/Colours cycle automatically/);
  assert.match(neon,/data-side-light="colour"[^>]*disabled/);
  assert.match(neon,/data-side-light="rainbow"[^>]*disabled/);
  f.dispatch('change','colour','#ffeedd');f.dispatch('change','rainbow',false);
  assert.equal(f.edits.length,1);
  f.dispatch('change','effect',0);const off=f.mount();
  for(const field of ['bright','speed','colour','rainbow'])assert.match(off,new RegExp('data-side-light="'+field+'"[^>]*disabled'));
  f.dispatch('change','bright',1);f.dispatch('change','speed',1);assert.equal(f.edits.length,2);
  f.dispatch('change','effect',1);const still=f.mount();
  assert.match(still,/data-side-light="speed"[^>]*disabled/);
  assert.doesNotMatch(still,/data-side-light="bright"[^>]*disabled/);
});
test('no-op, malformed, out-of-range and unrelated events never edit a profile',()=>{
  const f=fixture();f.mount();
  for(const [field,value,options] of [['effect',4],['speed',2],['bright',3],['colour','#16212c'],
    ['rainbow',false],['effect',6],['bright',5],['speed',4],['speed',-1],['speed','2.5'],
    ['bright','NaN'],['colour','#bad'],['colour','#xyzabc'],['colour','#abcdef',{type:'text'}],
    ['rainbow',true,{type:'text'}],['unknown',1],['bright',2,{disabled:true}],
    ['bright',2,{tagName:'DIV'}]])f.dispatch('change',field,value,options);
  assert.equal(f.edits.length,0);
});
test('stale nodes, disconnect, device/profile changes, other pages and sync guards prevent edits',()=>{
  for(const mutate of [f=>{f.context.dev=null;},f=>{f.context.dev.device.opened=false;},
    f=>{f.context.dev={...f.context.dev};},f=>{f.context.current='local';},
    f=>{f.snapshot.slot=2;},f=>{f.context.view='test';},f=>{f.context.busy=true;},
    f=>{f.context.slotChanging=true;},f=>{f.context.failedSync={};},f=>{f.mount();},
    f=>{f.context.document.querySelector=()=>null;},f=>{f.root.dataset.sideLightPanel='old';}]) {
    const f=fixture();f.mount();const node=f.target('bright',2);mutate(f);
    f.dispatch('input',node);f.dispatch('change',node);assert.equal(f.edits.length,0);
  }
  const f=fixture();f.mount();f.dispatch('change','bright',2,{isConnected:false});assert.equal(f.edits.length,0);
});
test('keyboard focus returns to the replacement control after the profile rerenders',()=>{
  const f=fixture();f.mount();const node=f.target('bright',2,{id:'r68-side-bright'});
  let focus;
  f.context.document.activeElement=node;
  f.context.document.getElementById=id=>({disabled:false,focus:options=>{focus={id,options:clone(options)};}});
  f.dispatch('change',node);
  assert.deepEqual(focus,{id:'r68-side-bright',options:{preventScroll:true}});
});
