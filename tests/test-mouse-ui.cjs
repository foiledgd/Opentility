const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {webcrypto} = require('node:crypto');
const root=path.resolve(__dirname,'../app');
const core=fs.readFileSync(path.join(root,'mouse-core.js'),'utf8');
const source=fs.readFileSync(path.join(root,'mouse.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(options={}) {
  const events={},calls=[],store=new Map();
  const device={productName:'Test mouse'};
  let disconnected,closed=0,reads=0;
  const state={dpi:800,polling:1000,...options.state};
  const nodes=new Map();
  for(const id of ['overview','hint','community-nav','heading','panel','mouse-status','mouse-device-dpi','mouse-device-polling','mouse-device-color','mouse-device-brightness'])nodes.set('#'+id,{innerHTML:'',dataset:{},value:'',classList:{toggle(){}},replaceChildren(){},addEventListener(type,fn){this[type]=fn;}});
  const dialogEvents={};let modalHTML='';
  const dialog={open:false,addEventListener(type,fn,opts={}){(dialogEvents[type]??=new Set()).add(fn);opts.signal?.addEventListener('abort',()=>dialogEvents[type].delete(fn),{once:true});},querySelector(selector){return this.open&&modalHTML.includes('data-mouse-receiver-picker')?{focus(){}}:null;},close(){this.open=false;for(const fn of [...(dialogEvents.close||[])])fn();}};
  const session=Object.freeze({name:'Verified test mouse',kind:'hidpp',receiver:options.receiver,capabilities:options.capabilities||{dpi:{min:100,max:10000,step:100},polling:{values:[125,500,1000]}},
    get state(){return {...state};},get closed(){return closed>0;},
    async read(){reads++;if(options.readGate)await options.readGate;return {...state};},
    async write(changes){calls.push({write:changes});Object.assign(state,changes);return {...state};},async close(){closed++;}});
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const context={console,crypto:webcrypto,performance,AbortController,URL,Blob,setTimeout,clearTimeout,setInterval,clearInterval,
    window:{isSecureContext:true,addEventListener(){}},navigator:{hid:{requestDevice(){calls.push('request');return options.choose||Promise.resolve([device]);},addEventListener(type,fn){events['hid-'+type]=fn;}}},
    document:{addEventListener(type,fn){events[type]=fn;},querySelector(){return null;},querySelectorAll(){return[];}},
    localStorage:{getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value)},
    action:{},view:'mouse',page:'mouse',prefs:{motion:true},
    $:selector=>nodes.get(selector)||null,$$:()=>[],esc,icon:()=>'',ib:()=>'',btn:(id,label,icon,kind,disabled)=>'<button data-do="'+id+'" '+(disabled?'disabled':'')+'>'+label+'</button>',
    option:(value,label,now)=>'<option value="'+value+'" '+(value===now?'selected':'')+'>'+esc(label)+'</option>',
    appWordmark:()=> 'OPENTILITY',browserBadge:()=>'',render(){calls.push('render');},modal(title,html){modalHTML=html;dialog.open=true;},dlg:dialog
  };
  if(options.desktop)context.mouseWindows={stop(){calls.push('stop');},available(){return true;},running(){return false;},validate(){},review(){calls.push('review');}};
  context.window.localStorage=context.localStorage;context.window.crypto=webcrypto;context.window.performance=performance;
  context.window.MouseHardware={filters:[{vendorId:0x046d}],match:()=>true,async connect(d,opts){calls.push('connect');disconnected=opts.onDisconnect;if(options.candidates){try{const slot=await opts.selectReceiverMouse(options.candidates);calls.push({selectedSlot:slot});}catch(error){closed++;throw error;}}return session;}};
  vm.createContext(context);vm.runInContext(core,context);vm.runInContext(source+'\nglobalThis.UI=mouseWorkspace;',context);
  context.UI.profile();
  return {context,calls,events,device,session,closed:()=>closed,reads:()=>reads,disconnect:()=>disconnected(new Error('Device disconnected')),store,nodes,dialog,modalHTML:()=>modalHTML,
    chooseSlot(slot){for(const fn of [...(dialogEvents.click||[])])fn({target:{closest:()=>({dataset:{mouseReceiverSlot:String(slot)},hasAttribute:()=>false})}});},
    cancelPicker(){for(const fn of [...(dialogEvents.click||[])])fn({target:{closest:()=>({dataset:{},hasAttribute:()=>true})}});},
    panel(name='customize'){events.click({target:{closest:()=>({dataset:{mouseTab:name}})}});context.UI.renderPanel();return nodes.get('#panel').innerHTML;}
  };
}

test('USB permission request is synchronous and a frozen getter-only session connects',async()=>{
  const f=fixture();f.context.action['mouse-connect']();
  assert.equal(f.calls[0],'request');
  await settle();
  assert.equal(f.reads(),1);assert.equal(f.closed(),0);
  assert.match(f.context.UI.top(),/Verified test mouse/);
  assert.match(f.context.UI.top(),/Disconnect/);
});

test('protocol disconnect clears stale capabilities and offers reconnect',async()=>{
  const f=fixture();f.context.action['mouse-connect']();await settle();f.disconnect();
  assert.match(f.context.UI.top(),/Connect Mouse/);assert.doesNotMatch(f.context.UI.top(),/Verified test mouse/);
});

test('leaving during the first read closes the pending session without restoring it',async()=>{
  let resolve;const gate=new Promise(done=>resolve=done);const f=fixture({readGate:gate});
  f.context.action['mouse-connect']();await settle();f.context.UI.leave();f.context.view='universal';resolve();await settle();
  assert.ok(f.closed()>=1);assert.match(f.context.UI.top(),/Connect Mouse/);assert.doesNotMatch(f.context.UI.top(),/Verified test mouse/);
});

test('leaving while chooser is open prevents connecting a late device selection',async()=>{
  let resolve;const choose=new Promise(done=>resolve=done);const f=fixture({choose});
  f.context.action['mouse-connect']();f.context.UI.leave();f.context.view='universal';resolve([f.device]);await settle();
  assert.ok(!f.calls.includes('connect'));
});

test('restore reloads local profiles and stops software actions without device writes',()=>{
  const f=fixture({desktop:true}),p=f.context.window.MouseCore.defaultProfile({name:'Restored mouse'});
  f.context.window.MouseCore.save({version:1,activeId:p.id,profiles:[p]});f.context.UI.reload();
  assert.equal(f.context.UI.profile().name,'Restored mouse');assert.ok(f.calls.includes('stop'));assert.ok(!f.calls.includes('connect'));
});

test('Mouse view is isolated from keyboard undo and has a dedicated navigation destination',()=>{
  const actions=fs.readFileSync(path.join(root,'actions.js'),'utf8'),shell=fs.readFileSync(path.join(root,'shell.js'),'utf8');
  assert.match(actions,/\[[^\]]*'mouse'[^\]]*\]\.includes\(view\) && !dlg\.open/);
  assert.match(actions,/view === 'mouse' && target !== 'mouse'\) mouseWorkspace\.leave\(\)/);
  assert.match(shell,/['"]mouse['"]/);
});


test('browser mouse customization has real settings first and no shortcut editors or routes',()=>{
  const f=fixture(),html=f.panel();
  assert.ok(html.indexOf('Device settings')<html.indexOf('Your mouse'));
  assert.match(html,/Mouse DPI/);assert.match(html,/Polling rate/);assert.match(html,/RGB lighting/);
  assert.match(html,/Reference DPI/);
  assert.doesNotMatch(html,/Button actions|Record shortcut|data-mouse-binding|mouse-actions-review/);
  assert.equal(f.context.action['mouse-actions-review'],undefined);
  assert.equal(f.context.action['mouse-actions-stop'],undefined);
  f.events.click({target:{closest:()=>({dataset:{mouseRecord:'3'}})}});
  assert.doesNotMatch(f.panel(),/mouse-key-recorder/);
  assert.doesNotMatch(f.panel('compatibility'),/software actions|Windows button actions/);
});

test('Windows retains middle and side button actions and shortcut recording',()=>{
  const f=fixture({desktop:true}),html=f.panel();
  assert.match(html,/Button actions/);assert.match(html,/data-mouse-binding="1"/);
  assert.match(html,/data-mouse-binding="3"/);assert.match(html,/data-mouse-binding="4"/);
  assert.match(html,/Record shortcut/);assert.equal(typeof f.context.action['mouse-actions-review'],'function');
  f.context.action['mouse-actions-review']();assert.ok(f.calls.includes('review'));
  assert.match(f.panel('compatibility'),/Windows button actions/);
});

test('hardware capabilities enable actual DPI and polling fields without enabling RGB',async()=>{
  const f=fixture();let html=f.panel();
  assert.match(html,/<input id="mouse-device-dpi"[^>]*disabled/);
  f.context.action['mouse-connect']();await settle();html=f.panel();
  assert.doesNotMatch(html,/<input id="mouse-device-dpi"[^>]*disabled/);
  assert.doesNotMatch(html,/<select id="mouse-device-polling"[^>]*disabled/);
  assert.match(html,/<input id="mouse-device-color"[^>]*disabled/);
  f.nodes.get('#mouse-device-dpi').change({target:{value:'1200'}});await settle();
  assert.equal(f.session.state.dpi,1200);assert.equal(f.calls.filter(x=>x.write).length,1);
  assert.match(f.nodes.get('#mouse-status').textContent,/Device settings verified/);
});

test('RGB controls use capability readback and persistence instead of implying onboard storage',async()=>{
  const f=fixture({capabilities:{lighting:{color:true,brightness:true,readback:false,persistence:'while-connected'}}});
  f.context.action['mouse-connect']();await settle();const html=f.panel();
  assert.match(html,/<input id="mouse-device-dpi"[^>]*disabled/);
  assert.doesNotMatch(html,/<input id="mouse-device-color"[^>]*disabled/);
  assert.match(html,/hardware readback is unavailable/);assert.match(html,/Disconnect to restore device lighting/);
  f.nodes.get('#mouse-device-brightness').value='65';
  f.nodes.get('#mouse-device-color').change({target:{value:'#ff0000'}});await settle();
  assert.equal(f.session.state.lighting.color,'#ff0000');assert.equal(f.session.state.lighting.brightness,65);
  assert.match(f.nodes.get('#mouse-status').textContent,/Colour sent/);
  assert.doesNotMatch(f.nodes.get('#mouse-status').textContent,/verified|saved/i);
});


test('RGB acknowledgement is not presented as readback when only brightness can be verified',async()=>{
  const f=fixture({capabilities:{lighting:{color:true,brightness:true,readback:false,brightnessReadback:true,persistence:'device',zoneCount:2}},state:{lighting:{color:null,brightness:50,brightnessVerified:true,mixedBrightness:true}}});
  f.context.action['mouse-connect']();await settle();const html=f.panel();
  assert.match(html,/Brightness is verified/);assert.match(html,/RGB colour cannot be read back/);assert.match(html,/Applies to all 2 lighting zones/);assert.match(html,/Zones currently have different brightness/);
  assert.doesNotMatch(html,/Disconnect to restore device lighting/);
  f.nodes.get('#mouse-device-brightness').value='80';
  f.nodes.get('#mouse-device-color').change({target:{value:'#00ff00'}});await settle();
  assert.equal(f.nodes.get('#mouse-status').textContent,'RGB colour sent. Brightness verified.');
});


test('verified RGB scaling is labelled as scaling and feedback follows hardware verification',async()=>{
  const f=fixture({capabilities:{lighting:{color:true,brightness:true,readback:true,brightnessMethod:'rgb-scale',persistence:'while-connected'}},state:{lighting:{color:null,brightness:100,mode:'device-effect',active:false}}});
  f.context.action['mouse-connect']();await settle();const html=f.panel();
  assert.match(html,/Brightness scales the RGB colour/);assert.match(html,/Disconnect to restore device lighting/);
  f.nodes.get('#mouse-device-brightness').value='50';
  f.nodes.get('#mouse-device-color').change({target:{value:'#ffffff'}});await settle();
  assert.equal(f.nodes.get('#mouse-status').textContent,'RGB settings verified.');
});


const pairedMice=[{slot:1,name:'First mouse',wirelessProductId:'4082'},{slot:2,name:'Second mouse',wirelessProductId:'4093'}];
test('receiver selection uses only the chosen paired slot and distinguishes it from USB receiver name',async()=>{
  const f=fixture({candidates:pairedMice,receiver:{name:'Logitech LIGHTSPEED receiver',slot:2}});
  f.context.action['mouse-connect']();await settle();
  assert.equal(f.dialog.open,true);assert.equal(f.reads(),0);assert.match(f.modalHTML(),/First mouse/);assert.match(f.modalHTML(),/Second mouse/);
  f.chooseSlot(5);assert.equal(f.dialog.open,true);assert.equal(f.reads(),0);
  f.chooseSlot(2);await settle();assert.equal(f.dialog.open,false);assert.equal(f.reads(),1);
  assert.equal(f.calls.find(x=>x.selectedSlot)?.selectedSlot,2);
  assert.match(f.context.UI.top(),/Verified test mouse/);assert.match(f.context.UI.top(),/LIGHTSPEED · slot 2/);
  assert.equal(f.calls.filter(x=>x.write).length,0);
});

test('closing or cancelling the receiver picker releases the pending connection',async()=>{
  for(const cancel of [f=>f.dialog.close(),f=>f.cancelPicker()]){
    const f=fixture({candidates:pairedMice});f.context.action['mouse-connect']();await settle();cancel(f);await settle();
    assert.equal(f.dialog.open,false);assert.equal(f.reads(),0);assert.equal(f.closed(),1);
    assert.match(f.context.UI.top(),/Connect Mouse/);assert.match(f.nodes.get('#mouse-status').textContent,/selection cancelled/);
    assert.equal(f.calls.filter(x=>x.write||x.selectedSlot).length,0);
  }
});

test('navigation aborts receiver selection and late clicks cannot reopen or choose a slot',async()=>{
  const f=fixture({candidates:pairedMice});f.context.action['mouse-connect']();await settle();
  f.context.UI.leave();f.context.view='universal';await settle();
  assert.equal(f.dialog.open,false);assert.equal(f.reads(),0);assert.equal(f.closed(),1);
  f.chooseSlot(1);await settle();assert.equal(f.calls.filter(x=>x.selectedSlot).length,0);
  assert.match(f.context.UI.top(),/Connect Mouse/);
});

test('receiver picker escapes device names and rejects duplicate slots before presenting them',async()=>{
  const f=fixture({candidates:[{...pairedMice[0],name:'<img src=x onerror=alert(1)>'},pairedMice[1]]});
  f.context.action['mouse-connect']();await settle();assert.doesNotMatch(f.modalHTML(),/<img/);assert.match(f.modalHTML(),/&lt;img/);f.dialog.close();await settle();
  const invalid=fixture({candidates:[pairedMice[0],pairedMice[0]]});invalid.context.action['mouse-connect']();await settle();
  assert.equal(invalid.dialog.open,false);assert.equal(invalid.reads(),0);assert.equal(invalid.closed(),1);
  assert.match(invalid.nodes.get('#mouse-status').textContent,/invalid mouse list/);
});

test('wireless battery handles zero, coarse levels and unknown charge without inventing percentages',async()=>{
  for(const [state,expected,unexpected] of [
    [{battery:0,batteryStatus:'charging'},'Battery: 0% · Charging','Unknown'],
    [{battery:null,batteryLevel:'low'},'Battery: Low','Low%'],
    [{battery:null},'Battery: Unknown','Unknown%']
  ]){
    const f=fixture({capabilities:{battery:true},state});f.context.action['mouse-connect']();await settle();const html=f.panel();
    assert.ok(html.includes(expected));assert.ok(!html.includes(unexpected));
  }
});


test('receiver disconnect closes a pending selector and ignores late mouse choices',async()=>{
  const f=fixture({candidates:pairedMice});f.context.action['mouse-connect']();await settle();
  assert.equal(f.dialog.open,true);f.disconnect();await settle();
  assert.equal(f.dialog.open,false);assert.equal(f.closed(),1);assert.equal(f.reads(),0);
  assert.match(f.nodes.get('#mouse-status').textContent,/disconnected/i);
  f.chooseSlot(2);await settle();assert.equal(f.calls.filter(x=>x.selectedSlot||x.write).length,0);
});
