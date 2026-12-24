// Independent RY5088 lighting session. Only the main LED parameter can
// change here. No key matrix, macro, sensor setting or picture data is sent.
// The manufacturer module audit and exceptions are described in ATTACK-RGB.md.
(() => {
  'use strict';
  const audited = new Set([
    2270, 2370, 2472, 2901, 2902,
    2268, 2308, 2356, 2552, 2633, 2650, 2660, 2755, 2769, 2792, 2793,
    2798, 2833, 2844, 2852, 2929, 2935, 2938, 2942, 2964, 2968, 2978,
    2982, 3086, 3123, 3221, 3334, 3650, 3737, 3743, 3748, 3754, 3796,
    3886, 3903, 3909, 3910, 3957, 3973, 4068, 4298, 4327, 4328, 4436, 4456,
  ]);
  const effects = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19]);
  const withOff = Object.freeze([0, ...effects]);
  const effectsFor = id => [3743, 3903, 3973].includes(id) ? withOff : effects;
  const maxOption = (id, effect) => id === 3973 ? 0 :
    effect === 4 ? 3 : [7, 11, 12, 15].includes(effect) ? 1 : 0;
  const rgb = n => [n >>> 16, n >>> 8 & 255, n & 255];
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const within = (n, limit) => Number.isInteger(n) && n >= 0 && n <= limit;
  const white = [255, 255, 255], wireWhite = [250, 255, 250];
  const validColor = value => Array.isArray(value) && value.length === 3 &&
    [0, 1, 2].every(i => within(value[i], 255));
  // The alternate palette also inverts NORMAL and DAZZLE.
  const normalTable = [0xff0000, 0xff8000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff];
  const specialTable = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0x7700ff, 0x00ffee, 0xffffff];
  function codec(id) {
    const alternate = [2938, 2942, 2964].includes(id);
    const palette = alternate ? specialTable : normalTable;
    const rainbow = alternate ? 7 : 8, fixed = alternate ? 8 : 7;
    function validate(light) {
      check(light && effectsFor(id).includes(light.effect) &&
        within(light.speed, 4) && within(light.bright, 4) &&
        within(light.option, maxOption(id, light.effect)) &&
        typeof light.rainbow === 'boolean' && validColor(light.rgb),
        'Unsupported keyboard lighting settings. Choose a standard effect.');
    }
    function decode(fields) {
      const [effect, speed, bright, flags, r, g, b] = fields;
      const mode = flags & 15;
      check(mode <= 8, 'Unknown keyboard colour mode.');
      const color = mode < 7 ? rgb(palette[mode]) : [r, g, b];
      const light = {effect, speed: 4 - speed, bright, option: flags >> 4,
        rainbow: effect === 3 || mode === rainbow, rgb: same(color, wireWhite) ? [...white] : color};
      validate(light);
      return light;
    }
    function encode(light) {
      validate(light);
      const mode = light.effect === 3 || light.rainbow ? rainbow : fixed;
      const color = same(light.rgb, white) ? wireWhite : light.rgb;
      return [light.effect, 4 - light.speed, light.bright, (light.option << 4) | mode, ...color];
    }
    return {decode, encode};
  }

  async function open(io) {
    const {board, firmware, device, usage} = io;
    const id = board?.id;
    const registered = window.X68Boards?.forDevice(id, device);
    if (!audited.has(id) || !registered ||
      device.vendorId !== registered.vid || device.productId !== registered.pid ||
      board.vid !== registered.vid || board.pid !== registered.pid ||
      !device.opened || usage !== 2 || !/^V[345][0-9A-F]{2}$/.test(firmware)) return null;
    const {decode, encode} = codec(id);
    const slot = await io.slot();
    const undo = [];
    let active = null;
    async function verifyIdentity() {
      const live = await io.identify();
      check(device.opened && live.id === id && live.firmware === firmware &&
        registered.vid === device.vendorId && registered.pid === device.productId,
        'Keyboard changed. Reconnect before adjusting lighting.');
      check(within(slot, 3) && slot === await io.slot(), 'Onboard profile changed. Check the keyboard again.');
    }
    async function read() {
      await verifyIdentity();
      const get = async () => {
        const report = await io.query();
        check(report?.length === 64 && report[0] === 0x87 && report.slice(1,8).some(Boolean),
          'No usable RGB settings were returned.');
        return Array.from(report.slice(1, 8));
      };
      const raw = await get();
      check(same(raw, await get()) && slot === await io.slot(), 'Keyboard lighting changed while reading.');
      return {raw, light:decode(raw)};
    }
    async function change(fields, restoring) {
      check(active, 'Reconnect the keyboard to edit lighting.');
      decode(fields);
      const before = active;
      try {
        const fresh = await read();
        check(same(fresh.raw, before.raw), 'Lighting changed outside Opentility. Check the keyboard again.');
        if (!same(encode(before.light), encode(decode(fields))) || restoring) {
          // Undo restores the original flag and colour bytes, even for indexed presets.
          await io.send(fields);
          const saved = await read();
          check(same(saved.raw, fields), 'The keyboard did not confirm the lighting change. Check it again.');
          if (restoring) undo.pop();
          else {
            undo.push(before.raw);
            if (undo.length > 20) undo.shift();
          }
          active = saved;
        }
        return structuredClone(active.light);
      } catch (error) {
        // A disconnected device, stale profile or failed verification invalidates
        // this session. Never retry a write automatically.
        active = null;
        undo.length = 0;
        throw error;
      }
    }
    active = await read();
    return Object.freeze({
      effects:effectsFor(id),
      get current() { return active && structuredClone(active.light); },
      get canUndo() { return !!active && undo.length > 0; },
      async apply(light) { return change(encode(light), false); },
      async undo() {
        check(undo.length, 'No lighting changes to undo.');
        return change(undo[undo.length - 1], true);
      },
    });
  }
  window.AttackRGB = Object.freeze({open, effects, maxOption, supports:id => audited.has(id)});
})();
