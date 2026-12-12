// No network, account, or test secret. Use real WebCrypto with local copies
// of the IndexedDB store and HTTP responses.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash, webcrypto, createPublicKey, verify } = require('node:crypto');
const makeFeed = new Function(
  'fetch',
  'indexedDB',
  'crypto',
  'setTimeout',
  'clearTimeout',
  'accounts',
  readFileSync(join(__dirname, '../app/preset-schema.js'), 'utf8') +
    '\n' +
    readFileSync(join(__dirname, '../app/community-feed.js'), 'utf8') +
    '\nreturn CommunityFeed;',
);
const endpoint = 'https://opentility.kamiliscool.com/api/presets';
const light = {
  v: 1,
  kind: 'lighting',
  name: 'Aurora ✨',
  description: 'Dawn',
  patch: {
    keys: {},
    light: { effect: 1, bright: 3, speed: 2, option: 0, rainbow: false, rgb: [0, 170, 255] },
  },
};
const keys = {
  v: 1,
  kind: 'keyboard',
  name: 'Easy reach',
  description: 'Quick reset',
  patch: { keys: { 14: { act: 60, rel: 20, rt: true } }, rate: 1000 },
  focus: [14],
};
const entry = (payload, author = 'Guest-10203040') => ({
  number: 42,
  payload,
  author,
  created: '2026-12-12T06:00:00.000Z',
  stars: 2,
});

// Only the subset used by the feed. Serialize transactions, structured-clone
// CryptoKeys on write/read and optionally simulate storage refusal.
function database(deny = false) {
  const records = new Map();
  let initialized = false;
  const state = {
    records,
    opens: 0,
    inserts: 0,
    open(name, version) {
      assert.equal(name, 'attackting-guest');
      assert.equal(version, 1);
      state.opens++;
      const req = {
        result: {
          createObjectStore() {
            initialized = true;
          },
          close() {},
          transaction(store, mode) {
            const tx = {
              aborted: false,
              abort() {
                this.aborted = true;
              },
              objectStore: () => ({
                get(id) {
                  const lookup = {};
                  queueMicrotask(() => {
                    lookup.result = structuredClone(records.get(id));
                    lookup.onsuccess();
                    if (tx.aborted) tx.onabort();
                    else tx.oncomplete();
                  });
                  return lookup;
                },
                add(value, id) {
                  assert.equal(mode, 'readwrite');
                  if (deny || records.has(id)) throw Error('Storage denied');
                  records.set(id, structuredClone(value));
                  state.inserts++;
                },
              }),
            };
            return tx;
          },
        },
      };
      queueMicrotask(() => {
        if (!initialized) req.onupgradeneeded();
        req.onsuccess();
      });
      return req;
    },
  };
  return state;
}

const feed = (fetch, store = database(), timer = setTimeout) =>
  makeFeed(fetch, store, webcrypto, timer, clearTimeout);
const guest = (key) =>
  'Guest-' +
  createHash('sha256').update(Buffer.from(key, 'hex')).digest('hex').slice(0, 8).toUpperCase();
function route(url, init, method) {
  assert.equal(url, method === 'POST' ? endpoint : endpoint + '?page=2');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'error');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal(init.mode, 'cors');
  assert.equal(init.method, method);
  assert.ok(init.signal instanceof AbortSignal);
}

function checkPacket(url, init) {
  route(url, init, 'POST');
  assert.deepEqual(init.headers, { 'Content-Type': 'text/plain;charset=UTF-8' });
  const packet = JSON.parse(init.body);
  assert.deepEqual(Object.keys(packet).sort(), ['key', 'message', 'signature']);
  assert.match(packet.key, /^04[a-f0-9]{128}$/);
  assert.match(packet.signature, /^[a-f0-9]{128}$/);
  const raw = Buffer.from(packet.key, 'hex');
  const publicKey = createPublicKey({
    format: 'jwk',
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: raw.subarray(1, 33).toString('base64url'),
      y: raw.subarray(33).toString('base64url'),
    },
  });
  const verifyMessage = (text) =>
    verify(
      'sha256',
      Buffer.from(text, 'utf8'),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(packet.signature, 'hex'),
    );
  assert.ok(verifyMessage(packet.message));
  assert.ok(!verifyMessage(packet.message + ' '));
  const message = JSON.parse(packet.message);
  assert.match(message.nonce, /^[0-9a-f]{32}$/);
  assert.ok(Number.isSafeInteger(message.time));
  assert.deepEqual(Object.keys(message).sort(), [
    'action',
    'nonce',
    message.action === 'publish' ? 'payload' : 'number',
    'time',
  ]);
  return { message, key: packet.key, author: guest(packet.key) };
}

test('Browsing stays anonymous and ignores bad posts independently', async () => {
  const db = database();
  const sample = entry(light);
  const items = [
    null,
    {},
    { ...sample, stars: -1 },
    { ...sample, created: 'fake' },
    { ...sample, author: '<script>' },
    { ...sample, number: 0 },
    entry({ ...keys, patch: { keys: { 14: { map: [0, 1, 2, 3] } } } }),
    entry({ ...light, v: 2 }),
    entry({ ...keys, name: '<script>test</script>' }),
    entry({ ...keys, description: 'https://example.org' }),
    entry({ ...keys, patch: { keys: { 14: { act: 0 } } } }),
    entry({ ...light, patch: JSON.parse('{"keys":{},"light":{"__proto__":1}}') }),
    entry({ ...keys, patch: { keys: {}, macros: {} } }),
    sample,
  ];
  const api = feed((url, init) => {
    route(url, init, 'GET');
    assert.equal(init.body, undefined);
    assert.equal(init.headers, undefined);
    return Response.json({ items, more: true, now: Date.now() });
  }, db);
  assert.deepEqual(await api.page(2), { items: [sample], more: true });
  assert.equal(db.opens, 0);
  assert.equal(await api.identity(), '');
  assert.equal(db.inserts, 0);
  assert.deepEqual(Array.from(Object.keys(api)).sort(), ['change', 'identity', 'page', 'publish']);
});

test('Both uploads use a persistent non-extractable pair and a fresh, verified signature', async () => {
  const db = database();
  const writes = [];
  const server = (url, init) => {
    const check = checkPacket(url, init);
    writes.push(check);
    return Response.json(
      { item: entry(check.message.payload, check.author) },
      { status: writes.length === 1 ? 201 : 200 },
    );
  };
  const a = feed(server, db);
  assert.equal(await a.identity(), '');
  const first = await a.publish({
    ...light,
    serial: 'private',
    token: 'private',
    author: 'forged',
  });
  assert.equal(first.author, await a.identity());
  assert.deepEqual(first, entry(light, writes[0].author));
  assert.equal(writes[0].message.action, 'publish');
  assert.deepEqual(writes[0].message.payload, light);
  assert.ok(Math.abs(writes[0].message.time - Date.now()) < 5000);
  const b = feed(server, db);
  assert.equal(await b.identity(), first.author);
  assert.deepEqual(await b.publish(keys), entry(keys, first.author));
  assert.equal(db.inserts, 1);
  assert.equal(writes[0].key, writes[1].key);
  assert.notEqual(writes[0].message.nonce, writes[1].message.nonce);
  const { privateKey } = db.records.get('p256');
  assert.equal(privateKey.extractable, false);
  assert.deepEqual(privateKey.usages, ['sign']);
  await assert.rejects(webcrypto.subtle.exportKey('pkcs8', privateKey), {
    name: 'InvalidAccessError',
  });
});

test('Like, unlike, report and remove have minimal signed bodies, even across tabs', async () => {
  const db = database(),
    messages = [];
  const server = (url, init) => {
    const { message, key } = checkPacket(url, init);
    messages.push({ message, key });
    return Response.json({ ok: true, stars: 4, ignored: 'metadata' });
  };
  const a = feed(server, db),
    b = feed(server, db);
  const actions = ['like', 'unlike', 'remove', 'report'];
  const results = await Promise.all(actions.map((name, i) => (i % 2 ? a : b).change(name, 42)));
  assert.deepEqual(
    results,
    actions.map(() => ({ ok: true, stars: 4 })),
  );
  assert.equal(db.inserts, 1);
  assert.equal(new Set(messages.map((m) => m.key)).size, 1);
  assert.equal(new Set(messages.map((m) => m.message.nonce)).size, 4);
  assert.deepEqual(messages.map((m) => m.message.action).sort(), actions.sort());
  for (const { message } of messages) assert.equal(message.number, 42);
  assert.equal(await a.identity(), await b.identity());
});

test('Invalid input is rejected before a key is made or a request is sent', async () => {
  const db = database();
  let sent = 0;
  const api = feed(() => sent++, db);
  for (const input of [
    null,
    { ...light, kind: 'script' },
    { ...light, name: ' ' },
    { ...keys, patch: { keys: { 14: { fn: [1] } } } },
    { ...keys, patch: { keys: {}, options: { data: 'x'.repeat(34000) } } },
  ])
    await assert.rejects(api.publish(input), /preset/);
  for (const n of [NaN, '2', -1, 0, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(api.page(n), /page/);
    await assert.rejects(api.change('remove', n), /action/);
  }
  for (const name of ['delete', 'publish', 'like?', '__proto__'])
    await assert.rejects(api.change(name, 42), /action/);
  assert.equal(db.opens, 0);
  assert.equal(sent, 0);
});

test('No orphan post is created when browser storage fails or contains an invalid key', async () => {
  const badDB = database();
  badDB.records.set('p256', { privateKey: { extractable: true } });
  for (const db of [
    database(true),
    badDB,
    {
      open() {
        throw Error('forbidden');
      },
    },
  ]) {
    let sent = 0;
    const api = feed(() => sent++, db);
    assert.equal(await api.identity(), '');
    await assert.rejects(api.publish(keys), /storage/);
    assert.equal(sent, 0);
  }
});

test('Retry a positively rejected clock skew once, signed again with server time', async () => {
  const expected = Date.now() + 3600000;
  const messages = [];
  const api = feed((url, init) => {
    const { message } = checkPacket(url, init);
    messages.push(message);
    return messages.length === 1
      ? Response.json({ error: 'clock', now: expected }, { status: 400 })
      : Response.json({ ok: true });
  });
  assert.deepEqual(await api.change('report', 42), { ok: true });
  assert.equal(messages.length, 2);
  assert.notEqual(messages[0].nonce, messages[1].nonce);
  assert.ok(Math.abs(messages[1].time - expected) < 5000);
  for (const [error, max] of [
    [{ error: 'clock', now: expected }, 2],
    [{ error: 'clock' }, 1],
    [{ error: 'other', now: expected }, 1],
  ]) {
    let calls = 0;
    const declined = feed(() => {
      calls++;
      return Response.json(error, { status: 400 });
    });
    await assert.rejects(declined.publish(light), (e) => e.status === 400 && !e.uncertain);
    assert.equal(calls, max);
  }
});

test('A valid gallery clock can correct an inaccurate system clock on the very first write', async () => {
  const now = Date.now() - 86400000;
  const api = feed((url, init) => {
    if (init.method === 'GET') return Response.json({ items: [], more: false, now });
    const { message } = checkPacket(url, init);
    assert.ok(Math.abs(message.time - now) < 5000);
    return Response.json({ ok: true });
  });
  await api.page();
  await api.change('like', 9);
});

test('No silent retries for explicit denials, limits or maintenance', async () => {
  for (const [status, re] of [
    [403, /guest/],
    [409, /already/],
    [429, /limit/],
    [503, /unavailable/],
  ]) {
    let calls = 0;
    const api = feed(() => {
      calls++;
      return Response.json({ error: 'sensitive details' }, { status });
    });
    await assert.rejects(
      api.publish(light),
      (err) =>
        err.status === status &&
        !err.uncertain &&
        re.test(err.message) &&
        !err.message.includes('sensitive'),
    );
    assert.equal(calls, 1);
  }
});

test('Lost responses, malformed confirmations and timeouts report uncertainty with no replay', async () => {
  for (const server of [
    () => {
      throw Error('offline');
    },
    () => new Response(null, { status: 502 }),
    () => Response.json({ item: entry(keys, 'Guest-00000000') }, { status: 201 }),
    () => new Response('{bad json', { status: 201 }),
    () => new Response(new Uint8Array(130 * 1024), { status: 201 }),
    (_, init) =>
      new Promise((resolve, reject) =>
        init.signal.addEventListener('abort', () => reject(Error('aborted'))),
      ),
  ]) {
    let calls = 0;
    const api = feed(
      (...args) => {
        calls++;
        return server(...args);
      },
      database(),
      (fn) => setTimeout(fn, 1),
    );
    await assert.rejects(api.publish(light), (err) => err.uncertain && /Refresh/.test(err.message));
    assert.equal(calls, 1);
  }
  await assert.rejects(
    feed(() => Response.json({ ok: true, stars: -1 })).change('unlike', 10),
    (e) => e.uncertain,
  );
});

test('Reads handle offline, oversized and invalid pages safely', async () => {
  for (const response of [
    Response.json({ items: [], more: 'no' }),
    Response.json({ items: Array(101).fill(null), more: true }),
    new Response('bad'),
    new Response('[]', { headers: { 'Content-Length': '9000000' } }),
    new Response(new Uint8Array(4 * 1024 * 1024 + 1)),
  ])
    await assert.rejects(
      feed(() => response).page(),
      (e) => !e.uncertain && /unreadable/.test(e.message),
    );
  await assert.rejects(
    feed(() => {
      throw Error('sensitive details');
    }).page(),
    /connection/,
  );
});

test('Signed-in publishing sends the public preset and uses no guest identity or fallback', async () => {
  const store = database(), sent = [];
  let name = '@Keys_42';
  const account = {
    handle: () => name,
    community: async (action, fields) => {
      sent.push({ action, fields });
      if (action === 'publish') return { item: { ...entry(fields.payload), handle: name } };
      if (action === 'report') throw Error('Sign in again');
      return { ok: true, stars: 7 };
    },
  };
  const api = makeFeed(() => assert.fail('Unexpected guest call'), store, webcrypto,
    setTimeout, clearTimeout, account);
  assert.equal(await api.identity(), name);
  const first = await api.publish({ ...light, handle: '@Fake', token: 'private', accountId:'hidden' });
  assert.deepEqual(first, { ...entry(light), handle: name });
  assert.deepEqual(await api.change('remove',42), { ok:true, stars:7 });
  await assert.rejects(api.change('report',43), /Sign in again/);
  assert.deepEqual(sent, [
    { action:'publish', fields:{ payload:light } },
    { action:'remove', fields:{ number:42 } },
    { action:'report', fields:{ number:43 } },
  ]);
  assert.equal(store.opens, 0);
  account.community = async () => ({item:{ ...entry(keys), handle:'@SomebodyElse' }});
  await assert.rejects(api.publish(keys), e => e.uncertain);
  name = '';
  assert.equal(await api.identity(), '');
  assert.equal(store.inserts, 0);
});

test('Guest and account posts share the feed. Invalid account handles are isolated.', async () => {
  const guestPost=entry(keys), member={ ...entry(light), handle:'@Color_01' };
  const items=[guestPost,member,...['forged','@a','@<img>','@bad name',1234,'@'+'x'.repeat(21)]
    .map(handle=>({ ...member,handle }))];
  const api=feed(()=>Response.json({items,more:false}));
  assert.deepEqual((await api.page()).items,[guestPost,member]);
});
