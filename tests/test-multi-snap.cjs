/* Multiple Snappy Tappy pairs use the real profile and live-write queue.
   Timers are inert: these tests never contact a physical keyboard. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const sourceDir = fs.existsSync(join(__dirname, '../web/advanced.js')) ? 'web' : 'app';
const source = ['boards', 'device', 'model', 'advanced', 'lighting', 'sync']
  .map(name => fs.readFileSync(join(__dirname, '..', sourceDir, name + '.js'), 'utf8')).join('\n');
function fixture(setup = '') {
  const listeners = new Map(), records = new Map(), errors = [];
  const on = (event, fn) => {
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push(fn);
  };
  const context = vm.createContext({
    structuredClone, crypto: require('node:crypto'),
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: key => records.get(key) || null, setItem: (key, val) => records.set(key, val) },
    addEventListener: on,
    document: { addEventListener: on, querySelector: () => null, querySelectorAll: () => [] },
    render() {}, board() {}, panels() {}, icon: () => '',
    setTimeout: () => 1, clearTimeout() {}, explain: (title, message) => errors.push(message),
  });
  context.window = context;
  const run = program => vm.runInContext(program, context);
  run(source);
  run(`base.firmware = 'V505'; dev = {deviceId: 2902}; current = 'device'; view = 'advanced';
       const patch = active().patch; advTool.tab = 7; advSetup(state());`);
  run(setup);
  const read = (expression = 'state()') => structuredClone(run(expression));
  return { run, read, records, errors, blur: () => (listeners.get('blur') || []).forEach(fn => fn()) };
}
function addShortcuts(run) {
  for (let i = 0; i < 3; i++) run(`advAction('pair-${i}'); advAction('enable');`);
}
const pairList = 'advActivePairs(state()).map(({i, partner}) => [i, partner]).sort((a,b) => a[0]-b[0])';
const threePairs = [[9,21], [14,15], [77,89]];

test('three shortcut pairs stay active together and each add is one live, undoable edit', () => {
  const {run, read} = fixture();
  addShortcuts(run);
  assert.deepEqual(read(pairList), threePairs);
  assert.deepEqual(read('[revision, undoStack.length]'), [3,3]);
  assert.deepEqual(read('nextTarget.target'), read());
  for (const [a,b] of threePairs) {
    assert.deepEqual(read(`[state().snap[${a}], state().snap[${b}], state().mode[${a}] & 127, state().mode[${b}] & 127]`), [b,a,7,7]);
  }
  const before = read('active().patch');
  run('advNewPair()');
  assert.deepEqual(read('active().patch'), before, 'opening Add pair must not write');
  assert.deepEqual(read('[revision, undoStack.length]'), [3,3]);
});

test('removing one pair and undoing preserves both other pairs', () => {
  const {run, read} = fixture();
  addShortcuts(run);
  const all = read();
  run("advAction('clear-14')");
  assert.deepEqual(read(pairList), [[9,21],[77,89]]);
  assert.deepEqual(read('[state().snap[14], state().snap[15], state().mode[14] & 127, state().mode[15] & 127]'), [255,255,0,0]);
  assert.equal(read('undoStack.length'), 4);
  run('replaceDraft(undoStack.pop())');
  assert.deepEqual(read(), all);
  assert.deepEqual(read('nextTarget.target'), all);
});

test('selecting pairs, shortcuts and new keys leaves the profile and live queue untouched', () => {
  const {run, read} = fixture();
  addShortcuts(run);
  const before = read('active().patch'), queued = read('nextTarget');
  run('advSelectPair(14)');
  assert.deepEqual(read('advTool.pair'), [14,15]);
  run("advAction('pair-0')");
  assert.deepEqual(read('advTool.pair'), [9,21]);
  assert.equal(run('advCommitPair()'), true, 'an unchanged pair is a no-op');
  run("advAction('new'); advancedKey(27, {}); advancedKey(33, {});");
  assert.deepEqual(read('advTool.pair'), [27,33]);
  assert.equal(read('advTool.editPair'), null);
  assert.deepEqual(read('active().patch'), before);
  assert.deepEqual(read('nextTarget'), queued);
  assert.deepEqual(read('[revision, undoStack.length]'), [3,3]);
});

test('undoing a selected pair makes its editor stale without replacing another pair', () => {
  const {run, read} = fixture();
  addShortcuts(run);
  run('advSelectPair(77); replaceDraft(undoStack.pop());');
  assert.deepEqual(read(pairList), [[9,21],[14,15]]);
  const before = read('active().patch'), queued = read('nextTarget');
  const history = read('[revision, undoStack.length]');
  assert.equal(run('advCommitPair()'), false);
  assert.match(read('advTool.warning'), /pair changed/i);
  assert.deepEqual(read('active().patch'), before);
  assert.deepEqual(read('nextTarget'), queued);
  assert.deepEqual(read('[revision, undoStack.length]'), history);
  run("advAction('pair-2'); advAction('enable');");
  assert.deepEqual(read(pairList), threePairs, 'selecting a fresh shortcut can add it again');
});

test('editing an enabled pair replaces only that pair and round-trips through profile export', () => {
  const {run, read} = fixture();
  addShortcuts(run);
  const all = read();
  run('advSelectPair(9); advTool.pair = [9,27];');
  assert.equal(run('advCommitPair()'), true);
  assert.deepEqual(read(pairList), [[9,27],[14,15],[77,89]]);
  assert.deepEqual(read('[state().snap[21], state().mode[21] & 127]'), [255,0]);
  assert.equal(read('undoStack.length'), 4, 're-pair is a single undo step');
  const clean = read('sanitizePatch(JSON.parse(JSON.stringify(active().patch)))');
  assert.equal(Object.values(clean.advanced).filter(x => x.kind === 7).length, 6);
  assert.deepEqual(read('state(sanitizePatch(JSON.parse(JSON.stringify(active().patch))))'), read());
  run('replaceDraft(undoStack.pop())');
  assert.deepEqual(read(), all);
});

test('sharing a key with another pair, protected keys and unavailable firmware never queue a write', () => {
  for (const setup of [
    'advTool.pair = [9,9];',
    'advTool.pair = [59,21];',
    'advTool.pair = [0,21];',
    'base.mode[9] = 4; advTool.pair = [9,21];',
    'base.mode[9] = 99; advTool.pair = [9,21];',
    'base.map[9] = [9,0,0,0]; advTool.pair = [9,21];',
    'base.snap = null; advTool.pair = [9,21];',
  ]) {
    const {run, read} = fixture(setup);
    const before = read('active().patch');
    assert.equal(run('advCommitPair()'), false, setup);
    assert.deepEqual(read('active().patch'), before, setup);
    assert.deepEqual(read('[revision, undoStack.length, nextTarget]'), [0,0,null], setup);
    assert.ok(read('advTool.warning'), setup);
  }
  const {run, read} = fixture();
  addShortcuts(run);
  const before = read(), queued = read('nextTarget');
  run('advTool.editPair = null; advTool.pair = [9,14];');
  assert.equal(run('advCommitPair()'), false);
  assert.deepEqual(read(), before);
  assert.deepEqual(read('nextTarget'), queued);
  run('advSelectPair(9); advTool.pair = [9,14];');
  assert.equal(run('advCommitPair()'), false, 'editing cannot steal a key from another pair');
  assert.deepEqual(read(), before);
});

test('simultaneous previews keep independent last-pressed priority, ignore repeats and release on blur', () => {
  const {run, read, blur} = fixture();
  addShortcuts(run);
  const before = read('active().patch'), queued = read('nextTarget');
  run('advancedInput(9, true); advancedInput(14, true); advancedInput(21, true); advancedInput(15, true); advancedInput(77, true);');
  assert.deepEqual(read('[[9,21],[14,15],[77,89]].map(advPreviewWinner)'), [21,15,77]);
  run('advancedInput(9, true); advancedInput(89, true);');
  assert.deepEqual(read('[[9,21],[14,15],[77,89]].map(advPreviewWinner)'), [21,15,89], 'a repeat must not take priority');
  run('advancedInput(21, false); advancedInput(15, false);');
  assert.deepEqual(read('[[9,21],[14,15],[77,89]].map(advPreviewWinner)'), [9,14,89]);
  run('advancedInput(9, false);');
  assert.equal(run('advPreviewWinner([9,21])'), undefined);
  blur();
  assert.deepEqual(read('[[9,21],[14,15],[77,89]].map(advPreviewWinner)'), [undefined,undefined,undefined]);
  assert.deepEqual(read('active().patch'), before, 'preview must never edit the profile');
  assert.deepEqual(read('nextTarget'), queued, 'preview must never enqueue hardware writes');
});

test('tuning affects the selected pair while all other pairs stay enabled and unchanged', () => {
  const {run, read} = fixture();
  addShortcuts(run);
  const prior = read();
  run('advSelectPair(9); advAdjustPair("act", 60); advAdjustPair("rt"); advAdjustPair("press", 12);');
  const next = read();
  assert.deepEqual(read(pairList), threePairs);
  for (const i of [9,21]) {
    assert.equal(next.act[i], 60);
    assert.equal(next.press[i], 12);
    assert.equal(next.lift[i], 12);
    assert.equal(next.mode[i], 128|7);
  }
  for (const i of [14,15,77,89]) for (const field of ['act','rel','press','lift','mode','snap'])
    assert.equal(next[field][i], prior[field][i], `${field} ${i}`);
});
