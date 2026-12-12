/* Optional report protocol exercises using memory only. No USB interface. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../app/device.js');
require('../app/extras.js');
const e = window.X68Extras;
const sample = {
  repeat: 9,
  events: [
    { hid: 4, down: true, delay: 127 },
    { hid: 4, down: false, delay: 128 },
    { hid: 244, down: true, delay: 1 },
    { hid: 244, down: false, delay: 60000 },
  ],
};
function keyboard(firmware = 'V303') {
  const slot = 2;
  const memory = {
    fn: Buffer.alloc(512),
    macros: Array.from({ length: 16 }, () => Buffer.alloc(256)),
    colors: Buffer.alloc(384),
  };
  memory.colors[379] = 115;
  memory.colors[250] = 3;
  memory.fn[11 * 4 + 2] = 53;
  const writes = [],
    reads = [];
  const slots = Array.from({ length: 128 }, (_, i) => i);
  [slots[11], slots[17]] = [slots[17], slots[11]];
  const io = {
    slots,
    pause: async () => {},
    packet(header, data = []) {
      const packet = Buffer.alloc(64);
      packet.set(header);
      packet[7] = 255 - (packet.subarray(0, 7).reduce((a, b) => a + b, 0) & 255);
      packet.set(data, 8);
      return packet;
    },
    async stable(header, count, decode, valid) {
      reads.push(header);
      let data;
      if (header[0] === 0x90) {
        assert.deepEqual(header, [0x90, 0, slot, 255]);
        data = memory.fn;
      } else if (header[0] === 0x8c) {
        assert.deepEqual(header, [0x8c, 0, 255]);
        data = memory.colors;
      } else if (header[0] === 0x8b) {
        assert.ok(header[1] >= 0 && header[1] < 16);
        data = memory.macros[header[1]];
      } else assert.fail('Unexpected read');
      assert.equal(data.length, count * 64);
      if (io.echo === header[0]) {
        data = Buffer.alloc(count * 64);
        for (let p = 0; p < count; p++) data.set([...header, p], 64 * p);
      }
      const decoded = decode(new Uint8Array(data));
      if (!valid(decoded)) throw Error('Invalid reply');
      return decoded;
    },
    async send(r) {
      assert.equal(r.length, 64);
      assert.equal(r.subarray(0, 8).reduce((a, b) => a + b, 0) % 256, 255);
      writes.push(r);
      if (io.ignoreWrite) return;
      if (r[0] === 0x10) {
        assert.equal(r[1], 0);
        assert.equal(r[2], slot);
        assert.ok(r[3] < 128);
        memory.fn.set(r.subarray(8, 12), r[3] * 4);
      } else if (r[0] === 0x0c) {
        assert.equal(r[1], 0);
        assert.equal(r[2], 255);
        assert.ok(r[3] < 7);
        assert.equal(r[4], r[3] === 6 ? 42 : 56);
        assert.equal(r[5], Number(r[3] === 6));
        memory.colors.set(r.subarray(8, 8 + r[4]), r[3] * 56);
      } else if (r[0] === 0x0b) {
        assert.ok(r[1] < 16 && r[1] % 2 === 0);
        assert.ok(r[2] < 5);
        assert.equal(r[3], 56);
        const block = firmware === 'V303' ? r[1] / 2 : r[1];
        const dst = memory.macros[block];
        const offset = r[2] * 56;
        dst.set(r.subarray(8, 8 + Math.min(56, 256 - offset)), offset);
      } else assert.fail('Unexpected write');
    },
  };
  const read = async (ref, ops) => {
    const s = { slot, firmware, map: Array.from({ length: 128 }, () => [0, 0, 0, 0]) };
    await e.read(io, s, ref, ops);
    return s;
  };
  const apply = async (a, b) => {
    e.validate(a, b);
    const ops = e.edits(a, b);
    assert.ok(e.same(a, await read(a, ops)), 'Preflight failed.');
    for (const op of ops) await e.write(io, op, b);
    const result = await read(a, ops);
    if (!e.same(result, b)) throw Error('Readback mismatch');
    return result;
  };
  return { memory, io, writes, reads, read, apply };
}
test('Independent offline defaults and key binding validation', () => {
  const s = e.blank();
  assert.equal(s.fn.length, 128);
  assert.equal(s.colors.length, 128);
  assert.equal(s.macros.length, 8);
  s.fn[1][0] = 1;
  s.colors[1][1] = 33;
  s.macros[1].events.push({});
  assert.equal(s.fn[3][0], 0);
  assert.equal(s.colors[3][1], 0);
  assert.deepEqual(s.macros[0].events, []);
  assert.throws(() => e.binding(-1));
  assert.throws(() => e.binding(8));
  assert.throws(() => e.binding(7, 3));
  assert.deepEqual(e.binding(7, 2), [9, 2, 14, 0]);
  assert.ok(e.isBinding([9, 1, 0, 0]));
  for (const r of [[9, 0, 15, 0], [9, 0, 16, 0], [9, 0, 12, 1], [3, 0, 2, 0], [9, 9, 0, 0], null])
    assert.ok(!e.isBinding(r));
  assert.ok(!e.acceptsMap(e.binding(0), s));
  s.macros[0] = sample;
  assert.ok(e.acceptsMap(e.binding(0), s));
});
for (const version of ['V303', 'V408', 'V505']) {
  test('Macro encoding, storage, verification and assignment on ' + version, async () => {
    const { read, writes, apply, reads, memory } = keyboard(version);
    const a = await read(),
      b = structuredClone(a);
    assert.equal(writes.length, 0);
    assert.equal(reads.length, 10);
    assert.equal(e.encodedLength(sample), 14);
    b.macros[5] = sample;
    b.fn[17] = e.binding(5, 2);
    reads.splice(0);
    const result = await apply(a, b);
    assert.equal(writes.length, 2);
    assert.deepEqual([...writes[0].subarray(0, 5)], [11, 10, 0, 56, 1]);
    assert.deepEqual(
      [...writes[0].subarray(8, 22)],
      [9, 0, 4, 255, 4, 0, 128, 0, 244, 129, 244, 0, 96, 234],
    );
    assert.deepEqual([...writes[1].subarray(0, 4)], [16, 0, 2, 11]);
    assert.deepEqual(result.macros[5], sample);
    assert.ok(reads.filter((h) => h[0] === 0x8b).every((h) => h[1] === (version === 'V303' ? 5 : 10)));
    assert.deepEqual([...memory.fn.subarray(44, 48)], [9, 2, 10, 0]);
    const c = structuredClone(result);
    c.macros[5] = { repeat: 1, events: [] };
    assert.throws(() => e.validate(result, c), /assignments/);
    c.fn[17] = [0, 0, 0, 0];
    await apply(result, c);
    assert.deepEqual([...writes[2].subarray(8)], Array(56).fill(0));
  });
}
test('Macro limit, oversized input, malformed event and held key guards', async () => {
  const { read, apply, writes } = keyboard();
  const a = await read(),
    b = structuredClone(a);
  const pair = [
    { hid: 228, down: true, delay: 1 },
    { hid: 228, down: false, delay: 1 },
  ];
  b.macros[1].events = Array(62).fill(pair).flat();
  assert.equal(e.encodedLength(b.macros[1]), 250);
  await apply(a, b);
  assert.equal(writes.length, 5);
  assert.equal(writes[4][4], 1);
  assert.ok(writes.slice(0, 4).every((p) => p[4] === 0));
  assert.throws(
    () => e.validateMacro({ ...sample, events: [...b.macros[1].events, ...pair] }),
    /event limit/,
  );
  for (const event of [
    { hid: 0 },
    { hid: 245 },
    { delay: 0 },
    { delay: 60001 },
    { delay: 1.2 },
    { down: 1 },
  ]) {
    assert.throws(() => e.validateMacro({ ...sample, events: [{ ...pair[0], ...event }, pair[1]] }));
  }
  assert.throws(() => e.validateMacro({ ...sample, events: [pair[0]] }), /Release/);
  assert.throws(() => e.validateMacro({ ...sample, events: pair.slice().reverse() }), /matching/);
  assert.throws(() => e.validateMacro({ ...sample, repeat: 0 }), /repeats/);
});
test('Opaque event preservation and no assignment after unverifiable macro', async () => {
  const { read, io, memory, apply, writes } = keyboard();
  memory.macros[0].set([1, 0, 249, 3, 15, 5]);
  const a = await read(),
    b = structuredClone(a);
  assert.ok(a.macros[0].locked);
  b.macros[0] = sample;
  assert.throws(() => e.validate(a, b), /read-only/);
  const c = structuredClone(a);
  c.macros[1] = sample;
  c.fn[21] = e.binding(1);
  io.ignoreWrite = true;
  await assert.rejects(apply(a, c), /could not be verified/);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], 11);
});
test('RGB uses exactly 126 triples, preserves reserved positions and checks readback', async () => {
  const { read, apply, io, writes, memory } = keyboard();
  const a = await read(),
    b = structuredClone(a);
  b.colors[17] = [255, 112, 5];
  b.colors[41] = [0, 0, 255];
  const result = await apply(a, b);
  assert.equal(writes.length, 7);
  assert.equal(writes[6][4], 42);
  assert.equal(memory.colors[379], 115);
  assert.equal(memory.colors[250], 3);
  assert.deepEqual([...memory.colors.slice(33, 36)], [255, 112, 5]);
  assert.deepEqual(result.colors[41], [0, 0, 255]);
  io.ignoreWrite = true;
  await assert.rejects(apply(b, a), /Readback/);
});
test('Invalid Fn targets, malformed colours, immutable reserved slots and unsupported endpoints', async () => {
  const { read, io, writes } = keyboard();
  const a = await read();
  for (const [k, i, row] of [
    ['fn', 59, [0, 0, 90, 0]],
    ['fn', 1, [10, 1, 0, 0]],
    ['fn', 127, [0, 0, 59, 0]],
    ['colors', 1, [3, -1, 5]],
    ['colors', 127, [1, 2, 3]],
  ]) {
    const b = structuredClone(a);
    b[k][i] = row;
    assert.throws(() => e.validate(a, b));
  }
  io.echo = 0x8c;
  const c = await read();
  assert.equal(c.colors, null);
  assert.ok(c.fn && c.macros);
  assert.throws(() => e.validate(c, a), /Unavailable/);
  await assert.rejects(read(a, [{ key: 'colors' }]), /Invalid reply/);
  io.echo = 0x8b;
  assert.equal((await read()).macros, null);
  io.echo = 0x90;
  assert.equal((await read()).fn, null);
  assert.equal(writes.length, 0);
});
test('Ordinary travel and lighting edits never reload the optional tables', async () => {
  const { read, reads } = keyboard();
  const a = await read();
  reads.splice(0);
  const b = await read(a, [{ key: 'act', changed: [4] }, { key: 'light' }]);
  assert.deepEqual(reads, []);
  assert.ok(e.same(a, b));
  assert.notEqual(a.colors, b.colors);
});
test('Fn permits supported shortcuts, mouse buttons and consumer controls, and can revert to passthrough', async () => {
  const { read, apply, memory } = keyboard();
  const before = await read();
  const target = structuredClone(before);
  target.fn[17] = [0, 224, 6, 225];
  target.fn[21] = [1, 0, 244, 0];
  target.fn[82] = [3, 0, 146, 1];
  const result = await apply(before, target);
  assert.deepEqual([...memory.fn.slice(44,48)], [0, 224, 6, 225]);
  assert.deepEqual(result.fn[21], target.fn[21]);
  assert.deepEqual(result.fn[82], target.fn[82]);
  const cleared = structuredClone(result);
  cleared.fn[17] = [0,0,0,0];
  assert.deepEqual((await apply(result,cleared)).fn[17], [0,0,0,0]);
});
