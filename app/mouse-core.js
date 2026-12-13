// Mouse workspaces are local configuration drafts. Hardware support is discovered
// separately; no brand, model name or imported profile grants device access.
(function (root, factory) {
  'use strict';
  const api = factory(root);
  root.MouseCore = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const storageKey = 'opentility.mouse.v1';
  const maxBytes = 100 * 1024;
  const maxProfiles = 40;
  const brands = Object.freeze([
    'Logitech', 'Razer', 'Corsair', 'SteelSeries', 'HyperX', 'Glorious', 'Pulsar',
    'LAMZU', 'Endgame Gear', 'ZOWIE', 'ROCCAT', 'Turtle Beach', 'ASUS', 'MSI',
    'Cooler Master', 'Alienware', 'Keychron', 'Attack Shark', 'AULA', 'AJAZZ',
    'Redragon', 'Dareu', 'Delux', 'Rapoo', 'ATK', 'VGN', 'VXE', 'Zaopin',
    'MCHOSE', 'Kysona', 'Fantech', 'Fnatic', 'Finalmouse', 'Ninjutso',
    'Xtrfy', 'CHERRY', 'Custom', 'Other / Temu',
  ]);
  const buttonNames = Object.freeze(['Left', 'Middle', 'Right', 'Back', 'Forward']);
  const pollingRates = Object.freeze([125, 250, 500, 1000, 2000, 4000, 8000]);
  const mediaCodes = Object.freeze([205, 233, 234, 226, 181, 182, 183]);
  const profileKeys = ['id', 'name', 'brand', 'model', 'shape', 'accent', 'buttons',
    'dpi', 'sensitivity', 'polling', 'yaw', 'mappings'];
  let storageError = '';
  const own = (v, k) => Object.prototype.hasOwnProperty.call(v, k);
  const fail = message => { throw new Error(message); };
  function object(value, description) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      fail(description + ' must be an object.');
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const constructor = Object.getOwnPropertyDescriptor(proto, 'constructor');
      if (!constructor || typeof constructor.value !== 'function' ||
        Function.prototype.toString.call(constructor.value) !== Function.prototype.toString.call(Object))
        fail(description + ' must contain plain data.');
    }
    return value;
  }
  function keys(value, allowed, description) {
    object(value, description);
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key) || ['__proto__', 'constructor', 'prototype'].includes(key))
        fail(description + ' contains an unsupported field.');
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !own(descriptor, 'value')) fail(description + ' must contain plain data.');
    }
  }
  function text(value, max, description, empty = false) {
    if (typeof value !== 'string' || value.length > max ||
      /[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value))
      fail(description + ' must be plain text, up to ' + max + ' characters.');
    const clean = value.trim();
    if (!empty && !clean) fail(description + ' is required.');
    return clean;
  }
  function number(value, min, max, description, integer = false) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
      (integer && !Number.isInteger(value))) fail(description + ' is outside its allowed range.');
    return value;
  }
  function id(value) {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) fail('Invalid mouse profile ID.');
    return value;
  }
  function newId() {
    if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
    // This is a local record identifier, never an authentication credential.
    return 'mouse-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }
  function sanitizeMappings(value) {
    keys(value, ['1', '3', '4'], 'Mouse mappings');
    const result = {};
    for (const button of Object.keys(value)) {
      const binding = value[button];
      keys(binding, ['type', 'code', 'modifiers'], 'Mouse binding');
      if (binding.type === 'key') {
        keys(binding, ['type', 'code', 'modifiers'], 'Mouse key binding');
        const code = number(binding.code, 4, 115, 'Key code', true);
        if (!((code >= 4 && code <= 68) || (code >= 73 && code <= 101) || (code >= 104 && code <= 115)))
          fail('This key is reserved or unavailable for mouse bindings.');
        result[button] = {type: 'key', code, modifiers: number(binding.modifiers, 0, 7, 'Key modifiers', true)};
      } else if (binding.type === 'media') {
        keys(binding, ['type', 'code'], 'Mouse media binding');
        if (!mediaCodes.includes(binding.code)) fail('Unsupported media action.');
        result[button] = {type: 'media', code: binding.code};
      } else fail('Unsupported mouse binding.');
    }
    return result;
  }
  function sanitizeProfile(input) {
    keys(input, profileKeys, 'Mouse profile');
    if (!['symmetric', 'ergonomic', 'compact'].includes(input.shape)) fail('Unknown mouse shape.');
    if (typeof input.accent !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(input.accent)) fail('Invalid mouse accent colour.');
    if (!Array.isArray(input.buttons) || input.buttons.length !== 5) fail('A mouse profile needs five button labels.');
    const seen = new Set();
    const buttons = input.buttons.map(button => {
      keys(button, ['id', 'label'], 'Mouse button');
      const buttonId = number(button.id, 0, 4, 'Mouse button ID', true);
      if (seen.has(buttonId)) fail('Duplicate mouse button.');
      seen.add(buttonId);
      return {id: buttonId, label: text(button.label, 32, 'Mouse button label')};
    }).sort((a, b) => a.id - b.id);
    const polling = input.polling === undefined ? 1000 : input.polling;
    if (!pollingRates.includes(polling)) fail('Unsupported polling rate.');
    const result = {
      id: id(input.id), name: text(input.name, 60, 'Profile name'),
      brand: text(input.brand, 48, 'Mouse brand'), model: text(input.model, 80, 'Mouse model', true),
      shape: input.shape, accent: input.accent.toLowerCase(), buttons,
      dpi: number(input.dpi, 50, 60000, 'DPI', true),
      sensitivity: number(input.sensitivity, 0.001, 100, 'Sensitivity'), polling,
      mappings: sanitizeMappings(input.mappings === undefined ? {} : input.mappings),
    };
    if (input.yaw !== undefined && input.yaw !== null)
      result.yaw = number(input.yaw, 0.0001, 10, 'Yaw');
    return result;
  }
  function defaultProfile(overrides = {}) {
    keys(overrides, profileKeys, 'Mouse profile overrides');
    return sanitizeProfile({id: newId(), name: 'My mouse', brand: 'Custom', model: '',
      shape: 'symmetric', accent: '#ffd45c', buttons: buttonNames.map((label, id) => ({id, label})),
      dpi: 800, sensitivity: 1, polling: 1000, mappings: {}, ...overrides});
  }
  function defaultState() {
    const profile = defaultProfile();
    return {version: 1, activeId: profile.id, profiles: [profile]};
  }
  function sanitizeState(input) {
    keys(input, ['version', 'activeId', 'profiles'], 'Mouse workspace');
    if (input.version !== 1) fail('Unsupported mouse workspace version.');
    if (!Array.isArray(input.profiles) || !input.profiles.length || input.profiles.length > maxProfiles)
      fail('A mouse workspace needs 1–' + maxProfiles + ' profiles.');
    const profiles = input.profiles.map(sanitizeProfile), ids = new Set(profiles.map(p => p.id));
    if (ids.size !== profiles.length) fail('Mouse profiles must have unique IDs.');
    if (!ids.has(id(input.activeId))) fail('The active mouse profile is missing.');
    return {version: 1, activeId: input.activeId, profiles};
  }
  function byteLength(value) {
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(value).byteLength;
    return encodeURIComponent(value).replace(/%[A-F\d]{2}|./g, 'x').length;
  }
  function parseJSON(value) {
    if (typeof value !== 'string' || byteLength(value) > maxBytes) fail('Mouse imports must be smaller than 100 KB.');
    let data;
    try { data = JSON.parse(value); } catch { fail('This file is not valid mouse profile JSON.'); }
    return data;
  }
  function parseImport(value) {
    const data = parseJSON(value);
    keys(data, ['type', 'version', 'profile'], 'Mouse profile file');
    if (data.type !== 'opentility-mouse-profile' || data.version !== 1) fail('Unsupported mouse profile file.');
    return sanitizeProfile(data.profile);
  }
  function exportProfile(profile) {
    return JSON.stringify({type: 'opentility-mouse-profile', version: 1, profile: sanitizeProfile(profile)}, null, 2) + '\n';
  }
  function parseState(value) { return sanitizeState(parseJSON(value)); }
  function exportState(value) { return JSON.stringify(sanitizeState(value), null, 2) + '\n'; }
  function storage(provided) {
    const candidate = provided === undefined ? root.localStorage : provided;
    if (!candidate || typeof candidate.getItem !== 'function' || typeof candidate.setItem !== 'function')
      fail('Mouse profile storage is unavailable. Export your profile to keep a copy.');
    return candidate;
  }
  function load(provided) {
    storageError = '';
    try {
      const value = storage(provided).getItem(storageKey);
      return value === null ? defaultState() : parseState(value);
    } catch (error) {
      // Keep the invalid original untouched so another export/recovery path can
      // recover it. Loading a fallback never silently overwrites saved profiles.
      storageError = 'Saved mouse profiles could not be loaded. ' + (error?.message || 'Storage is unavailable.');
      return defaultState();
    }
  }
  function save(input, provided) {
    const value = sanitizeState(input), encoded = JSON.stringify(value);
    if (byteLength(encoded) > maxBytes) fail('Mouse profiles exceed the 100 KB storage limit.');
    try { storage(provided).setItem(storageKey, encoded); }
    catch { storageError = 'Mouse profiles could not be saved on this device. Export a copy, then check browser storage.'; fail(storageError); }
    storageError = '';
    return value;
  }
  function storageStatus() { return {error: storageError, ok: !storageError}; }
  function eDPI(dpi, sensitivity) {
    number(dpi, 50, 60000, 'DPI', true); number(sensitivity, 0.001, 100, 'Sensitivity');
    return dpi * sensitivity;
  }
  function cm360(dpi, sensitivity, yaw) {
    // Yaw differs between games. Never assume a game or derive true physical DPI
    // from browser movement coordinates, which the OS may accelerate.
    number(yaw, 0.0001, 10, 'Yaw');
    return 914.4 / (eDPI(dpi, sensitivity) * yaw);
  }
  function createTracker(options = {}) {
    const clock = typeof options.now === 'function' ? options.now : () => root.performance?.now?.() ?? Date.now();
    let begun = null, last = 0, held, clicks, totalClicks, peakCps, wheelX, wheelY,
      movementX, movementY, distance, moveEvents, pressTimes, moveTimes;
    function reset() {
      begun = null; last = 0; held = new Set(); clicks = [0, 0, 0, 0, 0]; totalClicks = peakCps = 0;
      wheelX = wheelY = movementX = movementY = distance = moveEvents = 0;
      pressTimes = {data: [], head: 0}; moveTimes = {data: [], head: 0};
    }
    function time(value, event = false) {
      const t = value === undefined ? clock() : value;
      if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) return null;
      last = Math.max(last, t);
      if (event && begun === null) begun = last;
      return last;
    }
    function prune(queue, t) {
      while (queue.head < queue.data.length && queue.data[queue.head] <= t - 1000) queue.head++;
      if (queue.head > 4096) { queue.data = queue.data.slice(queue.head); queue.head = 0; }
      return queue.data.length - queue.head;
    }
    function push(queue, t) {
      prune(queue, t);
      // Bound even malicious synthetic event streams, well above 8 kHz inputs.
      if (queue.data.length - queue.head >= 20000) queue.head++;
      queue.data.push(t);
      return queue.data.length - queue.head;
    }
    const validButton = button => Number.isInteger(button) && button >= 0 && button <= 4;
    function press(button, timestamp) {
      if (!validButton(button) || held.has(button)) return false;
      const t = time(timestamp, true); if (t === null) return false;
      held.add(button); clicks[button]++; totalClicks++;
      peakCps = Math.max(peakCps, push(pressTimes, t)); return true;
    }
    function release(button, timestamp) {
      if (!validButton(button) || time(timestamp) === null) return false;
      return held.delete(button);
    }
    function vector(x, y) { return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 1000000 && Math.abs(y) <= 1000000; }
    function move(x, y, timestamp) {
      if (!vector(x, y)) return false;
      const t = time(timestamp, true); if (t === null) return false;
      movementX += x; movementY += y; distance += Math.hypot(x, y); moveEvents++; push(moveTimes, t); return true;
    }
    function wheel(x, y, timestamp) {
      if (!vector(x, y) || time(timestamp, true) === null) return false;
      wheelX += x; wheelY += y; return true;
    }
    function snapshot(timestamp) {
      const t = time(timestamp) ?? last;
      return {held: Array.from(held).sort((a, b) => a - b), clicks: clicks.slice(), totalClicks,
        cps: prune(pressTimes, t), peakCps, wheelX, wheelY, movementX, movementY, distance,
        moveEvents, eventRate: prune(moveTimes, t), elapsedMs: begun === null ? 0 : Math.max(0, t - begun)};
    }
    reset();
    return Object.freeze({press, release, move, wheel, snapshot, reset, clearHeld: () => held.clear()});
  }
  return Object.freeze({storageKey, maxBytes, maxProfiles, brands, buttonNames, pollingRates, mediaCodes,
    defaultProfile, defaultState, sanitizeProfile, sanitizeMappings, sanitizeState, parseImport, exportProfile,
    parseState, exportState, load, save, storageStatus, eDPI, cm360, createTracker});
});
