// Exercise the shared browser/desktop capability policy, navigation and rendered
// layouts without requesting a USB device or relying on an installed browser.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nodes = new Map();
const listeners = {};
let modalBody = "";
const document = {
  addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
  querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {});
    return nodes.get(selector);
  },
};
const context = vm.createContext({
  document, structuredClone, modal: (title, body) => {modalBody = body;},
  syncing: () => false, padSession: {}, matchMedia: () => ({matches: false}), addEventListener() {},
  action: {}, navigator: {}, dlg: {close() {}}, icon: () => '', MARK: '', browserBadge: () => '',
  stopPad() {}, localStorage: {setItem() {}}, crypto: require('node:crypto').webcrypto,
});
context.window = context;
const run = code => vm.runInContext(code, context);
for (const name of ['boards', 'catalog', 'model', 'universal', 'views', 'shell', 'capabilities', 'mainstream','budget','enthusiast','via','brands'])
  run(fs.readFileSync(path.join(__dirname, '../web', name + '.js'), 'utf8'));
run('const padSource = () => dev || travelDevice; const navigate = target => {view = target};');
const report = () => run('keyboardCapabilities.currentReport()');
const menu = () => { run('sidebar()'); return nodes.get('#sidebar').innerHTML; };

// Fresh workspaces are neutral; saved selections and actual device names remain intact.
assert.equal(run('prefs.keyboard'), 'Other keyboard');
assert.equal(run('prefs.home'), 'universal');
assert.equal(run('view'), 'universal');
assert.equal(run('displayModel(modelInfo())'), 'Universal keyboard');
assert.equal(report().editing, false);
run("prefs.keyboard='Missing model'");
assert.equal(run('displayModel(modelInfo())'), 'Universal keyboard');
assert.equal(run('driverHref(modelInfo())'), '');
run("travelDevice={board:{name:'Custom connected device'},travelAvailable:false}");
assert.equal(run('displayModel(modelInfo())'), 'Custom connected device');
assert.equal(report().editing, false);
run("travelDevice=null; restorePrefs({keyboard:'X68 HE',home:'gamepad'})");
assert.equal(run('prefs.keyboard'), 'X68 HE');
assert.equal(run('prefs.home'), 'universal');
assert.equal(run("canMenu('gamepad')"), false);
assert.equal(run('displayModel(modelInfo())'), 'Attack Shark X68 HE');
assert.equal(run('brandOf(modelInfo())'), 'Attack Shark');

for (const name of run("catalogItems.map(m => m.name)")) {
  context.keyName = name;
  run('prefs.keyboard = keyName');
  assert.equal(report().editing,run('boardsFor(keyName).some(b => b.writable)'),name);
  assert.equal(report().available.travel,false,name);
  assert.equal(report().available.universal,true,name);
  assert.ok(run('universalPanel(modelInfo(), boardsFor(keyName)[0])').includes('data-ut-key='),name);
}
run("prefs.keyboard='X68 HE'");
assert.equal(report().mode, 'Preview');
assert.equal(report().available.travel, false);
for (const id of ['quick','act','rgb','snap','macros','advanced','remap','performance','profiles'])
  assert.equal(run("canMenu('" + id + "')"),true,id);
run("action['cap-digital']()");
assert.equal(run('view'), 'universal');
assert.equal(report().mode, 'Digital');
const digital = menu();
assert.match(digital, /Universal keyboard/);
run('action.capabilities()');
assert.match(modalBody, /Press a letter key/);
assert.match(modalBody, /Use any keyboard/);
assert.doesNotMatch(modalBody, /data-do="reread"/);
context.dlg.open = true;
const result = {classList:{contains: () => false,add() {}}};
nodes.set('#cap-digital',result);
for (const keydown of listeners.keydown) keydown({code:'KeyQ'});
assert.match(result.innerHTML,/Digital input detected/);
assert.doesNotMatch(result.innerHTML,/KeyQ/);
context.dlg.open = false;
for (const id of ['quick','act','rapid','snap','advanced','rgb','macros','dead','performance']) {
  assert.equal(run("canMenu('" + id + "')"),false,id);
  assert.match(digital,new RegExp('data-do="nav-' + id + '" disabled aria-disabled="true" title="[^"]+"'));
}
for (const id of ['universal','lab','profiles'])
  assert.equal(run("canMenu('" + id + "')"),true,id);

assert.equal(run("canMenu('remap')"), false);
assert.equal(report().available.gamepad, false);
assert.doesNotMatch(digital, /nav-gamepad/);

for (const layout of run('digitalLayouts')) {
  context.choice = layout.id;
  run('restorePrefs({ digitalLayout: choice })');
  const html = run("universalPanel(modelInfo())");
  const matches = [...html.matchAll(/data-ut-key="([^"]+)"[^>]*style="left:([\d.]+)%;top:([\d.]+)%;width:([\d.]+)%;height:([\d.]+)%/g)];
  const count = layout.count + Number(!!layout.iso);
  assert.equal(matches.length,count,layout.label);
  assert.equal(new Set(matches.map(m => m[1])).size,count);
  const bounds = matches.map(m => m.slice(2).map(Number));
  bounds.forEach(([x,y,w,h],i) => {
    assert.ok(x>=0 && y>=0 && w>0 && h>0 && x+w<100.00001 && y+h<100.00001);
    bounds.slice(0,i).forEach(([a,b,c,d],j) => {
      assert.ok(x+w<=a+1e-6 || y+h<=b+1e-6 || a+c<=x+1e-6 || b+d<=y+1e-6,
        [layout.label, matches[i][1], matches[j][1]].join(' '));
    });
  });
}
run("prefs.keyboard='X68 HE'; travelDevice = {board: {name: prefs.keyboard}, travelAvailable:true}");
assert.equal(report().mode,'Analog');
run("travelDevice.readIssue='<script>'; action.capabilities()");
assert.match(modalBody, /data-do="reread"/);
assert.match(modalBody, /&lt;script/);
assert.doesNotMatch(modalBody, /<script>/);
assert.equal(report().editing,false);
assert.equal(report().available.act,false);
assert.match(menu(),/nav-act" disabled/);
run('travelDevice.travelAvailable = false');
assert.equal(report().mode,'Digital');
assert.equal(report().available.travel,false);
run("dev=travelDevice; travelDevice=null; base.snap=base.fn=base.macros=base.dks=base.colors=base.top=null;");
assert.equal(report().mode,'Onboard');
assert.equal(report().editing,true);
for (const key of ['snap','fn','macros','dks','colors','top','travel']) {
  assert.equal(report().available[key],false,key);
  assert.ok(report().reason(key));
}
for (const key of ['remap','rgb','act','dead','rapid','mt','advanced'])
  assert.equal(report().available[key],true,key);
assert.match(menu(), /nav-snap" disabled/);
assert.doesNotMatch(menu(), /nav-act" disabled/);
console.log('Passed keyboard capability, digital mode, read-only revisions and layout tests.');

run("dev.deviceId=3650;base.firmware='V502';base.precision=10;base.sideLight={effect:4,speed:2,bright:4,option:0,rainbow:false,rgb:[22,44,66]};action.capabilities();");
assert.equal(report().available.sideLight,true);
assert.match(modalBody,/Settings step: 0.001 mm/);
assert.doesNotMatch(modalBody,/accuracy|latency/);
run('base.sideLight=null');
assert.equal(report().available.sideLight,false);
assert.match(report().reason('sideLight'),/may support it/);
const unverified=run('keyboardCapabilities.inspect({rgbLight:{}},false,null,false)');
assert.match(unverified.reason('act'),/has not verified/);
assert.doesNotMatch(unverified.reason('act'),/does not expose/);
