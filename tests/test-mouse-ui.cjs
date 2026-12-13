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
  const state={dpi:800,polling:1000};
  const session=Object.freeze({name:'Verified test mouse',kind:'hidpp',capabilities:{dpi:{min:100,max:10000,step:100},polling:{values:[125,500,1000]}},
    get state(){return {...state};},get closed(){return closed>0;},
    async read(){reads++;if(options.readGate)await options.readGate;return {...state};},
    async write(changes){Object.assign(state,changes);return {...state};},async close(){closed++;}});
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const context={console,crypto:webcrypto,performance,AbortController,URL,Blob,setTimeout,clearTimeout,setInterval,clearInterval,
    window:{isSecureContext:true,addEventListener(){}},navigator:{hid:{requestDevice(){calls.push('request');return options.choose||Promise.resolve([device]);},addEventListener(type,fn){events['hid-'+type]=fn;}}},
    document:{addEventListener(type,fn){events[type]=fn;},querySelector(){return null;},querySelectorAll(){return[];}},
    localStorage:{getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value)},
    action:{},view:'mouse',page:'mouse',prefs:{motion:true},
    $:()=>null,$$:()=>[],esc,icon:()=>'',ib:()=>'',btn:(id,label)=>'<button data-do="'+id+'">'+label+'</button>',
    option:(value,label,now)=>'<option value="'+value+'" '+(value===now?'selected':'')+'>'+esc(label)+'</option>',
    appWordmark:()=> 'OPENTILITY',browserBadge:()=>'',render(){calls.push('render');},modal(){},dlg:{close(){}},
    mouseWindows:{stop(){calls.push('stop');},available(){return false;},running(){return false;},validate(){}}
  };
  context.window.localStorage=context.localStorage;context.window.crypto=webcrypto;context.window.performance=performance;
  context.window.MouseHardware={filters:[{vendorId:0x046d}],match:()=>true,async connect(d,opts){calls.push('connect');disconnected=opts.onDisconnect;return session;}};
  vm.createContext(context);vm.runInContext(core,context);vm.runInContext(source+'\nglobalThis.UI=mouseWorkspace;',context);
  context.UI.profile();
  return {context,calls,events,device,session,closed:()=>closed,reads:()=>reads,disconnect:()=>disconnected(new Error('Device disconnected')),store};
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
  const f=fixture(),p=f.context.window.MouseCore.defaultProfile({name:'Restored mouse'});
  f.context.window.MouseCore.save({version:1,activeId:p.id,profiles:[p]});f.context.UI.reload();
  assert.equal(f.context.UI.profile().name,'Restored mouse');assert.ok(f.calls.includes('stop'));assert.ok(!f.calls.includes('connect'));
});

test('Mouse view is isolated from keyboard undo and has a dedicated navigation destination',()=>{
  const actions=fs.readFileSync(path.join(root,'actions.js'),'utf8'),shell=fs.readFileSync(path.join(root,'shell.js'),'utf8');
  assert.match(actions,/\['gamepad', 'universal', 'lab', 'mouse'\]\.includes\(view\)/);
  assert.match(actions,/view === 'mouse' && target !== 'mouse'\) mouseWorkspace\.leave\(\)/);
  assert.match(shell,/\['help', 'support', 'settings', 'universal', 'lab', 'gamepad', 'mouse',/);
});
