// VIA/QMK dynamic keymap adapter. No raw command interface leaves this module.
// See VIA-HID.md for the wire formats and supported commands.
(() => {
  'use strict';
  const usagePage = 0xff60, usage = 0x61, size = 32;
  const inRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  // Normal keyboard keys, keypad, F13-F24 and modifiers. Exclude Power,
  // system controls and all firmware-specific actions. Empty/transparent
  // originals can only be reinstalled from the verified session history.
  const assignable = code => inRange(code, 4, 101) || inRange(code, 103, 115) || inRange(code, 224, 231);
  const writable = code => code === 0 || code === 1 || assignable(code);
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => b[i] === v);
  const word = (bytes, start) => bytes[start] * 256 + bytes[start + 1];
  const split = value => [value >> 8, value & 255];
  const fail = message => { throw Error(message); };
  const abortError = () => Error('VIA connection cancelled.');
  const disconnected = 'The VIA keyboard disconnected. Reconnect to read its settings.';
  function checkedLayout(via) {
    const {vendorId, productId, rows, cols, lights} = via?.usb || {};
    if (!inRange(vendorId, 1, 65535) || !inRange(productId, 1, 65535) ||
        !inRange(rows, 1, 64) || !inRange(cols, 1, 64) || rows * cols > 512 ||
        !Array.isArray(via.keys) || !inRange(via.keys.length, 1, 256) ||
        (via.vendorProductId !== undefined && via.vendorProductId !== vendorId * 65536 + productId))
      fail('Import a matching VIA definition with USB IDs and a physical key matrix.');
    const positions = new Set();
    for (const key of via.keys) {
      if (!inRange(key?.row, 0, rows - 1) || !inRange(key.col, 0, cols - 1) ||
          positions.has(key.row * cols + key.col)) fail('Invalid VIA layout coordinates.');
      positions.add(key.row * cols + key.col);
    }
    const channels = new Set(Array.isArray(lights) ? lights.filter(c => inRange(c, 1, 3)) : []);
    return {vendorId, productId, rows, cols, positions, channels};
  }
  function supports(via) {
    try { checkedLayout(via); return true; } catch { return false; }
  }
  function rawInterface(device) {
    const inputs = [], outputs = [];
    function visit(collection, parent) {
      const inside = parent || (collection.usagePage === usagePage && collection.usage === usage);
      if (inside) {
        inputs.push(...(collection.inputReports || []));
        outputs.push(...(collection.outputReports || []));
      }
      for (const child of collection.children || []) visit(child, inside);
    }
    for (const collection of device.collections || []) visit(collection, false);
    const valid = reports => reports.length === 1 && reports[0].reportId === 0 &&
      reports[0].items?.length && reports[0].items.every(item => item.reportSize === 8 &&
        inRange(item.reportCount, 1, size) && !item.isConstant) &&
      reports[0].items.reduce((bytes, item) => bytes + item.reportCount, 0) === size;
    return !!(valid(inputs) && valid(outputs));
  }

  // One request in flight. A late reply after timeout must never be mistaken
  // for a response to a newer request, so any transport fault ends the session.
  function transport(hid, device, {signal, onDisconnect}) {
    let pending, closed = false, ready = false, closing;
    const lost = event => { if (event.device === device) close(disconnected); };
    const cancel = () => close(abortError().message);
    async function release() {
      if (device.opened) try { await device.close(); } catch {}
    }
    function close(message) {
      if (closed) return closing;
      closed = true;
      signal?.removeEventListener('abort', cancel);
      device.removeEventListener('inputreport', receive);
      hid.removeEventListener('disconnect', lost);
      pending?.reject(Error(message || disconnected));
      closing = release();
      if (ready && message) onDisconnect?.(message);
      return closing;
    }
    function fault(message) {
      close(message);
      fail(message);
    }
    function receive(event) {
      if (!pending?.prefix || event.reportId !== 0 || closed) return;
      const {data} = event;
      if (data?.byteLength !== size) return void close('Unexpected VIA report size. Reconnect and check the firmware.');
      const reply = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
      if (reply[0] === 0xff && pending.optional) return pending.resolve(null);
      if (!pending.prefix.every((v, i) => reply[i] === v))
        return void close('Unexpected VIA response. Close other keyboard editors before reconnecting.');
      pending.resolve(reply);
    }
    async function wait(start, timeout, prefix, optional) {
      if (closed || signal?.aborted) fail(disconnected);
      if (pending) fail('Wait for the previous VIA command to finish.');
      let timer;
      try {
        return await new Promise((resolve, reject) => {
          pending = {resolve, reject, prefix, optional};
          timer = setTimeout(() => close('VIA timed out. Reconnect to verify your keyboard settings.'), timeout);
          Promise.resolve().then(() => {
            if (!closed) return start(resolve);
          }).catch(() => close('VIA USB communication failed. Reconnect to check your settings.'));
        });
      } finally {
        clearTimeout(timer);
        pending = null;
      }
    }
    device.addEventListener('inputreport', receive);
    hid.addEventListener('disconnect', lost);
    signal?.addEventListener('abort', cancel, {once:true});
    return {
      close, fault,
      get connected() { return !closed && !!device.opened; },
      ready() { if (closed) fail(disconnected); ready = true; },
      async open() {
        await wait(async resolve => {
          await device.open();
          if (closed) return release();
          resolve();
        }, 4000);
      },
      async request(prefix, extra = [], optional = false) {
        if (closed || !device.opened) fault(disconnected);
        const bytes = new Uint8Array(size);
        bytes.set([...prefix, ...extra]);
        return wait(() => device.sendReport(0, bytes), 1500, prefix, optional);
      },
    };
  }

  function makeLights(link, channels, protocol, run) {
    const observed = new Map(), dirty = new Map();
    const supported = (channel, id) => protocol >= 11 && channels.has(channel) &&
      inRange(id, 1, channel === 1 ? 1 : 4);
    const count = id => id === 4 ? 2 : 1;
    const valid = (id, values) => Array.isArray(values) && values.length === count(id) &&
      Array.from(values).every(byte => inRange(byte, 0, 255));
    async function read(channel, id) {
      if (!supported(channel, id)) return null;
      const index = 10 * channel + id;
      const probe = async sentinel => {
        const reply = await link.request([8, channel, id], Array(count(id)).fill(sentinel), true);
        return reply ? Array.from(reply.slice(3, 3 + count(id))) : null;
      };
      // A custom handler can echo an unrecognized request as if it succeeded.
      // Genuine responses replace the supplied sentinel bytes both times.
      const first = await probe(0xd5);
      if (!first || !same(first, await probe(0xa7))) {
        observed.delete(index);
        return null;
      }
      observed.set(index, Object.freeze(first));
      return first;
    }
    return {
      readLight: (channel, id) => run(() => read(channel, id)),
      setLight(channel, id, value, expected) {
        const target = Array.isArray(value) ? [...value] : null;
        const prior = Array.isArray(expected) ? [...expected] : null;
        return run(async () => {
          const index = channel * 10 + id;
          if (!supported(channel, id) || id === 2 || !valid(id, target) || !valid(id, prior) ||
              !same(observed.get(index), prior)) fail('Read the supported light setting before editing it.');
          if (!same(prior, await read(channel, id))) fail('Lighting changed. Read it again before editing.');
          if (same(prior, target)) return observed.get(index);
          if (!await link.request([7, channel, id, ...target], [], true)) fail('The firmware declined the light setting.');
          const actual = await read(channel, id);
          if (!actual || (id !== 1 && !same(actual, target)))
            link.fault('Unable to verify the new light setting. Reconnect to check the keyboard.');
          // Firmware can quantize brightness. Report the observed level.
          if (!same(prior, actual)) dirty.set(index, actual);
          return actual;
        });
      },
      saveLight(channel) {
        return run(async () => {
          if (!supported(channel, 1)) fail('This lighting channel is unavailable.');
          const changes = [...dirty].filter(([index]) => Math.floor(index / 10) === channel);
          if (!changes.length) return false;
          for (const [index, value] of changes) {
            if (!same(value, await read(channel, index % 10)))
              fail('Lighting changed before saving. Reconnect to check the keyboard.');
          }
          if (!await link.request([9, channel], [], true)) fail('The keyboard declined to save lighting.');
          for (const [index] of changes) dirty.delete(index);
          return true;
        });
      },
    };
  }

  async function start(link, layout, name, progress) {
    const {vendorId, productId, rows, cols, positions, channels} = layout;
    const cells = rows * cols;
    const protocol = word(await link.request([1]), 1);
    if (!inRange(protocol, 8, 13)) fail('Use VIA-enabled firmware with protocol 8–13.');
    const layerCount = (await link.request([17]))[1];
    if (!inRange(layerCount, 1, 32) || layerCount * cells > 8192) fail('Invalid VIA layer count or matrix size.');
    const get = async (layer, row, col) => word(await link.request([4, layer, row, col]), 4);
    const initial = [];
    for (let layer = 0; layer < layerCount; layer++) {
      const keys = [];
      for (let pos = 0; pos < cells; pos += 14) {
        const offset = (layer * cells + pos) * 2;
        const amount = Math.min(cells - pos, 14) * 2;
        const reply = await link.request([18, ...split(offset), amount]);
        for (let byte = 0; byte < amount; byte += 2) keys.push(word(reply, 4 + byte));
        progress?.(layer * cells + keys.length, cells * layerCount);
      }
      // Compare an individually addressed key with the bulk snapshot on every
      // layer. For the first layer, require at least one real assignment.
      const indexes = [...positions];
      const sample = indexes.find(i => keys[i] > 1 && keys[i] !== 0xffff);
      if (!layer && sample === undefined) fail('No usable VIA keymap was found. Check the keyboard definition.');
      for (const index of new Set([sample ?? indexes[0], indexes.at(-1)])) {
        if (keys[index] !== await get(layer, Math.floor(index / cols), index % cols))
          fail('The VIA matrix does not match the keyboard. Check the exact revision and layout.');
      }
      initial.push(Object.freeze(keys));
    }
    let keymap = Object.freeze(initial);
    const backup = Object.freeze({format:'Opentility-VIA-1', vendorId, productId, protocol, rows, cols, layerCount, keymap});
    const history = [];
    let tail = Promise.resolve();
    function run(work) {
      const result = tail.then(() => {
        if (!link.connected) fail(disconnected);
        return work();
      });
      tail = result.catch(() => {});
      return result;
    }
    function position(layer, row, col) {
      if (!inRange(layer, 0, layerCount - 1) || !inRange(row, 0, rows - 1) ||
          !inRange(col, 0, cols - 1) || !positions.has(row * cols + col))
        fail('Choose a physical key on a valid VIA layer.');
      return row * cols + col;
    }
    function update(layer, index, value) {
      if (keymap[layer][index] === value) return;
      const next = keymap.slice(), keys = next[layer].slice();
      keys[index] = value;
      next[layer] = Object.freeze(keys);
      keymap = Object.freeze(next);
    }
    async function read(layer, row, col) {
      const index = position(layer, row, col);
      const value = await get(layer, row, col);
      update(layer, index, value);
      return value;
    }
    async function change(layer, row, col, code, expected, mode) {
      const index = position(layer, row, col);
      if (!writable(expected) || !(mode === 'set' ? assignable(code) : writable(code)))
        fail('This VIA action is protected. Choose a standard keyboard key.');
      if (keymap[layer][index] !== expected || await read(layer, row, col) !== expected)
        fail('This key changed. Check its current assignment before editing.');
      if (expected === code) return code;
      await link.request([5, layer, row, col, ...split(code)]);
      if (await read(layer, row, col) !== code)
        link.fault('The VIA key change could not be verified. Reconnect to read the keyboard.');
      if (mode !== 'undo') history.push({layer, row, col, code:expected, expected:code});
      return code;
    }
    link.ready();
    return Object.freeze({
      vendorId, productId, protocol, rows, cols, layerCount, name,
      get keymap() { return keymap; },
      get canUndo() { return link.connected && history.length > 0; },
      get connected() { return link.connected; },
      backup: () => backup,
      readKey: (layer, row, col) => run(() => read(layer, row, col)),
      setKey: (layer, row, col, code, expected) => run(() => change(layer, row, col, code, expected, 'set')),
      restoreKey: (layer, row, col, expected) => run(() =>
        change(layer, row, col, initial[layer]?.[position(layer, row, col)], expected, 'restore')),
      undo: () => run(async () => {
        const last = history.at(-1);
        if (!last) fail('No VIA edits to undo.');
        const {layer, row, col, code, expected} = last;
        await change(layer, row, col, code, expected, 'undo');
        history.pop();
        return {layer, row, col, code};
      }),
      ...makeLights(link, channels, protocol, run),
      close: () => link.close(),
    });
  }
  function matches(device) {
    return !!device && inRange(device.vendorId, 1, 65535) &&
      inRange(device.productId, 1, 65535) && rawInterface(device);
  }
  async function pick() {
    if (!navigator.hid?.requestDevice) fail('Open Opentility in desktop Chrome or Edge with WebHID enabled.');
    const selected = await navigator.hid.requestDevice({filters:[{usagePage, usage}]});
    if (!selected.length) return null;
    const choices = selected.filter(matches);
    if (choices.length !== 1) fail('Choose one VIA keyboard with a 32-byte raw HID interface.');
    return choices[0];
  }
  async function connect(via, options = {}) {
    const layout = checkedLayout(via);
    const {vendorId, productId} = layout;
    const hid = navigator.hid;
    if (!hid?.requestDevice) fail('Open Opentility in desktop Chrome or Edge with WebHID enabled.');
    if (options.signal?.aborted) throw abortError();
    const selected = options.device ? [options.device] :
      await hid.requestDevice({filters:[{vendorId, productId, usagePage, usage}]});
    if (options.signal?.aborted) throw abortError();
    if (!selected.length) fail('No VIA keyboard selected.');
    const choices = selected.filter(d => d.vendorId === vendorId && d.productId === productId && matches(d));
    if (choices.length !== 1) fail('Choose one matching VIA keyboard with a 32-byte raw HID interface.');
    const device = choices[0];
    if (device.opened) fail('The keyboard is already open. Close its other editor first.');
    const link = transport(hid, device, options);
    try {
      await link.open();
      return await start(link, layout, device.productName || 'VIA keyboard', options.onProgress);
    } catch (error) {
      void link.close();
      throw error;
    }
  }
  window.ViaHID = Object.freeze({pick, matches, connect, supports, writable, assignable});
})();
