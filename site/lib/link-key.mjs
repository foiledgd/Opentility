// Pure request verification. The route must also check the allowed origin,
// bound the request size, require an active device grant and consume the
// (code, nonce) pair atomically for the whole clock window before acting.
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
const unhex = s => Uint8Array.from(s.match(/../g), n => parseInt(n, 16));
const record = x => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, names) => record(x) && Object.keys(x).length === names.length &&
  names.every(k => Object.hasOwn(x, k));
const invalid = () => Error('Invalid device signature.');

export async function verifyLink(envelope,scope='opentility-link-v1') {
  if (!exact(envelope, ['message', 'key', 'signature'])) throw invalid();
  const { message, key, signature } = envelope;
  if (typeof message !== 'string' || typeof key !== 'string' || typeof signature !== 'string' ||
      !/^04[0-9a-f]{128}$/.test(key) || !/^[0-9a-f]{128}$/.test(signature)) throw invalid();
  const point = unhex(key);
  const publicKey = await crypto.subtle.importKey(
    'raw', point, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'],
  );
  const verified = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' }, publicKey, unhex(signature), encoder.encode(message),
  );
  if (!verified) throw invalid();
  const signed = JSON.parse(message);
  if (!exact(signed, ['scope', 'time', 'nonce', 'body']) || signed.scope !== scope ||
      !Number.isSafeInteger(signed.time) || Math.abs(Date.now() - signed.time) > 180000 ||
      typeof signed.nonce !== 'string' || !/^[0-9a-f]{32}$/.test(signed.nonce) ||
      !record(signed.body) || JSON.stringify(signed) !== message) throw invalid();
  const digest = await crypto.subtle.digest('SHA-256', point);
  const code = hex(digest).slice(0, 20).toUpperCase();
  return { code, nonce: signed.nonce, time: signed.time, body: signed.body };
}
