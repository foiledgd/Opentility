/* node --test tests/test-clonekey.cjs
   Exercise the real model, advanced actions, undo and live queue. Timers
   are inert, so the queued snapshot never goes to a physical keyboard. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const modules = ['boards', 'device', 'model', 'advanced', 'lighting', 'sync', 'clonekey'];
const source = modules
  .map((name) => fs.readFileSync(join(__dirname, '../web', name + '.js'), 'utf8'))
  .join('\n');
function fixture(setup = '') {
  const context = vm.createContext({
    structuredClone,
    crypto: require('node:crypto'),
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem() {} },
    addEventListener() {},
    document: { addEventListener() {}, querySelector: () => null },
    render() {},
    setTimeout: () => 1,
    clearTimeout() {},
  });
  context.window = context;
  const run = (program) => vm.runInContext(program, context);
  run(source);
  run(`base.firmware = 'V505';
       dev = { deviceId: 2902 };
       current = 'device';
       const patch = active().patch;
       patch.keys[9] = { act: 40.5, rel: 12, rt: true, press: 4.5, lift: 10, dead: 7, top: 3.5 };`);
  run(setup);
  return {
    run,
    plan: context.planKeyCopy,
    read: (expression = 'state()') => structuredClone(run(expression)),
  };
}
function blocked(plan, pattern) {
  assert.equal(plan.ok, false);
  assert.match(plan.reason, pattern);
  assert.equal(plan.changes, 0);
  assert.equal(plan.apply(), false);
}

test('one drop copies only tuning, queues one live edit, and undoes as one step', () => {
  const { plan, run, read } = fixture(`
    patch.keys[21] = { map: [0,0,8,0], fn: [0,0,9,0], switchType: 2 };
    patch.advanced = {21:{kind:7,partner:14},14:{kind:7,partner:21}};
    patch.colors = {9:[0,0,255],21:[50,100,25]};
    patch.options = {swap:1};
  `);
  const original = read(),
    expected = structuredClone(original);
  const offer = plan(9, 21);
  assert.equal(offer.ok, true, offer.reason);
  assert.equal(offer.changes, 7);
  assert.deepEqual(read(), original);
  assert.deepEqual(read('[revision, undoStack.length, nextTarget]'), [0, 0, null]);
  assert.equal(offer.apply(), true);
  assert.equal(offer.apply(), false);
  for (const field of ['act', 'rel', 'press', 'lift', 'dead', 'top'])
    expected[field][21] = original[field][9];
  expected.mode[21] = 128 | 7;
  assert.deepEqual(read(), expected);
  assert.deepEqual(read('nextTarget.target'), expected);
  blocked(plan(9, 21), /already match/);
  assert.deepEqual(read('[revision, undoStack.length]'), [1, 1]);
  run('replaceDraft(undoStack.pop())');
  assert.deepEqual(read(), original);
  assert.equal(offer.apply(), false);
});

test('individual scopes stay independent, including the disabled RT sensitivities', () => {
  const { plan, read } = fixture('patch.keys[9].rt = false; base.mode[21] = 128 | 4;');
  assert.equal(plan(9, 21, 'act').apply(), true);
  assert.deepEqual(read('patch.keys[21]'), { act: 40.5, rel: 12 });
  assert.equal(plan(9, 21, 'rapid').apply(), true);
  assert.deepEqual(read('patch.keys[21]'), { act: 40.5, rel: 12, press: 4.5, lift: 10, rt: false });
  assert.equal(read('state().mode[21]'), 4);
  assert.equal(plan(9, 21, 'dead').apply(), true);
  assert.deepEqual(read('patch.keys[21]'), read('patch.keys[9]'));
  assert.deepEqual(read('[revision, undoStack.length]'), [3, 3]);
});

test('local profiles use effective values and remain exportable on a board with no top zone', () => {
  const { plan, read } = fixture(`
    base.firmware = 'V303'; base.top = null; base.act[9] = 60; base.rel[9] = 26; base.dead[9] = 0;
    current = profiles[0].id;
    active().patch = {keys:{9:{rt:true,press:9,lift:12}}};
  `);
  const offer = plan(9, 21);
  assert.equal(offer.changes, 6);
  assert.equal(offer.apply(), true);
  assert.deepEqual(read('sanitizePatch(active().patch).keys[21]'), {
    act: 60,
    rel: 26,
    rt: true,
    press: 9,
    lift: 12,
    dead: 0,
  });
  assert.equal(read('state().top'), null);
});

test('DKS thresholds are protected in either direction while independent RT remains available', () => {
  const { plan, read } = fixture(`
    patch.advanced = {21:{kind:2,first:45,second:210,actions:[1,0,0,0],maps:[[0,0,9,0]]}};
  `);
  blocked(plan(9, 21), /Dynamic Keystroke/);
  blocked(plan(21, 9, 'act'), /Dynamic Keystroke/);
  const expected = read();
  expected.mode[21] |= 128;
  expected.press[21] = 4.5;
  expected.lift[21] = 10;
  assert.equal(plan(9, 21, 'rapid').apply(), true);
  assert.deepEqual(read(), expected);
});

test('colour copies only one LED and leaves the brush, effect, and tuning untouched', () => {
  const { plan, read, run } = fixture('patch.colors = {9:[15,0,224]};');
  blocked(plan(9, 21, 'color'), /per-key/);
  run('patch.light = { effect:13, option:0, rainbow:false }');
  const expected = read();
  expected.colors[21] = [15, 0, 224];
  assert.equal(plan(9, 21, 'color').apply(), true);
  assert.deepEqual(read(), expected);
  blocked(plan(9, 21, 'color'), /already/);
  run('patch.colors[9][0] = 300');
  blocked(plan(9, 21, 'color'), /colour/);
  assert.deepEqual(read('patch.colors[21]'), [15, 0, 224]);
});

test('identical inherited factory points outside editable limits stay out of the patch', () => {
  const { plan, read } = fixture(`
    base.act[9] = base.act[21] = 200;
    base.rel[9] = base.rel[21] = 280;
    patch.keys[9] = { rt: true };
  `);
  blocked(plan(9, 21, 'act'), /already match/);
  const offer = plan(9, 21);
  assert.equal(offer.changes, 1);
  assert.equal(offer.apply(), true);
  assert.deepEqual(read('[patch.keys[21].act, patch.keys[21].rel]'), [undefined, undefined]);
  assert.deepEqual(read('[state().act[21], state().rel[21], state().mode[21]]'), [200, 280, 128]);
});

test('invalid data and reserved IDs leave the whole patch and live queue alone', () => {
  const { plan, read, run } = fixture();
  blocked(plan(0, 21), /Choose a key/);
  blocked(plan(9, '21'), /Choose a key/);
  blocked(plan(9, 9), /different/);
  blocked(plan(9, 21, 'map'), /setting/);
  run('base.mode[21] = 6');
  blocked(plan(9, 21), /mode/);
  run('base.mode[21] = 0; patch.keys[9].rel = 4');
  blocked(plan(9, 21), /release/);
  run('patch.keys[9].rel = 12; patch.keys[9].press = 220');
  blocked(plan(9, 21), /sensitivity/);
  assert.deepEqual(read('[patch.keys[21], undoStack.length, nextTarget]'), [undefined, 0, null]);
});

test('an obsolete drag cannot land on a new session, slot, device or modified profile', () => {
  for (const change of [
    'dev = {}',
    'base.slot++',
    'syncReset()',
    'current = profiles[0].id',
    'failedSync = "disconnected"',
    'busy = true',
    'slotChanging = true',
    'patch.keys[9].act = 60',
  ]) {
    const { plan, run, read } = fixture();
    const offer = plan(9, 21);
    assert.equal(offer.ok, true);
    run(change);
    assert.equal(offer.apply(), false, change);
    assert.deepEqual(read('[patch.keys[21], undoStack.length, nextTarget]'), [undefined, 0, null]);
  }
});
