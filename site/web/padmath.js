// Gamepad axes use signed fractions, positive Y is up. Distances are in
// hundredths of a millimetre, like the USB transport. No platform API here.
const PadMath = (() => {
  const names = [
    'Left stick up',
    'Left stick down',
    'Left stick left',
    'Left stick right',
    'Right stick up',
    'Right stick down',
    'Right stick left',
    'Right stick right',
    'Left trigger',
    'Right trigger',
    'D-pad up',
    'D-pad down',
    'D-pad left',
    'D-pad right',
    'Start',
    'Back',
    'Left stick click',
    'Right stick click',
    'Left bumper',
    'Right bumper',
    'A',
    'B',
    'X',
    'Y',
  ];
  const controller = c => c.controller || 'x360';
  const controllerName = c => controller(c) === 'ds4' ? 'PS4 · DualShock 4' : 'Xbox 360';
  const name = (i,c) => controller(c) === 'ds4' ? ({8:'L2',9:'R2',14:'Options',15:'Share',18:'L1',19:'R1',20:'Cross ×',21:'Circle ○',22:'Square □',23:'Triangle △'}[i] || names[i]) : names[i];
  const codes = [
    'lu',
    'ld',
    'll',
    'lr',
    'ru',
    'rd',
    'rl',
    'rr',
    'lt',
    'rt',
    'up',
    'down',
    'left',
    'right',
    'start',
    'back',
    'ls',
    'rs',
    'lb',
    'rb',
    'a',
    'b',
    'x',
    'y',
  ];
  const VK = {
    Backspace: 8,
    Tab: 9,
    Enter: 13,
    CapsLock: 20,
    Space: 32,
    PageUp: 33,
    PageDown: 34,
    End: 35,
    Home: 36,
    ArrowLeft: 37,
    ArrowUp: 38,
    ArrowRight: 39,
    ArrowDown: 40,
    Insert: 45,
    Delete: 46,
    ShiftLeft: 160,
    ShiftRight: 161,
    ControlLeft: 162,
    ControlRight: 163,
    AltLeft: 164,
    AltRight: 165,
    Semicolon: 186,
    Equal: 187,
    Comma: 188,
    Minus: 189,
    Period: 190,
    Slash: 191,
    Backquote: 192,
    BracketLeft: 219,
    Backslash: 220,
    BracketRight: 221,
    Quote: 222,
    IntlBackslash: 226,
    NumpadMultiply: 106,
    NumpadAdd: 107,
    NumpadSubtract: 109,
    NumpadDecimal: 110,
    NumpadDivide: 111,
  };
  for (let i = 0; i < 26; i++) VK['Key' + String.fromCharCode(65 + i)] = 65 + i;
  for (let i = 0; i < 10; i++) {
    VK['Digit' + i] = 48 + i;
    VK['Numpad' + i] = 96 + i;
  }
  for (let i = 1; i <= 11; i++) VK['F' + i] = 111 + i;
  const base =
    'KeyW KeyS KeyA KeyD KeyI KeyK KeyJ KeyL KeyQ KeyE ArrowUp ArrowDown ArrowLeft ArrowRight Enter Backspace ControlLeft ControlRight KeyZ KeyC Space ShiftLeft KeyR KeyF'.split(
      ' ',
    );
  const presetNames = ['Standard', 'Racing', 'Platformer'];
  function defaults(id = 0) {
    if (!Number.isInteger(id) || id < 0 || id >= presetNames.length) throw Error('Unknown gamepad preset.');
    const binds = base.slice();
    if (id === 1) Object.assign(binds, { 0: '', 1: '', 8: 'KeyS', 9: 'KeyW', 18: 'KeyQ', 19: 'KeyE' });
    if (id === 2)
      Object.assign(binds, {
        0: 'ArrowUp',
        1: 'ArrowDown',
        2: 'ArrowLeft',
        3: 'ArrowRight',
        10: 'KeyW',
        11: 'KeyS',
        12: 'KeyA',
        13: 'KeyD',
        20: 'KeyX',
        21: 'KeyZ',
        22: 'KeyC',
        19: 'KeyV',
        18: 'KeyB',
      });
    return {
      binds,
      mode: 'auto',
      priority: 'mix',
      ramp: [85, 220, 0][id],
      stick: 100,
      trigger: 100,
      min: 15,
      max: 320,
      power: id === 1 ? 145 : 100,
      threshold: 60,
    };
  }
  const range = (x, a, b) => Math.max(a, Math.min(b, x));
  const limits = {
    ramp: [0, 700],
    stick: [20, 100],
    trigger: [20, 100],
    min: [0, 150],
    max: [50, 400],
    power: [35, 300],
    threshold: [5, 350],
  };
  function clean(c) {
    if (
      !c ||
      !['auto', 'digital', 'analog'].includes(c.mode) ||
      !Array.isArray(c.binds) ||
      c.binds.length !== 24 ||
      c.binds.some((k) => typeof k !== 'string' || (k !== '' && !Object.hasOwn(VK, k)))
    )
      throw Error('Invalid gamepad assignments.');
    // Version 3 profiles use the original difference calculation.
    const priority = c.priority === undefined ? 'mix' : c.priority;
    if (!['mix', 'depth', 'neutral'].includes(priority)) throw Error('Invalid opposite-key priority.');
    if (c.controller !== undefined && !['x360','ds4'].includes(c.controller))
      throw Error('Unsupported controller output.');
    const out = { mode: c.mode, binds: [...c.binds], priority };
    // Keep the original Xbox shape for existing profiles and migration fingerprints.
    if (c.controller === 'ds4') out.controller = 'ds4';
    for (const [k, [a, b]] of Object.entries(limits)) {
      if (!Number.isInteger(c[k]) || c[k] < a || c[k] > b) throw Error('Invalid response setting.');
      out[k] = c[k];
    }
    if (c.max <= c.min) throw Error('Full travel must be greater than the starting depth.');
    return out;
  }
  const curve = (v, c) => Math.pow(range((v - c.min) / (c.max - c.min), 0, 1), c.power / 100);
  const fresh = () => ({ lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, buttons: 0 });
  function pose(c, values, analog, old = fresh(), dt = 1000) {
    const v = c.binds.map((code, i) => {
      const d = code && Number.isFinite(values[code]) ? values[code] : 0;
      return !analog ? Number(d > 0) : i < 10 ? curve(d, c) : Number(d >= c.threshold);
    });
    // Only the virtual controller receives this rule. Simultaneous opposite
    // inputs within 0.03 mm are neutral to avoid chatter near equality.
    if (analog && ['depth', 'neutral'].includes(c.priority)) {
      for (const i of [0, 2, 4, 6, 10, 12]) {
        if (!v[i] || !v[i + 1]) continue;
        const diff = values[c.binds[i]] - values[c.binds[i + 1]];
        if (c.priority === 'neutral' || Math.abs(diff) <= 3) v[i] = v[i + 1] = 0;
        else v[diff > 0 ? i + 1 : i] = 0;
      }
    }
    const out = fresh(),
      step = analog || !c.ramp ? 2 : range(dt / c.ramp, 0, 2),
      limit = analog ? 1 : c.stick / 100;
    for (const [i, k] of [
      [0, 'l'],
      [4, 'r'],
    ]) {
      const x = v[i + 3] - v[i + 2],
        y = v[i] - v[i + 1],
        scale = limit / Math.max(1, Math.hypot(x, y)),
        dx = scale * x - old[k + 'x'],
        dy = scale * y - old[k + 'y'],
        f = Math.min(1, (step * limit) / (Math.hypot(dx, dy) || 1));
      out[k + 'x'] = old[k + 'x'] + f * dx;
      out[k + 'y'] = old[k + 'y'] + f * dy;
    }
    for (const [i, k] of [
      [8, 'lt'],
      [9, 'rt'],
    ]) {
      const m = analog ? 1 : c.trigger / 100;
      out[k] = old[k] + range(v[i] * m - old[k], -step * m, step * m);
    }
    if (v[10] && v[11]) v[10] = v[11] = 0;
    if (v[12] && v[13]) v[12] = v[13] = 0;
    for (let i = 10; i < 24; i++) if (v[i]) out.buttons |= 1 << (i < 20 ? i - 10 : i - 8);
    return out;
  }
  const report = (p) => [
    p.buttons,
    Math.round(255 * p.lt),
    Math.round(255 * p.rt),
    ...[p.lx, p.ly, p.rx, p.ry].map((v) => Math.round(range(v, -1, 1) * (v < 0 ? 32768 : 32767))),
  ];
  const digital = (c) => [...c.binds.map((k) => VK[k] || 0), c.ramp, c.stick, c.trigger];
  return { names, name, controller, controllerName, codes, VK, defaults, presetNames, limits, clean, curve, fresh, pose, report, digital };
})();
