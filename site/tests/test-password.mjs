// Self-contained protocol tests. Opaque boxes are randomized fixtures of
// the expected wire size. Signing uses fresh WebCrypto keys on every run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { serveAccount } from '../lib/accounts.mjs';
import { serve as presets } from '../lib/presets.mjs';

const site = 'https://opentility.kamiliscool.com';
const desktop = 'http://127.0.0.1:56868';
const random = n => randomBytes(n).toString('hex');
const encrypted = () => ({ v: 1, count: 1, box: randomBytes(180).toString('base64') });

function fixture(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys=ON');
  const folder = new URL('../drizzle/', import.meta.url);
  for (const file of readdirSync(folder).filter(name => name.endsWith('.sql')).sort())
    sql.exec(readFileSync(new URL(file, folder), 'utf8'));
  const db = {
    prepare(query) {
      const statement = sql.prepare(query);
      let values = [];
      return {
        bind(...params) { values = params; return this; },
        first(column) {
          const r = statement.get(...values);
          return column ? r?.[column] ?? null : r ?? null;
        },
        all() { return { results: statement.all(...values), success: true }; },
        run() { return { meta: statement.run(...values), success: true }; },
        exec() { return statement.columns().length ? this.all() : this.run(); },
      };
    },
    batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map(s => s.exec());
        sql.exec('COMMIT');
        return results;
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    },
  };
  async function call(body, expected = 'ok', origin = site) {
    const req = new Request(site + '/api/account', {
      method: 'POST',
      headers: { Origin: origin, 'X-Opentility': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const res = await serveAccount(req, db);
    const data = await res.json();
    const message = (body.op || 'signed request') + ' returned ' + res.status + ' ' + (data.error || '');
    if (expected === 'denied') assert.ok(res.status >= 400 && res.status < 500, message);
    else assert.ok(res.ok, message);
    assert.match(res.headers.get('cache-control') || '', /no-store/);
    assert.notEqual(res.headers.get('access-control-allow-origin'), '*');
    if (origin === desktop) assert.equal(res.headers.get('access-control-allow-origin'), desktop);
    assert.doesNotMatch(JSON.stringify(data), /member:[0-9a-f]{64}|"verifier"|"proof"/);
    return data;
  }
  const publishList = async () => (await presets(new Request(site + '/api/presets'), db)).json();
  const count = () => sql.prepare('SELECT (SELECT count(*) FROM members) AS m, (SELECT count(*) FROM vaults) AS v').get();
  function checkCount(expected) {
    const {m, v} = count();
    assert.equal(m, expected);
    assert.equal(v, expected);
    assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
  }
  return { call, sql, db, checkCount, publishList };
}

async function user(handle = 'KeyPilot', login = random(32)) {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const key = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('hex');
  const record = { login, key, salt: random(16), proof: random(32), box: randomBytes(198).toString('base64') };
  const auth = { op: 'unlock', login, proof: record.proof };
  async function sign(op, fields = {}, overrides = {}) {
    const body = op === 'status' ? { op } : { op, handle: '@' + handle, ...fields };
    const message = JSON.stringify({
      scope: 'opentility-account-v1', time: Date.now(), nonce: random(16), body, ...overrides,
    });
    const signature = Buffer.from(await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(message),
    )).toString('hex');
    return { message, key, signature };
  }
  return { record, auth, sign, signup: { op: 'signup', record, handle } };
}

test('Salt lookup conceals membership and unlock requires proof without exposing verifiers', async t => {
  const { call, sql } = fixture(t);
  const { signup, auth, record } = await user();
  const created = await call(signup);
  assert.equal(created.authenticated, true);
  assert.equal(created.handle, '@KeyPilot');
  assert.equal(created.version, 0);
  const unknown = random(32);
  const salt = await call({ op: 'salt', login: record.login });
  const other = await call({ op: 'salt', login: unknown });
  assert.deepEqual(salt, { salt: record.salt });
  assert.deepEqual(Object.keys(other), ['salt']);
  assert.match(other.salt, /^[0-9a-f]{32}$/);
  assert.deepEqual(await call({ op: 'salt', login: unknown }), other);
  assert.notEqual((await call({ op: 'salt', login: random(32) })).salt, other.salt);
  const wrong = await call({ ...auth, proof: random(32) }, 'denied');
  const missing = await call({ ...auth, login: unknown }, 'denied');
  assert.equal(wrong.error, missing.error);
  for (const reply of [wrong, missing, created]) {
    assert.ok(!JSON.stringify(reply).includes(record.box));
    assert.ok(!JSON.stringify(reply).includes(record.proof));
  }
  const unlocked = await call(auth);
  const { login, key, box } = record;
  assert.deepEqual(unlocked, { login, salt: record.salt, key, box });
  const stored = sql.prepare('SELECT * FROM vaults WHERE login=?').get(login);
  assert.ok(stored.verifier);
  assert.ok(!JSON.stringify(stored).includes(record.proof));
  await call({ ...auth, proof: stored.verifier }, 'denied');
  await call({ op: 'load', handle: '@KeyPilot', key, proof: record.proof }, 'denied');
});

test('Username, public handle and signing key collisions leave no partial records', async t => {
  const { call, checkCount } = fixture(t);
  const a = await user();
  const b = await user('Rook88');
  await call(a.signup);
  await call({ ...b.signup, record: { ...b.record, login: a.record.login } }, 'denied');
  await call({ ...b.signup, handle: 'kEyPiLoT' }, 'denied');
  await call({ ...b.signup, record: { ...b.record, key: a.record.key } }, 'denied');
  checkCount(1);
  assert.equal((await call(a.auth)).box, a.record.box);
  await call(b.auth, 'denied');
  await call(b.signup);
  checkCount(2);
  assert.equal((await call(await b.sign('status'))).handle, '@Rook88');
});

test('Registration validates the origin and rejects broken or plaintext credential records', async t => {
  const { call, checkCount } = fixture(t);
  const { signup, record } = await user();
  await call(signup, 'denied', 'https://unrelated.example');
  for (const change of [
    { login: 'plaintext username' }, { proof: 'plaintext password' }, { salt: '' }, { box: '' },
    { key: '04' + '0'.repeat(128) }, { box: '!'.repeat(264) },
  ]) await call({ ...signup, record: { ...record, ...change } }, 'denied');
  checkCount(0);
  await call(signup);
  checkCount(1);
});

test('Desktop and web share the same account with signed, time-bound, single-use requests', async t => {
  const { call, db } = fixture(t);
  const preflight = await serveAccount(new Request(site + '/api/account', {
    method: 'OPTIONS',
    headers: {
      Origin: desktop, 'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,x-opentility',
    },
  }), db);
  assert.ok(preflight.ok);
  assert.equal(preflight.headers.get('access-control-allow-origin'), desktop);
  assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
  const headers = preflight.headers.get('access-control-allow-headers');
  assert.match(headers, /content-type/i);
  assert.match(headers, /x-opentility/i);
  const a = await user();
  const data = encrypted();
  await call(a.signup, 'ok', desktop);
  assert.equal((await call(a.auth, 'ok', desktop)).key, a.record.key);
  const signed = await a.sign('save', { version: 0, workspace: data });
  const changed = signed.message.replace('"count":1', '"count":2');
  assert.notEqual(changed, signed.message);
  await call({ ...signed, message: changed }, 'denied');
  await call(await a.sign('status', {}, { scope: 'opentility-link-v1' }), 'denied');
  await call(await a.sign('status', {}, { time: Date.now() - 3600000 }), 'denied');
  await call(await a.sign('status', {}, { time: Date.now() + 3600000 }), 'denied');
  const response = await call(signed, 'ok', desktop);
  assert.equal(response.backup.count, 1);
  assert.equal(response.backup.version, 1);
  assert.ok(!JSON.stringify(response).includes(data.box));
  const load = await a.sign('load');
  const snapshot = await call(load);
  assert.equal(snapshot.version, 1);
  assert.deepEqual(snapshot.workspace, data);
  await call(load, 'denied', desktop);
  await call(await a.sign('save', { workspace: encrypted(), version: 0 }), 'denied');
  await call(await a.sign('erase', { version: 0 }), 'denied');
  assert.equal((await call(await a.sign('erase', { version: 1 }))).backup, null);
  await call(await a.sign('load'), 'denied');
  await call(await a.sign('save', { workspace: data, version: 1 }), 'denied');
});

test('A password account cannot upload an empty, plaintext or invalid backup', async t => {
  const { call } = fixture(t);
  const a = await user();
  await call(a.signup);
  const raw = { format: 'attackting-workspace-3', profiles: [{ name: 'Private', patch: { keys: {} } }], prefs: {}, pads: {} };
  for (const workspace of [
    {}, raw, { ...encrypted(), profiles: raw.profiles }, { ...encrypted(), box: '' },
    { ...encrypted(), box: 'bad ciphertext !' },
    { ...encrypted(), count: 0 }, { ...encrypted(), count: 151 }, { ...encrypted(), v: 0 },
  ]) await call(await a.sign('save', { version: 0, workspace }), 'denied');
  assert.equal((await call(await a.sign('status'))).backup, null);
});

test('A second signed-in user cannot fetch, replace or remove another private backup', async t => {
  const { call } = fixture(t);
  const a = await user();
  const b = await user('Rook88');
  await call(a.signup);
  await call(b.signup);
  const workspace = encrypted();
  await call(await a.sign('save', { version: 0, workspace }));
  for (const [op, fields] of [
    ['load', {}], ['erase', { version: 1 }], ['save', { version: 1, workspace: encrypted() }],
    ['delete', { proof: b.record.proof }],
  ]) {
    await call(await b.sign(op, { ...fields, handle: '@KeyPilot' }), 'denied');
  }
  await call(await b.sign('load'), 'denied');
  const impostor = await b.sign('load', { handle: '@KeyPilot' });
  await call({ ...impostor, key: a.record.key }, 'denied');
  assert.deepEqual((await call(await a.sign('load'))).workspace, workspace);
  assert.equal((await call(await b.sign('status'))).backup, null);
});

test('Credential rotation requires the current proof, invalidates the old key and preserves the backup', async t => {
  const { call, checkCount } = fixture(t);
  const a = await user();
  const b = await user('KeyPilot', a.record.login);
  const workspace = encrypted();
  await call(a.signup);
  await call(await a.sign('save', { version: 0, workspace }));
  const rotate = { record: b.record, proof: a.record.proof };
  await call(await a.sign('rotate', { ...rotate, proof: random(32) }), 'denied');
  await call(await a.sign('rotate', { ...rotate, record: { ...b.record, login: random(32) } }), 'denied');
  assert.equal((await call(a.auth)).box, a.record.box);
  const pending = await a.sign('load');
  await call(await a.sign('rotate', rotate));
  await call(pending, 'denied');
  await call(a.auth, 'denied');
  await call(await a.sign('status'), 'denied');
  assert.equal((await call(b.auth)).box, b.record.box);
  assert.equal((await call({ op: 'salt', login: b.record.login })).salt, b.record.salt);
  assert.deepEqual((await call(await b.sign('load'))).workspace, workspace);
  checkCount(1);
});

test('Community exposes only the public identity and account removal needs both proof and signature', async t => {
  const { call, checkCount, publishList } = fixture(t);
  const { signup, auth, sign, record } = await user();
  await call(signup);
  const payload = { v: 1, kind: 'keyboard', name: 'Easy reach', description: 'Quick reset',
    patch: { keys: { 14: { act: 60, rel: 20, rt: true } }, rate: 1000 }, focus: [14] };
  await call(await sign('community', { action: 'publish', fields: { payload } }));
  const list = await publishList();
  assert.equal(list.items[0].handle, '@KeyPilot');
  for (const privateValue of Object.values(record)) assert.ok(!JSON.stringify(list).includes(privateValue));
  const remove = { op: 'delete', proof: record.proof, handle: '@KeyPilot' };
  await call(remove, 'denied');
  await call(await sign('delete'), 'denied');
  await call(await sign('delete', { proof: random(32) }), 'denied');
  checkCount(1);
  await call(await sign('delete', { proof: record.proof }));
  checkCount(0);
  assert.equal((await publishList()).items.length, 0);
  await call(auth, 'denied');
  await call(await sign('status'), 'denied');
});
