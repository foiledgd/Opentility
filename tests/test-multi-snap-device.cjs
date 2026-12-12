/* Offline HID regression tests. No USB ports are opened: reuse the existing
   protocol fixture to verify writes, readback and independent pair removal. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const fixtureSource = fs.readFileSync(path.join(__dirname, 'test-device.cjs'), 'utf8');
const fixtureEnd = fixtureSource.indexOf('for (const [id,version,moved]');
assert.ok(fixtureEnd > 0, 'Protocol fixture must end before its test registration');
const mock = new Function('require', '__dirname', fixtureSource.slice(0, fixtureEnd) + '\nreturn mock;')(require, __dirname);
const sourceDir = fs.existsSync(path.join(__dirname, '../web/model.js')) ? 'web' : 'app';
const source = name => fs.readFileSync(path.join(__dirname, '..', sourceDir, name + '.js'), 'utf8');
function editor(X68Device) {
  return new Function('X68Device', 'crypto',
    source('model').split('let prefs =')[0] + '\n' +
    source('advanced').split('const advNames =')[0] +
    '\nreturn {sanitizePatch, safeProfile, captureAdvanced, applyAdvanced, ids};'
  )(X68Device, crypto.webcrypto);
}
const schemaPath = sourceDir === 'web' ? '../lib/preset-schema.js' : '../app/preset-schema.js';
const validPreset = new Function(fs.readFileSync(path.join(__dirname, schemaPath), 'utf8')
  .replace(/export\s*\{\s*validPreset\s*\};?\s*$/, '') + '\nreturn validPreset;')();
const assertPair = (state, a, b) => {
  assert.equal(state.mode[a] & 127, 7);
  assert.equal(state.mode[b] & 127, 7);
  assert.equal(state.snap[a], b);
  assert.equal(state.snap[b], a);
};

for (const [id, revision, moved] of [
  [2270, 0x303, false], [2472, 0x411, false], [2902, 0x505, true],
  [2370, 0x411, false], [2901, 0x505, true],
]) {
  test(`three independent pairs survive live readback and removing one: ${id}/${revision.toString(16)}`, async () => {
    const { board, choose, X68Device } = mock(id, revision, moved);
    const device = await choose();
    const initial = await device.read();
    assert.equal(board.writes.length, 0, 'Connecting must remain read-only');
    const originalColumns = structuredClone(board.cols);
    const originalMaps = Buffer.from(board.map);
    const target = structuredClone(initial);
    // The fixture already contains 14+20. Add A+D and two moved modifiers.
    target.mode[17] |= 128;
    X68Device.setAdvanced(target, 9, { kind: 7, partner: 21 });
    X68Device.setAdvanced(target, 17, { kind: 7, partner: 23 });
    for (const pair of [[14, 20], [9, 21], [17, 23]]) assertPair(target, ...pair);
    const applied = await device.apply(initial, target, null, { live: true });
    assert.deepEqual(structuredClone(applied), target);
    const reread = await device.read();
    for (const pair of [[14, 20], [9, 21], [17, 23]]) assertPair(reread, ...pair);
    assert.equal(reread.mode[17] & 128, 128, 'Pairing keeps Rapid Trigger');
    assert.equal(board.cols[9][moved ? 11 : 17], moved ? 17 : 23);
    assert.equal(board.cols[9][moved ? 17 : 23], moved ? 11 : 17);
    assert.ok(board.writes.every(p => p[0] === 0x65 && [7, 9].includes(p[1])), 'Only mode and partner tables may change');
    assert.equal(board.writes.filter(p => p[4]).length, 1, 'One final commit covers the whole multi-pair edit');
    assert.deepEqual(board.map, originalMaps, 'SOCD does not rewrite key mappings');
    for (const [column, values] of Object.entries(originalColumns)) {
      if (![7, 9].includes(+column)) assert.deepEqual(new Uint8Array(board.cols[column]), values);
    }
    assert.equal(board.cols[7][126], originalColumns[7][126], 'Unknown/reserved positions survive a bulk table write');
    const writeCount = board.writes.length;
    await device.apply(reread, reread, null, { live: true });
    assert.equal(board.writes.length, writeCount, 'Unchanged settings send no writes');

    board.writes.length = 0;
    const removed = structuredClone(reread);
    X68Device.setAdvanced(removed, 9, { kind: 0 });
    const remaining = await device.apply(reread, removed, null, { live: true });
    assertPair(remaining, 14, 20);
    assertPair(remaining, 17, 23);
    for (const key of [9, 21]) { assert.equal(remaining.mode[key] & 127, 0); assert.equal(remaining.snap[key], 255); }
    assert.equal(board.writes.length, 4, 'Removing one pair updates exactly its two mode and two partner entries');
    assert.ok(board.writes.every(p => p[0] === 0x65 && [7, 9].includes(p[1]) && p[2] === 0 && [9, 21].includes(p[3])));
    const restored = await device.apply(remaining, reread, null, { restore: true });
    for (const pair of [[14, 20], [9, 21], [17, 23]]) assertPair(restored, ...pair);
    await device.close();
  });
}

test('profile JSON and community preset validation preserve every pair without sharing references', async () => {
  const { choose, X68Device } = mock();
  const device = await choose(), original = await device.read(), api = editor(X68Device);
  const patched = structuredClone(original);
  for (const [a, b] of [[9, 21], [77, 89]]) X68Device.setAdvanced(patched, a, { kind: 7, partner: b });
  const advanced = api.captureAdvanced(patched);
  assert.equal(Object.keys(advanced).length, 6);
  const profile = { name: 'Three pairs', focus: [9, 21], patch: { keys: {}, advanced } };
  const imported = api.safeProfile(JSON.parse(JSON.stringify(profile)));
  assert.deepEqual(imported.patch.advanced, advanced);
  assert.notEqual(imported.patch.advanced, advanced);
  assert.notEqual(imported.patch.advanced[9], advanced[9]);
  const readback = structuredClone(original);
  api.applyAdvanced(readback, imported.patch);
  for (const pair of [[14, 20], [9, 21], [77, 89]]) assertPair(readback, ...pair);
  assert.equal(validPreset({ v: 1, kind: 'keyboard', name: profile.name, description: '', focus: profile.focus, patch: imported.patch }), true);
  await device.close();
});

test('overlapping or broken imported pairs fail validation and cannot send HID writes', async () => {
  const { board, choose, X68Device } = mock();
  const device = await choose(), original = await device.read(), api = editor(X68Device);
  for (const advanced of [
    { 9: { kind: 7, partner: 21 }, 21: { kind: 7, partner: 9 }, 15: { kind: 7, partner: 21 } },
    { 9: { kind: 7, partner: 21 }, 21: { kind: 7, partner: 15 }, 15: { kind: 7, partner: 9 } },
    { 9: { kind: 7, partner: 9 } },
    { 9: { kind: 7, partner: 59 }, 59: { kind: 7, partner: 9 } },
  ]) {
    assert.throws(() => api.sanitizePatch({ keys: {}, advanced }), /Invalid advanced/);
    assert.equal(validPreset({ v: 1, kind: 'keyboard', name: 'Conflict', description: '', focus: [9], patch: { keys: {}, advanced } }), false);
  }
  const invalid = structuredClone(original);
  invalid.mode[9] = invalid.mode[21] = invalid.mode[15] = 7;
  invalid.snap[9] = 21; invalid.snap[21] = 9; invalid.snap[15] = 21;
  await assert.rejects(device.apply(original, invalid, null, { live: true }), /both sides/);
  assert.equal(board.writes.length, 0);
  await device.close();
});

test('missing pair table never enables speculative multi-pair writes', async () => {
  const { board, choose, X68Device } = mock();
  board.cols[9] = null;
  const device = await choose(), original = await device.read();
  assert.equal(original.snap, null);
  for (const [a, b] of [[9, 21], [77, 89]]) {
    assert.throws(() => X68Device.setAdvanced(structuredClone(original), a, { kind: 7, partner: b }), /pair settings/);
  }
  assert.equal(board.writes.length, 0);
  await device.close();
});

test('a keyboard rejecting one member of a new pair is never reported as fully saved', async () => {
  const { board, choose, X68Device } = mock();
  const device = await choose(), initial = await device.read(), target = structuredClone(initial);
  X68Device.setAdvanced(target, 9, { kind: 7, partner: 21 });
  X68Device.setAdvanced(target, 77, { kind: 7, partner: 89 });
  const send = board.sendFeatureReport;
  board.sendFeatureReport = async function (reportId, bytes) {
    const ignore = bytes[0] === 0x65 && bytes[1] === 9 && bytes[3] === 89;
    this.ignoreWrite = ignore;
    try { return await send.call(this, reportId, bytes); }
    finally { this.ignoreWrite = false; }
  };
  await assert.rejects(device.apply(initial, target, null, { live: true }), /did not confirm all settings.*Changes may be partial/);
  const reread = await device.read();
  assertPair(reread, 14, 20);
  assertPair(reread, 9, 21);
  assert.notEqual(reread.snap[89], 77);
  await device.close();
});
