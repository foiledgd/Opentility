// Browsing is anonymous. A first guest write creates a signing key tied to
// this browser profile and origin. Only its public point leaves IndexedDB.
const CommunityFeed = (() => {
  const endpoint = 'https://opentility.kamiliscool.com/api/presets';
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
  const signing = { name: 'ECDSA', hash: 'SHA-256' };
  const text = new TextEncoder();
  const hex = (bytes) =>
    Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
  const record = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const positive = (n) => Number.isSafeInteger(n) && n > 0;
  const validStars = (n) => Number.isSafeInteger(n) && n >= 0;
  const validHandle = value => typeof value === 'string' && /^@[A-Za-z0-9_]{3,20}$/.test(value);
  const member = () => typeof accounts !== 'undefined' ? accounts.handle() : '';
  let creating = null,
    clockOffset = 0;

  class FeedError extends Error {}
  function failure(message, status = 0, uncertain = false) {
    return Object.assign(new FeedError(message), { status, uncertain });
  }
  const unknown = (status) =>
    failure('Could not confirm that change. Refresh Community before trying again.', status, true);
  const storage = () =>
    failure('Guest access needs secure browser storage. Allow site data and try again.');

  // Never replace an existing key, even when two tabs share for the first time.
  // Generate outside the transaction, then recheck inside the exclusive write.
  // Resolve only once the transaction commits, so a failed save cannot orphan a post.
  function stored(candidate) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('attackting-guest', 1);
      const fail = () => reject(storage());
      open.onerror = open.onblocked = fail;
      open.onupgradeneeded = () => open.result.createObjectStore('keys');
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction('keys', candidate ? 'readwrite' : 'readonly');
          const keys = tx.objectStore('keys');
          const lookup = keys.get('p256');
          tx.onabort = tx.onerror = fail;
          tx.oncomplete = () => resolve(lookup.result ?? candidate);
          lookup.onsuccess = () => {
            if (lookup.result === undefined && candidate) {
              try {
                keys.add(candidate, 'p256');
              } catch {
                tx.abort();
              }
            }
          };
        } catch {
          fail();
        } finally {
          db.close();
        }
      };
    });
  }

  async function openGuest(create) {
    let pair = await stored();
    if (!pair && create) {
      const candidate = await crypto.subtle.generateKey(algorithm, false, ['sign', 'verify']);
      pair = await stored(candidate);
    }
    if (!pair) return null;
    if (
      pair.privateKey?.type !== 'private' ||
      pair.privateKey.extractable !== false ||
      pair.privateKey.algorithm?.namedCurve !== 'P-256' ||
      pair.publicKey?.type !== 'public'
    )
      throw storage();
    const point = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    if (point.length !== 65 || point[0] !== 4) throw storage();
    const fingerprint = hex(await crypto.subtle.digest('SHA-256', point))
      .slice(0, 8)
      .toUpperCase();
    return { pair, key: hex(point), author: 'Guest-' + fingerprint };
  }

  async function guest(create) {
    if (creating) return creating;
    if (!create) return openGuest(false);
    creating = openGuest(true);
    try {
      return await creating;
    } finally {
      creating = null;
    }
  }

  async function identity() {
    if (member()) return member();
    try {
      return (await guest(false))?.author || '';
    } catch {
      return '';
    } // Browsing still works with storage disabled.
  }

  async function sign(owner, action, fields) {
    const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
    const message = JSON.stringify({ action, time: Date.now() + clockOffset, nonce, ...fields });
    const bytes = text.encode(message);
    const signature = await crypto.subtle.sign(signing, owner.pair.privateKey, bytes);
    if (
      signature.byteLength !== 64 ||
      !(await crypto.subtle.verify(signing, owner.pair.publicKey, signature, bytes))
    )
      throw storage();
    return { message, key: owner.key, signature: hex(signature) };
  }

  // Only the portable preset goes on the wire. Local profile IDs, serial
  // numbers and UI preferences stay here. Validate using the server schema.
  function envelope(input) {
    if (!record(input)) return null;
    const { v, kind, name, description, patch, focus } = input;
    const payload = {
      v,
      kind,
      name,
      description,
      patch,
      ...(focus === undefined ? {} : { focus }),
    };
    if (!validPreset(payload)) return null;
    return text.encode(JSON.stringify(payload)).length <= 32768 ? payload : null;
  }
  function item(row) {
    if (
      !record(row) ||
      !positive(row.number) ||
      typeof row.author !== 'string' ||
      !/^Guest-[0-9A-F]{8}$/.test(row.author) ||
      (row.handle !== undefined && !validHandle(row.handle)) ||
      typeof row.created !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T/.test(row.created) ||
      !Number.isFinite(Date.parse(row.created)) ||
      !validStars(row.stars)
    )
      return null;
    const payload = envelope(row.payload);
    if (!payload) return null;
    return {
      number: row.number,
      payload,
      author: row.author,
      ...(row.handle ? { handle: row.handle } : {}),
      created: new Date(row.created).toISOString(),
      stars: row.stars,
    };
  }

  async function read(response, limit) {
    if (Number(response.headers.get('content-length')) > limit) throw new RangeError();
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let json = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        limit -= value.byteLength;
        if (limit < 0) {
          reader.cancel().catch(() => {});
          throw new RangeError();
        }
        json += decoder.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
    return JSON.parse(json + decoder.decode());
  }

  function rejected(action, status) {
    let message;
    switch (status) {
      case 400:
      case 422:
        message = 'Community could not accept these settings. Check the preset and try again.';
        break;
      case 401:
        message = 'Community could not verify this guest. Reopen the app and try again.';
        break;
      case 403:
        message =
          action === 'remove'
            ? 'Only the guest who uploaded this preset can remove it. Use the original browser profile.'
            : 'Community did not allow this action for this guest.';
        break;
      case 404:
        message =
          action === 'page'
            ? 'Community is unavailable.'
            : 'Preset no longer available. Refresh Community.';
        break;
      case 409:
        message =
          action === 'publish'
            ? 'This preset has already been shared. Check the gallery.'
            : 'This action has already been recorded. Refresh Community.';
        break;
      case 413:
        message = 'This preset is too large. Try sharing fewer keys.';
        break;
      case 429:
        message = 'Community request limit reached. Wait a moment and try again.';
        break;
      case 503:
        message = 'Community is temporarily unavailable. Try again later.';
        break;
      default:
        if (action !== 'page' && (status === 408 || status < 400 || status >= 500))
          return unknown(status);
        message = 'Community could not complete the request. Try again later.';
    }
    return failure(message, status);
  }

  const validTime = (n) => positive(n) && n < 8640000000000000;
  async function request(action, arg, allowClockRetry = false) {
    const write = action !== 'page';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), write ? 15000 : 10000);
    let status = 0;
    try {
      const response = await fetch(write ? endpoint : endpoint + '?page=' + arg, {
        method: write ? 'POST' : 'GET',
        credentials: 'omit',
        mode: 'cors',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        ...(write
          ? { headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(arg) }
          : {}),
      });
      status = response.status;
      if (write && status === 400) {
        const error = await read(response, 4096).catch(() => null);
        if (error?.error === 'clock') {
          if (allowClockRetry && validTime(error.now)) {
            clockOffset = error.now - Date.now();
            return { retry: true };
          }
          throw failure('Community could not verify the time. Check your system clock.', status);
        }
      }
      if (status !== 200 && !(write && status === 201)) {
        controller.abort();
        throw rejected(action, status);
      }
      return { data: await read(response, write ? 128 * 1024 : 4 * 1024 * 1024), status };
    } catch (e) {
      if (e instanceof FeedError) throw e;
      if (write) throw unknown(status);
      if (controller.signal.aborted)
        throw failure('Community timed out. Refresh to try again.', status);
      if (status) throw failure('Community returned an unreadable response.', status);
      throw failure('Could not reach Community. Check your connection and refresh.');
    } finally {
      clearTimeout(timer);
    }
  }

  async function page(n = 1) {
    if (!positive(n)) throw failure('Invalid page number.');
    const { data, status } = await request('page', n);
    if (!Array.isArray(data?.items) || data.items.length > 100 || typeof data.more !== 'boolean')
      throw failure('Community returned an unreadable page.', status);
    if (validTime(data.now)) clockOffset = data.now - Date.now();
    return { items: data.items.map(item).filter(Boolean), more: data.more };
  }

  function confirmed(action, fields, data, status, expected) {
    if (action === 'publish') {
      const created = item(data?.item);
      if (
        !created ||
        (created.handle || created.author) !== expected ||
        created.payload.kind !== fields.payload.kind ||
        created.payload.name !== fields.payload.name
      )
        throw unknown(status);
      return created;
    }
    if (data?.ok !== true || (data.stars !== undefined && !validStars(data.stars)))
      throw unknown(status);
    return data.stars === undefined ? { ok: true } : { ok: true, stars: data.stars };
  }

  async function write(action, fields) {
    const handle = member();
    if (handle) {
      if (!validHandle(handle)) throw failure('Check your account and try again.');
      // Never retry a failed account operation through the guest path.
      const data = await accounts.community(action, fields);
      return confirmed(action, fields, data, 200, handle);
    }
    let owner;
    try {
      owner = await guest(true);
    } catch {
      throw storage();
    }
    // Retry once only after an explicit rejection for clock skew. A lost
    // response could conceal a successful write and must never be retried.
    for (let attempt = 0; attempt < 2; ++attempt) {
      let packet;
      try {
        packet = await sign(owner, action, fields);
      } catch {
        throw storage();
      }
      const { data, status, retry } = await request(action, packet, attempt === 0);
      if (retry) continue;
      return confirmed(action, fields, data, status, owner.author);
    }
  }

  async function publish(input) {
    const payload = envelope(input);
    if (!payload) throw failure('Check the preset name, description and settings.');
    return write('publish', { payload: structuredClone(payload) });
  }
  async function change(action, number) {
    if (!['like', 'unlike', 'remove', 'report'].includes(action) || !positive(number))
      throw failure('Invalid community action.');
    return write(action, { number });
  }
  return Object.freeze({ page, identity, publish, change });
})();
