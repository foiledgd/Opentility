// Independent client fixture for the web service. Uses only ephemeral keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { verifyLink } from '../lib/link-key.mjs';

function signer() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]);
  const code = createHash('sha256').update(point).digest('hex').slice(0, 20).toUpperCase();
  function envelope(fields = {}) {
    const message = JSON.stringify({
      scope: 'opentility-link-v1',
      time: Date.now(),
      nonce: randomBytes(16).toString('hex'),
      body: { action: 'test', name: 'Orchid 🌸', data: { fine: [1, 2.5, false] } },
      ...fields,
    });
    const signature = sign('sha256', Buffer.from(message), {
      key: privateKey, dsaEncoding: 'ieee-p1363',
    }).toString('hex');
    return { message, key: point.toString('hex'), signature };
  }
  return { code, envelope };
}

test('verified link fingerprint binds the signed request to one device', async () => {
  const { code, envelope } = signer();
  const first = envelope();
  const { nonce, time, body } = JSON.parse(first.message);
  assert.deepEqual(await verifyLink(first), { code, nonce, time, body });
  const next = await verifyLink(envelope());
  assert.equal(next.code, code);
  assert.notEqual(next.nonce, nonce);
  assert.notEqual((await verifyLink(signer().envelope())).code, code);
});

test('changing the body, nonce, public key or signature invalidates a link request', async () => {
  const good = signer().envelope();
  for (const change of [
    { message: good.message.replace('Orchid', 'Other') },
    { message: JSON.stringify({ ...JSON.parse(good.message), nonce: randomBytes(16).toString('hex') }) },
    { key: signer().envelope().key },
    { key: '04' + '00'.repeat(64) },
    { signature: signer().envelope().signature },
    { signature: '00'.repeat(64) },
  ]) await assert.rejects(verifyLink({ ...good, ...change }));
});

test('well-signed messages still require scope, object payload, valid nonce and recent time', async () => {
  const { envelope } = signer();
  for (const fields of [
    { time: Date.now() - 181000 }, { time: Date.now() + 200000 },
    { time: String(Date.now()) }, { time: Date.now() + 0.5 }, { time: null },
    { scope: 'community' }, { scope: undefined }, { action: 'other' },
    { nonce: 'aa'.repeat(15) }, { nonce: 'GG'.repeat(16) }, { nonce: ['ab'.repeat(16)] },
    { body: [] }, { body: null }, { body: 1 }, { body: 'test' }, { body: undefined },
  ]) await assert.rejects(verifyLink(envelope(fields)));
});

test('reject malformed or ambiguous envelopes before authorization', async () => {
  const good = signer().envelope();
  for (const bad of [
    null, [], {}, { ...good, key: good.key.slice(2) }, { ...good, signature: good.signature + '00' },
    { ...good, key: [good.key] }, { ...good, signature: [good.signature] },
    { ...good, message: JSON.parse(good.message) }, { ...good, code: 'forged' },
  ]) await assert.rejects(verifyLink(bad));
});
