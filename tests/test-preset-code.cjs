const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { gzipSync } = require('node:zlib');
const code = readFileSync(join(__dirname, '../app/preset-code.js'), 'utf8');
const make = new Function('CompressionStream', 'fetch', code + '\nreturn PresetCode;');
const offline = () => assert.fail('No network access');
const codec = make(CompressionStream, offline);
const plain = make(undefined, offline);
const lighting = {
  v: 1,
  kind: 'lighting',
  name: 'Soleil 🌞',
  description: 'Crépuscule · 蒼',
  patch: {
    keys: {},
    light: { effect: 1, speed: 1, bright: 4, option: 0, rainbow: false, rgb: [200, 110, 72] },
  },
};
const keyboard = {
  v: 1,
  kind: 'keyboard',
  name: 'Fast taps',
  description: '',
  focus: [14, 15],
  patch: {
    keys: Object.fromEntries(
      Array.from({ length: 66 }, (_, n) => [
        n,
        { act: 115.5, rel: 20, rt: true, press: 11, lift: 22, dead: 1, top: 13 },
      ]),
    ),
  },
};
const pack = (s, gzip = false) => (gzip ? gzipSync(s) : Buffer.from(s)).toString('base64url');

test('Offline codes round-trip UTF-8 lighting and full keyboard presets with and without gzip', async () => {
  for (const sample of [lighting, keyboard]) {
    const encoded = await codec.encode(sample);
    const raw = await plain.encode(sample);
    assert.match(encoded, /^AT1\.[\w-]+$/);
    assert.ok(encoded.length < raw.length);
    assert.equal(raw, 'AT1.' + pack(JSON.stringify(sample)));
    assert.deepEqual(await codec.decode(raw), sample);
    assert.deepEqual(
      await codec.decode('  ' + encoded.match(/.{1,70}/g).join('\r\n') + '  '),
      sample,
    );
  }
});
test('Legacy GitHub issues, fenced blocks and inner data lines are readable', async () => {
  for (const gzip of [true, false]) {
    const line = (gzip ? 'g.' : 'j.') + pack(JSON.stringify(lighting), gzip);
    const block = '```attackting-v1\r\n' + line + '\r\n```';
    for (const text of [line, block, 'Old issue\n\n<details>\n' + block + '\n</details>']) {
      assert.deepEqual(await codec.decode(text), lighting);
    }
    for (const text of [
      block + '\n' + block,
      (await codec.encode(keyboard)) + '\n' + block,
      (gzip ? 'j' : 'g') + line.slice(1),
    ]) {
      await assert.rejects(codec.decode(text), /invalid/);
    }
  }
});
test('The raw UTF-8 size cap is enforced before compression and during decompression', async () => {
  const empty = { ...lighting, patch: { data: '' } };
  const room = 32768 - Buffer.byteLength(JSON.stringify(empty));
  const exact = { ...empty, patch: { data: 'x'.repeat(room) } };
  const encoded = await plain.encode(exact);
  assert.equal(encoded.length, 43695);
  assert.deepEqual(await codec.decode(encoded), exact);
  assert.deepEqual(await codec.decode(await codec.encode(exact)), exact);
  const large = JSON.stringify({ ...empty, patch: { data: 'x'.repeat(1024 * 1024) } });
  await assert.rejects(
    codec.encode({ ...empty, patch: { data: 'x'.repeat(room + 1) } }),
    /too large/,
  );
  await assert.rejects(codec.decode('AT1.' + pack(large, true)), /invalid/);
  await assert.rejects(codec.decode(' '.repeat(codec.maxInput) + encoded), /invalid/);
});
test('Corruption, malformed data and toxic fields fail without echoing user input', async () => {
  const data = JSON.stringify(lighting);
  const good = await codec.encode(lighting);
  for (const text of [
    null,
    undefined,
    '',
    44,
    {},
    'https://example.org/' + good,
    good + '\n' + good,
    good.slice(0, -4),
    good.replace('AT1', 'AT2'),
    'AT1.' + pack('null'),
    'AT1.' + pack('[]'),
    'AT1.' + pack('{}'),
    'AT1.' + pack(Buffer.from([0xff, 0xfe])),
    'AT1.' + pack(data.replace('"v":1', '"v":2')),
    'AT1.' + pack(data.replace('"lighting"', '"gamepad"')),
    'AT1.' + pack(data.replace('"keys":{}', '"__proto__":{"polluted":1}')),
    'AT1.' + pack(data.replace('"keys":{}', '"constructor":{}')),
    'AT1.' + pack(data.replace('"keys":{}', '"keys":{"x":1e999}')),
    'AT1.' + pack(data.replace('"keys":{}', '"prototype":{}')),
  ])
    await assert.rejects(codec.decode(text), /invalid|Paste/);
  const circular = { ...lighting };
  circular.patch = circular;
  for (const payload of [
    circular,
    { ...lighting, privateId: 'local' },
    null,
    { ...lighting, patch: { x: Infinity } },
  ]) {
    await assert.rejects(codec.encode(payload), /could not be encoded/);
  }
  assert.equal({}.polluted, undefined);
});
