const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const modules = ['boards', 'device', 'model', 'advanced', 'lighting', 'sync', 'advanced-presets'];
const sourceDir = fs.existsSync(join(__dirname, '../web/advanced-presets.js')) ? 'web' : 'app';
const source = modules.map(name => fs.readFileSync(join(__dirname, '..', sourceDir, name + '.js'), 'utf8')).join('\n');
function fixture(setup = '') {
  const context = vm.createContext({ structuredClone, crypto: require('node:crypto'),
    matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {}, document: { addEventListener() {}, querySelector: () => null },
    render() {}, setTimeout: () => 1, clearTimeout() {} });
  context.window = context;
  const run = text => vm.runInContext(text, context);
  run(`let presetEditing = true, presetFeature = true;
    const keyboardCapabilities = {currentReport: () => ({editing:presetEditing, local:!dev,
      available:{mt:presetFeature,dks:presetFeature,advanced:presetFeature,snap:presetFeature},
      reason: () => 'This setting was not verified on the connected keyboard.'})};`);
  run(source);
  run(`base.firmware = 'V504'; dev = {deviceId:2902}; current = 'device'; const patch = active().patch;`);
  run(setup);
  return { run, plan: context.planAdvancedPreset, read: (text = 'state()') => structuredClone(run(text)) };
}
function blocked(offer, message) {
  assert.equal(offer.ok, false);
  assert.match(offer.reason, message);
  assert.equal(offer.apply(), false);
}
test('review and cards make no edits; confirmed Mod Tap is one live edit and one undo', () => {
  const { run, read, plan } = fixture();
  const original = read();
  const offer = plan('tap-control');
  assert.equal(offer.ok, true, offer.reason);
  assert.equal(offer.changes, 1);
  assert.match(run('advancedPresets.card()'), /Review setup/);
  assert.deepEqual(read(), original);
  assert.deepEqual(read('[revision, undoStack.length, nextTarget]'), [0, 0, null]);
  assert.equal(offer.apply(), true);
  assert.equal(offer.apply(), false);
  const key = read('byCode.CapsLock.i');
  assert.deepEqual(read(`advSpec(state(), ${key})`), {kind:3,tap:[0,0,41,0],hold:[0,0,224,0],ms:200});
  assert.deepEqual(read('[revision, undoStack.length]'), [1, 1]);
  assert.deepEqual(read('nextTarget.target'), read());
  run('replaceDraft(undoStack.pop())');
  assert.deepEqual(read(), original);
});
test('two movement pairs preserve a third pair and can complete an existing matching pair', () => {
  const { plan, read } = fixture(`patch.advanced = {77:{kind:7,partner:89},89:{kind:7,partner:77},9:{kind:7,partner:21},21:{kind:7,partner:9}};`);
  const original = read();
  const offer = plan('movement-pairs');
  assert.equal(offer.ok, true, offer.reason);
  assert.equal(offer.changes, 2);
  assert.equal(offer.apply(), true);
  assert.deepEqual(read('advActivePairs(state()).map(p=>[p.i,p.partner]).sort((a,b)=>a[0]-b[0])'), [[9,21],[14,15],[77,89]]);
  for (const i of [9,21,77,89]) {
    assert.equal(read(`state().mode[${i}]`), original.mode[i]);
    assert.equal(read(`state().snap[${i}]`), original.snap[i]);
  }
  assert.equal(plan('movement-pairs').already, true);
});
test('a conflicting pair blocks the entire preset and never breaks either partner', () => {
  const { plan, read } = fixture('patch.advanced={9:{kind:7,partner:14},14:{kind:7,partner:9}};');
  const original = read();
  blocked(plan('movement-pairs'), /already has an advanced action/);
  assert.deepEqual(read(), original);
  assert.deepEqual(read('[revision, undoStack.length, nextTarget]'), [0,0,null]);
});
test('DKS stages keep Rapid Trigger, Fn mapping and unrelated tuning while replacing explicit points', () => {
  const { plan, read } = fixture(`patch.keys[14]={act:60,rel:20,rt:true,press:12,lift:16,fn:[0,0,8,0]}; patch.keys[82]={act:42,rel:14};`);
  const offer = plan('walk-sprint');
  assert.equal(offer.ok, true, offer.reason);
  assert.equal(offer.apply(), true);
  assert.equal(read('state().mode[14]'), 130);
  assert.deepEqual(read('patch.keys[14]'), {rt:true,press:12,lift:16,fn:[0,0,8,0]});
  assert.deepEqual(read('patch.keys[82]'), {act:42,rel:14});
  for (const i of read('[byCode.KeyW.i,byCode.KeyA.i,byCode.KeyS.i,byCode.KeyD.i]')) {
    assert.equal(read(`state().dks[${i}]`),80);
    assert.equal(read(`state().act[${i}]`),220);
    assert.deepEqual(read(`state().actions[${i}]`),[11,8,0,0]);
    assert.deepEqual(read(`state().layers[0][${i}]`),[0,0,225,0]);
  }
  assert.equal(plan('walk-sprint').already, true);
});
test('normal remaps, macros and other advanced actions require explicit removal', () => {
  for (const setup of ['patch.keys[9]={map:[0,0,8,0]}', 'base.map[9]=[9,0,2,0]', 'base.mode[9]=4']) {
    const { plan, read } = fixture(setup);
    const original = read();
    blocked(plan('walk-sprint'), /remap or macro|advanced action/);
    assert.deepEqual(read(), original);
    assert.equal(read('revision'),0);
  }
});
test('capabilities and paused/in-flight contexts are checked before review and again on apply', () => {
  for (const change of ['presetFeature=false', 'presetEditing=false', 'busy=true', 'slotChanging=true', "failedSync='disconnected'", 'syncSession++', 'dev={deviceId:2902}', 'current=profiles[0].id', 'patch.keys[82]={act:52,rel:20}']) {
    const { plan, run, read } = fixture();
    const offer = plan('toggle-shift');
    assert.equal(offer.ok,true);
    run(change);
    assert.equal(offer.apply(),false,change);
    assert.equal(read('revision'),0);
  }
  const { plan, run } = fixture();
  run('presetFeature=false'); blocked(plan('toggle-shift'), /not verified/);
  run('presetFeature=true; base.mt=null'); blocked(plan('tap-control'), /Mod Tap|unavailable|Unsupported/);
});
test('offline preview stays local and malformed IDs never create changes', () => {
  const { plan, run, read } = fixture('dev=null; current=profiles[0].id;');
  blocked(plan('unknown'), /listed setup/);
  assert.equal(plan('toggle-shift').apply(),true);
  assert.equal(read('nextTarget'),null);
  run('delete byCode.CapsLock');
  blocked(plan('tap-control'), /layout/);
});
