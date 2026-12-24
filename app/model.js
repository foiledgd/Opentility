const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const clone = structuredClone,
  eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
const mm = (v) => (v / 100).toFixed(Number.isInteger(v) ? 2 : 3);
const unit = (v) => mm(v) + ' mm',
  hz = (v) => v + ' Hz';
const colorHex = (a) => '#' + a.map((v) => v.toString(16).padStart(2, '0')).join('');
const rgb = (hex) =>
  hex
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16));
const keyRows = [
  [
    ['Esc', 'Escape', 41, 1],
    ...Array.from('1234567890', (s, j) => [s, 'Digit' + s, 30 + j, 7 + j * 6]),
    ['-', 'Minus', 45, 67],
    ['=', 'Equal', 46, 73],
    ['Backspace', 'Backspace', 42, 79, 2],
    ['Del', 'Delete', 76, 85],
  ],
  [
    ['Tab', 'Tab', 43, 2, 1.5],
    ...letters('QWERTYUIOP', 8),
    ['[', 'BracketLeft', 47, 68],
    [']', 'BracketRight', 48, 74],
    ['\\', 'Backslash', 49, 80, 1.5],
    ['Pg Up', 'PageUp', 75, 86],
  ],
  [
    ['Caps', 'CapsLock', 57, 3, 1.75],
    ...letters('ASDFGHJKL', 9),
    [';', 'Semicolon', 51, 63],
    ["'", 'Quote', 52, 69],
    ['Enter', 'Enter', 40, 81, 2.25],
    ['Pg Dn', 'PageDown', 78, 87],
  ],
  [
    ['L-Shift', 'ShiftLeft', 225, 4, 2.25],
    ...letters('ZXCVBNM', 16),
    [',', 'Comma', 54, 58],
    ['.', 'Period', 55, 64],
    ['/', 'Slash', 56, 70],
    ['R-Shift', 'ShiftRight', 229, 76, 1.75],
    ['↑', 'ArrowUp', 82, 82],
  ],
  [
    ['L-Ctrl', 'ControlLeft', 224, 5, 1.25],
    ['L-Win', 'MetaLeft', 227, 17, 1.25],
    ['L-Alt', 'AltLeft', 226, 23, 1.25],
    ['Spacebar', 'Space', 44, 41, 6.25],
    ['Fn', 'Fn', 0, 59],
    ['Ctrl', 'ControlRight', 228, 65],
    null,
    ['←', 'ArrowLeft', 80, 77],
    ['↓', 'ArrowDown', 81, 83],
    ['→', 'ArrowRight', 79, 89],
  ],
];
function letters(s, first) {
  return Array.from(s, (l, i) => [l, 'Key' + l, l.charCodeAt(0) - 61, first + i * 6]);
}
const keys = [];
keyRows.forEach((row, y) => {
  let x = 0;
  for (const spec of row) {
    if (!spec) {
      x++;
      continue;
    }
    const [label, code, hid, i, w = 1] = spec;
    keys.push({
      label,
      code,
      hid,
      i,
      w,
      x,
      y,
      name: code.startsWith('Arrow') ? code.slice(5) + ' arrow' : label,
    });
    x += w;
  }
});
const ids = keys.map((k) => k.i),
  byId = Object.fromEntries(keys.map((k) => [k.i, k])),
  byCode = Object.fromEntries(keys.map((k) => [k.code, k]));
const rates = [8000, 4000, 2000, 1000, 500, 250, 125];
const effects = {
  0: 'Off',
  1: 'Static',
  2: 'Breathing',
  3: 'Neon',
  4: 'Wave',
  5: 'Ripple',
  6: 'Raindrop',
  7: 'Snake',
  8: 'Light on press',
  9: 'Converge',
  10: 'Sine wave',
  11: 'Kaleidoscope',
  12: 'Line wave',
  13: 'Per-key colour',
  14: 'Laser',
  15: 'Circle wave',
  16: 'Dazzling',
  17: 'Rain down',
  18: 'Meteor',
  19: 'Fade on press',
};
const lightOptions = {
  4: ['Right', 'Left', 'Down', 'Up'],
  7: ['Zigzag', 'Spiral'],
  11: ['Outward', 'Inward'],
  12: ['Right', 'Left'],
  15: ['Counterclockwise', 'Clockwise'],
};
const mapGroups = {
  Keyboard: keys.filter((k) => k.hid).map((k) => [k.name, k.hid]),
  'Function keys': Array.from({ length: 24 }, (_, i) => ['F' + (i + 1), (i < 12 ? 58 : 92) + i]),
  'Number pad': [
    'Num Lock',
    'Num /',
    'Num *',
    'Num −',
    'Num +',
    'Num Enter',
    'Num 1',
    'Num 2',
    'Num 3',
    'Num 4',
    'Num 5',
    'Num 6',
    'Num 7',
    'Num 8',
    'Num 9',
    'Num 0',
    'Num .',
  ].map((name, i) => [name, 83 + i]),
  Navigation: [
    ['Home', 74],
    ['End', 77],
    ['Insert', 73],
    ['Print Screen', 70],
    ['Scroll Lock', 71],
    ['Pause', 72],
    ['Right Alt', 230],
    ['Right Win', 231],
    ['Grave', 53],
  ],
  Media: [
    ['Volume up', 233, 3],
    ['Volume down', 234, 3],
    ['Mute', 226, 3],
    ['Play / pause', 205, 3],
    ['Next track', 181, 3],
    ['Previous track', 182, 3],
    ['Stop playback', 183, 3],
    ['Brightness up', 111, 3],
    ['Brightness down', 112, 3],
  ],
  Mouse: ['Left click', 'Right click', 'Middle click', 'Back button', 'Forward button'].map(
    (name, i) => [name, 240 + i, 1],
  ),
  Applications: [
    ['Mail', 394, 3],
    ['Calculator', 402, 3],
    ['My PC', 404, 3],
    ['Search', 545, 3],
    ['Browser home', 547, 3],
    ['Back', 548, 3],
    ['Forward', 549, 3],
    ['Stop loading', 550, 3],
    ['Refresh', 551, 3],
    ['Favourites', 554, 3],
  ],
};
const choices = Object.values(mapGroups).flat(),
  takeMap = ([l, h, t = 0]) => [t, 0, h & 255, h >> 8];
const isChord = (v) =>
  Array.isArray(v) &&
  v.length === 4 &&
  v.every(Number.isInteger) &&
  v[0] === 0 &&
  v[2] >= 4 &&
  v[2] <= 115 &&
  v[1] >= 224 &&
  v[1] <= 231 &&
  (!v[3] || (v[3] >= 224 && v[3] <= 231 && v[3] !== v[1]));
const isUserMapping = (v) => isChord(v) || eq(v, [0, 0, 0, 0]) || choices.some((c) => eq(takeMap(c), v));
const chordName = (v) =>
  [v[1], v[3], v[2]]
    .filter(Boolean)
    .map((h) => choices.find((c) => c[1] === h && !c[2])?.[0] || 'Key ' + h)
    .join(' + ');
const isMacroBinding = (v) =>
  Array.isArray(v) &&
  v.length === 4 &&
  v[0] === 9 &&
  [0, 1, 2].includes(v[1]) &&
  Number.isInteger(v[2]) &&
  v[2] >= 0 &&
  v[2] <= 14 &&
  v[2] % 2 === 0 &&
  v[3] === 0;
const mapped = (v, fn = false) =>
  isChord(v)
    ? chordName(v)
    : isMacroBinding(v)
      ? 'Macro ' + (1 + v[2] / 2)
      : eq(v, [0, 0, 0, 0])
        ? fn
          ? 'Pass through'
          : 'Disabled'
        : choices.find((c) => eq(takeMap(c), v))?.[0] || (v[0] === 10 ? 'Fn' : 'Custom');
const shortMap = (v) => keys.find((k) => k.hid && eq([0, 0, k.hid, 0], v))?.label || mapped(v);
function demo() {
  const repeat = (v) => Array(128).fill(v),
    map = Array.from({ length: 128 }, () => [0, 0, 0, 0]);
  for (const k of keys) map[k.i] = k.hid ? [0, 0, k.hid, 0] : [10, 1, 0, 0];
  return {
    firmware: 'Preview',
    slot: 0,
    act: repeat(150),
    rel: repeat(100),
    press: repeat(30),
    lift: repeat(30),
    dead: repeat(20),
    top: repeat(10),
    switches: repeat(0),
    options: { system: 0, fn: 0, anti: 0, stab: 0, swap: 0 },
    mode: repeat(0),
    map,
    snap: repeat(255),
    dks: repeat(50),
    mt: repeat(20),
    actions: map.map(() => [0, 0, 0, 0]),
    layers: Array.from({ length: 3 }, () => map.map(() => [0, 0, 0, 0])),
    fn: map.map(() => [0, 0, 0, 0]),
    colors: map.map(() => [0, 146, 238]),
    macros: Array.from({ length: 8 }, () => ({ repeat: 1, events: [] })),
    rate: 1000,
    light: { effect: 4, speed: 2, bright: 4, rainbow: true, option: 0, rgb: [0, 203, 178] },
  };
}
const DIST = ['act', 'rel', 'press', 'lift', 'dead', 'top'];
const names = {
  act: 'Actuation point',
  rel: 'Release point',
  press: 'Press sensitivity',
  lift: 'Release sensitivity',
  dead: 'Bottom dead zone',
  top: 'Top dead zone',
  rt: 'Rapid Trigger',
  map: 'Remap',
};
const lows = { act: 10, rel: 1, press: 0.1, lift: 0.1, dead: 0, top: 0 },
  highs = { act: 340, rel: 349, press: 200, lift: 200, dead: 100, top: 100 };
const blank = () => ({ keys: {} });
function uniform(which, fields) {
  return { keys: Object.fromEntries(which.map((i) => [i, { ...fields }])) };
}
function defaults() {
  return [
    { id: 'default', name: 'Default', focus: [14], patch: blank() },
    {
      id: 'fps',
      name: 'FPS',
      focus: [14, 9, 15, 21],
      patch: {
        ...uniform([14, 9, 15, 21], { act: 50, rel: 25, rt: true, press: 20, lift: 20 }),
        rate: 8000,
      },
    },
    {
      id: 'typing',
      name: 'Typing Profile',
      focus: [41],
      patch: uniform(ids, { act: 200, rel: 150, rt: false }),
    },
  ];
}
const storeName = 'x68.utility.v1';
// Stored distances use hundredths of a millimetre. A tenth of this unit is
// 0.001 mm; decimal-safe checks avoid rejecting values such as 12.3.
const distanceOnStep = (n, increment) => Number.isFinite(n) &&
  Math.abs(n / increment - Math.round(n / increment)) < 1e-7;
function validNum(n, min, max) {
  return typeof n === 'number' && distanceOnStep(n, 0.1) && n >= min && n <= max;
}
function semanticSideLight(light) {
  const fields = ['effect', 'speed', 'bright', 'option', 'rainbow', 'rgb'];
  if (!light || typeof light !== 'object' || Array.isArray(light) ||
      Object.keys(light).some(key => !fields.includes(key) && key !== 'raw'))
    throw Error('Unsupported side lighting settings.');
  const result = Object.fromEntries(fields.map(key => [key, clone(light[key])]));
  if (typeof window === 'undefined' || !window.R68SideLight)
    throw Error('Side lighting is unavailable in this app version.');
  window.R68SideLight.validate(result);
  return result;
}
function sanitizePatch(p) {
  const reject = () => {
    throw Error('This file contains an unsupported setting.');
  };
  if (!p || !p.keys || typeof p.keys !== 'object' || Array.isArray(p.keys)) reject();
  const out = blank();
  for (const [s, fields] of Object.entries(p.keys)) {
    if (!ids.includes(Number(s)) || s !== String(Number(s)) || !fields || typeof fields !== 'object')
      reject();
    const row = {};
    for (const [f, v] of Object.entries(fields)) {
      if (DIST.includes(f)) {
        if (!validNum(v, lows[f], highs[f])) reject();
      } else if (f === 'rt') {
        if (typeof v !== 'boolean') reject();
      } else if (f === 'map' || f === 'fn') {
        if (+s === 59 || !(isUserMapping(v) || isMacroBinding(v))) reject();
      } else reject();
      row[f] = v;
    }
    if (row.rel !== undefined && row.act !== undefined && row.rel >= row.act) reject();
    out.keys[s] = row;
  }
  if (p.rate !== undefined) {
    if (!rates.includes(p.rate)) reject();
    out.rate = p.rate;
  }
  if (p.light !== undefined) {
    const light = {};
    if (!p.light || typeof p.light !== 'object') reject();
    for (const [k, v] of Object.entries(p.light)) {
      if (k === 'effect') {
        if (!Number.isInteger(v) || !Object.hasOwn(effects, v)) reject();
      } else if (['speed', 'bright', 'option'].includes(k)) {
        if (!Number.isInteger(v) || v < 0 || v > (k === 'option' ? 3 : 4)) reject();
      } else if (k === 'rgb') {
        if (
          !Array.isArray(v) ||
          v.length !== 3 ||
          v.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
        )
          reject();
      } else if (k === 'rainbow') {
        if (typeof v !== 'boolean') reject();
      } else reject();
      light[k] = v;
    }
    out.light = light;
  }
  if (p.sideLight !== undefined) out.sideLight = semanticSideLight(p.sideLight);
  if (p.options !== undefined) {
    if (!p.options || typeof p.options !== 'object' || Array.isArray(p.options)) reject();
    out.options = {};
    for (const [k, v] of Object.entries(p.options)) {
      if (
        !['anti', 'stab', 'swap'].includes(k) ||
        !Number.isInteger(v) ||
        v < 0 ||
        v > (k === 'stab' ? 5 : 1)
      )
        reject();
      out.options[k] = v;
    }
  }
  if (p.advanced !== undefined) out.advanced = sanitizeAdvanced(p.advanced);
  if (p.macros !== undefined) out.macros = sanitizeMacros(p.macros);
  if (p.companion !== undefined) out.companion = cleanCompanion(p.companion);
  if (p.colors !== undefined) out.colors = sanitizeColors(p.colors);
  return out;
}
const newId = () => crypto.randomUUID();
function safeProfile(p, fromDisk = false) {
  if (!p || typeof p.name !== 'string' || !p.name.trim()) throw Error('Missing profile name.');
  const id =
    fromDisk && typeof p.id === 'string' && /^[a-z0-9-]{1,50}$/.test(p.id) && p.id !== 'device'
      ? p.id
      : newId();
  return {
    id,
    name: p.name.trim().slice(0, 38),
    patch: sanitizePatch(p.patch),
    ...(fromDisk && p.linked === true ? { linked: true } : {}),
    ...(ids.includes(p.gdKey) ? { gdKey: p.gdKey } : {}),
    focus: Array.isArray(p.focus) ? p.focus.filter((x) => ids.includes(x)) : [82],
  };
}
let prefs = {
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    compact: false,
    home: 'universal',
    autoConnect: false,
    tips: true,
    meter: true,
    showNumbers: false,
    keyboard: 'Other keyboard',
    autosave: 270,
    keep: 5,
    accent: 'gold',
    appName: 'opentility',
  },
  profiles = defaults(),
  current = 'default',
  history = [];
// A display preference only. Storage, update and installer identities stay fixed.
const appDisplayName = () => prefs.appName === 'auratility' ? 'Auratility' : 'Opentility';
const appWordmark = () => (prefs.appName === 'auratility' ? 'AURA' : 'OPEN') + '<span>TILITY</span>';
let sharedRemap = null;
let storageOK = true;
function initProfiles() {
  try {
    const data = JSON.parse(localStorage.getItem(storeName));
    if (data) {
      restorePrefs(data.prefs || {});
      if (Array.isArray(data.profiles) && data.profiles.length)
        profiles = storedProfiles(data.profiles);
      restoreGlobalRemap(data.shared);
      current = profiles.some((p) => p.id === data.current) ? data.current : profiles[0].id;
    }
    history = JSON.parse(localStorage.getItem(storeName + '.backups') || '[]');
    history = Array.isArray(history)
      ? history.filter(
          (b) =>
            b &&
            b.snapshot &&
            Array.isArray(b.snapshot.mode) &&
            Array.isArray(b.snapshot.map) &&
            Number.isInteger(b.snapshot.slot) &&
            Number.isFinite(b.time),
        )
      : [];
  } catch {
    storageOK = false;
  }
  try {
    state();
  } catch {
    const recovery = { id: newId(), name: 'Blank profile', focus: [82], patch: blank() };
    profiles.push(recovery);
    current = recovery.id;
  }
  selection(active().focus);
  if (typeof window !== 'undefined') window.ProfileHistory?.observeKeyboard(profiles);
}
let dev = null,
  base = demo(),
  draft = blank(),
  restore = null,
  view = 'universal',
  page = 'keyboard',
  busy = false;
const selected = new Set(profiles.find((p) => p.id === current).focus),
  held = new Set(),
  tested = new Set();
let undoStack = [],
  redoStack = [],
  splitOverride = null,
  lastKey = 82,
  lastEvent = 'Press any key',
  count = 0,
  testing = false,
  depths = [],
  peak = 0;
let deviceProfile = { id: 'device', name: 'Onboard Profile', focus: [82], patch: draft };
function active() {
  return current === 'device' ? deviceProfile : profiles.find((p) => p.id === current);
}
function persist() {
  try {
    if (active()?.linked) syncGlobalRemap();
    localStorage.setItem(
      storeName,
      JSON.stringify({ profiles, shared: sharedRemap, current: current === 'device' ? profiles[0].id : current, prefs }),
    );
    storageOK = true;
    if (typeof window !== 'undefined') window.ProfileHistory?.observeKeyboard(profiles);
  } catch {
    storageOK = false;
  }
}
function backup() {
  const record = { time: Date.now(), id: dev.deviceId, snapshot: base };
  const prior = history.filter((x) => x.id === record.id && x.snapshot.slot === base.slot);
  const keep = history.filter((x) => x.id !== record.id || x.snapshot.slot !== base.slot);
  const next = [
    record,
    ...(prior.length > 1 ? prior.slice(0, -1).slice(0, prefs.keep - 2) : []),
    ...prior.slice(-1),
    ...keep,
  ].slice(0, 40);
  localStorage.setItem(storeName + '.backups', JSON.stringify(next));
  history = next;
}
const deviceUnits = snapshot => snapshot.precision ?? (snapshot.firmware.startsWith('V5') ? 2 : 1);
const matches = (b) =>
  dev && b.id === dev.deviceId && b.snapshot.slot === base.slot && b.snapshot.firmware === base.firmware &&
  deviceUnits(b.snapshot) === deviceUnits(base);
const step = () => dev ? 1 / deviceUnits(base) : 0.5;
const highRes = () => step() < 1;
const quantizeDistance = (n, increment = step()) => {
  const factor = 1 / increment;
  return Math.round(n * factor) / factor;
};
function distanceBounds(field) {
  const min = ['press', 'lift'].includes(field) ? step() : lows[field];
  let max = highs[field];
  if (dev?.deviceId === 3650 && ['act', 'rel'].includes(field)) max = 330;
  if (dev && field === 'top') max = Math.min(max, 255 / deviceUnits(base));
  return { min, max };
}
function editableDistance(field, n) {
  const { min, max } = distanceBounds(field);
  if (!validNum(n, lows[field], max))
    throw Error(names[field] + ' must be between ' + unit(min) + ' and ' + unit(max) +
      (dev?.board?.name ? ' on ' + dev.board.name : ' on this keyboard') + '.');
  // A saved finer RT value rounds to the destination keyboard's minimum step.
  return Math.max(min, quantizeDistance(n));
}
const rt = (s, i) => !!(s.mode[i] & 128);
function state(p = active().patch) {
  const s = clone(typeof editingBase === 'function' ? editingBase() : base);
  for (const [i, row] of Object.entries(p.keys)) {
    if (
      (s.mode[i] & 127) === 2 &&
      p.advanced?.[i] === undefined &&
      (row.act != null || row.rel != null || row.map)
    )
      throw Error(
        'One of the selected keys has Dynamic Keystroke enabled. Remove that action before applying a fixed actuation point or a remap.',
      );
    if (row.top != null && !s.top)
      throw Error('This profile edits the top dead zone, which is unavailable on this firmware.');
    if (row.switchType != null && current === 'device' && s.switches) s.switches[i] = row.switchType;
    for (const f of DIST) if (row[f] != null) s[f][i] = editableDistance(f, row[f]);
    if (row.rt !== undefined) s.mode[i] = (s.mode[i] & 127) | (row.rt ? 128 : 0);
    // Only fill inactive blank values when the user enables Rapid Trigger.
    if (row.rt === true) {
      if (!s.press[i] && row.press == null) s.press[i] = 30;
      if (!s.lift[i] && row.lift == null) s.lift[i] = 30;
    }
    if (row.fn) {
      if (!s.fn) throw Error('The Fn layer is unavailable on this keyboard.');
      s.fn[i] = clone(row.fn);
    }
    if ((isMacroBinding(row.map) || isMacroBinding(row.fn)) && !s.macros)
      throw Error('This keyboard did not provide the macro slots.');
    if (row.map) s.map[i] = clone(row.map);
  }
  if (p.rate) s.rate = p.rate;
  if (p.light) Object.assign(s.light, clone(p.light));
  if (p.sideLight) {
    if (!s.sideLight) throw Error('Side lighting has not been verified on this keyboard.');
    Object.assign(s.sideLight, semanticSideLight(p.sideLight));
  }
  if (s.light.effect === 13 && p.light?.effect === 13 && !s.colors)
    throw Error('Per-key colour is unavailable on this keyboard.');
  if (p.options) {
    if (!s.options) throw Error('This keyboard did not report its performance options.');
    Object.assign(s.options, p.options);
  }
  if (p.colors) applyColors(s, p);
  if (p.advanced) applyAdvanced(s, p);
  if (p.macros) applyMacros(s, p);
  for (const row of Object.values(p.keys)) {
    for (const value of [row.map, row.fn])
      if (isMacroBinding(value) && !X68Extras.acceptsMap(value, s))
        throw Error('A macro assignment refers to a missing or protected slot.');
  }
  return s;
}
const semanticSideLightOrNull = value => value == null ? null : semanticSideLight(value);
function changes(s) {
  const groups = new Map();
  function add(label, value, id) {
    const str = label + '|' + value;
    if (!groups.has(str)) groups.set(str, { label, value, ids: [] });
    if (id != null) groups.get(str).ids.push(id);
  }
  for (const i of ids) {
    for (const f of DIST)
      if (s[f] && base[f] && s[f][i] !== base[f][i])
        add(names[f], unit(base[f][i]) + ' → ' + unit(s[f][i]), i);
    if (rt(base, i) !== rt(s, i)) add(names.rt, rt(s, i) ? 'Off → On' : 'On → Off', i);
    if (!eq(s.map[i], base.map[i])) add('Remap', mapped(base.map[i]) + ' → ' + mapped(s.map[i]), i);
  }
  if (base.options && s.options)
    for (const [field, label] of Object.entries({
      anti: 'Accidental press protection',
      stab: 'RT stabilization',
      swap: 'Swap WASD',
    })) {
      const value = (n) => (field === 'stab' ? n * 25 + '%' : n ? 'On' : 'Off');
      if (base.options[field] !== s.options[field])
        add(label, value(base.options[field]) + ' → ' + value(s.options[field]));
    }
  if (base.switches && s.switches)
    for (const i of ids)
      if (base.switches[i] !== s.switches[i]) add('Switch type', switchName(s.switches[i]), i);
  if (base.rate !== s.rate) add('USB polling rate', hz(base.rate) + ' → ' + hz(s.rate));
  if (!eq(base.light, s.light)) {
    const l = s.light;
    add(
      'RGB settings',
      (effects[l.effect] || 'Onboard effect') +
        ' · ' +
        l.bright * 25 +
        '% · ' +
        (l.rainbow ? 'Rainbow' : colorHex(l.rgb)) +
        (l.effect > 1 ? ' · Speed ' + l.speed * 25 + '%' : '') +
        (lightOptions[l.effect]?.[l.option] ? ' · ' + lightOptions[l.effect][l.option] : ''),
    );
  }
  if (!eq(semanticSideLightOrNull(base.sideLight), semanticSideLightOrNull(s.sideLight))) {
    const l = s.sideLight;
    add('Side lighting', (window.R68SideLight.effects[l.effect]?.name || 'Onboard effect') +
      ' · ' + l.bright * 25 + '% · ' + (l.rainbow ? 'Rainbow' : colorHex(l.rgb)));
  }
  if (base.fn && s.fn)
    for (const i of ids)
      if (!eq(s.fn[i], base.fn[i]))
        add('Fn mapping', mapped(base.fn[i], true) + ' → ' + mapped(s.fn[i], true), i);
  for (const msg of advancedChanges(base, s)) add('Advanced Keys', msg);
  for (const msg of macroChanges(base, s)) add('Macros', msg);
  for (const msg of colorChanges(base, s)) add('Lighting', msg);
  return [...groups.values()];
}
function checkpoint() {
  const p = active();
  return {
    patch: clone(p.patch),
    linked: !!p.linked,
    shared: clone(sharedRemap),
    restore: restore ? clone(restore) : null,
    gdKey: p.gdKey,
    focus: [...p.focus],
  };
}
function resetUndo() {
  undoStack = [];
  redoStack = [];
  splitOverride = null;
}
function replaceDraft(snapshot) {
  const p = active(),
    moved = p.gdKey !== snapshot.gdKey;
  p.patch = snapshot.patch;
  p.linked = snapshot.linked;
  sharedRemap = snapshot.shared;
  p.focus = snapshot.focus;
  p.gdKey = snapshot.gdKey;
  if (moved) selection(p.focus);
  restore = snapshot.restore;
  splitOverride = null;
  persist();
  render();
  requestSync();
}
function remember(old) {
  if (eq(old, checkpoint())) return;
  undoStack.push(old);
  if (undoStack.length > 70) undoStack.shift();
  redoStack = [];
  persist();
  requestSync();
}
function edit(fn) {
  if (typeof failedSync !== 'undefined' && failedSync) return syncInfo();
  const old = checkpoint();
  try {
    fn(active().patch);
    state();
  } catch (error) {
    active().patch = old.patch;
    active().focus = old.focus;
    active().gdKey = old.gdKey;
    render();
    explain('Setting unavailable', error.message);
    return;
  }
  remember(old);
  render();
}
function modify(p, field, n) {
  if (DIST.includes(field)) n = editableDistance(field, n);
  const before = state();
  if (['act', 'rel'].includes(field) && [...selected].some((i) => (before.mode[i] & 127) === 2))
    throw Error(
      'Select a key without Dynamic Keystrokes, or adjust the two thresholds in Advanced Keys.',
    );
  if (field === 'press' || field === 'lift') splitOverride = isSplit(before);
  for (const i of selected) {
    const row = (p.keys[i] ??= {});
    row[field] = n;
    if (field === 'act') row.rel = Math.max(5, Math.floor(n - Math.min(50, n / 2)));
    if (field === 'press' && !isSplit(before)) row.lift = n;
  }
}
function goProfile(id) {
  current = id;
  selected.clear();
  active().focus.forEach((i) => selected.add(i));
  resetUndo();
  view = 'quick';
  page = 'keyboard';
  persist();
  render();
}
function selection(list) {
  selected.clear();
  list.forEach((i) => selected.add(i));
  splitOverride = null;
}
const first = () => selected.values().next().value ?? 82;
const someMixed = (s, k) => [...selected].some((i) => s[k][i] !== s[k][first()]);
const isSplit = (s) => splitOverride ?? [...selected].some((i) => s.press[i] !== s.lift[i]);
const listKeys = (arr, max = 5) =>
  arr.length === 66
    ? 'All keys'
    : arr
        .slice(0, max)
        .map((i) => byId[i].name)
        .join(', ') + (arr.length > max ? ' +' + (arr.length - max) : '');
