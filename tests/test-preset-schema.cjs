// Exercise the exact self-contained app/service validator without network or USB.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const source = (file) => file === 'preset-schema'
  ? readFileSync(join(__dirname, '../app/preset-schema.js'), 'utf8').split('export {validPreset}')[0]
  : readFileSync(join(__dirname, '../app', file + '.js'), 'utf8');
const valid = new Function(source('preset-schema') + '\nreturn validPreset;')();

// Load the editor's own tables and sample generator. A layout or limit change
// should fail here before valid app uploads get rejected by the service.
const app = new Function('window',
  [
    source('r68-side-light'),
    source('model').split('const newId =')[0],
    source('advanced').split('function applyAdvanced')[0],
    source('lighting').split('function applyColors')[0],
    source('preset-schema'),
    source('community-data'),
    'return {CommunityData, ids, effects, lightOptions, defaults, demo, lows, highs, rates};',
  ].join('\n'),
)({});
const keyboard = (
  patch = { keys: { 14: { act: 50, rel: 20, rt: true, press: 0.5, lift: 19.5 } } },
) => ({ v: 1, kind: 'keyboard', name: 'FPS', description: 'Quick, 0.5 mm', patch, focus: [14, 9] });
const lighting = (effect = 4, option = 0) => ({
  v: 1,
  kind: 'lighting',
  name: 'Ice & gold',
  description: '',
  patch: {
    keys: {},
    light: { effect, speed: 3, bright: 4, option, rainbow: false, rgb: [48, 240, 255] },
    ...(effect === 13
      ? { colors: Object.fromEntries(app.ids.map((id) => [id, [0, 255, id]])) }
      : {}),
  },
});
function rejects(value) {
  assert.equal(valid(value), false, JSON.stringify(value)?.slice(0, 160));
}
function accepted(preset) {
  const before = structuredClone(preset);
  assert.equal(valid(preset), true, preset.name);
  assert.deepEqual(preset, before);
  assert.doesNotThrow(() => app.CommunityData.parse(preset));
}

test('All real starter presets, tuned factory profiles and a 66-key preset pass unchanged', () => {
  const samples = app.CommunityData.starters();
  assert.ok(
    samples.some((x) => x.payload.kind === 'lighting') &&
      samples.some((x) => x.payload.kind === 'keyboard'),
  );
  for (const { payload } of samples) accepted(payload);
  for (const profile of app.defaults().slice(1)) {
    accepted({
      ...keyboard(app.CommunityData.keyboard(profile)),
      name: profile.name,
      focus: profile.focus,
    });
  }
  assert.equal(app.ids.length, 66);
  const full = keyboard({
    keys: Object.fromEntries(
      app.ids.map((i) => [
        i,
        { act: 125 + i / 2, rel: 32, press: 9.5, lift: 87.5, rt: false, dead: 20, top: 0 },
      ]),
    ),
    options: { anti: 0, stab: 4 },
    rate: 8000,
  });
  accepted({ ...full, focus: app.ids });
  accepted({ ...lighting(), patch: app.CommunityData.lighting(app.demo()) });
});

test('Only canonical matrix addresses, supported polling rates, tenth-unit steps and editable fields pass', () => {
  for (let id = 0; id < 128; id++)
    assert.equal(valid(keyboard({ keys: { [id]: { rt: false } } })), app.ids.includes(id));
  for (const id of ['014', '1.4e1', ' 14', '14.0', '0xE', '-1', 'null', 'constructor', '__proto__'])
    rejects(keyboard({ keys: { [id]: { rt: true } } }));
  for (const field of Object.keys(app.lows)) {
    const row = (v) => keyboard({ keys: { 14: { [field]: v } } });
    for (const v of [app.lows[field], app.lows[field] + 0.1, app.lows[field] + 0.5, app.highs[field]]) accepted(row(v));
    for (const v of [
      app.lows[field] - 0.5,
      app.highs[field] + 0.5,
      app.lows[field] + 0.25,
      null,
      '12',
      false,
      NaN,
      Infinity,
    ])
      rejects(row(v));
  }
  for (const rate of app.rates) accepted(keyboard({ keys: {}, rate }));
  for (const rate of [100, 0, -1, 8001, '1000', true, null]) rejects(keyboard({ keys: {}, rate }));
  for (const row of [
    {},
    { act: 30, rel: 30 },
    { act: 30, rel: 32 },
    { rt: 1 },
    { rt: 'true' },
    { map: [0, 0, 2, 0] },
    { fn: 0 },
    { macro: true },
    { mode: 2 },
    [],
    null,
  ])
    rejects(keyboard({ keys: { 14: row } }));
  for (const options of [
    { anti: 2 },
    { anti: true },
    { stab: 6 },
    { stab: 0.5 },
    { swap: 1 },
    {},
    { system: 0 },
    null,
  ])
    rejects(keyboard({ keys: {}, options }));
  accepted(keyboard({ keys: {}, options: { anti: 0, stab: 0 } }));
  accepted(keyboard({ keys: {}, options: { anti: 0, stab: 5 } }));
});

test('Snappy Tappy must be reciprocal, exclude Fn, and contain no additional actions', () => {
  const pair = (a, b) => ({ [a]: { kind: 7, partner: b }, [b]: { kind: 7, partner: a } });
  const preset = (advanced) => keyboard({ keys: {}, advanced });
  accepted(preset({ ...pair(9, 21), ...pair(14, 15) }));
  for (const item of [
    pair(14, 59),
    pair(14, 12),
    pair(14, 14),
    pair(14, '15'),
    { 14: { kind: 7, partner: 15 } },
    { ...pair(14, 15), 21: { kind: 7, partner: 14 } },
    { ...pair(14, 15), 14: { kind: 7, partner: 15, tap: 1 } },
    { 14: { kind: 2 } },
    { 14: { kind: 7, partner: 15 }, 15: { kind: 0, partner: 14 } },
    null,
    [],
  ])
    rejects(preset(item));
});

test('Every effect and direction supported by the editor passes with valid RGB data', () => {
  for (const id of Object.keys(app.effects).map(Number)) {
    const count = app.lightOptions[id]?.length ?? 1;
    for (let option = 0; option < count; option++) accepted(lighting(id, option));
    rejects(lighting(id, count));
  }
  const badColors = [
    null,
    {},
    [0, 1],
    [0, 1, 2, 3],
    [0, 1, 0.5],
    [0, 1, 256],
    [0, 1, -1],
    [0, 1, '10'],
  ];
  for (const rgb of badColors) {
    const normal = lighting();
    normal.patch.light.rgb = rgb;
    rejects(normal);
    const custom = lighting(13);
    custom.patch.colors[14] = rgb;
    rejects(custom);
  }
  for (const change of [
    { effect: 20 },
    { effect: -1 },
    { effect: 3.5 },
    { bright: 5 },
    { speed: 4.5 },
    { option: -1 },
    { rainbow: 0 },
    { unknown: 'test' },
  ]) {
    const payload = lighting();
    Object.assign(payload.patch.light, change);
    rejects(payload);
  }
  for (const field of Object.keys(lighting().patch.light)) {
    const payload = lighting();
    delete payload.patch.light[field];
    rejects(payload);
  }
  const table = lighting(13);
  table.patch.light.rainbow = true;
  rejects(table);
  table.patch.light.rainbow = false;
  delete table.patch.colors[59];
  rejects(table);
  table.patch.colors[60] = [4, 5, 6];
  rejects(table);
  const incompatible = lighting();
  incompatible.patch.colors = lighting(13).patch.colors;
  rejects(incompatible);
});

test('Rejects invalid envelopes and fields outside the exact portable subset', () => {
  for (const v of [
    null,
    {},
    [],
    1,
    '',
    true,
    undefined,
    { v: 1 },
    keyboard({}),
    keyboard({ keys: {} }),
    keyboard({ keys: null }),
    keyboard({ keys: [] }),
  ])
    rejects(v);
  for (const extra of [
    { v: 2 },
    { kind: 'unknown' },
    { author: 'other' },
    { deviceId: 114 },
    { token: 'secret' },
    { number: 0 },
    { focus: null },
    { focus: [9, 9] },
    { focus: ['9'] },
    { focus: [0] },
    { focus: [1.5] },
  ])
    rejects({ ...keyboard(), ...extra });
  for (const key of [
    'macros',
    'map',
    'fn',
    'device',
    'advancedKeys',
    'light',
    'colors',
    'id',
    '__proto__',
    'constructor',
  ])
    rejects(keyboard({ ...keyboard().patch, [key]: {} }));
  rejects({ ...lighting(), focus: [14] });
  const mixed = lighting();
  mixed.patch.keys = keyboard().patch.keys;
  rejects(mixed);
  const optional = keyboard();
  delete optional.focus;
  accepted(optional);
});

test('Visible multilingual text is allowed while public links, markup, credentials and controls are rejected', () => {
  for (const name of [
    'Blue #3 — L’été 💙',
    '🎮',
    'جديد',
    '猫の手',
    'A & D • 0.5 mm',
    'Rapid < 1.0 mm',
    'A<D',
    '👩‍💻',
    '🌈'.repeat(19),
  ])
    accepted({ ...keyboard(), name, description: 'A'.repeat(160) });
  for (const name of ['', null, '  ', 'A'.repeat(39), '\u200d', '\ufe0f', '\ud800'])
    rejects({ ...keyboard(), name });
  for (const description of [
    null,
    1,
    'x'.repeat(161),
    'in\nline',
    'A\u202eB',
    'A\u2069B',
    'A\x00B',
    'A\u200bB',
    '<img src=x>',
    '<script>',
    'https://a',
    'HTTP://127.0.0.1',
    'example.org/try',
    'ｅｘａｍｐｌｅ．ｃｏｍ',
    'a@sample.net',
    'discord.gg/test',
    '1.2.3.4',
    'github_pat_' + 'x'.repeat(45),
    'ghp_' + 'a'.repeat(22),
    'Bearer ' + 'b'.repeat(22),
  ])
    rejects({ ...keyboard(), description });
});


test('public profiles preserve 0.001 mm tuning and reject finer unsupported values', () => {
  const preset = keyboard({keys:{14:{act:33.3,rel:20.1,press:.1,lift:.3,top:25.5,dead:12.3}}});
  accepted(preset);
  assert.deepEqual(app.CommunityData.parse(preset).patch, preset.patch);
  for (const press of [0,.01,.11,.25,200.1]) rejects(keyboard({keys:{14:{press}}}));
});

test('lighting presets may share six semantic side-light fields but never raw USB data', () => {
  const side = {effect:4,speed:3,bright:4,option:0,rainbow:false,rgb:[22,44,66]};
  for (const effect of [0,1,2,3,4,5]) {
    const preset=lighting();preset.patch.sideLight={...side,effect};accepted(preset);
    assert.deepEqual(app.CommunityData.parse(preset).patch.sideLight,preset.patch.sideLight);
  }
  const state=app.demo();state.sideLight={...side,raw:[4,3,4,7,22,44,66]};
  const output=app.CommunityData.lighting(state);
  assert.deepEqual(output.sideLight,side);assert.equal('raw' in output.sideLight,false);
  for(const bad of [{speed:4},{effect:6},{option:1},{bright:5},{rgb:[256,0,0]},
    {rainbow:1},{raw:[4,3,4,7,22,44,66]}]) {
    const preset=lighting();preset.patch.sideLight={...side,...bad};rejects(preset);
    assert.throws(()=>app.CommunityData.parse(preset));
  }
  const missing=lighting();missing.patch.sideLight={...side};delete missing.patch.sideLight.speed;
  rejects(missing);assert.throws(()=>app.CommunityData.parse(missing));
});
