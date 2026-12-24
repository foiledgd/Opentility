'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../web', name + '.js'), 'utf8');

test('controller backups remain inert and keep their exact valid maps', async () => {
  const writes = [], timers = [];
  const context = vm.createContext({structuredClone, Uint8Array,
    localStorage:{getItem:()=>JSON.stringify(context.saved), setItem:(...args)=>writes.push(args)},
    setInterval:fn=>timers.push(fn), document:{hidden:false}, dev:null, travelDevice:null,
    busy:false, syncing:()=>false, failedSync:false, dlg:{open:false}, view:'universal',
    toast(){}, setUniversalDepths:value=>{context.depths=value;}, clone:structuredClone,
    action:{}, safeProfile:value=>value,
  });
  vm.runInContext(source('padmath'), context);
  context.saved = vm.runInContext("({idx:1,maps:PadMath.presetNames.map((_,i)=>PadMath.defaults(i)),extras:[]})", context);
  context.saved.maps[1].controller = 'ds4';
  vm.runInContext(source('presets') + '\n' + source('input-state'), context);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(pcPads)', context)), JSON.parse(JSON.stringify(context.saved)));
  assert.equal(vm.runInContext('padSession.active', context), 0);
  assert.equal(vm.runInContext('padSession.listen', context), -1);
  assert.equal(writes.length, 0);
  assert.equal(timers.length, 1);
  context.dev = {travelAvailable:true, travelByCode:async()=>({KeyA:42})};
  await timers[0]();
  assert.deepEqual(context.depths, {KeyA:42});
  assert.equal(vm.runInContext('padSession.active', context), 0);
  assert.equal(writes.length, 0);
});

test('a saved Gamepad launch page falls back without deleting desktop preferences', () => {
  const src=source('shell'), boot=src.slice(src.indexOf('function boot()'));
  let rendered=0, accountReady;
  const restore=Promise.resolve();
  const context=vm.createContext({GALLERY_ONLY:false,initProfiles(){},boardInit(){},prefs:{home:'gamepad'},
    canMenu:target=>target!=='gamepad',render:()=>rendered++,accounts:{start:()=>restore},
    manager:{start:ready=>{accountReady=ready;}},location:{hash:''},
    navigator:{},view:'gamepad',page:'gamepad'});
  vm.runInContext(boot+';boot()',context);
  assert.equal(context.view,'universal');
  assert.equal(context.page,'keyboard');
  assert.equal(context.prefs.home,'gamepad');
  assert.equal(rendered,1);
  assert.equal(accountReady,restore);
});

test('the launch-page chooser shows the effective fallback without rewriting backups', () => {
  const src=source('shell');
  const prefsRow=src.slice(src.indexOf('function prefsRow('), src.indexOf('function applyAppearance('));
  const prefs={home:'gamepad'};
  const context=vm.createContext({prefs,prefsOptions:{home:[['mouse','Mouse'],['universal','Key Tester']]},
    canMenu:target=>target!=='gamepad',esc:String,
    option:(id,label,selected)=>'<option value="'+id+'"'+(id===selected?' selected':'')+'>'+label+'</option>'});
  const html=vm.runInContext(prefsRow+";prefsRow('home','Launch page','')",context);
  assert.match(html, /<option value="universal" selected>Key Tester<\/option>/);
  assert.doesNotMatch(html, /<option value="mouse" selected>/);
  assert.equal(prefs.home,'gamepad');
  assert.equal(JSON.parse(JSON.stringify(prefs)).home,'gamepad');
});

function remapFixture(editing=true) {
  const notices=[],changes=[];
  const context=vm.createContext({action:{},document:{addEventListener(){}},$(){return {addEventListener(){}};},
    keyboardCapabilities:{currentReport:()=>({editing,available:{fn:true}})},keys:[{i:0,hid:4}],
    byId:[{hid:4}],bindingReason:()=>'',state:()=>({}),selection(){},mapLayer:'map',syncSession:0,prefs:{keyboard:'test'},
    active:()=>({}),isUserMapping:Array.isArray,toast:(...args)=>notices.push(args),
    edit:fn=>{const patch={keys:{},companion:{4:{type:'text',text:'keep'}}};fn(patch);changes.push(patch);},
    clone:structuredClone,eq:(a,b)=>JSON.stringify(a)===JSON.stringify(b),render(){},first:()=>0});
  vm.runInContext(source('remap'),context);
  return {context,notices,changes,run:s=>vm.runInContext(s,context)};
}
test('software bindings cannot be assigned through direct web actions',()=>{
  const f=remapFixture();
  f.run("writeBinding(0,{type:'text',text:'blocked'})");
  f.run("writeBinding(0,[0,0,5,0],6)");
  assert.equal(f.changes.length,0);
  assert.equal(f.notices.length,2);
  assert.equal(f.run("typeof action['rb-start']"),'undefined');
  assert.equal(f.run("typeof action['remap-try']"),'undefined');
  assert.equal(f.run('companion.card()'),'');
  assert.throws(()=>f.run("updateMap({keys:{}},{i:0,extra:0,hid:4,layer:'map',value:{type:'text',text:'blocked'}})"),/Windows app/);
});
test('onboard assignments remain editable and leave retained software mappings intact',()=>{
  const f=remapFixture();
  f.run('writeBinding(0,[0,224,6,0])');
  assert.equal(f.changes.length,1);
  assert.deepEqual(Array.from(f.changes[0].keys[0].map),[0,224,6,0]);
  assert.equal(f.changes[0].companion[4].text,'keep');
  const digital=remapFixture(false);
  digital.run('writeBinding(0,[0,0,5,0])');
  assert.equal(digital.changes.length,0);
});
