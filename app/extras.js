/*
 * Optional X68 HE Gen2 settings used by the serialized WebHID transport.
 * Macro numbering for V303 and the Fn and per-key colour protocol were
 * adapted from X68 Control by ashenthiwanka99 (MIT, see app/credits.txt).
 * Gen2 report sizes and layouts: github.com/dniminenn/sharkfin,
 * docs/PROTOCOL.md, sections "Keymap", "Macros" and "Per-key colour".
 *
 * This module has no device handle. X68Device verifies the device and
 * provides the canonical-to-device index translation and queued I/O.
 */
(() => {
  'use strict';

  const N = 128,
    MACROS = 8,
    MACRO_LIMIT = 250;
  const addresses = new Set([
    1, 7, 13, 19, 25, 31, 37, 43, 49, 55, 61, 67, 73, 79, 85, 2, 8, 14, 20, 26, 32, 38, 44, 50, 56, 62,
    68, 74, 80, 86, 3, 9, 15, 21, 27, 33, 39, 45, 51, 57, 63, 69, 81, 87, 4, 16, 22, 28, 34, 40, 46, 52,
    58, 64, 70, 76, 82, 5, 17, 23, 41, 59, 65, 77, 83, 89,
  ]);
  const between = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
  const vec = (v, n) => Array.isArray(v) && v.length === n;
  const bytes = (v, n) => vec(v, n) && Array.from(v).every((x) => between(x, 0, 255));
  const equal = (a, b) =>
    a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));
  const check = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const empty = () => ({ repeat: 1, events: [] });
  function blank() {
    return {
      fn: range(N, () => [0, 0, 0, 0]),
      colors: range(N, () => [0, 0, 0]),
      macros: range(MACROS, empty),
    };
  }
  function encodedLength(m) {
    return 2 + m.events.reduce((n, e) => n + (e.delay > 0 && e.delay <= 127 ? 2 : 4), 0);
  }
  function validateMacro(m) {
    check(m && !m.locked && Array.isArray(m.events), 'This macro uses an unsupported format.');
    check(between(m.repeat, 1, 65534), 'Set a whole number of repeats from 1 to 65534.');
    check(m.events.length || m.repeat === 1, 'An empty macro must use one repeat.');
    check(m.events.length <= 124, 'This macro exceeds the keyboard’s event limit.');
    const down = new Set();
    for (const event of m.events) {
      check(
        event && between(event.hid, 4, 244) && typeof event.down === 'boolean',
        'Unsupported keyboard or mouse event.',
      );
      check(between(event.delay, 1, 60000), 'Set each delay to 1–60000 ms.');
      check(down.has(event.hid) !== event.down, 'Every macro press needs a matching release in order.');
      if (event.down) down.add(event.hid);
      else down.delete(event.hid);
    }
    check(!down.size, 'Release every key and mouse button before ending the macro.');
    check(encodedLength(m) <= MACRO_LIMIT, 'The keyboard holds up to 250 bytes per macro.');
    return true;
  }
  function binding(slot, play = 0) {
    check(between(slot, 0, MACROS - 1) && between(play, 0, 2), 'Invalid macro slot or playback mode.');
    return [9, play, slot * 2, 0];
  }
  function isBinding(row) {
    return (
      bytes(row, 4) &&
      row[0] === 9 &&
      between(row[1], 0, 2) &&
      row[2] % 2 === 0 &&
      row[2] < 2 * MACROS &&
      row[3] === 0
    );
  }
  function acceptsMap(row, s) {
    if (!isBinding(row)) return false;
    const m = s?.macros?.[row[2] / 2];
    if (!m || m.locked || !m.events?.length) return false;
    validateMacro(m);
    return true;
  }
  // Empty slots can be erased (ff) or cleared (00). Unknown event encodings
  // are preserved as opaque data; editing them would truncate existing macros.
  function decodeMacro(raw) {
    const locked = () => ({ ...empty(), locked: true, raw: Array.from(raw) });
    const repeat = raw[0] | (raw[1] << 8),
      events = [];
    if (raw.every((v) => v === 255) || raw.every((v) => v === 0)) return empty();
    let pos = 2;
    while (pos < raw.length && raw[pos] !== 0) {
      if (pos + 1 >= raw.length) return locked();
      const hid = raw[pos++],
        flag = raw[pos++];
      if (!between(hid, 4, 244)) return locked();
      let delay = flag & 127;
      if (!delay) {
        if (pos + 1 >= raw.length) return locked();
        delay = raw[pos++] | (raw[pos++] << 8);
      }
      events.push({ hid, down: !!(flag & 128), delay });
    }
    if (pos > MACRO_LIMIT || raw.slice(pos, pos + 4).some((v) => v !== 0)) return locked();
    if (!events.length && (repeat === 0 || repeat === 1)) return empty();
    const m = { repeat, events };
    try {
      validateMacro(m);
    } catch {
      return locked();
    }
    return m;
  }
  function encodeMacro(m) {
    validateMacro(m);
    if (!m.events.length) return [0, 0, 0, 0];
    const out = [m.repeat & 255, m.repeat >>> 8];
    for (const { hid, down, delay } of m.events) {
      const flag = down ? 128 : 0;
      if (delay < 128) out.push(hid, flag | delay);
      else out.push(hid, flag, delay & 255, delay >>> 8);
    }
    // Zero termination is included where it fits in the final populated page.
    return [...out, 0, 0, 0, 0];
  }
  function sameMacro(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    if (a.locked || b.locked) return !!a.locked && !!b.locked && equal(a.raw, b.raw);
    return (
      a.repeat === b.repeat &&
      a.events.length === b.events.length &&
      a.events.every(({ hid, down, delay }, i) => {
        const event = b.events[i];
        return hid === event.hid && down === event.down && delay === event.delay;
      })
    );
  }
  // The documented V303 read blocks differ from assignment addresses.
  // V504 can be explicitly switched to block reads for this connection.
  // Never infer the format from a matching neighbouring macro.
  const readIndex = (io, s, i) =>
    s.firmware === 'V303' || (s.firmware === 'V504' &&
      [2270, 2472, 2902].includes(io.deviceId) && io.macroReadFormat === 'block') ? i : 2 * i;
  function matchesEcho(raw, header) {
    for (let p = 0; p < raw.length / 64; p++) {
      if (!header.every((v, j) => raw[64 * p + j] === v) || raw[64 * p + header.length] !== p)
        return false;
    }
    return true;
  }
  function rawPages(io, header, count) {
    return io.stable(
      header,
      count,
      (raw) => raw,
      (raw) => raw.length === count * 64 && !matchesEcho(raw, header),
    );
  }
  function rows(raw, slots, width) {
    return slots.map((slot) => Array.from(raw.slice(slot * width, (slot + 1) * width)));
  }
  async function readMacro(io, s, i) {
    check(between(i, 0, MACROS - 1), 'Invalid macro block.');
    const raw = await rawPages(io, [0x8b, readIndex(io, s, i)], 4);
    return decodeMacro(raw);
  }
  async function read(io, s, reference, operations) {
    const partial = !!reference && Array.isArray(operations);
    // Never reuse a previous slot's caches for reads of a different slot.
    if (partial)
      check(
        s.slot === reference.slot && s.firmware === reference.firmware,
        'Re-read the keyboard after changing its active slot.',
      );
    const includes = (k) => !partial || operations.some((op) => op.key === k);
    const needed = new Set();
    if (partial) for (const op of operations) if (op.key === 'macros') needed.add(op.i);
    async function optional(k, fetch) {
      if (!includes(k) && !(k === 'macros' && needed.size)) {
        s[k] = structuredClone(reference[k]);
        return;
      }
      try {
        s[k] = await fetch();
      } catch (error) {
        // An unavailable optional endpoint must not make the keyboard unusable
        // for basic tuning. Never fall back to cached data during verification.
        // A HID feature stall may appear as NetworkError on unsupported
        // commands. The transport confirms the active slot again after all
        // optional reads, so a disconnect still fails the whole read.
        if (partial || error?.name === 'NotAllowedError') throw error;
        s[k] = null;
      }
    }
    await optional('fn', async () => {
      const raw = await rawPages(io, [0x90, 0, s.slot, 255], 8);
      check(!raw.every((v) => v === 255), 'No readable Fn map.');
      return rows(raw, io.slots, 4);
    });
    await optional('colors', async () => rows(await rawPages(io, [0x8c, 0, 255], 6), io.slots, 3));
    if (partial) {
      for (const op of operations) {
        if (op.key !== 'fn' && op.key !== 'map') continue;
        const row = s[op.key]?.[op.i];
        if (isBinding(row)) needed.add(row[2] / 2);
        if (isBinding(op.value)) needed.add(op.value[2] / 2);
      }
    }
    await optional('macros', async () => {
      const macros = partial && reference.macros ? structuredClone(reference.macros) : [];
      for (let i = 0; i < MACROS; i++) {
        if (!partial || !reference.macros || needed.has(i)) macros[i] = await readMacro(io, s, i);
      }
      return macros;
    });
  }
  function validFn(row, s) {
    return window.X68Device.canMap(row) || acceptsMap(row, s);
  }
  function validate(a, b, { restore = false, known = [], deviceId } = {}) {
    for (const [key, width] of [
      ['fn', 4],
      ['colors', 3],
    ]) {
      if (a[key] == null && b[key] == null) continue;
      check(
        vec(a[key], N) && vec(b[key], N),
        'Unavailable ' + key + ' settings. Read the keyboard again.',
      );
      for (let i = 0; i < N; i++) {
        const old = a[key][i],
          value = b[key][i];
        check(bytes(old, width) && bytes(value, width), 'Invalid ' + key + ' data.');
        if (equal(old, value)) continue;
        check(addresses.has(i), 'A reserved key cannot be changed.');
        if (key === 'fn') {
          check(i !== 59 && !equal(old, [10, 1, 0, 0]), 'The Fn key is reserved.');
          if (deviceId === 2370 || deviceId === 2901)
            check(old[0] !== 14, 'This Fn shortcut selects a wireless connection on the X68 Pro HE.');
          check(
            validFn(value, b) || known.some((s) => s.slot === a.slot && equal(s.fn?.[i], value)),
            'Choose a supported key, shortcut, mouse button, media action or macro.',
          );
        }
      }
    }
    if (a.macros == null && b.macros == null) return;
    check(
      vec(a.macros, MACROS) && vec(b.macros, MACROS),
      'Unavailable macro storage. Read the keyboard again.',
    );
    for (let i = 0; i < MACROS; i++) {
      const old = a.macros[i],
        m = b.macros[i];
      if (sameMacro(old, m)) continue;
      check(
        !old?.locked && !m?.locked,
        'This macro was recorded in a different format and is read-only.',
      );
      validateMacro(m);
      if (!m.events.length && !restore) {
        for (const layer of [b.map, b.fn])
          check(
            !layer?.some((row) => isBinding(row) && row[2] === 2 * i),
            'Remove the key assignments for this macro before clearing it.',
          );
      }
    }
  }
  function sameRows(a, b, sameRow) {
    return a === b || (!!a && !!b && a.length === b.length && a.every((row, i) => sameRow(row, b[i])));
  }
  function same(a, b) {
    return (
      sameRows(a.fn, b.fn, equal) &&
      sameRows(a.colors, b.colors, equal) &&
      sameRows(a.macros, b.macros, sameMacro)
    );
  }
  function edits(a, b) {
    const ops = [];
    if (b.macros)
      for (let i = 0; i < MACROS; i++)
        if (!sameMacro(a.macros[i], b.macros[i])) ops.push({ key: 'macros', i });
    if (b.fn)
      for (const i of addresses)
        if (!equal(a.fn[i], b.fn[i])) ops.push({ key: 'fn', i, value: b.fn[i] });
    if (b.colors && !sameRows(a.colors, b.colors, equal)) ops.push({ key: 'colors' });
    return ops;
  }
  async function writeMacro(io, s, i) {
    check(between(i, 0, MACROS - 1), 'Unknown macro slot.');
    const m = s.macros[i],
      data = encodeMacro(m);
    // Match the manufacturer sender: commit on the final populated page.
    // An extra all-zero final page is not a second macro data page. Clearing
    // an empty slot is the one case that deliberately sends an all-zero page.
    const pages = Math.max(1, Math.ceil((m.events.length ? encodedLength(m) : 0) / 56));
    for (let page = 0; page < pages; page++) {
      const start = page * 56;
      const final = Number(page === pages - 1);
      const packet = io.packet([0x0b, 2 * i, start / 56, 56, final], data.slice(start, start + 56));
      await io.send(packet, 45);
    }
    // Give the flash controller time to expose the new macro. Do not issue
    // any mapping that references it until the entire sequence is verified.
    let lastError = null, observed = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      await io.pause(400);
      try {
        observed = await readMacro(io, s, i);
        if (sameMacro(m, observed)) return;
      } catch (error) {
        if (error?.stale || ['NotAllowedError', 'NotFoundError', 'SecurityError'].includes(error?.name))
          throw error;
        // Flash commits may temporarily stall reads. Retry a read, never the
        // write, and never bind a key until the complete sequence is confirmed.
        lastError = error;
      }
    }
    const error = new Error('Macro ' + (i + 1) + ' could not be verified. Assignment stopped.' +
      (lastError ? ' ' + lastError.message : ''));
    error.code = 'macro_verification_failed';
    // Support details deliberately omit recorded keys, mouse actions and
    // timings. They describe only the readback, never upload it anywhere.
    error.macroVerification = {
      slot: i, firmware: s.firmware,
      format: readIndex(io, s, 1) === 1 ? 'block' : 'indexed',
      readAddress: readIndex(io, s, i), writeAddress: 2 * i,
      expectedEvents: m.events.length, expectedBytes: encodedLength(m),
      observed: observed ? (observed.locked ? 'unsupported' : observed.events.length ? 'different' : 'empty') : 'unavailable',
      observedEvents: observed && !observed.locked ? observed.events.length : null,
      readError: lastError?.name || null,
    };
    throw error;
  }
  async function writeColors(io, s) {
    // Gen2 uses exactly 126 triples on the wire. Skip the last two unused
    // matrix positions entirely. Pattern zero is the only destination.
    const data = new Uint8Array(126 * 3);
    check(vec(s.colors, N), 'Incomplete colour pattern.');
    for (let i = 0; i < N; i++) {
      const wire = io.slots[i];
      check(bytes(s.colors[i], 3) && between(wire, 0, N - 1), 'Invalid colour pattern.');
      if (wire < 126) data.set(s.colors[i], wire * 3);
    }
    for (let page = 0; page < 7; page++) {
      const chunk = data.slice(page * 56, (page + 1) * 56);
      const report = io.packet([0x0c, 0, 255, page, chunk.length, Number(page === 6)], chunk);
      await io.send(report, 70);
    }
    await io.pause(450);
  }
  async function write(io, op, s) {
    if (op.key === 'macros') return writeMacro(io, s, op.i);
    if (op.key === 'colors') return writeColors(io, s);
    if (op.key === 'fn') {
      check(
        between(s.slot, 0, 3) &&
          addresses.has(op.i) &&
          op.i !== 59 &&
          between(io.slots[op.i], 0, N - 1) &&
          bytes(s.fn[op.i], 4),
        'Invalid Fn assignment.',
      );
      return io.send(io.packet([0x10, 0, s.slot, io.slots[op.i]], s.fn[op.i]), 100);
    }
    throw new Error('Unknown auxiliary keyboard setting.');
  }
  window.X68Extras = Object.freeze({
    read,
    validate,
    same,
    edits,
    write,
    acceptsMap,
    blank,
    binding,
    isBinding,
    encodedLength,
    validateMacro,
  });
})();
