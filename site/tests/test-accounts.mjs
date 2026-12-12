// Seed a local 6.2 member as the legacy service did. No live identity or site is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { serveAccount } from '../lib/accounts.mjs';

const site = 'https://opentility.kamiliscool.com';
const desktop = 'http://127.0.0.1:56868';
const alice = 'private-user-217';
const bob = 'private-user-483';
const headers = { Origin: site, 'X-Opentility': '1', 'Content-Type': 'application/json' };
const workspace = (name = 'Personal layout') => ({
  format: 'attackting-workspace-3',
  profiles: [{ name, patch: { keys: {} } }],
  prefs: { autoConnect: false },
  pads: {},
});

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
  async function call(userId, body, expected = 200, overrides = {}) {
    const h = new Headers(headers);
    for (const [key, value] of Object.entries(overrides))
      value === null ? h.delete(key) : h.set(key, value);
    const req = new Request(site + '/api/account', {
      method: 'POST', headers: h, body: JSON.stringify(body),
    });
    const result = await serveAccount(req, db, {
      userId, signIn: '/login', signOut: '/logout', provider: 'Example',
      email: 'never-published@example.test', displayName: 'Private Example',
    });
    const text = await result.text();
    const message = String(body.op || 'device') + ' returned ' + result.status + ' ' + text.slice(0, 110);
    if (expected === 'rejected') assert.ok(result.status >= 400 && result.status < 500, message);
    else assert.equal(result.status, expected, message);
    assert.doesNotMatch(text, /private-user-|never-published|Private Example|member:[a-f0-9]{64}/);
    assert.notEqual(result.headers.get('access-control-allow-origin'), '*');
    if (result.ok) assert.match(result.headers.get('cache-control') || '', /no-store/);
    return text ? JSON.parse(text) : {};
  }
  function seed(userId, handle, code, backup = workspace()) {
    const owner = 'member:' + createHash('sha256').update('opentility-member-v1\0' + userId).digest('hex');
    const now = Date.now();
    sql.prepare(`INSERT INTO members(owner,handle,folded,created,revision,updated,quantity,workspace)
      VALUES (?,?,?,?,?,?,?,?)`).run(owner, handle, handle.toLowerCase(), now - 2000, 7,
      backup ? now - 1000 : null, backup ? backup.profiles.length : null, backup ? JSON.stringify(backup) : null);
    sql.prepare('INSERT INTO member_links(code,owner,expires) VALUES(?,?,?)').run(code, owner, now + 86400000);
    return owner;
  }
  const links = owner => sql.prepare('SELECT count(*) FROM member_links WHERE owner=?').get(owner)['count(*)'];
  const member = owner => sql.prepare('SELECT * FROM members WHERE owner=?').get(owner);
  const vault = owner => sql.prepare('SELECT * FROM vaults WHERE owner=?').get(owner);
  return { call, seed, links, member, vault };
}
async function keypair() {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const point = await crypto.subtle.exportKey('raw', keys.publicKey);
  const hex = bytes => Buffer.from(bytes).toString('hex');
  const code = hex(await crypto.subtle.digest('SHA-256', point)).slice(0, 20).toUpperCase();
  return {
    code,
    record: {
      login: randomBytes(32).toString('hex'), salt: randomBytes(16).toString('hex'),
      key: hex(point), proof: randomBytes(32).toString('hex'), box: randomBytes(198).toString('base64'),
    },
    async sign(body, scope = 'opentility-account-v1') {
      const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
      const message = JSON.stringify({ scope, time: Date.now(), nonce, body });
      const signature = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(message),
      );
      return { message, key: hex(point), signature: hex(signature) };
    },
  };
}

const handle = '@KeyPilot';
const legacy = { op: 'legacy' };
const upgrade = record => ({ op: 'upgrade', handle, record });

test('Only the original browser identity can see or upgrade a legacy account', async t => {
  const { call, seed, member, links, vault } = fixture(t);
  const { record, code } = await keypair();
  const owner = seed(alice, 'KeyPilot', code);
  const previous = member(owner);
  assert.deepEqual(await call(alice, legacy), { legacy: handle });
  assert.deepEqual(await call(bob, legacy), { legacy: '' });
  await call(bob, upgrade(record), 'rejected');
  await call(null, upgrade(record), 'rejected', { 'X-User-ID': alice });
  await call(alice, upgrade(record), 'rejected', { Origin: desktop });
  await call(alice, { ...upgrade(record), handle: '@SomeoneElse' }, 'rejected');
  await call(alice, upgrade({ ...record, box: 'bad data' }), 'rejected');
  await call(null, { op: 'signup', handle: 'keypilot', record }, 'rejected');
  assert.deepEqual(member(owner), previous);
  assert.equal(links(owner), 1);
  assert.equal(vault(owner), undefined);
});

test('An old login or linked device cannot read backups or make account changes', async t => {
  const { call, seed, member, links } = fixture(t);
  const device = await keypair();
  const owner = seed(alice, 'KeyPilot', device.code);
  const previous = member(owner);
  await call(bob, { op: 'register', handle: 'AnotherUser' }, 'rejected');
  for (const body of [
    { op: 'load', handle }, { op: 'erase', handle, version: 7 }, { op: 'delete', handle },
    { op: 'save', handle, version: 7, workspace: workspace('Not mine') },
    { op: 'link', handle, code: 'A'.repeat(20) }, { op: 'revoke', handle, code: device.code },
  ]) await call(alice, body, 'rejected');
  await call(null, await device.sign({ op: 'load', handle }, 'opentility-link-v1'), 'rejected', { Origin: desktop });
  assert.deepEqual(member(owner), previous);
  assert.equal(links(owner), 1);
});

test('Upgrade preserves the member and backup, revokes only its links, and runs once', async t => {
  const { call, seed, member, links, vault } = fixture(t);
  const device = await keypair();
  const { record, sign } = await keypair();
  const owner = seed(alice, 'KeyPilot', device.code);
  const other = seed(bob, 'Rook88', (await keypair()).code);
  const previous = member(owner);
  const response = await call(alice, upgrade(record));
  assert.equal(response.handle, handle);
  assert.equal(response.authenticated, true);
  assert.equal(response.version, previous.revision);
  assert.equal(response.backup.legacy, true);
  assert.equal(response.backup.count, 1);
  assert.doesNotMatch(JSON.stringify(response), /Personal layout/);
  assert.equal(member(owner).workspace, previous.workspace);
  assert.equal(vault(owner).login, record.login);
  assert.equal(links(owner), 0);
  assert.equal(links(other), 1);
  assert.deepEqual(await call(alice, legacy), { legacy: '' });
  assert.deepEqual(await call(bob, legacy), { legacy: '@Rook88' });
  await call(alice, upgrade((await keypair()).record), 'rejected');
  await call(alice, { op: 'load', handle }, 'rejected');
  await call(null, await device.sign({ op: 'load', handle }, 'opentility-link-v1'), 'rejected', { Origin: desktop });
  const restored = await call(null, await sign({ op: 'load', handle }));
  assert.equal(restored.version, previous.revision);
  assert.deepEqual(restored.workspace, workspace());
  const encrypted = { v: 1, count: 1, box: randomBytes(180).toString('base64') };
  const saved = await call(null, await sign({ op: 'save', handle, version: 7, workspace: encrypted }));
  assert.equal(saved.version, 8);
  assert.ok(!saved.backup.legacy);
  assert.deepEqual(JSON.parse(member(owner).workspace), encrypted);
});

test('An empty legacy slot keeps its revision and a failed upgrade leaves the original account intact', async t => {
  const { call, seed, links, vault, member } = fixture(t);
  const existing = await keypair();
  await call(null, { op: 'signup', handle: 'OtherUser', record: existing.record });
  const { record, code } = await keypair();
  const owner = seed(alice, 'KeyPilot', code, null);
  const previous = member(owner);
  await call(alice, upgrade({ ...record, login: existing.record.login }), 'rejected');
  assert.deepEqual(member(owner), previous);
  assert.equal(links(owner), 1);
  assert.equal(vault(owner), undefined);
  const response = await call(alice, upgrade(record));
  assert.equal(response.version, 7);
  assert.equal(response.backup, null);
  assert.equal(links(owner), 0);
});

test('Browser upgrades reject cross-origin requests, malformed headers and excessive payloads', async t => {
  const { call, seed, vault, links } = fixture(t);
  const { record, code } = await keypair();
  const owner = seed(alice, 'KeyPilot', code);
  for (const override of [
    { Origin: 'https://unrelated.example' }, { Origin: 'null' }, { Origin: null },
    { Origin: site + '.unrelated.example' }, { 'X-Opentility': null }, { 'Content-Type': 'text/plain' },
  ]) await call(alice, upgrade(record), 'rejected', override);
  await call(alice, { ...upgrade(record), padding: 'a'.repeat(5300000) }, 413);
  assert.equal(vault(owner), undefined);
  assert.equal(links(owner), 1);
  assert.deepEqual(await call(alice, legacy), { legacy: handle });
});
