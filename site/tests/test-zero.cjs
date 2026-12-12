// In-memory regression tests. No real keyboard is opened.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(['boards','attack-rgb','device'].map(n =>
  readFileSync(join(__dirname, '../web', n + '.js'), 'utf8')).join('\n'),
  {window, structuredClone, DataView, Uint8Array, clearTimeout,
    setTimeout:(fn,ms) => ms >= 5000 ? setTimeout(fn,ms) : queueMicrotask(fn)});

// Reuse the existing full matrix and HID simulator, just as the UI tests do.
const fixture = readFileSync(join(__dirname, 'test-device.cjs'), 'utf8');
const mock = new Function('assert', 'Buffer', 'return ' +
  fixture.slice(fixture.indexOf('function mock('), fixture.indexOf('  const window = {};')) +
  'return board; }')(assert, Buffer);

function setup(id = 2270, version = 0x303, usage = 2) {
  const board = mock(id, version, [2901, 2902].includes(id));
  board.opened = true;
  board.slot = board.rate = 0;
  board.collections[0].usage = usage;
  const challenges = [];
  const send = board.sendFeatureReport;
  board.sendFeatureReport = async function (reportId, data) {
    await send.call(this, reportId, data);
    const op = data[0];
    if (op !== 0x83 && op !== 0x84) return;
    const offset = op === 0x84 ? 1 : 2;
    const marker = data[offset];
    // A controller can return the entire GET packet with only the requested
    // field replaced. The inherited mock checks every packet checksum.
    const value = this.pending[offset];
    this.pending.set(data);
    this.pending[offset] = value;
    if (marker) {
      challenges.push([op, marker]);
      this.alter?.(op, marker, data, this.pending, offset);
    }
  };
  return {board, challenges, d:new window.X68Device(board)};
}

test('wired X68 HE verifies zero profile and 8 kHz independently, without writes', async () => {
  for (const [id,version] of [[2270,0x303],[2472,0x411],[2902,0x505]]) {
    const {board,d,challenges} = setup(id,version);
    const snapshot = await d.inspect();
    assert.equal(snapshot.slot, 0);
    assert.equal(snapshot.rate, 8000);
    assert.equal(board.writes.length, 0);
    assert.deepEqual(challenges, [
      [0x84,255],[0x84,254], [0x83,255],[0x83,254], [0x84,255],[0x84,254],
    ]);
  }
});

test('nonzero replies do not trigger any challenges', async () => {
  const {board,d,challenges} = setup();
  board.slot = 1;
  board.rate = 3;
  const snapshot = await d.read();
  assert.equal(snapshot.slot, 1);
  assert.equal(snapshot.rate, 1000);
  assert.deepEqual(challenges, []);
  assert.deepEqual(board.writes, []);
});

test('echoes, stale checksums, a changed second result and unrelated differences fail closed',async () => {
  for (const command of [0x84,0x83]) {
    for (const fault of ['echo','stale','changed','other']) {
      const {board,d} = setup();
      board.alter = (op, marker, data, reply, offset) => {
        if (op !== command) return;
        if (fault === 'echo') reply.set(data);
        if (marker !== 254) return;
        if (fault === 'stale') reply[7]--;
        if (fault === 'changed') reply[offset] = 1;
        if (fault === 'other') reply[25] = 10;
      };
      await assert.rejects(d.read(), /Could not verify zero/);
      assert.deepEqual(board.writes, []);
    }
  }
});

test('Pro IDs, secondary usage and unverified firmware never get a zero challenge',async () => {
  for (const args of [[2370,0x411],[2901,0x505],[2270,0x303,1],[2902,0x601]]) {
    const {board,d,challenges} = setup(...args);
    await assert.rejects(d.read());
    assert.deepEqual(challenges, []);
    assert.deepEqual(board.writes, []);
  }
});

test('independent lighting can verify slot zero when the keymap is unreadable',async () => {
  const {board,d,challenges} = setup();
  board.map.fill(0);
  assert.equal(await d.inspect(), null);
  assert.ok(d.rgbLight);
  assert.ok(challenges.length >= 2 && challenges.every(([op]) => op === 0x84));
  assert.deepEqual(board.writes, []);
});
