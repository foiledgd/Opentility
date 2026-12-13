// Simulated storage with the real import validators. No network or USB access.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const src = name => readFileSync(join(__dirname, '../web', name + '.js'), 'utf8');
function fixture() {
  const records = new Map();
  const localStorage = {
    getItem: key => records.get(key) ?? null,
    removeItem: key => records.delete(key),
    setItem: (key, value) => records.set(key, value),
  };
  const scope = vm.createContext({
    localStorage, crypto: require('node:crypto').webcrypto, TextEncoder,
    matchMedia: () => ({matches:false}), structuredClone, action: {},
  });
  scope.window = scope;
  const run = code => vm.runInContext(code, scope);
  for (const name of ['model', 'padmath', 'presets', 'extras']) run(src(name));
  run(src('gamepad').split('const canReadTravel')[0]);
  run(src('shell').slice(src('shell').indexOf('const prefsOptions'), src('shell').indexOf('function restorePrefs')));
  run(src('universal').split('const canDesignLayout')[0]);
  run(src('remap').split('function remapOnly')[0]);
  run(src('macros').split('function applyMacros')[0]);
  run(src('sync').split('function syncReset')[0]);
  run(src('cloud-profiles'));
  const api = run('cloudProfiles');
  return {api, records, localStorage, run};
}

test('backup is isolated from guest, keyboard, application and profile identifiers', () => {
  const {api, run} = fixture();
  run(`prefs.autoConnect = true; prefs.session = 'secret'; prefs.keyboard = 'secret';
    history.push({id: 'secret'}); profiles[0].linked = true; profiles[0].id = 'secret';
    profiles[0].patch.companion = {'4':{type:'text',text:'hello',custom:'secret'}};
    profiles[0].patch.macros = {0:{repeat:1,events:[]}};`);
  const backup = api.capture();
  assert.deepEqual(structuredClone(api.inspect(backup)), {count:3, pads:3});
  assert.equal(backup.prefs.autoConnect, false);
  assert.equal(backup.profiles[0].patch.companion[4].text, 'hello');
  assert.equal(backup.profiles[0].patch.macros[0].repeat, 1);
  assert.doesNotMatch(JSON.stringify(backup), /secret|linked|"id"/);
  backup.profiles[1].patch.keys[14].act = 23;
  backup.pads.maps[0].ramp = 7;
  assert.equal(run('profiles[1].patch.keys[14].act'), 50);
  assert.equal(run('pcPads.maps[0].ramp'), 85);
});
test('PS4 output survives encrypted-backup validation and import without enabling output',()=>{
  const {api,run,records}=fixture();
  run("pcPads.maps[0].controller='ds4'; pcPads.extras=[{name:'PS4 driving',original:{...PadMath.defaults(1),controller:'ds4'}}]; pcPads.maps.push({...pcPads.extras[0].original})");
  const backup=JSON.parse(JSON.stringify(api.capture()));
  assert.equal(backup.pads.maps[0].controller,'ds4');
  assert.equal(backup.pads.extras[0].original.controller,'ds4');
  run('delete pcPads.maps[0].controller');
  api.install(backup);
  assert.equal(run('pcPads.maps[0].controller'),'ds4');
  assert.equal(JSON.parse(records.get(run('padSlot'))).maps[3].controller,'ds4');
  assert.equal(run('padSession.active'),0);
});

test('the saved app name travels with encrypted backups and rejects unknown names', () => {
  const {api,run,records}=fixture();
  run("prefs.appName='auratility'");
  const backup=api.capture();
  assert.equal(backup.prefs.appName,'auratility');
  run("prefs.appName='opentility'");
  api.install(backup);
  assert.equal(run('appDisplayName()'),'Auratility');
  assert.equal(JSON.parse(records.get(run('storeName'))).prefs.appName,'auratility');
  backup.prefs.appName='<img src=x onerror=alert(1)>';
  api.install(backup);
  assert.equal(run('prefs.appName'),'auratility');
  run("prefs.appName='unknown'");
  assert.equal(api.capture().prefs.appName,undefined);
  assert.equal(run('appDisplayName()'),'Opentility');
});

test('restore keeps active hardware untouched and deduplicates conflict copies across imports', () => {
  const {api, run, records} = fixture();
  const backup = api.capture();
  backup.profiles[1].patch.keys[14].act = 80;
  backup.profiles[1].linked = true;
  backup.profiles[1].id = 'device';
  backup.profiles.push({name:'Another',patch:{keys:{}}});
  backup.prefs.accent = 'mint';
  backup.prefs.keyboard = 'Other keyboard';
  backup.pads.maps[0].ramp = 7;
  run(`dev = {apply(){throw Error('unexpected USB write')}}; current = 'device';
      prefs.autoConnect = true; prefs.keyboard = 'X68 HE'; const prior = active(), original = base;`);
  assert.equal(api.install(backup), 2);
  const row = JSON.parse(records.get(run('storeName')));
  assert.deepEqual(row.profiles.map(p => p.name), ['Default','FPS','Typing Profile','FPS (2)','Another']);
  assert.equal(row.profiles[1].patch.keys[14].act, 50);
  assert.equal(row.profiles[3].patch.keys[14].act, 80);
  assert.equal(row.profiles[3].linked, undefined);
  assert.notEqual(row.profiles[3].id, 'device');
  assert.equal(row.prefs.autoConnect, true);
  assert.equal(row.prefs.keyboard, 'X68 HE');
  assert.equal(row.prefs.accent, 'mint');
  assert.equal(run('pcPads.maps[0].ramp'), 7);
  backup.profiles[1].patch.keys[14] = {lift:20,press:20,rt:true,rel:25,act:80};
  assert.equal(api.install(backup), 0);
  assert.equal(run('active() === prior && base === original && current === "device"'), true);
  assert.equal(run('profiles.length'), 5);
});

test('malformed, oversized, full and busy restores leave the workspace alone', () => {
  const {api, run, records} = fixture();
  const bad = api.capture();
  bad.pads.idx = -1;
  assert.throws(() => api.install(bad), /Invalid gamepad/);
  const brokenKey = api.capture();
  brokenKey.profiles[1].patch.keys[14].act = 900;
  assert.throws(() => api.inspect(brokenKey), /unsupported setting/);
  const oversize = api.capture();
  oversize.profiles[0].focus = Array(760000).fill(1);
  assert.throws(() => api.inspect(oversize), /1.5 MB/);
  const good = api.capture();
  for (const key of ['busy', 'slotChanging', 'nextTarget', 'macSession', 'padSession.active', 'mapTrial']) {
    run(key + ' = true');
    assert.throws(() => api.install(good), /Finish|Stop/);
    run(key + ' = false');
  }
  run('while (profiles.length < 150) profiles.push(safeProfile({name:"Extra",patch:blank()}))');
  good.profiles[0].name = 'Extra 2';
  assert.throws(() => api.install(good), /exceed 150/);
  assert.equal(records.size, 0);
});

test('a failed second storage write rolls back the first and preserves live objects', () => {
  const {api, run, records, localStorage} = fixture();
  const exportData = api.capture();
  exportData.prefs.accent = 'mint';
  exportData.profiles[0].name = 'Extra';
  exportData.pads.maps[0].ramp = 7;
  const padSlot = run('padSlot');
  records.set(padSlot, 'old');
  localStorage.setItem = (key, value) => {
    if (key === padSlot) records.set(key, value);
    else throw Error('Quota');
  };
  assert.throws(() => api.install(exportData), /local storage/);
  assert.equal(records.get(padSlot), 'old');
  assert.equal(run('profiles.length'), 3);
  assert.equal(run('pcPads.maps[0].ramp'), 85);
  assert.equal(run('prefs.accent'), 'gold');
});
