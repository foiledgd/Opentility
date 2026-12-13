import { validPreset } from './preset-schema.js';
import {isBanned,publicVisibility} from './moderation.mjs';

const utf8 = new TextEncoder();
const headers = {
  'X-Robots-Tag':'noindex, nofollow',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'X-Content-Type-Options': 'nosniff',
};
const reply = (v, status = 200) =>
  new Response(JSON.stringify({ ...v, now: Date.now() }), { status, headers });
const fail = (error, status) => reply({ error }, status);
const memberOwner = /^member:[a-f0-9]{64}$/;
const publicHandle = value => typeof value === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(value);
// Existing clients require a Guest-XXXXXXXX author. Give member posts a
// separate public alias that reveals no part of the account's storage key.
async function label(owner) {
  const hash = memberOwner.test(owner) ? await sha(utf8.encode('opentility-post:' + owner)) : owner;
  return 'Guest-' + hash.slice(0, 8).toUpperCase();
}
const unhex = (s) => Uint8Array.from(s.match(/../g), (n) => parseInt(n, 16));
async function sha(data) {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
const canonical = (obj) => {
  if (Array.isArray(obj)) return obj.map(canonical);
  if (obj && typeof obj === 'object')
    return Object.fromEntries(
      Object.keys(obj)
        .sort()
        .map((k) => [k, canonical(obj[k])]),
    );
  return obj;
};
async function row(r) {
  return {
    number: r.id,
    author: await label(r.owner),
    ...(memberOwner.test(r.owner) && publicHandle(r.handle) ? { handle: '@' + r.handle } : {}),
    created: new Date(r.created).toISOString(),
    payload: JSON.parse(r.payload),
    stars: r.stars || 0,
  };
}
const likes = "(SELECT count(*) FROM reactions r WHERE r.post=p.id AND r.action='like') AS stars";
const visible = "(SELECT count(*) FROM reactions r WHERE r.post=p.id AND r.action='report')<3 AND " + publicVisibility;
async function list(req, db) {
  const page = new URL(req.url).searchParams.get('page') ?? '1';
  if (!/^[1-9][0-9]{0,3}$/.test(page)) return fail('page', 400);
  const { results } = await db
    .prepare(
      'SELECT p.id,p.owner,p.created,p.payload,m.handle,' +
        likes +
        ' FROM presets p LEFT JOIN members m ON p.owner=m.owner WHERE ' +
        visible +
        ' ORDER BY p.id DESC LIMIT 31 OFFSET ?',
    )
    .bind((+page - 1) * 30)
    .all();
  return reply({ items: await Promise.all(results.slice(0, 30).map(row)), more: results.length > 30 });
}
async function requestText(req) {
  const limit = 49152;
  if (!req.body || Number(req.headers.get('content-length')) > limit) throw Error();
  const reader = req.body.getReader(),
    decoder = new TextDecoder('utf-8', { fatal: true });
  let n = 0,
    s = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return s + decoder.decode();
      if ((n += value.byteLength) > limit) {
        reader.cancel().catch(() => {});
        throw Error();
      }
      s += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
const only = (obj, keys) =>
  !!obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length &&
  keys.every((k) => Object.hasOwn(obj, k));
async function decode(req) {
  const wire = JSON.parse(await requestText(req));
  if (
    !only(wire, ['key', 'signature', 'message']) ||
    typeof wire.key !== 'string' ||
    typeof wire.signature !== 'string' ||
    typeof wire.message !== 'string' ||
    !/^04[0-9a-f]{128}$/.test(wire.key) ||
    !/^[0-9a-f]{128}$/.test(wire.signature)
  )
    throw Error();
  const pk = unhex(wire.key);
  const publicKey = await crypto.subtle.importKey(
    'raw',
    pk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  if (
    !(await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      unhex(wire.signature),
      utf8.encode(wire.message),
    ))
  )
    throw Error();
  return { owner: await sha(pk), msg: JSON.parse(wire.message) };
}
async function write(req, db) {
  if (!/^text\/plain\b/i.test(req.headers.get('content-type') || '')) return fail('format', 415);
  let auth;
  try {
    auth = await decode(req);
  } catch {
    return fail('signature', 403);
  }
  return perform(db, auth.owner, auth.msg);
}
// Only the server's authenticated account handler calls this function.
// The public guest endpoint always derives its own actor from a signature.
export async function accountAction(db, owner, action, fields) {
  if (typeof owner !== 'string' || !memberOwner.test(owner)) return fail('owner', 403);
  if (!only(fields, [action === 'publish' ? 'payload' : 'number'])) return fail('invalid', 400);
  if (!db) return fail('offline', 503);
  try {
    const member = await db.prepare('SELECT handle FROM members WHERE owner=?').bind(owner).first();
    if (!publicHandle(member?.handle)) return fail('owner', 403);
    return await perform(db, owner, {
      time: Date.now(), nonce: crypto.randomUUID().replaceAll('-', ''), action, ...fields,
    }, member.handle);
  } catch {
    return fail('offline', 503);
  }
}
async function perform(db, owner, msg, handle) {
  const { time, action, nonce, payload, number } = msg || {};
  const post = action === 'publish';
  if (
    !['publish', 'remove', 'like', 'unlike', 'report'].includes(action) ||
    !only(msg, ['time', 'action', 'nonce', post ? 'payload' : 'number']) ||
    typeof nonce !== 'string' ||
    !/^[a-f0-9]{32}$/.test(nonce) ||
    (!post && (!Number.isSafeInteger(number) || number < 1))
  )
    return fail('invalid', 400);
  if(await isBanned(db,owner))return fail('banned',403);
  const now = Date.now();
  if (!Number.isSafeInteger(time) || Math.abs(now - time) > 300000) return fail('clock', 400);
  if (post && (!validPreset(payload) || utf8.encode(JSON.stringify(payload)).length > 32768))
    return fail('preset', 422);
  // One atomic insert consumes this signed action. Keep each nonce beyond the
  // full clock-skew window. Limits cap individual bursts and anonymous floods.
  const op = owner + ':' + nonce;
  const gate = db
    .prepare(
      `INSERT OR IGNORE INTO activity(op,owner,action,created)
    SELECT ?,?,?,? WHERE
      (SELECT count(*) FROM activity WHERE owner=? AND created>?)<60
      AND (SELECT count(*) FROM activity WHERE created>?)<450
      AND (?<>'publish' OR (
        (SELECT count(*) FROM activity WHERE owner=? AND action='publish' AND created>?)<8
        AND (SELECT count(*) FROM activity WHERE action='publish' AND created>?)<80))`,
    )
    .bind(
      op,
      owner,
      action,
      now,
      owner,
      now - 60000,
      now - 60000,
      action,
      owner,
      now - 600000,
      now - 60000,
    );
  const [, allowed] = await db.batch([
    db.prepare('DELETE FROM activity WHERE created<?').bind(now - 660000),
    gate,
  ]);
  if (!allowed.meta.changes) {
    if (await db.prepare('SELECT 1 FROM activity WHERE op=?').bind(op).first())
      return fail('duplicate', 409);
    return fail('limit', 429);
  }
  if (post) {
    const fingerprint = await sha(utf8.encode(JSON.stringify(canonical(payload))));
    const created = await db
      .prepare(
        'INSERT OR IGNORE INTO presets(owner,fingerprint,payload,created) VALUES(?,?,?,?) RETURNING id,owner,payload,created',
      )
      .bind(owner, fingerprint, JSON.stringify(payload), now)
      .first();
    if (!created) return fail('duplicate', 409);
    return reply({ item: await row({ ...created, handle }) }, 201);
  }
  if (action === 'remove') {
    const result = await db
      .prepare('DELETE FROM presets WHERE id=? AND owner=?')
      .bind(number, owner)
      .run();
    return result.meta.changes ? reply({ ok: true }) : fail('owner', 403);
  }
  const record = await db.prepare('SELECT p.owner FROM presets p WHERE p.id=? AND '+publicVisibility).bind(number).first();
  if (!record) return fail('missing', 404);
  if (record.owner === owner) return fail('own', 403);
  const change =
    action === 'unlike'
      ? db
          .prepare("DELETE FROM reactions WHERE post=? AND owner=? AND action='like'")
          .bind(number, owner)
      : db
          .prepare(
            'INSERT OR IGNORE INTO reactions(post,owner,action) SELECT id,?,? FROM presets WHERE id=?',
          )
          .bind(owner, action, number);
  const [, updated] = await db.batch([
    change,
    db.prepare('SELECT ' + likes + ' FROM presets p WHERE p.id=?').bind(number),
  ]);
  return reply({ ok: true, stars: updated.results[0]?.stars ?? 0 });
}
export async function serve(request, db) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (!db) return fail('offline', 503);
  try {
    if (request.method === 'GET') return await list(request, db);
    if (request.method === 'POST') return await write(request, db);
    return fail('method', 405);
  } catch {
    return fail('offline', 503);
  }
}
