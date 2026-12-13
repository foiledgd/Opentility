const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function core(storage) {
  const context = {module: {exports: {}}, localStorage: storage, performance: {now: () => 1000}, TextEncoder};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/mouse-core.js'), 'utf8'), context);
  return context.module.exports;
}
const plain = value => JSON.parse(JSON.stringify(value));
const memory = initial => {
  const data = new Map(Object.entries(initial || {}));
  return {data, getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value))};
};
test('default workspace supports neutral branding, custom models and five DOM button labels', () => {
  const m = core(), p = m.defaultProfile();
  assert.equal(p.brand, 'Custom');
  assert.equal(p.buttons[1].label, 'Middle');
  assert.equal(p.buttons[2].label, 'Right');
  assert.equal(new Set(m.brands).size, m.brands.length);
  assert.ok(m.brands.includes('Attack Shark') && m.brands.includes('AULA') && m.brands.includes('Logitech'));
  for (const shape of ['symmetric', 'ergonomic', 'compact'])
    assert.equal(m.defaultProfile({shape, brand: 'My workshop', model: 'Hand-built'}).shape, shape);
  assert.deepEqual(plain(m.sanitizeProfile(plain(p))), plain(p));
  assert.notEqual(m.defaultProfile().id, m.defaultProfile().id);
});
test('profile import/export is bounded, versioned, detached and excludes unsupported fields', () => {
  const m = core();
  const p = m.defaultProfile({accent: '#AABBCC', name: ' Aim ', yaw: 0.022});
  const json = m.exportProfile(p), parsed = m.parseImport(json);
  assert.deepEqual(plain(parsed), plain(p));
  assert.equal(parsed.accent, '#aabbcc'); assert.equal(parsed.name, 'Aim');
  parsed.buttons[0].label = 'changed';
  assert.equal(p.buttons[0].label, 'Left');
  assert.throws(() => m.parseImport('not json'), /valid.*JSON/);
  assert.throws(() => m.parseImport(' '.repeat(m.maxBytes + 1)), /100 KB/);
  assert.throws(() => m.parseImport('é'.repeat(60000)), /100 KB/);
  assert.throws(() => m.parseImport(JSON.stringify(p)), /unsupported field/);
  assert.throws(() => m.parseImport(json.replace('"version": 1', '"version": 2')), /Unsupported/);
  assert.throws(() => m.sanitizeProfile({...p, accessToken: 'secret'}), /unsupported field/);
  assert.throws(() => m.sanitizeProfile({...p, name: '<img src=x>'}), /plain text/);
  assert.throws(() => m.sanitizeProfile({...p, model: 'Hidden\u202Etxt'}), /plain text/);
  assert.throws(() => m.sanitizeProfile({...p, accent: 'red;position:fixed'}), /colour/);
  assert.throws(() => m.sanitizeProfile({...p, name: 'x'.repeat(61)}), /60/);
  assert.throws(() => m.sanitizeProfile({...p, buttons: p.buttons.slice(0, 4)}), /five/);
  assert.throws(() => m.sanitizeProfile({...p, buttons: p.buttons.map(() => ({id: 0, label: 'duplicate'}))}), /Duplicate/);
});
test('profile validation rejects getters, prototype fields and non-finite numeric values', () => {
  const m = core(), p = plain(m.defaultProfile());
  for (const dpi of [0, 49, 60001, 800.1, NaN, Infinity, '800'])
    assert.throws(() => m.sanitizeProfile({...p, dpi}));
  for (const sensitivity of [0, -1, 101, NaN, Infinity, '1'])
    assert.throws(() => m.sanitizeProfile({...p, sensitivity}));
  assert.throws(() => m.sanitizeProfile({...p, polling: 999}));
  assert.throws(() => m.sanitizeProfile({...p, yaw: 0}));
  const getter = {...p}; Object.defineProperty(getter, 'name', {get: () => {throw Error('getter executed');}, enumerable: true});
  assert.throws(() => m.sanitizeProfile(getter), /plain data/);
  const poison = JSON.parse(JSON.stringify(p).replace('"name":', '"__proto__":{"polluted":true},"name":'));
  assert.throws(() => m.sanitizeProfile(poison), /unsupported field/);
  assert.equal({}.polluted, undefined);
  assert.throws(() => m.sanitizeProfile(Object.assign(Object.create({name: 'inherited'}), p)), /plain data/);
});
test('software mappings reserve left/right clicks, emergency keys and Win modifier', () => {
  const m = core();
  const mappings = {'1': {type: 'key', code: 6, modifiers: 1}, '3': {type: 'key', code: 41, modifiers: 0}, '4': {type: 'media', code: 205}};
  assert.deepEqual(plain(m.defaultProfile({mappings}).mappings), mappings);
  for (const button of ['0', '2', '5', '__proto__']) {
    const value = JSON.parse('{"' + button + '":{"type":"media","code":205}}');
    assert.throws(() => m.sanitizeMappings(value));
  }
  for (const code of [0, 69, 70, 71, 72, 102, 103, 116])
    assert.throws(() => m.sanitizeMappings({'3': {type: 'key', code, modifiers: 0}}));
  assert.throws(() => m.sanitizeMappings({'3': {type: 'key', code: 4, modifiers: 8}}));
  assert.throws(() => m.sanitizeMappings({'3': {type: 'media', code: 999}}));
  assert.throws(() => m.sanitizeMappings({'3': {type: 'key', code: 4, modifiers: 0, text: 'unexpected'}}));
  assert.deepEqual(plain(m.sanitizeMappings({})), {});
});
test('workspace persistence verifies schema and preserves invalid storage on read failure', () => {
  const store = memory(), m = core(store), state = m.load();
  const second = m.defaultProfile({name: 'Work', model: 'Any mouse'});
  state.profiles.push(second); state.activeId = second.id;
  const saved = m.save(state);
  assert.deepEqual(plain(m.load()), plain(saved));
  assert.deepEqual(plain(m.parseState(m.exportState(saved))), plain(saved));
  assert.deepEqual(plain(m.sanitizeState(plain(saved))), plain(saved));
  assert.throws(() => m.save({...state, activeId: 'missing'}), /missing/);
  assert.throws(() => m.save({...state, profiles: [second, second]}), /unique/);
  assert.throws(() => m.save({...state, version: 2}), /version/);
  assert.throws(() => m.save({...state, profiles: Array.from({length: 41}, () => m.defaultProfile())}), /40/);
  const corrupt = '{broken'; store.data.set(m.storageKey, corrupt);
  assert.equal(m.load().profiles.length, 1);
  assert.equal(store.getItem(m.storageKey), corrupt);
  assert.equal(m.storageStatus().ok, false);
  assert.match(m.storageStatus().error, /could not be loaded/);
});
test('blocked or exhausted browser storage never reports a successful save', () => {
  const m = core({getItem() {throw Error('blocked');}, setItem() {throw Error('quota');}});
  const fallback = m.load();
  assert.equal(m.storageStatus().ok, false);
  assert.throws(() => m.save(fallback), /could not be saved/);
  const good = memory(); m.save(fallback, good);
  assert.equal(m.storageStatus().ok, true);
});
test('sensitivity calculator requires explicit game yaw for a physical cm/360 value', () => {
  const m = core();
  assert.equal(m.eDPI(800, 1.5), 1200);
  assert.ok(Math.abs(m.cm360(800, 1, 0.022) - 51.9545454545) < 1e-8);
  assert.throws(() => m.cm360(800, 1), /Yaw/);
  assert.throws(() => m.eDPI(0, 1), /DPI/);
});
test('tracker counts physical press transitions, five buttons and one-second CPS windows', () => {
  const t = core().createTracker({now: () => 0});
  assert.equal(t.press(0, 0), true);
  assert.equal(t.press(0, 10), false);
  assert.equal(t.press(3, 20), true);
  t.release(0, 40); t.press(0, 50);
  let s = t.snapshot(500);
  assert.equal(s.totalClicks, 3); assert.equal(s.cps, 3); assert.equal(s.peakCps, 3);
  assert.deepEqual(plain(s.held), [0, 3]); assert.deepEqual(plain(s.clicks), [2, 0, 0, 1, 0]);
  assert.equal(s.elapsedMs, 500);
  s.clicks[0] = 1000;
  assert.equal(t.snapshot(1000).cps, 2);
  assert.equal(t.snapshot(1050).cps, 0);
  assert.equal(t.snapshot(1050).clicks[0], 2);
  t.clearHeld(); assert.deepEqual(plain(t.snapshot(1050).held), []);
  assert.equal(t.press(5, 1100), false);
  assert.equal(t.press(-1, 1100), false);
});
test('tracker separates browser event rate from movements and resets stale held state', () => {
  const t = core().createTracker();
  t.move(3, 4, 100); t.move(-1, -2, 110); t.wheel(0, -120, 120);
  const s = t.snapshot(500);
  assert.equal(s.movementX, 2); assert.equal(s.movementY, 2);
  assert.equal(s.distance, 5 + Math.sqrt(5)); assert.equal(s.moveEvents, 2);
  assert.equal(s.eventRate, 2); assert.equal(s.wheelY, -120);
  assert.equal(t.snapshot(1110).eventRate, 0);
  assert.equal(t.move(Infinity, 1, 1200), false);
  assert.equal(t.wheel(0, NaN, 1200), false);
  assert.equal(t.press(0, -1), false);
  t.press(1, 1200); t.reset();
  assert.equal(t.snapshot(1300).elapsedMs, 0);
  assert.equal(t.snapshot(1300).totalClicks, 0);
  assert.equal(t.snapshot(1300).eventRate, 0);
  assert.deepEqual(plain(t.snapshot(1300).held), []);
});
test('tracker handles out-of-order timestamps monotonically and bounded event bursts', () => {
  const t = core().createTracker();
  t.move(1, 1, 1000); t.move(1, 1, 500);
  assert.equal(t.snapshot(999).elapsedMs, 0);
  for (let i = 0; i < 25000; i++) t.move(0, 0, 1001);
  assert.equal(t.snapshot(1001).eventRate, 20000);
  assert.equal(t.snapshot(2001).eventRate, 0);
  assert.equal(t.snapshot(2001).moveEvents, 25002);
});
