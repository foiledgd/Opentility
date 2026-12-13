// Exercise the actual mouse schema and existing keyboard/cloud import pipeline.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const src = name => readFileSync(join(__dirname, '../app', name + '.js'), 'utf8');
function fixture() {
  const records = new Map();
  const localStorage = {
    getItem: key => records.get(key) ?? null,
    removeItem: key => records.delete(key),
    setItem: (key, value) => records.set(key, value),
  };
  let refreshed = 0;
  const scope = vm.createContext({
    localStorage, crypto: require('node:crypto').webcrypto, TextEncoder, TextDecoder,
    matchMedia: () => ({matches:false}), structuredClone, action: {},
    mouseWorkspace: {reload(){refreshed++;}},
    performance: {now: () => 1000},
  });
  scope.window = scope;
  const run = code => vm.runInContext(code, scope);
  for (const name of ['model', 'padmath', 'presets', 'extras', 'mouse-core']) run(src(name));
  run(src('gamepad').split('const canReadTravel')[0]);
  run(src('shell').slice(src('shell').indexOf('const prefsOptions'), src('shell').indexOf('function restorePrefs')));
  run(src('universal').split('const canDesignLayout')[0]);
  run(src('remap').split('function remapOnly')[0]);
  run(src('macros').split('function applyMacros')[0]);
  run(src('sync').split('function syncReset')[0]);
  run(src('cloud-profiles'));
  const api = run('cloudProfiles'), core = scope.MouseCore;
  core.save(core.load());
  return {api,core,scope,records,localStorage,run,refreshed:()=>refreshed};
}
const copy = value => JSON.parse(JSON.stringify(value));

test('file and encrypted workspace snapshots include validated isolated mouse profiles', () => {
  const {api,core,run} = fixture();
  const state = core.load();
  state.profiles[0].name = 'Travel mouse';
  state.profiles[0].dpi = 1600;
  core.save(state);
  const cloud = api.capture(), file = api.captureFile();
  assert.deepEqual(copy(file.mouse), copy(cloud.mouse));
  assert.equal(api.inspect(cloud).mouse, 1);
  assert.equal(api.inspectFile(file).mouse, 1);
  assert.equal(cloud.mouse.profiles[0].dpi, 1600);
  cloud.mouse.profiles[0].dpi = 400;
  assert.equal(core.load().profiles[0].dpi, 1600);
  assert.equal(run('padSession.active'), 0);
});

test('old workspace files and old private backups preserve existing mouse settings', () => {
  const {api,core,records,refreshed} = fixture();
  const backup = copy(api.capture());
  delete backup.mouse;
  const before = records.get(core.storageKey);
  api.install(backup);
  api.installFile(backup);
  assert.equal(records.get(core.storageKey), before);
  assert.equal(refreshed(), 0);
  assert.equal(api.inspect(backup).mouse, undefined);
});

test('mouse imports merge, regenerate colliding document IDs and deduplicate conflict copies', () => {
  const {api,core,records,refreshed} = fixture();
  const backup = copy(api.capture());
  const original = core.load();
  backup.mouse.profiles[0].dpi = original.profiles[0].dpi === 1600 ? 800 : 1600;
  api.installFile(backup);
  const once = core.load();
  assert.equal(once.profiles.length, 2);
  assert.equal(once.activeId, original.activeId);
  assert.equal(once.profiles[0].dpi, original.profiles[0].dpi);
  assert.equal(once.profiles[1].dpi, backup.mouse.profiles[0].dpi);
  assert.notEqual(once.profiles[0].id, once.profiles[1].id);
  assert.equal(once.profiles[1].name, original.profiles[0].name + ' (2)');
  api.install(backup);
  assert.equal(core.load().profiles.length, 2);
  assert.equal(refreshed(), 2);
  assert.equal(JSON.parse(records.get(core.storageKey)).activeId, original.activeId);
});

test('malformed mouse fields and duplicate IDs are rejected before any storage changes', () => {
  const {api,core,records} = fixture();
  const initial = [...records];
  for (const change of [
    mouse => {mouse.profiles[0].dpi = -1;},
    mouse => {mouse.profiles.push(copy(mouse.profiles[0]));},
    mouse => {mouse.activeId = 'missing-profile';},
    mouse => {mouse.profiles[0].password = 'do-not-import';},
    mouse => {mouse.profiles = Array(41).fill(mouse.profiles[0]);},
  ]) {
    const backup = copy(api.capture());
    change(backup.mouse);
    assert.throws(() => api.install(backup));
    assert.deepEqual([...records], initial);
  }
  const backup = copy(api.capture());
  backup.mouse = null;
  assert.throws(() => api.inspect(backup));
  assert.deepEqual([...records], initial);
  assert.equal(core.load().profiles.length, 1);
});

test('the mouse profile cap is enforced across local plus incoming profiles', () => {
  const {api,core,records} = fixture();
  const backup = copy(api.capture());
  const rows = Array.from({length:40}, (_, i) => ({...core.defaultProfile(),name:'Mouse '+i}));
  core.save({version:1,activeId:rows[0].id,profiles:rows});
  const before = [...records];
  assert.throws(() => api.install(backup), /exceed 40 mouse profiles/);
  assert.deepEqual([...records], before);
});

test('third-write quota failure rolls back mouse and gamepad records with no live updates', () => {
  const {api,core,records,localStorage,run,refreshed} = fixture();
  const backup = copy(api.capture());
  backup.mouse.profiles[0].name = 'Imported mouse';
  backup.profiles[0].name = 'Imported keyboard';
  backup.pads.maps[0].ramp = 7;
  backup.prefs.accent = 'mint';
  const padKey = run('padSlot'), appKey = run('storeName');
  records.set(padKey, 'old-gamepad-record');
  records.set(appKey, 'old-workspace-record');
  const previous = [...records];
  localStorage.setItem = (key,value) => {
    if (key === appKey) throw Error('Quota');
    records.set(key,value);
  };
  assert.throws(() => api.install(backup), /local storage/);
  assert.deepEqual([...records], previous);
  assert.equal(core.load().profiles.length, 1);
  assert.equal(run('profiles.length'), 3);
  assert.equal(run('prefs.accent'), 'gold');
  assert.equal(run('pcPads.maps[0].ramp'), 85);
  assert.equal(refreshed(), 0);
});

test('second-write failure restores a previously absent gamepad record', () => {
  const {api,core,records,localStorage,run} = fixture();
  const backup = copy(api.capture());
  backup.mouse.profiles[0].name = 'Imported mouse';
  const previous = [...records];
  localStorage.setItem = (key,value) => {
    if (key === core.storageKey) throw Error('Quota');
    records.set(key,value);
  };
  assert.throws(() => api.installFile(backup), /local storage/);
  assert.deepEqual([...records], previous);
  assert.equal(records.has(run('padSlot')), false);
});

test('active Windows mouse output blocks restore and restore never starts output or writes USB', () => {
  const {api,scope,records,core,run} = fixture();
  const backup = copy(api.capture());
  const before = [...records];
  scope.mouseWindows = {running:()=>true,review(){throw Error('Unexpected start');}};
  assert.throws(() => api.installFile(backup), /Stop/);
  assert.deepEqual([...records], before);
  scope.mouseWindows.running = () => false;
  scope.MouseHardware = {connect(){throw Error('Unexpected USB open');}};
  scope.mouseSession = {write(){throw Error('Unexpected USB write');}};
  api.install(backup);
  assert.equal(core.load().profiles.length, 1);
  assert.equal(run('padSession.active'), 0);
});

test('file workspace retains the existing 3.5 MB allowance while cloud stays capped at 1.5 MB', () => {
  const {api} = fixture();
  const data = copy(api.capture());
  data.profiles[0].focus = Array(800000).fill(1);
  assert.throws(() => api.inspect(data), /1.5 MB/);
  assert.equal(api.inspectFile(data).mouse, 1);
  data.profiles[0].focus = Array(1800000).fill(1);
  assert.throws(() => api.inspectFile(data), /too large/);
});

test('unreadable saved mouse data is never replaced by a fallback during backup or restore', () => {
  const {api,core,records} = fixture();
  const backup = copy(api.capture());
  records.set(core.storageKey, '{broken record');
  const before = [...records];
  assert.throws(() => api.capture(), /could not be loaded/);
  assert.throws(() => api.captureFile(), /could not be loaded/);
  assert.throws(() => api.install(backup), /could not be loaded/);
  assert.deepEqual([...records], before);
  delete backup.mouse;
  api.install(backup); // A keyboard-only legacy backup still leaves it alone.
  assert.equal(records.get(core.storageKey), '{broken record');
});

test('full-length mouse names survive merging and conflict suffixes stay within the name limit', () => {
  const {api,core} = fixture();
  const original = core.load();
  original.profiles[0].name = 'M'.repeat(60);
  core.save(original);
  const backup = copy(api.capture());
  backup.mouse.profiles[0].dpi = 1600;
  api.install(backup);
  assert.equal(core.load().profiles[0].name, 'M'.repeat(60));
  assert.equal(core.load().profiles[1].name, 'M'.repeat(56) + ' (2)');
  api.install(backup);
  assert.equal(core.load().profiles.length, 2);
});
