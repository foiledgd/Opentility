const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { join } = require('node:path');
const m = vm.runInNewContext(
  readFileSync(join(__dirname, '../web/padmath.js'), 'utf8') + ';PadMath',
  {},
);
const c = m.defaults();
test('controller selection round trips with stable legacy Xbox presets', () => {
  assert.equal(m.controller(c), 'x360');
  assert.deepEqual(m.clean({...c, controller:'x360'}), c);
  const ps4=m.clean({...c,controller:'ds4'});
  assert.equal(ps4.controller,'ds4');
  assert.deepEqual(m.clean(JSON.parse(JSON.stringify(ps4))),ps4);
  assert.deepEqual(m.digital(ps4),m.digital(c));
  assert.equal(m.name(20,ps4),'Cross ×');
  assert.equal(m.name(8,ps4),'L2');
  assert.equal(m.name(20,c),'A');
  for (const controller of ['dualsense','xboxone','',null,{},1])
    assert.throws(()=>m.clean({...c,controller}));
});
test('Presets cover 24 controls with Windows assignments', () => {
  assert.equal(m.codes.length, 24);
  assert.equal(new Set(c.binds).size, 24);
  assert.deepEqual(Array.from(m.presetNames), ['Standard', 'Racing', 'Platformer']);
  for (let i = 0; i < m.presetNames.length; i++) {
    const cfg = m.clean(m.defaults(i));
    assert.equal(m.digital(cfg).length, 27);
    assert.equal(
      cfg.binds.some((k) => k === 'F12'),
      false,
    );
    assert.deepEqual(cfg, m.defaults(i));
  }
  assert.throws(() => m.defaults(3), /Unknown gamepad preset/);
  const extra = JSON.parse(readFileSync(join(__dirname, 'fixture.json'), 'utf8'));
  const map = m.clean(extra.gamepad.map);
  assert.equal(map.binds[20], 'KeyJ');
  assert.equal(map.binds[21], 'KeyK');
  assert.equal(map.binds[14], 'KeyL');
  assert.equal(map.binds.filter(Boolean).length, 3);
  assert.equal(map.threshold, 35);
  assert.equal(map.ramp, 0);
});
test('XUSB digital button indices and signed stick limits', () => {
  for (let i = 10; i < 24; i++) {
    const pose = m.pose(c, { [c.binds[i]]: 1 }, false);
    assert.equal(pose.buttons, 1 << (i < 20 ? i - 10 : i - 8));
  }
  assert.deepEqual(
    Array.from(m.report(m.pose(c, { KeyA: 1, KeyI: 1, KeyE: 1 }, false))),
    [0, 0, 255, -32768, 0, 0, 32767],
  );
});
test('Opposites cancel and diagonal stick length stays at one', () => {
  const p = m.pose(
    c,
    { KeyW: 1, KeyA: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, KeyI: 1, KeyK: 1 },
    false,
  );
  assert.equal(p.buttons, 0);
  assert.equal(p.ry, 0);
  assert.ok(Math.abs(1 - Math.hypot(p.lx, p.ly)) < 1e-10);
  assert.equal(p.lx, -p.ly);
});
test('Analog travel uses start, end, exponent and button thresholds', () => {
  const cfg = { ...c, min: 20, max: 300, power: 200, threshold: 100, stick: 25, trigger: 30 };
  const p = m.pose(cfg, { KeyW: 301, KeyQ: 160, KeyE: 500, KeyI: 19, Space: 99, ShiftLeft: 100 }, true);
  assert.deepEqual(Array.from(m.report(p)), [0x2000, 64, 255, 0, 32767, 0, 0]);
});
test('Digital rise, fall, trigger and limits', () => {
  const cfg = { ...c, ramp: 100, stick: 60, trigger: 80 };
  const half = m.pose(cfg, { KeyW: 1, KeyQ: 1 }, false, m.fresh(), 50);
  assert.equal(half.ly, 0.3);
  assert.equal(half.lt, 0.4);
  assert.deepEqual(m.pose(cfg, {}, false, half, 50), m.fresh());
  const full = m.pose(cfg, { KeyW: 1, KeyQ: 1 }, false, half, 100);
  assert.equal(full.ly, 0.6);
  assert.equal(full.lt, 0.8);
});
test('Reject invalid imports and reserve emergency stop', () => {
  for (const patch of [
    { ramp: 800 },
    { stick: 0 },
    { max: 80, min: 100 },
    { mode: 'x' },
    { power: NaN },
    { binds: [] },
    { binds: Array(24).fill('F12') },
    { binds: Array(24).fill('__proto__') },
  ]) {
    assert.throws(() => m.clean({ ...c, ...patch }));
  }
});
test('Opposing analog controls can blend, cancel or select the deeper key', () => {
  const cfg = { ...c, min: 0, max: 300, threshold: 20 };
  const data = { KeyA: 225, KeyD: 150, ArrowUp: 130, ArrowDown: 125 };
  const pick = (priority) => m.pose({ ...cfg, priority }, data, true);
  assert.equal(pick('mix').lx, -0.25);
  assert.equal(pick('depth').lx, -0.75);
  assert.equal(pick('depth').buttons, 1);
  assert.equal(pick('neutral').lx, 0);
  assert.equal(pick('neutral').buttons, 0);
  data.ArrowDown = 129;
  data.KeyD = 227;
  assert.equal(pick('depth').lx, 0);
  assert.equal(pick('depth').buttons, 0);
  assert.equal(m.clean({ ...c, priority: undefined }).priority, 'mix');
  assert.throws(() => m.clean({ ...c, priority: 'bad' }));
});
