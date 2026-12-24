/*
  X68 HE Gen2 WebHID transport
  Protocol and matrix adapted from X68 Control, server.py
  https://github.com/ashenthiwanka99/x68-control
  Gen2 wire dimensions, version and units documented at
  https://github.com/dniminenn/sharkfin/blob/master/docs/PROTOCOL.md

MIT License

Copyright (c) 2026 ashenthiwanka99

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
(() => {
  'use strict';
  const registry = window.X68Boards;
  const N = 128;
  const supported = (str) => /^V[345][0-9A-F]{2}$/.test(str);
  const scale = (str) => (str.startsWith('V5') ? 2 : 1);
  // Old backups have no precision field. Their scale was derived from the
  // firmware major version. New readings carry the confirmed wire factor.
  const units = s => s.precision ?? scale(s.firmware);
  const plainX68 = id => [2270,2472,2902].includes(id);
  const wired66 = id => plainX68(id) || id === 3650;
  const RATE = [8000, 4000, 2000, 1000, 500, 250, 125];
  const KEYS = new Set([
    1, 7, 13, 19, 25, 31, 37, 43, 49, 55, 61, 67, 73, 79, 85, 2, 8, 14, 20, 26, 32, 38, 44, 50, 56, 62,
    68, 74, 80, 86, 3, 9, 15, 21, 27, 33, 39, 45, 51, 57, 63, 69, 81, 87, 4, 16, 22, 28, 34, 40, 46, 52,
    58, 64, 70, 76, 82, 5, 17, 23, 41, 59, 65, 77, 83, 89,
  ]);
  const DEFAULT_HID = [
    41, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 45, 46, 42, 76, 43, 20, 26, 8, 21, 23, 28, 24, 12, 18,
    19, 47, 48, 49, 75, 57, 4, 22, 7, 9, 10, 11, 13, 14, 15, 51, 52, 40, 78, 225, 29, 27, 6, 25, 5, 17,
    16, 54, 55, 56, 229, 82, 224, 227, 226, 44, 0, 228, 80, 81, 79,
  ];
  function defaultMatches(map) {
    return [...KEYS].reduce(
      (n, i, j) => n + Number(i !== 59 && equal(map[i], [0, 0, DEFAULT_HID[j], 0])),
      0,
    );
  }
  // App arrays use one canonical layout. Later boards can route four
  // modifiers differently. Translate reserved positions too, losslessly.
  function slotsFor(id, map) {
    const slots = Array.from({ length: N }, (_, i) => i);
    const fn = (i) => equal(map[i], [10, 1, 0, 0]);
    if (id === 2902 || id === 2901 || id === 3650) {
      const standard =
        fn(59) || [17, 23, 65].every((i, j) => equal(map[i], [0, 0, [227, 226, 228][j], 0]));
      const later = fn(65) || [11, 17, 71].every((i, j) => equal(map[i], [0, 0, [227, 226, 228][j], 0]));
      requireValue(standard !== later, 'Cannot identify the modifier layout on this keyboard.');
      requireValue(![2901,3650].includes(id) || later, 'Unexpected modifier positions on this keyboard revision.');
      if (later) {
        slots[11] = 23;
        slots[17] = 11;
        slots[23] = 17;
        slots[59] = 65;
        slots[65] = 71;
        slots[71] = 59;
      }
    } else {
      requireValue(!fn(65) || fn(59), 'Unexpected Fn position on this X68 HE.');
      requireValue(id !== 2370 || fn(59), 'Unexpected Fn position on this X68 Pro HE.');
    }
    return slots;
  }
  // Operation, native limits and editor limits. Distances use hundredths
  // of mm, including half a unit (0.005 mm) on V5 firmware.
  const TABLE = {
    act: [0, 10, 410, 10, 340],
    rel: [1, 0.5, 410, 1, 349],
    press: [2, 0.1, 410, 0.1, 200],
    lift: [3, 0.1, 410, 0.1, 200],
    dead: [6, 0, 340, 0, 100],
    mode: [7, 0, 255, 0, 255],
  };
  // Optional Gen2 columns. The vendor RY5088 client uses byte columns for
  // top dead zone (V4 and V5 only) and switch type, even on V5 firmware.
  const ADV = { dks: 4, mt: 5, snap: 9, actions: 10, top: 251, switches: 252 };
  const KINDS = [0, 2, 3, 4, 5, 7];
  const EMPTY = [0, 0, 0, 0];
  const KIND = (s, i) => s.mode[i] & 127;
  // Inactive thresholds can be blank on RY5088. Preserve these bytes on
  // reads, but never treat a missing value as a usable trigger threshold.
  function unusedPoint(s, key, i) {
    if (i === 59) return true; // Protected Fn key, in canonical positions.
    if (key === 'press' || key === 'lift') return !(s.mode[i] & 128);
    return (key === 'act' || key === 'rel') && [2,3,4,5].includes(KIND(s,i));
  }
  const editable = (i) => KEYS.has(i) && i !== 59;
  const defaultMap = (i) => [0, 0, DEFAULT_HID[[...KEYS].indexOf(i)], 0];
  // Consumer usages are little-endian. Allow only the documented audio,
  // brightness, browser and app controls, not arbitrary system commands.
  const CONSUMER = new Set([
    0x6f, 0x70, 0xb5, 0xb6, 0xb7, 0xcd, 0xe2, 0xe9, 0xea, 0x18a, 0x192, 0x194, 0x221, 0x223, 0x224,
    0x225, 0x226, 0x227, 0x22a,
  ]);
  function simpleMap(v) {
    if (!bytes(v, 4)) return false;
    const [type, first, key, last] = v;
    if (type === 1) return first === 0 && inside(key, 240, 244) && last === 0;
    if (type === 3) return first === 0 && CONSUMER.has(key | (last << 8));
    if (type !== 0) return false;
    const modifier = (n) => inside(n, 224, 231);
    if (first === 0 && last === 0) return inside(key, 4, 115) || modifier(key);
    // Combination entries hold modifier usages, not a USB modifier bitmask.
    return inside(key, 4, 115) && modifier(first) && (last === 0 || (modifier(last) && last !== first));
  }
  const optionalFields = [...Object.keys(ADV), 'layers'];
  const sameField = (x, y) =>
    x == null || y == null ? x == null && y == null : JSON.stringify(x) === JSON.stringify(y);
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const inside = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  const wireUnits = (n, factor) => Math.round(n * factor);
  const inUnits = (n, lo, hi, factor) =>
    typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi &&
    Math.abs(n * factor - wireUnits(n, factor)) < 1e-7;
  const vector = (v, n) => Array.isArray(v) && v.length === n;
  const bytes = (v, n) => vector(v, n) && Array.from(v).every((x) => inside(x, 0, 255));
  const equal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  // Firmware can return either a palette index or literal RGB. Bytes 5–7
  // may still contain the preceding colour when a palette index is used.
  const ledPalette = [
    [255, 0, 0],
    [255, 128, 0],
    [255, 255, 0],
    [0, 255, 0],
    [0, 255, 255],
    [0, 0, 255],
    [255, 0, 255],
  ];
  const ledWhite = [250, 255, 250];
  const lightOptionLimit = (effect) => effect === 4 ? 3 : [7, 11, 12, 15].includes(effect) ? 1 : 0;
  const normalizeLED = (rgb) => (equal(rgb, ledWhite) ? [255, 255, 255] : rgb);
  const lightValue = (l) => [l.effect, l.speed, l.bright, l.rainbow, l.option, ...normalizeLED(l.rgb)];
  const switchSupported = (id, code) => inside(code, 0, 5) ||
    ([2901, 2902, 3650].includes(id) && code === 46) || (id === 3650 && code === 70);
  const optionBytes = (o) => (o == null ? [] : [o.system, o.fn, o.anti, o.stab, o.swap]);
  const sameSide = (a, b) => a == null || b == null ? a == null && b == null :
    !!window.R68SideLight?.same(a, b);
  const validOptions = (o) =>
    inside(o.system, 0, 3) &&
    inside(o.fn, 0, 255) &&
    inside(o.anti, 0, 1) &&
    inside(o.stab, 0, 5) &&
    inside(o.swap, 0, 1);
  const same = (a, b) =>
    a.firmware === b.firmware && units(a) === units(b) &&
    (a.macroReadFormat || 'indexed') === (b.macroReadFormat || 'indexed') &&
    a.slot === b.slot &&
    a.rate === b.rate &&
    equal(optionBytes(a.options), optionBytes(b.options)) &&
    equal(lightValue(a.light), lightValue(b.light)) &&
    sameSide(a.sideLight, b.sideLight) &&
    Object.keys(TABLE).every((k) => equal(a[k], b[k])) &&
    a.map.every((v, i) => equal(v, b.map[i])) &&
    optionalFields.every((k) => sameField(a[k], b[k])) &&
    (!window.X68Extras || window.X68Extras.same(a, b));
  function requireValue(ok, message) {
    if (!ok) throw new Error(message);
  }
  // Product names can be empty, localized, or shared by different revisions.
  // Never use a display name to authorize even a read. Keep report checks
  // within the vendor collection, including any nested logical collections.
  function configurationUsage(d) {
    if (!registry.filters.some((f) => d.vendorId === f.vendorId && d.productId === f.productId))
      return 0;
    const feature = (c) =>
      c.featureReports?.some((r) =>
        r.reportId === 0 && r.items?.length &&
        r.items.every((i) => Number.isInteger(i.reportCount) && i.reportCount > 0 &&
          Number.isInteger(i.reportSize) && i.reportSize > 0) &&
        r.items.reduce((n, i) => n + i.reportCount * i.reportSize, 0) === 512
      ) || c.children?.some(feature);
    const match = (collections, usage) => collections?.some((c) =>
      (c.usagePage === 0xffff && c.usage === usage && feature(c)) ||
      match(c.children, usage)
    );
    // Some Gen2 interfaces use vendor usage 1. Permit a read-only check
    // there, but reserve all settings writes for verified usage 2 boards.
    return match(d.collections, 2) ? 2 : match(d.collections, 1) ? 1 : 0;
  }
  const compatible = (device) => configurationUsage(device) !== 0;
  // Additional input-only adapters never enter the X68 feature transport.
  const connectable = device => compatible(device) || !!window.WootingHID?.matches(device) || !!window.AulaHID?.matches(device);
  function packet(header, data = [], sumAt = 7) {
    const b = new Uint8Array(64);
    b.set(header);
    b[sumAt] = 255 - (b.subarray(0, sumAt).reduce((x, y) => x + y, 0) & 255);
    b.set(data, sumAt + 1);
    return b;
  }
  function uint16s(data) {
    return Array.from({ length: N }, (_, i) => data[2 * i] | (data[2 * i + 1] << 8));
  }
  function checkShape(s) {
    requireValue(
      supported(s?.firmware) && inside(s.slot, 0, 3),
      'Expected a compatible keyboard profile.',
    );
    requireValue([1, 2, 10].includes(units(s)), 'Unknown keyboard precision.');
    requireValue(RATE.includes(s.rate), 'Unknown USB polling rate.');
    const l = s.light;
    requireValue(
      l &&
        inside(l.effect, 0, 25) &&
        inside(l.bright, 0, 4) &&
        inside(l.speed, 0, 4) &&
        inside(l.option, 0, 15) &&
        typeof l.rainbow === 'boolean' &&
        bytes(l.rgb, 3),
      'Invalid lighting settings.',
    );
    requireValue(vector(s.map, N), 'Incomplete key mappings.');
    for (const key of Object.keys(TABLE))
      requireValue(vector(s[key], N), 'Incomplete ' + key + ' table.');
    for (const key of ['act','rel'])
      requireValue([...KEYS].some(i => editable(i) && s[key][i] > 0), 'Empty '+key+' table.');
    for (let i = 0; i < N; ++i) {
      requireValue(bytes(s.map[i], 4), 'Invalid key mapping.');
      for (const [key, [, lo, hi]] of Object.entries(TABLE)) {
        const factor = key === 'mode' ? 1 : units(s);
        const valid = KEYS.has(i)
          ? inUnits(s[key][i], lo, hi, factor) || (s[key][i] === 0 && unusedPoint(s, key, i))
          : inUnits(s[key][i], 0, key === 'mode' ? 255 : 65535 / factor, factor);
        requireValue(valid, 'Invalid ' + key + ' value at switch ' + i + '.');
      }
    }
  }
  function checkOptional(s) {
    if (s.options != null) requireValue(validOptions(s.options), 'Invalid keyboard options.');
    if (s.sideLight != null) {
      requireValue(window.R68SideLight, 'Side-light support is unavailable.');
      // Validate retained wire bytes before any operation in a multi-setting
      // write plan starts. The pure encoder also checks semantic fields.
      window.R68SideLight.encode(s.sideLight);
    }
    for (const k of optionalFields) {
      const v = s[k];
      if (v == null) continue;
      const row = (r) => vector(r, N) && Array.from(r).every((x) => bytes(x, 4));
      let valid = false;
      if (k === 'layers') valid = vector(v, 3) && Array.from(v).every(row);
      else if (k === 'actions') valid = row(v);
      else if (k === 'top')
        valid =
          /^V[45]/.test(s.firmware) &&
          vector(v, N) &&
          Array.from(v).every((n, i) =>
            inUnits(n, 0, KEYS.has(i) ? Math.min(100, 255 / units(s)) : 255 / units(s), units(s)),
          );
      else if (k === 'dks')
        valid =
          vector(v, N) &&
          Array.from(v).every((n) => inUnits(n, 0, 65535 / units(s), units(s)));
      else valid = bytes(v, N);
      requireValue(valid, 'Invalid ' + k + ' data in this profile.');
    }
  }
  function assertPair(s, i) {
    const other = s.snap?.[i];
    requireValue(
      editable(i) && editable(other) && other !== i && KIND(s, other) === 7 && s.snap[other] === i,
      'Choose two different keys and assign both sides of the pair.',
    );
  }
  function requireModeData(s, kind) {
    if (kind === 2)
      requireValue(s.dks && s.actions && s.layers, 'This keyboard did not return DKS settings.');
    if (kind === 3) requireValue(s.mt && s.layers, 'This keyboard did not return Mod Tap settings.');
    if (kind === 7) requireValue(s.snap, 'This keyboard did not return pair settings.');
  }
  // Mutate an editor snapshot only. No HID access is performed by this helper.
  function setAdvanced(s, i, spec) {
    const kind = spec?.kind;
    requireValue(editable(i) && KINDS.includes(kind), 'Pick a supported key and key mode.');
    const use = (k) => {
      requireValue(
        editable(k) && KINDS.includes(KIND(s, k)) && !equal(s.map[k], [10, 1, 0, 0]),
        'This key has a protected or unknown function.',
      );
      if (KIND(s, k) === 7) requireModeData(s, 7);
    };
    use(i);
    requireModeData(s, kind);
    if (kind === 7) {
      requireValue(i !== spec.partner, 'Choose two different keys.');
      use(spec.partner);
    }
    if (kind === 3) {
      requireValue(
        inside(spec.ms / 10, 1, 255) && simpleMap(spec.hold) && simpleMap(spec.tap),
        'Choose a hold key, a tap key and a hold time in 10 ms steps.',
      );
    }
    if (kind === 2) {
      const unit = s.firmware === 'Preview' ? 2 : units(s);
      requireValue(
        inUnits(spec.first, 10, 320, unit) &&
          inUnits(spec.second, 10, 320, unit) &&
          spec.first < spec.second,
        'Set the first DKS point above the second point.',
      );
      requireValue(
        bytes(spec.actions, 4) &&
          spec.actions.some(Boolean) &&
          Array.isArray(spec.maps) &&
          spec.actions.every((mask, j) => !mask || simpleMap(spec.maps[j])),
        'Choose a key for every enabled DKS action.',
      );
    }
    if (kind === 0 && spec.map) requireValue(simpleMap(spec.map), 'Invalid replacement key.');
    const clear = (index) => {
      const previous = KIND(s, index);
      if (previous === 7) {
        const other = s.snap[index];
        if (editable(other) && KIND(s, other) === 7 && s.snap[other] === index) {
          s.snap[other] = 255;
          s.mode[other] &= 128;
        }
        s.snap[index] = 255;
      }
      if (previous === 2 || previous === 3) s.map[index] = defaultMap(index);
      s.mode[index] &= 128;
      // Removing a special action can reactivate previously unused points.
      if (previous && (!s.act[index] || !s.rel[index])) {
        s.act[index] = 150;
        s.rel[index] = 100;
      }
    };
    clear(i);
    if (kind === 7) {
      const j = spec.partner;
      clear(j);
      s.mode[j] |= 7;
      s.snap[i] = j;
      s.snap[j] = i;
    } else if (kind === 3) {
      s.mt[i] = spec.ms / 10;
      s.map[i] = [...spec.hold];
      s.layers[0][i] = [...spec.tap];
    } else if (kind === 2) {
      s.dks[i] = spec.first;
      s.act[i] = spec.second;
      s.rel[i] = Math.max(5, Math.floor(spec.second - Math.min(50, spec.second / 2)));
      s.actions[i] = [...spec.actions];
      for (const [j, mask] of spec.actions.entries()) {
        if (mask) (j ? s.layers[j - 1] : s.map)[i] = [...spec.maps[j]];
      }
    } else if (kind === 0 && spec.map) s.map[i] = [...spec.map];
    s.mode[i] |= kind;
    return s;
  }

  function checkAdvanced(a, b, known, original) {
    checkOptional(a);
    checkOptional(b);
    for (const k of optionalFields) {
      requireValue(
        (a[k] == null) === (b[k] == null),
        'The keyboard did not return compatible ' + k + ' data.',
      );
    }
    for (let i = 0; i < N; i++) {
      const prev = KIND(a, i),
        next = KIND(b, i);
      const snapChanged = a.snap?.[i] !== b.snap?.[i];
      const timerChanged = a.mt?.[i] !== b.mt?.[i];
      const dksChanged = a.dks?.[i] !== b.dks?.[i] || !sameField(a.actions?.[i], b.actions?.[i]);
      const layerChanged = a.layers?.some((layer, j) => !equal(layer[i], b.layers[j][i]));
      const changed = prev !== next || snapChanged || timerChanged || dksChanged || layerChanged;
      const pointChanged = next === 2 && b.act[i] !== a.act[i];
      if (!changed && !pointChanged && ((next !== 2 && next !== 3) || equal(a.map[i], b.map[i])))
        continue;
      requireValue(
        editable(i) && KINDS.includes(prev) && KINDS.includes(next) && !equal(a.map[i], [10, 1, 0, 0]),
        'Fn, reserved positions and unknown key modes cannot be changed.',
      );
      requireModeData(b, next);
      if (prev === 7 && prev !== next) {
        requireModeData(a, prev);
        const partner = a.snap[i];
        if (editable(partner) && KIND(b, partner) === 7) assertPair(b, partner);
      }
      if (next === 7) {
        assertPair(b, i);
        const oldPartner = a.snap[i];
        if (editable(oldPartner) && KIND(b, oldPartner) === 7) assertPair(b, oldPartner);
      }
      // Removing one action can restore its dormant settings while other
      // switches still differ from the original snapshot.
      const reverting =
        original ||
        known.some(
          (s) =>
            KIND(s, i) === next &&
            s.snap?.[i] === b.snap?.[i] &&
            s.mt?.[i] === b.mt?.[i] &&
            s.dks?.[i] === b.dks?.[i] &&
            sameField(s.actions?.[i], b.actions?.[i]) &&
            sameField(
              s.layers?.map((l) => l[i]),
              b.layers?.map((l) => l[i]),
            ),
        );
      if (snapChanged && next !== 7)
        requireValue(b.snap[i] === 255 || reverting, 'Unpaired keys must clear their partner.');
      if (timerChanged) requireValue(next === 3 || reverting, 'Hold times are only for Mod Tap.');
      if (dksChanged) requireValue(next === 2 || reverting, 'Assign DKS before changing its actions.');
      if (layerChanged) {
        for (let j = 0; j < 3; j++) {
          const row = b.layers[j][i];
          if (equal(row, a.layers[j][i])) continue;
          requireValue(
            reverting || next === 2 || (next === 3 && j === 0),
            'The selected mode does not use this sublayer.',
          );
          requireValue(
            simpleMap(row) || equal(row, EMPTY) || known.some((x) => sameField(x.layers?.[j]?.[i], row)),
            'Unsupported advanced key mapping.',
          );
        }
      }
      if (next === 3)
        requireValue(
          inside(b.mt[i], 1, 255) && simpleMap(b.map[i]) && simpleMap(b.layers[0][i]),
          'Choose both Mod Tap keys and a valid hold time.',
        );
      if (next === 2) {
        const masks = b.actions[i];
        requireValue(
          b.dks[i] >= 10 &&
            b.dks[i] < b.act[i] &&
            b.act[i] <= 320 &&
            masks.some(Boolean) &&
            masks.every((v, j) => !v || simpleMap(j ? b.layers[j - 1][i] : b.map[i])),
          'Check the two DKS points and the key assigned to each active action.',
        );
      }
    }
  }
  function checkChanges(a, b, known, restoring, deviceId) {
    checkShape(a);
    checkShape(b);
    requireValue(a.firmware === b.firmware, 'The firmware versions do not match.');
    requireValue((a.macroReadFormat || 'indexed') === (b.macroReadFormat || 'indexed'),
      'Change the macro read format separately, then read the keyboard again.');
    requireValue(units(a) === units(b), 'The keyboard precision does not match the backup.');
    requireValue(
      defaultMatches(b.map) >= 40,
      'Keep at least 40 factory key assignments to preserve layout detection.',
    );
    requireValue(a.slot === b.slot, 'A different onboard profile is active. Read the keyboard again.');
    const original = restoring || known.some((s) => same(s, b));
    checkAdvanced(a, b, known, original);
    requireValue((a.options == null) === (b.options == null), 'Keyboard options are unavailable.');
    requireValue((a.sideLight == null) === (b.sideLight == null), 'Side lighting is unavailable.');
    requireValue(a.sideLight == null || deviceId === 3650, 'Side lighting is not verified for this revision.');
    if (a.options)
      requireValue(
        a.options.system === b.options.system && a.options.fn === b.options.fn,
        'System and Fn index are protected keyboard options.',
      );
    if (b.options)
      requireValue(
        inside(b.options.stab, 0, 4) || b.options.stab === a.options.stab ||
          known.some(s => s.options?.stab === b.options.stab),
        'Stabilization above 100% can only preserve or restore a value read from this keyboard.',
      );
    window.X68Extras?.validate(a, b, { restore: restoring, known, deviceId });
    for (let i = 0; i < N; ++i) {
      if (a.top?.[i] !== b.top?.[i] || a.switches?.[i] !== b.switches?.[i])
        requireValue(KEYS.has(i), 'The profile would change a reserved switch.');
      if (a.switches?.[i] !== b.switches?.[i])
        requireValue(
          switchSupported(deviceId, b.switches[i]),
          'Unsupported switch type for this keyboard.',
        );
      for (const [key, [, , , lo, hi]] of Object.entries(TABLE)) {
        if (a[key][i] === b[key][i]) continue;
        requireValue(KEYS.has(i), 'The profile would change a reserved switch.');
        requireValue(
          original ||
            inUnits(b[key][i], lo, deviceId === 3650 && ['act','rel'].includes(key) ? Math.min(hi,330) : hi,
              key === 'mode' ? 1 : units(b)) ||
            known.some((s) => s[key][i] === b[key][i]),
          'Setting outside the supported ' + key + ' range.',
        );
      }
      if (a.act[i] !== b.act[i] || a.rel[i] !== b.rel[i]) {
        const lower = Math.min(10, Math.floor(b.act[i] / 2));
        requireValue(
          original ||
            (b.rel[i] >= lower && b.rel[i] < b.act[i]) ||
            known.some((s) => s.act[i] === b.act[i] && s.rel[i] === b.rel[i]),
          'Check the release point for the selected actuation.',
        );
      }
      if (equal(a.map[i], b.map[i])) continue;
      requireValue(
        KEYS.has(i) && i !== 59 && !equal(a.map[i], [10, 1, 0, 0]),
        'Fn and reserved positions cannot be remapped.',
      );
      requireValue(
        X68Device.canMap(b.map[i]) ||
          window.X68Extras?.acceptsMap?.(b.map[i], b, i) ||
          known.some((s) => equal(s.map[i], b.map[i])),
        'Unsupported key mapping. Restore a mapping read from this keyboard.',
      );
    }
    if (!equal(lightValue(a.light), lightValue(b.light))) {
      requireValue(
        original || b.light.effect <= 19 || [23, 24].includes(b.light.effect),
        'Unsupported lighting effect.',
      );
      requireValue(
        original || b.light.effect !== 13 || (!b.light.rainbow && b.light.option === 0),
        'Custom lighting requires the keyboard’s existing colour map.',
      );
      requireValue(
        original || b.light.effect > 19 || b.light.option <= lightOptionLimit(b.light.effect),
        'Unsupported direction for this lighting effect.',
      );
    }
  }
  function edits(a, b) {
    const operations = [];
    const extras = window.X68Extras?.edits(a, b).map((op) => ({ ...op, extra: true })) || [];
    const mapping = [];
    for (const i of KEYS) {
      if (!equal(a.map[i], b.map[i])) mapping.push({ key: 'map', i, layer: 0, value: b.map[i] });
      for (let j = 0; j < (a.layers?.length || 0); j++) {
        if (!equal(a.layers[j][i], b.layers[j][i])) mapping.push({ key: 'layers', i, layer: j + 1 });
      }
    }
    // All travel columns are staged in RAM. Only the final report requests
    // the shared flash commit. A single key edit need not touch another slot.
    for (const key of Object.keys(TABLE)) {
      const changed = [...KEYS].filter((i) => a[key][i] !== b[key][i]);
      if (changed.length) operations.push({ key, changed, values: b[key] });
    }
    for (const key of Object.keys(ADV)) {
      if (!a[key] || key === 'switches') continue;
      const changed = [...KEYS].filter((i) => !sameField(a[key][i], b[key][i]));
      if (changed.length) operations.push({ key, changed, values: b[key] });
    }
    if (operations.length) operations.at(-1).commit = true;
    operations.unshift(...extras, ...mapping);
    // The RY5088 driver commits switch type separately for each position.
    if (a.switches)
      for (const i of KEYS)
        if (a.switches[i] !== b.switches[i])
          operations.push({ key: 'switches', changed: [i], values: b.switches, commit: true });
    if (!equal(optionBytes(a.options), optionBytes(b.options))) operations.push({ key: 'options' });
    if (!equal(lightValue(a.light), lightValue(b.light))) operations.push({ key: 'light' });
    if (!sameSide(a.sideLight, b.sideLight)) operations.push({ key: 'sideLight' });
    if (a.rate !== b.rate) operations.push({ key: 'rate' });
    return operations;
  }

  class X68Device {
    #tail = Promise.resolve();
    #queued = 0;
    #macroReadFormat = 'indexed';
    #macroReadFormatRemembered = true;
    #firmware = '';
    #deviceId = null;
    #board = null;
    #rgb = null;
    #travelFactor = null;
    #slots = null;
    #known = [];
    #latest = null;
    #closing = false;
    #timedOut = false;
    constructor(device) {
      requireValue(compatible(device), 'Expected a supported Attack Shark configuration interface.');
      Object.defineProperty(this, 'device', { value: device });
    }
    get name() {
      return this.device.productName?.trim() || 'Attack Shark ' + (this.#board?.name || 'keyboard');
    }
    get firmware() {
      return this.#firmware;
    }
    get deviceId() {
      return this.#deviceId;
    }
    get macroReadFormat() {
      return plainX68(this.#deviceId) && this.#firmware === 'V504' && this.#board?.writable
        ? this.#macroReadFormat : null;
    }
    get macroReadFormatRemembered() {
      return this.#macroReadFormatRemembered;
    }
    #macroReadPreferenceKey() {
      return 'opentility.macro-read-format.v1.' +
        [this.device.vendorId, this.device.productId, this.#deviceId, this.#firmware].join('.');
    }
    async setMacroReadFormat(format) {
      requireValue(this.macroReadFormat !== null && ['indexed', 'block'].includes(format),
        'Macro read format is only selectable for X68 HE V504.');
      requireValue(this.#queued === 0, 'Wait for the current keyboard operation to finish.');
      return this.#queue(async () => {
        const previous = this.#macroReadFormat;
        this.#macroReadFormat = format;
        this.#latest = null;
        this.#known = [];
        try {
          // Always reload all slots with one consistent addressing scheme.
          // This is read-only and does not assign or send a macro.
          const fresh = await this.#read();
          requireValue(fresh.macros?.length === 8, 'The keyboard did not return all macro slots.');
          // Remember only an explicit, completed whole-table read. This is a
          // user preference for this model/firmware, not an inferred address.
          try {
            localStorage.setItem(this.#macroReadPreferenceKey(), format);
            this.#macroReadFormatRemembered = true;
          } catch {
            this.#macroReadFormatRemembered = false;
          }
          return fresh;
        } catch (error) {
          this.#macroReadFormat = previous;
          this.#latest = null;
          this.#known = [];
          throw error;
        }
      });
    }
    get board() {
      return this.#board;
    }
    get rgbLight() {
      return this.#closing || this.#timedOut || !this.device.opened ? null : this.#rgb?.current ?? null;
    }
    get rgbEffects() {
      return this.rgbLight ? this.#rgb.effects : [];
    }
    get rgbUndo() {
      return !!this.rgbLight && this.#rgb.canUndo;
    }
    #editLight(job) {
      const session = this.#rgb;
      return this.#queue(() => {
        requireValue(session && session === this.#rgb && this.rgbLight,
          'No verified RGB session. Check the keyboard again.');
        return job(session);
      });
    }
    applyRGB(light) {
      const copy = structuredClone(light);
      return this.#editLight(session => session.apply(copy));
    }
    undoRGB() {
      return this.#editLight(session => session.undo());
    }
    static canMap(row) {
      // A zero entry disables the base key. On Fn it uses the base mapping.
      // DKS and Mod Tap require a real action, checked by simpleMap instead.
      return simpleMap(row) || (bytes(row, 4) && equal(row, EMPTY));
    }
    static setAdvanced(snapshot, i, spec) {
      return setAdvanced(snapshot, i, spec);
    }
    static usbIssue() {
      if (window.isSecureContext === false)
        return 'USB requires a secure page. Open Opentility over HTTPS or on localhost.';
      const policy = window.document?.permissionsPolicy || window.document?.featurePolicy;
      if (policy?.features?.().includes('hid') !== false && policy?.allowsFeature?.('hid') === false)
        return 'This page blocks USB HID access. Open Opentility directly in a Chrome or Edge tab, outside the embedded preview.';
      if (!navigator.hid?.requestDevice)
        return 'This browser cannot open USB keyboards. Use desktop Chrome or Edge for WebHID.';
      return '';
    }
    static async #open(device) {
      if (window.AulaHID?.matches(device)) return window.AulaHID.open(device);
      if (window.WootingHID?.matches(device)) return window.WootingHID.open(device);
      const d = new X68Device(device);
      if (!device.opened) {
        const opening = device.open();
        try {
          await d.#io(opening);
        } catch (error) {
          // A late resolution must not leave a device locked to this tab.
          if (d.#timedOut) opening.then(() => d.close()).catch(() => {});
          throw error;
        }
      }
      return d;
    }
    static accepts(device) { return connectable(device); }
    static filters(extension = null) {
      return [...registry.chooserFilters, ...(window.WootingHID?.filters || []), ...(window.AulaHID?.filters || []), ...(extension?.filters || [])];
    }
    static async choose(prepare = null, waitForChoice = null, extension = null, requested = null) {
      const issue = X68Device.usbIssue();
      requireValue(!issue, issue);
      // No awaits before requestDevice. The chooser requires a user gesture.
      const request = requested || navigator.hid.requestDevice({ filters:X68Device.filters(extension) });
      // WebHID cannot dismiss a native picker. If the user cancels inside the
      // editor, drop its eventual result before inspecting or opening a device.
      const devices = await (waitForChoice ? waitForChoice(request) : request);
      if (!devices.length) throw new DOMException('No keyboard selected.', 'AbortError');
      const matches = devices.filter(connectable).sort((a, b) => configurationUsage(b) - configurationUsage(a));
      if (!matches.length && extension) return extension.choose(devices);
      requireValue(matches.length, 'No supported 64-byte configuration interface or Wooting analog input was exposed by this device.');
      // A user selection can return several interfaces. Try the verified
      // candidates in order and release each failed one before moving on.
      let lastError;
      for (const device of matches) {
        let d;
        try {
          d = await X68Device.#open(device);
          if (prepare) await prepare(d);
          if (d.normalized && extension?.addLighting) await extension.addLighting(d, devices);
          return d;
        } catch (error) {
          lastError = error;
          if (d) await d.close().catch(() => {});
        }
      }
      if (extension && devices.some(extension.matches)) return extension.choose(devices);
      throw lastError;
    }
    static async paired() {
      if (!navigator.hid?.getDevices) return null;
      const matches = (await navigator.hid.getDevices()).filter(connectable);
      if (matches.length !== 1) return null;
      return X68Device.#open(matches[0]);
    }
    #queue(task) {
      if (this.#closing) return Promise.reject(new Error('Keyboard disconnected.'));
      ++this.#queued;
      const next = this.#tail.then(() => {
        requireValue(!this.#timedOut && this.device.opened, 'Keyboard unavailable. Connect again.');
        return task();
      }).finally(() => { --this.#queued; });
      this.#tail = next.catch(() => {});
      return next;
    }
    close() {
      this.#closing = true;
      return this.#tail.then(async () => {
        if (this.device.opened) await this.device.close();
      });
    }
    async #io(promise) {
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          this.#timedOut = true;
          reject(new Error('The keyboard stopped responding. Unplug and reconnect it.'));
        }, 5000);
      });
      try {
        return await Promise.race([promise, timeout]);
      } finally {
        clearTimeout(timer);
      }
    }
    async #send(report, delay, pacer = null) {
      requireValue(!this.#timedOut && this.device.opened, 'Keyboard unavailable. Connect again.');
      if (report[0] < 0x80) {
        this.#requireEditor();
        requireValue(this.#slots && !this.#rgb && configurationUsage(this.device) === 2,
          'Read a supported keyboard before applying changes.');
      }
      await this.#io(this.device.sendFeatureReport(0, report));
      if (pacer) {
        try {
          await pacer(delay);
        } catch (error) {
          // Stopping controller output can cancel a pacing request between
          // SET and GET. Drain this page before releasing the shared HID queue.
          if (this.device.opened) await this.#io(this.device.receiveFeatureReport(0)).catch(() => {});
          throw error;
        }
      } else await pause(delay);
    }
    async #transfer(header, delay = 8, pacer = null) {
      await this.#send(packet(header), delay, pacer);
      const v = await this.#io(this.device.receiveFeatureReport(0));
      const data = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      if (data.length === 65 && data[0] === 0) return data.slice(1);
      requireValue(
        data.length === 64,
        'Unexpected report length. Close other keyboard software and reconnect.',
      );
      return data;
    }
    async #query(command) {
      const request = packet([command]);
      let echoes = 0;
      for (let i = 0; i < 3; ++i) {
        const reply = await this.#transfer([command], 12 + 10 * i);
        if (reply[0] !== command) continue;
        if (!equal(reply, request)) return reply;
        ++echoes;
      }
      // R68 V502 may fill an all-off KBOPTION response in the GET buffer,
      // retaining the request checksum. GET 0x89 has no parameter fields in
      // the manufacturer driver. Challenge every result field twice: only a
      // fresh reply that overwrites all five markers and retains that exact
      // request's checksum can establish the zero-valued settings.
      if (echoes === 3 && command === 0x89 && this.#deviceId === 3650 &&
          supported(this.#firmware) && configurationUsage(this.device) === 2) {
        let verified;
        for (const marker of [0xff, 0xfe]) {
          const header = [command, marker, marker, marker, marker, marker];
          const expected = packet(header);
          expected.fill(0, 1, 6);
          verified = await this.#transfer(header, 22);
          requireValue(equal(verified, expected), 'Could not verify zero keyboard options.');
        }
        return verified;
      }
      // A controller that fills the GET response in place can leave the
      // request checksum intact for slot 0 or rate index 0 (8 kHz). Accept
      // that case only if two distinct GETs overwrite the result byte with
      // zero and retain their own checksums. A true echo fails both tests.
      if (echoes === 3 && (command === 0x84 || command === 0x83) &&
          wired66(this.#deviceId) && supported(this.#firmware) &&
          configurationUsage(this.device) === 2) {
        const index = command === 0x84 ? 1 : 2;
        let verified;
        for (const marker of [0xff, 0xfe]) {
          const header = index === 1 ? [command, marker] : [command, 0, marker];
          const expected = packet(header);
          expected[index] = 0;
          verified = await this.#transfer(header, 22);
          requireValue(equal(verified, expected),
            'Could not verify zero ' + (index === 1 ? 'profile slot' : 'polling rate index') + '.');
        }
        return verified;
      }
      throw new Error('Unexpected keyboard reply. Close other keyboard software and reconnect.');
    }
    async #slot() {
      const slot = (await this.#query(0x84))[1];
      requireValue(inside(slot, 0, 3), 'The keyboard reported an unknown onboard slot.');
      return slot;
    }
    async #options() {
      const a = await this.#query(0x89);
      const b = await this.#query(0x89);
      if (equal(a, packet([0x89])) || !equal(a.subarray(1, 6), b.subarray(1, 6))) return null;
      const [, system, fn, anti, stab, swap] = a;
      const options = { system, fn, anti, stab, swap };
      return validOptions(options) ? options : null;
    }
    // Reads return 64 raw bytes per page. Writes have a separate 8-byte header.
    async #pages(header, count, delay = 6, suffix = []) {
      const all = new Uint8Array(64 * count);
      for (let p = 0; p < count; p++)
        all.set(await this.#transfer([...header, p, ...suffix], delay), 64 * p);
      return all;
    }
    async #stable(header, count, decode, valid, suffix = []) {
      const label = (header[0] === 0xe5 ?
        Object.keys(TABLE).find(k => TABLE[k][0] === header[1]) || 'switch data' :
        header[0] === 0x8a ? 'keymap' : 'settings') +
        ' (0x' + header[0].toString(16).toUpperCase() + '/' + header[1] + ')';
      let invalid = false;
      for (let attempt = 0; attempt < 3; ++attempt) {
        let previous;
        for (let i = 0; i < 4; ++i) {
          const raw = await this.#pages(header, count, 6, suffix);
          if (previous && equal(previous, raw)) {
            // Some unsupported bulk queries return their own request bytes.
            const echoed = Array.from({ length: count }, (_, p) => p).every((p) =>
              equal(raw.subarray(64 * p, 64 * p + 64), packet([...header, p, ...suffix])),
            );
            requireValue(!echoed, 'The keyboard echoed the ' + label + ' request.');
            const result = decode(raw);
            if (valid(result)) return result;
            invalid = true;
            break;
          }
          previous = raw;
        }
        await pause(300);
      }
      throw new Error((invalid ? 'Invalid values in ' : 'Inconsistent keyboard data in ') +
        label + '. Close the Attack Shark driver and try again.');
    }
    #adapter(slots) {
      return {
        deviceId: this.#deviceId,
        macroReadFormat: this.#macroReadFormat,
        slots: [...slots],
        keys: [...KEYS],
        packet,
        pause,
        send: (report, delay = 80) => this.#send(report, delay),
        transfer: (header, delay = 8) => this.#transfer(header, delay),
        stable: (header, count, decode = (raw) => raw, valid = () => true) =>
          this.#stable(header, count, decode, valid),
        pages: (header, count, delay = 8) => this.#pages(header, count, delay),
      };
    }
    // RY5088 reports the travel precision on recent firmware. Earlier USB
    // models use the radio revision when present, then the USB revision.
    async #precision(board, version) {
      const feature = await this.#optional(() => this.#transfer([0xe6], 12));
      if (feature?.[1] === 0xaa) {
        const check = await this.#transfer([0xe6], 12);
        requireValue(
          equal(feature.subarray(0, 4), check.subarray(0, 4)) && feature[2] <= 2,
          'Inconsistent keyboard precision. Reconnect and try again.',
        );
        return [1, 2, 10][feature[2]];
      }
      requireValue(board.id !== 4456, 'This X83 HE did not report its sensor precision.');
      let legacy = version;
      if (board.pid === 0x502f || board.pid === 0x5030) {
        const radio = await this.#optional(() => this.#query(0x80));
        if (radio) legacy = radio[1] | (radio[2] << 8) || version;
      }
      requireValue(inside(legacy, 0x300, 0x5ff), 'Unknown legacy sensor precision for this keyboard.');
      // X65 Ultra keeps the 0.01 mm step with V5 firmware.
      return legacy >= 0x500 && board.id !== 4328 ? 2 : 1;
    }
    #requireEditor() {
      requireValue(
        this.#board?.writable && !this.#rgb,
        'These onboard settings are read-only. Check the keyboard again or use its manufacturer software.',
      );
    }
    async #identity() {
      try {
        return await this.#checkedIdentity();
      } catch (error) {
        // A failed identity check invalidates both editors. Never treat it as
        // an optional table failure and silently fall back to lighting.
        this.#slots = this.#latest = this.#rgb = null;
        const stale = new Error(error.message);
        stale.stale = true;
        throw stale;
      }
    }
    async #checkedIdentity() {
      const version = await this.#query(0x8f);
      const repeat = await this.#query(0x8f);
      const id = new DataView(version.buffer, version.byteOffset, 64).getUint32(1, true);
      const firmware = 'V' + (version[7] | (version[8] << 8)).toString(16).toUpperCase();
      requireValue(
        equal(version.subarray(1, 5), repeat.subarray(1, 5)) &&
          equal(version.subarray(7, 9), repeat.subarray(7, 9)),
        'Inconsistent keyboard identity. Reconnect and try again.',
      );
      requireValue(
        !this.#board || (id === this.#deviceId && firmware === this.#firmware &&
          this.#board.vid === this.device.vendorId && this.#board.pid === this.device.productId),
        'The keyboard identity changed. Connect again.',
      );
      const model = registry.forDevice(id, this.device);
      const hex = value => value.toString(16).toUpperCase().padStart(4, '0');
      requireValue(
        model,
        (registry.byId[id]?.name || 'Keyboard') + ' (device ' + id + ', ' + firmware +
          ') is not verified on USB ' + hex(this.device.vendorId) + ':' + hex(this.device.productId) +
          '. Reconnect in wired mode. Include these IDs when reporting this connection issue.',
      );
      if (!this.#board) {
        const revision = version[7] | (version[8] << 8);
        requireValue(inside(revision, 0x300, 0xfffe), 'Unsupported keyboard firmware ' + firmware + '.');
        this.#travelFactor = await this.#precision(model, revision);
        this.#deviceId = id;
        this.#firmware = firmware;
        // The R68 uses the same RY5088 settings protocol and later modifier
        // matrix. A reported 0.001 mm resolution uses ten counts per app unit.
        // Radio versions on Pro remain gated by their established scale.
        const writable = model.writable && configurationUsage(this.device) === 2 &&
          supported(firmware) && (this.#travelFactor === scale(firmware) ||
            (plainX68(id) && [1, 2].includes(this.#travelFactor)) ||
            (id === 3650 && [1, 2, 10].includes(this.#travelFactor)));
        this.#board = writable === model.writable ? model : Object.freeze({ ...model, writable });
        if (this.macroReadFormat !== null) {
          // Compatibility readback was confirmed on plain X68 HE V504.
          // Other revisions keep their existing addressing. An explicit
          // Standard selection always takes precedence over this default.
          this.#macroReadFormat = 'block';
          try {
            const preferred = localStorage.getItem(this.#macroReadPreferenceKey());
            if (['indexed', 'block'].includes(preferred)) this.#macroReadFormat = preferred;
          } catch { /* The V504 compatibility default also works without storage. */ }
        }
      }
      else if (this.#board.writable && (id === 3650 || this.#travelFactor !== scale(firmware))) {
        // An override must still be explicitly reported at each preflight.
        const precision = await this.#precision(model, version[7] | (version[8] << 8));
        requireValue(precision === this.#travelFactor, 'The keyboard precision changed. Reconnect.');
      }
      return { id, firmware };
    }
    identify() {
      return this.#queue(async () => {
        await this.#identity();
        return this.#board;
      });
    }
    // Independent of sensor precision or travel. Refuse this path whenever
    // the full editor owns a snapshot or the interface cannot be verified.
    async #inspectLight() {
      if (!window.AttackRGB?.supports(this.#deviceId) || this.#latest || this.#slots ||
          configurationUsage(this.device) !== 2 || !supported(this.#firmware)) return null;
      return window.AttackRGB.open({
        board:this.#board, firmware:this.#firmware, device:this.device, usage:2,
        identify:() => this.#identity(), slot:() => this.#slot(), query:() => this.#query(0x87),
        send:async fields => {
          // This isolated path can only write a single primary LED parameter.
          // The general #send gate remains closed to every other SET command.
          requireValue(!this.#closing && !this.#timedOut && this.device.opened &&
            configurationUsage(this.device) === 2 && this.#rgb?.current && supported(this.#firmware) &&
            !this.#slots && !this.#latest &&
            window.AttackRGB.supports(this.#deviceId) && bytes(fields, 7),
            'RGB device unavailable. Connect again.');
          await this.#io(this.device.sendFeatureReport(0, packet([0x07, ...fields], [], 8)));
          await pause(100);
        },
      });
    }
    travelAvailable = false;
    readIssue = '';
    inspect(progress = () => {}) {
      return this.#queue(async () => {
        this.travelAvailable = false;
        this.readIssue = '';
        this.#rgb = null;
        this.#latest = null;
        progress('Checking keyboard identity…');
        await this.#identity();
        let snapshot = null;
        if (!this.#board.writable) {
          this.readIssue=configurationUsage(this.device)!==2 ?
            'This interface exposes travel only. Disconnect and choose the configuration interface in wired mode.' :
            !supported(this.#firmware) ? 'Firmware '+this.#firmware+' is outside the verified V3–V5 editor range.' :
            registry.byId[this.#deviceId]?.writable ?
              'The sensor precision differs from the editor for this firmware. Key travel settings are locked.' :
              'This revision uses a different key matrix. Only independently verified settings are available.';
        }
        if (this.#board.writable) {
          progress('Reading onboard settings and optional features…');
          try {
            snapshot = await this.#read();
          } catch (error) {
            this.#slots = this.#latest = null;
            if (error.stale || this.#timedOut || !this.device.opened ||
                /onboard profile switched|modifier layout changed/i.test(error.message)) throw error;
            // A missing optional table or incompatible matrix can leave
            // independently checked travel and global lighting available.
            this.readIssue = error.message;
            await this.#identity();
          }
        }
        progress('Checking live key travel…');
        try {
          await this.#travelFrame(null);
          this.travelAvailable = true;
        } catch (error) {
          if (!this.device.opened || this.#timedOut) throw error;
          this.readIssue = [this.readIssue, 'Live key travel unavailable.', error.message].filter(Boolean).join(' ');
        }
        if (!snapshot) {
          progress('Checking RGB settings…');
          this.#rgb = await this.#optional(async () => {
            try { return await this.#inspectLight(); }
            catch (error) { this.readIssue += ' Lighting check failed. ' + error.message; throw error; }
          });
        }
        if (!snapshot && !this.travelAvailable && !this.#rgb) throw new Error(this.readIssue);
        requireValue(this.device.opened, 'Keyboard disconnected during setup.');
        return snapshot;
      });
    }
    async #optional(fetch) {
      try {
        return await fetch();
      } catch (error) {
        if (error.stale || !this.device.opened || this.#timedOut) throw error;
        return null;
      }
    }
    async #keymap(slot, layer = 0) {
      return this.#stable(
        [0x8a, slot, 255],
        8,
        (raw) => Array.from({ length: N }, (_, i) => Array.from(raw.subarray(i * 4, i * 4 + 4))),
        (rows) =>
          layer ? !rows.every((row) => row.every((v) => v === 255)) : defaultMatches(rows) >= 36,
        [layer],
      );
    }
    async #read(reference, operations) {
      const { id, firmware } = await this.#identity();
      this.#requireEditor();
      const slot = await this.#slot();
      const partial =
        reference &&
        operations &&
        reference.slot === slot &&
        reference.firmware === firmware &&
        this.#slots;
      const s = partial ? structuredClone(reference) : { firmware, slot, precision: this.#travelFactor };
      if (this.macroReadFormat !== null) s.macroReadFormat = this.#macroReadFormat;
      const touched = new Set(operations?.map((op) => op.key));
      const needs = (...keys) => !partial || keys.some((k) => touched.has(k));
      const advanced = needs('mode', 'snap', 'dks', 'mt', 'actions', 'layers');
      let slots = this.#slots;
      if (advanced || needs('map', 'fn')) {
        const wireMap = await this.#keymap(slot);
        slots = slotsFor(id, wireMap);
        requireValue(
          !this.#slots || equal(this.#slots, slots),
          'The modifier layout changed. Reconnect the keyboard.',
        );
        s.map = slots.map((i) => wireMap[i]);
        requireValue(
          defaultMatches(s.map) >= 40,
          'Could not verify the 66-key layout. At least 40 factory assignments are needed.',
        );
      }
      const factor = this.#travelFactor;
      if (needs('top'))
        s.top = firmware.startsWith('V3')
          ? null
          : await this.#optional(() =>
              this.#stable(
                [0xe5, ADV.top, 1],
                2,
                (raw) => slots.map((i) => raw[i] / factor),
                (values) => [...KEYS].every((i) => values[i] <= 100),
              ),
            );
      if (needs('switches'))
        s.switches = await this.#optional(() =>
          this.#stable(
            [0xe5, ADV.switches, 1],
            2,
            (raw) => slots.map((i) => raw[i]),
            (values) => [...KEYS].every((i) => switchSupported(id, values[i])),
          ),
        );
      if (needs('options')) s.options = await this.#optional(() => this.#options());
      for (const [key, [op, lo, hi]] of Object.entries(TABLE)) {
        // Keep release/actuation and RT mode/sensitivity dependencies together.
        const linked =
          key === 'act' || key === 'rel'
            ? needs('act', 'rel', 'dks')
            : key === 'press' || key === 'lift'
              ? needs('mode', 'press', 'lift')
              : key === 'mode'
                ? needs('act', 'rel', 'press', 'lift', 'map')
                : false;
        if (!linked && !advanced && !needs(key)) continue;
        const mode = key === 'mode';
        s[key] = await this.#stable(
          [0xe5, op, 1],
          mode ? 2 : 4,
          (raw) => {
            const data = mode ? raw : uint16s(raw);
            return slots.map((i) => (mode ? data[i] : data[i] / factor));
          },
          // Cross-check zero sentinels against mode in checkShape once all
          // columns have arrived. Never accept out-of-range active settings.
          (values) => [...KEYS].every((i) => inUnits(values[i], lo, hi, mode ? 1 : factor) ||
            (wired66(id) && values[i] === 0)),
        );
      }
      const wanted = operations?.find((op) => op.key === 'mode')?.values;
      const uses = (kind) =>
        [...KEYS].some((i) => KIND(s, i) === kind || (wanted && (wanted[i] & 127) === kind));
      const dksActive = uses(2);
      const mtActive = uses(3);
      const useDks = needs('dks', 'actions') || (dksActive && needs('act', 'map', 'layers', 'mode'));
      const useMt = needs('mt') || (mtActive && needs('map', 'layers', 'mode'));
      const needLayers = useDks || useMt || needs('layers');
      if (needs('snap', 'mode')) {
        const fromWire = [];
        slots.forEach((position, index) => {
          fromWire[position] = index;
        });
        s.snap = await this.#optional(() =>
          this.#stable(
            [0xe5, 9, 1],
            2,
            (raw) => slots.map((i) => (raw[i] < N ? fromWire[raw[i]] : raw[i])),
            (values) => [...KEYS].every((i) => values[i] < N || values[i] === 255),
          ),
        );
      }
      if (useMt)
        s.mt = await this.#optional(() =>
          this.#stable(
            [0xe5, 5, 1],
            2,
            (raw) => slots.map((i) => raw[i]),
            (values) => !values.every((v) => v === 255),
          ),
        );
      if (useDks) {
        s.dks = await this.#optional(() =>
          this.#stable(
            [0xe5, 4, 1],
            4,
            (raw) => {
              const points = uint16s(raw);
              return slots.map((i) => points[i] / factor);
            },
            (values) => [...KEYS].every((i) => values[i] <= 410),
          ),
        );
        // Sub-op 10 returns four blocks of 128 bytes, not interleaved tuples.
        s.actions = await this.#optional(() =>
          this.#stable(
            [0xe5, 10, 1],
            8,
            (raw) => slots.map((i) => [0, 1, 2, 3].map((layer) => raw[layer * N + i])),
            (rows) => !rows.every((row) => row.every((v) => v === 255)),
          ),
        );
      }
      if (needLayers)
        s.layers = await this.#optional(async () => {
          const layers = [];
          for (let layer = 1; layer <= 3; layer++) {
            const wire = await this.#keymap(slot, layer);
            layers.push(slots.map((i) => wire[i]));
          }
          // Some revisions ignore the sub-layer byte. Avoid readdressing the base map.
          if (layers.every((rows) => sameField(rows, s.map))) return null;
          return layers;
        });
      s.rate = RATE[(await this.#query(0x83))[2]];
      const led = await this.#query(0x87);
      const ledAgain = await this.#query(0x87);
      requireValue(equal(led.slice(1, 8), ledAgain.slice(1, 8)),
        'Keyboard lighting changed while reading. Close other lighting software and read it again.');
      const flag = led[4] & 15,
        music = led[1] === 20 || led[1] === 22;
      requireValue(flag <= 8, 'Unknown keyboard colour mode. Read the keyboard again.');
      const fixed = led[1] !== 13 && led[1] !== 21 && !music && led[1] <= 24 && flag < 7;
      s.light = {
        effect: led[1],
        speed: 4 - led[2],
        bright: led[3],
        rainbow: flag === (music ? 0 : 8),
        option: led[4] >> 4,
        rgb: fixed ? ledPalette[flag].slice() : normalizeLED([led[5], led[6], led[7]]),
      };
      if (needs('sideLight')) {
        s.sideLight = null;
        if (id === 3650 && window.R68SideLight) {
          try {
            s.sideLight = await window.R68SideLight.read(this.#adapter(slots));
          } catch (error) {
            // A failed optional initial read only disables side lighting.
            // Verification must never silently reuse the preceding value.
            if (partial) throw error;
          }
        }
      }
      if (window.X68Extras)
        await window.X68Extras.read(
          this.#adapter(slots),
          s,
          partial ? reference : undefined,
          partial ? operations : undefined,
        );
      if (s.slot !== (await this.#slot())) {
        const error = Error('Onboard profile switched during the read. Try again.');
        error.stale = true;
        throw error;
      }
      checkShape(s);
      checkOptional(s);
      this.#slots = slots;
      if (id === 2902 && slots[59] !== this.#board.codes.Fn) {
        // Some early 2902 units route the modifiers like the 2270.
        this.#board = Object.freeze({ ...this.#board, codes: registry.byId[2270].codes });
      }
      this.#latest = structuredClone(s);
      if (!this.#known.some((other) => same(other, s))) {
        this.#known.push(this.#latest);
        if (this.#known.length > 24) this.#known.splice(1, 1);
      }
      return s;
    }
    read() {
      return this.#queue(() => this.#read());
    }
    switchSlot(n) {
      return this.#queue(async () => {
        if (this.#board) this.#requireEditor();
        requireValue(this.#slots && this.#latest, 'Read a supported keyboard first.');
        requireValue(inside(n, 0, 3), 'Choose an onboard slot from 1 to 4.');
        await this.#identity();
        const current = await this.#slot();
        requireValue(current === this.#latest.slot, 'The active slot changed. Read the keyboard again.');
        if (n !== current) {
          this.#latest = null;
          await this.#send(packet([4, n]), 850);
          requireValue(
            (await this.#slot()) === n,
            'The keyboard did not confirm the slot change. Read it again.',
          );
        }
        const fresh = await this.#read();
        requireValue(fresh.slot === n, 'The active slot changed during the read.');
        return fresh;
      });
    }
    async #travelFrame(pacer) {
      requireValue(this.#board, 'Identify the keyboard first.');
      const frame = new Uint8Array(256);
      for (const delay of [2, 4, 8]) {
        let echoed = false;
        for (let page = 0; page < 4; page++) {
          const header = [0xe5, 254, 1, page];
          const raw = await this.#transfer(header, delay, pacer);
          if (equal(raw.subarray(0, 4), header)) {
            echoed = true;
            break;
          }
          frame.set(raw, 64 * page);
        }
        if (echoed) continue;
        const values = uint16s(frame).map((v) => v / this.#travelFactor);
        if (Object.values(this.#board.codes).every((index) => values[index] <= 420)) return values;
      }
      throw new Error('No valid travel data. Use wired USB and close other keyboard software.');
    }
    travelByCode(pacer = null) {
      return this.#queue(async () => {
        const values = await this.#travelFrame(pacer);
        return Object.fromEntries(
          Object.entries(this.#board.codes).map(([key, index]) => [key, values[index]]),
        );
      });
    }
    travel() {
      return this.#queue(async () => {
        requireValue(this.#slots, 'Read the keyboard first.');
        const values = await this.#travelFrame(null);
        return this.#slots.map((index) => values[index]);
      });
    }
    async #write(opInfo, target) {
      const { key, values, i, layer, changed, commit = false } = opInfo;
      if (opInfo.extra) {
        await window.X68Extras.write(this.#adapter(this.#slots), opInfo, target);
      } else if (key === 'map' || key === 'layers') {
        const row = layer ? target.layers[layer - 1][i] : target.map[i];
        await this.#send(packet([0x0a, target.slot, this.#slots[i], 0, 0, 1, layer], row), 100);
      } else if (Object.hasOwn(ADV, key)) {
        const op = key === 'actions' ? 8 : ADV[key];
        for (const [j, index] of changed.entries()) {
          const finish = Number(commit && j === changed.length - 1);
          let value = values[index];
          if (key === 'snap' && value < N) value = this.#slots[value];
          if (key === 'dks' || key === 'top') value = wireUnits(value, this.#travelFactor);
          const bytes = key === 'actions' ? value : key === 'dks' ? [value & 255, value >> 8] : [value];
          await this.#send(packet([0x65, op, 0, this.#slots[index], finish], bytes), 45);
        }
        if (commit) await pause(500);
      } else if (key === 'options') {
        await this.#send(packet([0x09, ...optionBytes(target.options)]), 100);
      } else if (key === 'light') {
        const l = target.light;
        const mode = [20, 22].includes(l.effect) ? (l.rainbow ? 0 : 4) : l.rainbow ? 8 : 7;
        const flags = l.effect === 21 ? 0 : (l.option << 4) | (l.effect === 13 ? 0 : mode);
        const color = equal(l.rgb, [255, 255, 255]) ? ledWhite : l.rgb;
        await this.#send(packet([7, l.effect, 4 - l.speed, l.bright, flags, ...color], [], 8), 100);
      } else if (key === 'rate') {
        await this.#transfer([3, 0, RATE.indexOf(target.rate)], 500);
      } else if (key === 'sideLight') {
        requireValue(this.#deviceId === 3650 && target.sideLight && window.R68SideLight,
          'Side lighting is unavailable. Read the keyboard again.');
        await window.R68SideLight.write(this.#adapter(this.#slots), target.sideLight);
      } else {
        const op = TABLE[key][0],
          width = key === 'mode' ? 1 : 2;
        const value = (index) => wireUnits(values[index], width === 1 ? 1 : this.#travelFactor);
        if (changed.length <= Math.ceil((N * width) / 56)) {
          for (const [j, index] of changed.entries()) {
            const finish = Number(commit && j === changed.length - 1);
            const v = value(index);
            await this.#send(packet([0x65, op, 0, this.#slots[index], finish], [v & 255, v >> 8]), 45);
          }
        } else {
          const data = new Uint8Array(N * width);
          this.#slots.forEach((slot, index) => {
            const v = value(index);
            data[slot * width] = v & 255;
            if (width === 2) data[slot * width + 1] = v >> 8;
          });
          for (let pos = 0; pos < data.length; pos += 56) {
            const finish = Number(commit && pos + 56 >= data.length);
            const header = [0x65, op, 1, pos / 56, finish];
            await this.#send(packet(header, data.slice(pos, pos + 56)), 60);
          }
        }
        if (commit) await pause(500);
      }
    }
    async apply(before, after, progress = () => {}, { restore = false, live = false } = {}) {
      const a = structuredClone(before),
        b = structuredClone(after);
      const status = (text) => {
        try {
          progress(text);
        } catch {
          /* UI cannot interrupt a write. */
        }
      };
      return this.#queue(async () => {
        if (this.#board) this.#requireEditor();
        requireValue(this.#slots, 'Read a supported keyboard before applying changes.');
        requireValue(units(a) === this.#travelFactor && units(b) === this.#travelFactor,
          'This backup uses a different keyboard precision.');
        // A v1 backup predates the optional settings. Preserve those columns.
        if (restore) {
          // Read addressing belongs to this connection, never to a backup.
          if (a.macroReadFormat) b.macroReadFormat = a.macroReadFormat;
          else delete b.macroReadFormat;
        }
        if (restore)
          for (const key of [...optionalFields, 'options', 'macros', 'fn', 'colors', 'sideLight']) {
            if (!Object.hasOwn(b, key) && Object.hasOwn(a, key)) b[key] = structuredClone(a[key]);
          }
        checkChanges(
          a,
          b,
          this.#known.filter((s) => s.slot === a.slot),
          restore === true,
          this.#deviceId,
        );
        const plan = edits(a, b);
        status('Checking keyboard…');
        const partial = Boolean(
          live &&
            !restore &&
            plan.length &&
            !plan.some((op) => op.key === 'switches') &&
            this.#latest &&
            same(a, this.#latest),
        );
        const fresh = partial ? await this.#read(a, plan) : await this.#read();
        requireValue(
          same(a, fresh),
          'Settings changed on the keyboard. Read it again before applying changes.',
        );
        if (!plan.length) return fresh;
        try {
          for (let i = 0; i < plan.length; ++i) {
            status('Saving changes ' + (i + 1) + ' of ' + plan.length + '…');
            await this.#write(plan[i], b);
          }
          if (!plan.at(-1).commit && plan.at(-1).key !== 'rate') await pause(400);
          status('Verifying keyboard…');
          const result = partial ? await this.#read(a, plan) : await this.#read();
          requireValue(same(result, b), 'The keyboard did not confirm all settings.');
          return result;
        } catch (err) {
          this.#latest = null;
          const failure = new Error(
            err.message + ' Changes may be partial. Read the keyboard again and check your backup.',
          );
          if (err.code === 'macro_verification_failed' && err.macroVerification) {
            failure.code = err.code;
            failure.macroVerification = structuredClone(err.macroVerification);
          }
          throw failure;
        }
      });
    }
  }
  window.X68Device = X68Device;
})();
