// Per-key colours use the same canonical IDs as the rest of the app. A
// profile never owns the unused entries in the keyboard's picture table.
function sanitizeColors(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Invalid per-key colour table.');
  const result = {};
  for (const [id, c] of Object.entries(raw)) {
    if (
      !ids.includes(+id) ||
      String(+id) !== id ||
      !Array.isArray(c) ||
      c.length !== 3 ||
      !Array.from(c).every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
    )
      throw Error('Invalid key or colour in the lighting profile.');
    result[id] = c.slice();
  }
  return result;
}
function applyColors(s, p) {
  if (!p.colors || !Object.keys(p.colors).length) return;
  if (!s.colors) throw Error('Per-key lighting is unavailable on this keyboard.');
  for (const [id, c] of Object.entries(p.colors)) s.colors[id] = c.slice();
}
function colorChanges(a, b) {
  if (!a.colors || !b.colors) return [];
  const n = ids.filter((i) => !eq(a.colors[i], b.colors[i])).length;
  return n ? [n === 1 ? '1 key colour changed' : n + ' key colours changed'] : [];
}

const {
  lightingPanel,
  lightPaint,
  paintKey,
  lightInput,
  rgbTools,
  previewGradient,
  applyGradient,
  rgbSample,
  presetPixels,
  applySharedLight,
} = (() => {
  // Rendering an animation never emits a USB report. Only completed
  // gestures reach edit(), including a whole drag across many keys.
  const tau = 2 * Math.PI,
    wrap = (x) => x - Math.floor(x);
  const black = [0, 0, 0],
    baseRGB = [40, 43, 46];
  const palette = [
    '#ff3355',
    '#ff8033',
    '#ffcf49',
    '#37d682',
    '#00cbb2',
    '#00aaff',
    '#3855ed',
    '#824bfa',
    '#f260dc',
    '#ffffff',
    '#818894',
    '#000000',
  ];
  const tools = {
    brush: '<path d="m9 14 9-11c2-2 5 1 3 3L10 16M3 21c3-2 0-6 4-7 3-1 6 3 3 6-1 1-4 1-7 1Z"/>',
    erase: '<path d="m3 13 11-11 8 8-11 11H8L3 16Q2 15 3 13Zm4-4 8 8m-4 4h10"/>',
    pick: '<path d="m15 5 3-3a3 3 0 0 1 4 4l-3 3m-7-5 8 8m-6-6L4 16l-2 6 6-2 10-10"/>',
  };
  const glyph = (k) =>
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    tools[k] +
    '</svg>';
  const notes = {
    0: 'Lighting is off. Select an effect to turn it back on.',
    1: 'One steady colour or a fixed rainbow across the keyboard.',
    2: 'All keys brighten and dim together.',
    3: 'All keys move through the colour spectrum together.',
    4: 'Send a rolling band of light across the keyboard.',
    5: 'Press a key to send out a ripple of light.',
    6: 'Individual keys gently light up and fade.',
    7: 'A trail moves from one key to the next.',
    8: 'Hold a key to light it up. Release it to leave a short trail.',
    9: 'Bands of light meet at the centre and sweep back out.',
    10: 'A ribbon of light moves in a sine wave.',
    11: 'Rings of colour expand from the centre or travel inward.',
    12: 'A slanted band sweeps across the keyboard.',
    13: 'Click or drag on the keyboard to paint keys. Right-click a key to pick its colour.',
    14: 'Press a key to light up its row.',
    15: 'Spin a beam around the centre of the keyboard.',
    16: 'Individual keys sparkle in a changing pattern.',
    17: 'Drop trails of colour down the keyboard.',
    18: 'Send a bright diagonal streak across the keys.',
    19: 'Press a key to dim it. Release it to fade the light back in.',
  };
  const subsets = { all: ids, wasd: [14, 9, 15, 21], arrows: [77, 82, 83, 89] };
  // Flames is an editor overlay. The serialized light.effect stays a
  // firmware value even while this preview is running.
  let flames = null;
  let brushRGB = [255, 207, 73],
    tool = 'brush',
    stroke = null;
  let frame = 0,
    previous = null,
    time = 0,
    scene = null,
    lastMode = -1,
    lastEffect = null;
  let activeProfile = null,
    activeBoard = null,
    activeSlot = -1;
  let pointerKey = null,
    pulses = [];
  let gradientDraft = null,
    colourClip = null,
    demoTimer = 0,
    demoUntil = 0,
    demoKey = null,
    rememberedHue = 0;
  const recentKey = 'attackting.rgb.lastColors',
    lastColours = (() => {
      try {
        return JSON.parse(localStorage.getItem(recentKey))
          .filter((h) => typeof h === 'string' && /^#[0-9a-f]{6}$/.test(h))
          .slice(0, 6);
      } catch {
        return [];
      }
    })();
  function noteColor(c) {
    const h = colorHex(c),
      j = lastColours.indexOf(h);
    if (j >= 0) lastColours.splice(j, 1);
    lastColours.unshift(h);
    lastColours.splice(6);
    try {
      localStorage.setItem(recentKey, JSON.stringify(lastColours));
    } catch {}
  }
  const presetKey = () =>
    'attackting.fx.' +
    (current === 'device' && dev ? 'usb.' + dev.deviceId + '.' + base.slot : 'local.' + current);
  function fxMemory() {
    try {
      const obj = JSON.parse(localStorage.getItem(presetKey()));
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch {}
    return {};
  }
  function rememberFX(l) {
    if (!Object.hasOwn(effects, l.effect)) return;
    const all = fxMemory();
    all[l.effect] = clone(l);
    if (l.bright) all.brightness = l.bright;
    try {
      localStorage.setItem(presetKey(), JSON.stringify(all));
    } catch {}
  }
  function readFX(n) {
    try {
      const l = sanitizePatch({ keys: {}, light: fxMemory()[n] }).light;
      return l && l.effect === n && ['speed', 'bright', 'option', 'rainbow', 'rgb'].every((k) => k in l)
        ? l
        : null;
    } catch {
      return null;
    }
  }
  const lastBright = () => {
    const n = fxMemory().brightness;
    return Number.isInteger(n) && n > 0 && n <= 4 ? n : 4;
  };
  const reactive = [5, 8, 14, 19];
  const onLightingPage = () => view === 'quick' || (view === 'rgb' && !community.kind());
  const painting = (s) => s?.light.effect === 13 && !!s.colors;

  // Gen2 timing reference: Sharkfin's protocol notes, Lighting / Timing.
  // The colour engines scan a grid. Other modes advance one event or LED
  // at a time. Keep time in visits so changing speed never moves the head.
  const tickMs = 0.125,
    scanMs = keys.length * tickMs;
  function timing({ effect, speed }) {
    const divider = 5 - speed;
    let ticks;
    switch (effect) {
      case 'flames':
        // One unit is one second of motion at the middle speed.
        return { step: [2600, 1600, 1000, 720, 500][speed], tail: 0 };
      case 5:
      case 7:
      case 14:
        ticks = 200 * (1 + divider);
        break;
      case 6:
      case 17:
        ticks = 250 * (1 + divider);
        break;
      case 8:
      case 19:
        ticks = keys.length / (6 - divider);
        break;
      case 9:
        ticks = 100 * (1 + divider);
        break;
      case 10:
        ticks = 500 + 250 * divider;
        break;
      case 16:
        ticks = keys.length * divider;
        break;
      case 18:
        ticks = 150 * (1 + divider);
        break;
      default:
        ticks = 6 * (effect === 12 ? 24 : 16) * divider;
    }
    const step = ticks * tickMs;
    // Duration of a fade, expressed in steps of this pattern.
    const drop =
      effect === 14
        ? 10 - divider
        : effect === 9
          ? 14
          : effect === 6 || effect === 7
            ? 6 - divider
            : 14 - 2 * divider;
    return { step, tail: (100 * scanMs) / (drop * step) };
  }

  const spiral = [];
  for (let n = 0; n < 3; n++) {
    const remaining = keys.filter((k) => !spiral.includes(k.i));
    for (const k of remaining.filter((k) => k.y === n)) spiral.push(k.i);
    if (n === 2) break;
    for (let y = n + 1; y < 4 - n; y++) spiral.push(remaining.filter((k) => k.y === y).at(-1).i);
    for (const k of remaining.filter((k) => k.y === 4 - n).reverse()) spiral.push(k.i);
    for (let y = 3 - n; y > n; y--) spiral.push(remaining.find((k) => k.y === y).i);
  }
  const zigzag = Array.from({ length: 5 }, (_, y) => {
    const row = keys.filter((k) => k.y === y).map((k) => k.i);
    return y % 2 ? row.reverse() : row;
  }).flat();
  const period = (x, size) => wrap(x / size) * size;
  const triangle = (turn) => Math.abs(2 * wrap(turn + 0.5) - 1);
  const fade = (age, span) => (age < 0 ? 0 : Math.max(0, 1 - age / span));
  // Stable pseudo-random values keep paused frames and saved frames identical.
  const seed = (i) => wrap(Math.sin(i * 93.013 + 12.064) * 37741.219);
  const spectrum = (turn) => hsvRGB(360 * wrap(turn), 1, 1);
  const positions = keys.map((k, index) => {
    const cx = k.x + k.w / 2,
      dx = cx - 8,
      dy = k.y - 2;
    return {
      ...k,
      index,
      cx,
      col: Math.floor(cx),
      dx,
      angle: Math.atan2(dy / 2, dx / 7.5) / tau,
      radius: Math.hypot(dx, dy),
      z: zigzag.indexOf(k.i),
      spiral: spiral.indexOf(k.i),
      seed: seed(k.i),
    };
  });

  // Timing and direction follow the Gen2 engine. Project patterns onto
  // key centres and approximate the firmware's random and scripted paths.
  function sample(k, l, t, { step, tail }, preview = null) {
    const { effect, option, rainbow } = l,
      x = k.cx,
      y = k.y;
    let level = 1,
      hue = x / 16;
    switch (effect) {
      case 'flames':
        return [flamePixel(k, l.rgb, t), 1];
      case 1:
        break;
      case 2:
        // All LEDs breathe together. Switch colours at the dark point.
        level = triangle(t / 170 + 0.5);
        hue = Math.floor(t / 170 + 0.5) / 6;
        break;
      case 3:
        return [spectrum((3 * t) / 765), 1];
      case 4:
      case 11:
      case 12:
      case 15: {
        // Time advances in the same direction for both fixed and spectrum
        // waves. Positive offsets delay the corresponding physical keys.
        let offset;
        if (effect === 4) {
          const pos = [x - 0.5, 15.5 - x, 3.75 * y, 3.75 * (4 - y)][option] ?? x - 0.5;
          offset = pos * (rainbow ? 24 / 765 : 8 / 200);
        } else if (effect === 11) {
          offset = ((option === 1 ? -1 : 1) * k.radius) / 8;
        } else if (effect === 12) {
          offset = ((option === 1 ? 16 - x : x) + y) / 16;
        } else {
          // Browser Y coordinates increase downwards. Positive angles
          // therefore already run clockwise.
          offset = (option === 1 ? 1 : -1) * k.angle;
        }
        if (rainbow) hue = (6 * t) / 765 - offset;
        else level = triangle((4 * t) / 200 - offset + 0.5);
        break;
      }
      case 5:
      case 14: {
        level = 0;
        for (const p of (preview?.pulses ?? pulses)) {
          const dx = Math.abs(x - p.x),
            dy = Math.abs(y - p.y);
          if (effect === 14 && dy !== 0) continue;
          const distance = effect === 14 ? dx : Math.hypot(dx, dy),
            age = t - p.time - distance;
          // Bright leading edge with a shorter wake on horizontal rays.
          const strength = age < 0 ? Math.max(0, 1 + age) : fade(age, effect === 14 ? tail : 2.4);
          if (strength > level) {
            level = strength;
            hue = p.hue;
          }
        }
        break;
      }
      case 6: {
        level = 0;
        // One new star per event. Look back just far enough for the tail.
        for (let n = Math.floor(t); n > t - tail; n--) {
          if (Math.floor(seed(n) * keys.length) !== k.index) continue;
          level = fade(t - n, tail);
          hue = seed(n + 57);
          break;
        }
        break;
      }
      case 7: {
        const head = t + 8,
          age = period(head - (option === 1 ? k.spiral : k.z), keys.length);
        level = fade(age, tail);
        hue = (head - age) / 16;
        break;
      }
      case 8:
      case 19: {
        let pressure = !preview && (held.has(k.i) || pointerKey === k.i || demoKey === k.i) ? 1 : 0;
        for (const p of (preview?.pulses ?? pulses)) if (p.id === k.i) pressure = Math.max(pressure, fade(t - p.time, 100));
        level = effect === 8 ? pressure : 1 - pressure;
        break;
      }
      case 9: {
        // Meet in the middle, then fan back out in coloured layers.
        const span = 10,
          length = 4 * span + (10000 * tickMs) / step,
          turn = period(t + 1, length),
          distance = Math.abs(k.dx);
        level = 0;
        for (let band = 0; band < 4; band++) {
          const delay = band % 2 ? distance : 8 - distance;
          const strength = fade(turn - band * span - delay, tail);
          if (strength > level) {
            hue = (band + Math.floor((t + 1) / length)) / 6;
            level = strength;
          }
        }
        break;
      }
      case 10: {
        const column = Math.abs(k.dx),
          source = t - column,
          row = 2 + 2 * Math.sin((source * tau) / 15);
        level = Math.max(0, 1 - Math.abs(y - row) / 1.25);
        hue = source / 15;
        break;
      }
      case 13:
        if (preview) return [preview.colors?.[k.i] ?? black, 1];
        return [stroke?.pending.get(k.i) ?? gradientDraft?.[k.i] ?? scene?.colors?.[k.i] ?? black, 1];
      case 16: {
        const phase = k.seed + (t * (2 + 6 * seed(k.i + 126))) / 200;
        level = triangle(phase);
        hue = seed(k.i + Math.floor(phase) * 151);
        break;
      }
      case 17: {
        const fall = t + seed(k.col) * 12 - y,
          gap = 8 + seed(k.col + 66) * 6;
        level = fade(period(fall, gap), tail);
        hue = seed(k.col + 113 * Math.floor(fall / gap));
        break;
      }
      case 18: {
        // Stagger the diagonal trails so the board doesn't flash all at once.
        const streak = t + 4 - x,
          flight = Math.floor(streak / 10),
          age = period(streak, 10),
          row = period(3 * flight + 0.5 * (x - 0.5), 5);
        level = Math.max(0, 1 - Math.abs(y - row)) * fade(age, tail);
        hue = flight / 6;
        break;
      }
      default:
        return [black, 0];
    }
    return [rainbow ? spectrum(hue) : l.rgb, level];
  }

  // Render gallery thumbnails through the real effect engine, with a separate
  // clock and synthetic keypresses. Browsing must not mutate the live scene.
  function presetPixels(patch, elapsed) {
    const l = patch.light, tempo = timing(l), t = elapsed / tempo.step;
    const preview = { colors: patch.colors, pulses: [] };
    if (reactive.includes(l.effect)) {
      [14, 41, 38, 69].forEach((id, n) => {
        const pos = byId[id];
        const age = (elapsed + n * 450) % 1800;
        preview.pulses.push({id, x:pos.x + pos.w/2, y:pos.y, hue:n/4, time:t - age/tempo.step});
      });
    }
    return positions.map(k => {
      const [color, level] = sample(k, l, t, tempo, preview);
      return color.map(v => Math.round(v * clamp(level, 0, 1) * l.bright / 4));
    });
  }

  function applySharedLight(patch) {
    rememberFX(state().light);
    edit(p => {
      p.light = clone(patch.light);
      if (patch.colors) p.colors = clone(patch.colors);
      if (patch.sideLight) p.sideLight = semanticSideLight(patch.sideLight);
    });
    rememberFX(state().light);
    demoPulse();
  }

  // Keep the exact pixels sent to the preview, before master brightness.
  // Freezing a frame then leaves the brightness slider in control.
  let pixels = {};
  function rgbSample() {
    return clone(pixels);
  }
  function clearDemo() {
    clearTimeout(demoTimer);
    demoUntil = 0;
    demoKey = null;
    pulses = pulses.filter((p) => !p.demo);
  }
  function demoPulse(id = byCode.KeyH.i) {
    if (!scene || !reactive.includes(scene.light.effect)) return;
    clearDemo();
    demoUntil = performance.now() + 550;
    demoKey = id;
    lightInput(id, true, true);
    demoTimer = setTimeout(() => {
      demoKey = null;
      lightInput(id, false, true);
    }, 550);
  }
  function previewGradient(colorsOrNull) {
    if (!painting(scene) || view !== 'rgb') return;
    gradientDraft = colorsOrNull;
    refresh();
  }
  function applyGradient(colors) {
    if (!painting(scene) || view !== 'rgb') return;
    gradientDraft = null;
    fill(new Map(Object.entries(sanitizeColors(colors)).map(([i, c]) => [+i, c])));
  }
  // Choose the more legible label against each actual sRGB background.
  const linear = Array.from({ length: 256 }, (_, n) =>
    n <= 10 ? n / 3294.6 : Math.pow((n / 255 + 0.055) / 1.055, 2.4),
  );
  function draw(now) {
    if (!scene || !onLightingPage() || document.hidden) return;
    const l = scene.light,
      tempo = timing(l),
      moving = prefs.motion && !rgbPaused && l.bright > 0;
    if (moving && previous !== null) time += Math.max(0, now - previous) / tempo.step;
    previous = now;
    const lifetime = l.effect === 8 || l.effect === 19 ? 100 : 19;
    pulses = pulses.filter((p) => time - p.time < lifetime);
    for (const point of positions) {
      const cap = keyDOM[point.i].firstChild;
      const [color, intensity] = sample(point, l, time, tempo);
      const signal = color.map((ch) => Math.round(ch * clamp(intensity, 0, 1)));
      const peak = Math.max(...signal);
      pixels[point.i] = peak < 8 ? black : signal;
      // Full-strength colours use their actual RGB values. Dim pixels
      // blend into the unlit key rather than becoming almost-black holes.
      const brightness = peak < 8 ? 0 : l.bright / 4;
      const ambient = 1 - brightness * Math.min(1, peak / 96);
      const fill =
        ambient === 0
          ? signal
          : baseRGB.map((c, i) => Math.round(c * ambient + signal[i] * brightness));
      const css = 'rgb(' + fill.join(',') + ')';
      if (cap.style.getPropertyValue('--key') !== css) cap.style.setProperty('--key', css);
      const luminance = 0.2126 * linear[fill[0]] + 0.7152 * linear[fill[1]] + 0.0722 * linear[fill[2]];
      cap.classList.toggle('rgb-dark-text', luminance > 0.18);
    }
  }

  function play() {
    return (
      scene &&
      onLightingPage() &&
      !document.hidden &&
      prefs.motion &&
      !rgbPaused &&
      scene.light.bright > 0 &&
      (flames || Object.hasOwn(effects, scene.light.effect)) &&
      ![0, 1, 13].includes(scene.light.effect) &&
      (!reactive.includes(scene.light.effect) || pulses.length)
    );
  }
  function tick(now) {
    frame = 0;
    if (!play()) return;
    if (previous === null || now - previous >= 15) draw(now);
    if (play()) frame = requestAnimationFrame(tick);
  }

  function refresh() {
    if (frame) cancelAnimationFrame(frame);
    else previous = null;
    frame = 0;
    if (!scene || !onLightingPage()) return;
    draw(performance.now());
    if (play()) frame = requestAnimationFrame(tick);
  }

  const presses = new Set();
  function lightPaint(s) {
    gradientDraft = null;
    if (activeProfile !== active() || activeBoard !== dev || activeSlot !== s.slot) {
      flames = null;
      activeProfile = active();
      activeBoard = dev;
      activeSlot = s.slot;
      lastEffect = null;
      lastMode = -1;
      stroke = null;
    }
    if (flames && (view !== 'rgb' || community.kind() || flames.source !== active().patch)) flames = null;
    if (flames) s = { ...s, light: flames };
    if (!onLightingPage()) {
      clearDemo();
      presses.clear();
      pixels = {};
      scene = null;
      stroke = null;
      pointerKey = null;
      previous = null;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      return;
    }
    if (!scene || lastMode !== s.light.effect) {
      time = 0;
      previous = null;
      pulses = [];
      stroke = null;
      pointerKey = null;
      clearDemo();
      presses.clear();
      for (const id of held) presses.add(id);
      lastMode = s.light.effect;
    }
    scene = s;
    const custom = view === 'rgb' && painting(s);
    const board = $('#board');
    board.classList.toggle('rgb-brush', custom);
    board.classList.toggle('rgb-pick', custom && tool === 'pick');
    for (const k of keys) {
      const el = keyDOM[k.i];
      el.firstChild.className = 'rgb-pixel';
      if (view === 'rgb') {
        el.tabIndex = custom || reactive.includes(s.light.effect) ? 0 : -1;
        if (custom) el.title = k.name + ' · ' + colorHex(s.colors[k.i]).toUpperCase();
      }
    }
    refresh();
  }

  function lightInput(k, down, demo = false) {
    if (!scene || !onLightingPage()) return;
    const i = typeof k === 'number' ? k : k?.i,
      pos = byId[i],
      fx = scene.light.effect;
    if (!pos || !reactive.includes(fx)) return;
    if (!demo) {
      if (down) {
        clearDemo();
        presses.add(i);
      } else if (!presses.delete(i)) return;
    }
    const wave = fx === 5 || fx === 14;
    // An explicit pause keeps a held key's last frame on release. Reduced
    // motion instead follows the input directly, without a trailing flash.
    if (!wave || !prefs.motion || (rgbPaused && down)) pulses = pulses.filter((p) => p.id !== i);
    if ((down && wave) || (!down && !wave && prefs.motion)) {
      pulses.push({
        x: pos.x + pos.w / 2,
        y: pos.y,
        hue: wrap(pos.x / 16 + time / 32),
        id: i,
        time,
        demo,
      });
    }
    refresh();
  }
  const customPatch = () => ({ effect: 13, option: 0, rainbow: false, rgb: [0, 200, 200] });
  // Save a complete effect. Partial RGB patches otherwise inherit the wrong mode
  // after switching onboard slots, loading a profile, or reopening the browser.
  function updateLight(delta, preview = false) {
    if (flames) {
      Object.assign(flames, delta);
      render();
      return;
    }
    const old = state().light;
    if (!Object.hasOwn(effects, old.effect) && delta.effect == null) {
      render();
      return;
    }
    rememberFX(old);
    const updated = { ...old, ...delta };
    const optionCount = lightOptions[updated.effect]?.length || 1;
    if (updated.option >= optionCount || updated.effect === 13) updated.option = 0;
    if (updated.effect === 13) Object.assign(updated, customPatch());
    edit((p) => {
      p.light = clone(updated);
    });
    rememberFX(state().light);
    if (preview) demoPulse();
  }
  function setMode(n) {
    const { light: l, colors } = state();
    if (n === 'flames') {
      flames = {
        effect: 'flames', speed: 2, bright: l.bright || lastBright(),
        rgb: [255, 99, 17], source: active().patch,
      };
      render();
      return;
    }
    if (!Object.hasOwn(effects, n)) return;
    if (flames) {
      flames = null;
      if (n === l.effect) return render();
    }
    if (n === l.effect) return;
    rememberFX(l);
    const saved = readFX(n);
    if (n === 13) {
      if (!colors) return;
      if (l.effect !== 13) {
        lastEffect = { ...l, rgb: l.rgb.slice() };
        brushRGB = l.rgb.slice();
        tool = 'brush';
      }
      updateLight({ ...customPatch(), bright: saved?.bright || l.bright || lastBright() });
    } else {
      const last = l.effect === 13 ? lastEffect || { rgb: brushRGB.slice(), rainbow: false } : l;
      const raw = { ...last, effect: n, option: 0, ...saved };
      if (n !== 0) raw.bright = raw.bright || lastBright();
      if (n === 3) raw.rainbow = true;
      updateLight(raw, true);
    }
  }
  function rgbTools() {
    if (flames) {
      return '<div class="fx-tools">' +
        '<button type="button" class="btn" data-light="discard-flames">Discard preview</button>' +
        '<button type="button" class="btn primary" data-light="freeze" ' +
        (flames.bright && scene?.colors ? '' : 'disabled') +
        ' title="Save a still frame as editable key colours">' + icon('rgb', 15) +
        'Freeze frame</button></div>';
    }
    const l = state().light;
    const supported = Object.hasOwn(effects, l.effect);
    return (
      '<div class="fx-tools">' +
      '<button class="btn" title="Copy the current RGB effect (Ctrl+C)" data-light="copy" ' +
      (!supported ? 'disabled' : '') +
      '>' +
      icon('copy', 15) +
      'Copy RGB</button>' +
      '<button class="btn" title="Paste RGB here (Ctrl+V)" data-light="paste" ' +
      (!colourClip ? 'disabled' : '') +
      '>Paste</button>' +
      (l.effect > 0 && l.effect !== 13 && supported && state().colors
        ? '<button class="btn" title="Turn these colours into an editable per-key layout" data-light="freeze" ' +
          (l.bright ? '' : 'disabled') +
          '>' +
          icon('rgb', 15) +
          'Freeze frame</button>'
        : '') +
      '</div>'
    );
  }
  function copyRGB() {
    if (flames) return toast('Preview only', 'Freeze a frame before copying the colours.');
    const s = state();
    if (!Object.hasOwn(effects, s.light.effect) || (s.light.effect === 13 && !s.colors)) return;
    colourClip = {
      light: clone(s.light),
      colors:
        s.light.effect === 13 ? Object.fromEntries(ids.map((i) => [i, s.colors[i].slice()])) : null,
    };
    const btn = $('[data-light="paste"]');
    if (btn) btn.disabled = false;
    toast('RGB copied', effects[s.light.effect] + ' · Paste into another profile with Ctrl+V.');
  }
  function pasteRGB() {
    if (flames) return toast('Preview only', 'Discard the preview before pasting an effect.');
    if (!colourClip) return;
    if (colourClip.colors && !state().colors)
      return explain('Per-key colour unavailable', 'Use a profile with a readable colour map.');
    rememberFX(state().light);
    edit((p) => {
      p.light = clone(colourClip.light);
      if (colourClip.colors) {
        Object.assign(p.light, customPatch());
        p.colors = clone(colourClip.colors);
      }
    });
    rememberFX(state().light);
    demoPulse();
  }
  function freeze() {
    if (!scene || !scene.colors || !scene.light.bright || scene.light.effect === 13) return;
    const colors = rgbSample();
    if (!ids.some((i) => colors[i].some((c) => c > 0))) {
      demoPulse();
      toast('No keys lit', 'Press a key and freeze its response.');
      return;
    }
    const previousLight = clone(state().light);
    const bright = scene.light.bright;
    if (previousLight.effect !== 13) lastEffect = previousLight;
    rememberFX(previousLight);
    edit((p) => {
      flames = null;
      p.light = { ...previousLight, ...customPatch(), bright };
      p.colors = colors;
    });
    toast('Frame captured', 'Edit the colours below. Ctrl+Z restores the effect.');
  }
  function hsv(c) {
    const hi = Math.max(...c),
      lo = Math.min(...c);
    if (hi !== lo) rememberedHue = hueOf(c);
    return [rememberedHue, hi ? 1 - lo / hi : 0, hi / 255];
  }
  function hsvRGB(h, s, v) {
    const c = (n) =>
      Math.round(
        255 * v * (1 - s * clamp(Math.min(wrap(n + h / 360) * 6, 4 - wrap(n + h / 360) * 6), 0, 1)),
      );
    return [c(5 / 6), c(3 / 6), c(1 / 6)];
  }
  function picker(c) {
    const [h, s, v] = hsv(c);
    return (
      '<div id="colour-plane" title="Drag to set saturation and brightness" style="--tone:' +
      colorHex(hsvRGB(h, 1, 1)) +
      '"><i style="left:' +
      s * 100 +
      '%;top:' +
      (1 - v) * 100 +
      '%"></i></div>'
    );
  }
  function recentRow() {
    if (!lastColours.length) return '';
    return (
      '<div class="fx-recent"><span>Recent</span>' +
      lastColours
        .map(
          (h) =>
            '<button data-light="recent" type="button" title="' +
            h.toUpperCase() +
            '" aria-label="Recent colour ' +
            h +
            '" data-saved="' +
            h +
            '" style="background:' +
            h +
            '"></button>',
        )
        .join('') +
      '</div>'
    );
  }
  const customButton = (key, label, active = false, disabled = false) =>
    '<button type="button" class="btn rgb-action" data-light="' +
    key +
    '" aria-pressed="' +
    active +
    '" ' +
    (disabled ? 'disabled' : '') +
    '>' +
    label +
    '</button>';
  const stops = (k, text, l) =>
    '<div class="rgb-slider"><label for="rgb-' +
    k +
    '">' +
    text +
    '<span data-light-output="' +
    k +
    '">' +
    (k === 'bright' ? l[k] * 25 + '%' : l[k] + 1 + ' / 5') +
    '</span></label>' +
    '<input class="range" type="range" id="rgb-' +
    k +
    '" data-light="' +
    k +
    '" min="0" max="4" step="1" value="' +
    l[k] +
    '" style="--fill:' +
    l[k] * 25 +
    '%"></div>';
  function lightingPanel(s) {
    const l = flames || s.light,
      fx = l.effect,
      custom = fx === 13;
    const directions = lightOptions[fx],
      color = custom ? brushRGB : l.rgb;
    const hex = colorHex(color),
      disabled = (!flames && !Object.hasOwn(effects, fx)) || (custom && !s.colors);
    const effectMenu =
      '<select id="effect" data-light="effect" aria-label="Lighting effect">' +
      (flames || Object.hasOwn(effects, fx)
        ? ''
        : option(fx, fx === 13 ? 'Per-key colour' : 'Onboard effect', fx)) +
      Object.entries(effects)
        .filter(([n]) => +n !== 13 || s.colors || custom)
        .map(([n, title]) => option(+n, title, fx))
        .join('') +
      '<optgroup label="Software preview">' + option('flames', 'Flames', fx) +
      '</optgroup></select>';
    const settings = custom
      ? '<h2>Paint tools</h2><div class="light-row tools">' +
        Object.entries({ brush: 'Brush', erase: 'Erase', pick: 'Pick' })
          .map(([id, name]) => customButton(id, glyph(id) + name, tool === id, !s.colors))
          .join('') +
        '</div>' +
        '<label>Fill keys</label><div class="light-row fill-groups">' +
        Object.entries({ all: 'All keys', wasd: 'WASD', arrows: 'Arrows' })
          .map(([id, name]) => customButton('fill-' + id, name, false, !s.colors))
          .join('') +
        '</div>' +
        '<div class="bottom">' +
        stops('bright', 'Brightness', l) +
        '</div>'
      : '<h2>Effect settings</h2>' +
        stops('bright', 'Brightness', l) +
        (flames || fx > 1 ? stops('speed', 'Speed', l) : '') +
        (directions
          ? '<label for="direction">Direction</label><select id="direction" data-light="direction">' +
            directions.map((d, i) => option(i, d, l.option)).join('') +
            '</select>'
          : '');
    const colourful = !disabled && !custom && (l.rainbow || fx === 3);
    const off = fx === 0 || !l.bright;
    const indicator = off ? '#404448' : !custom && !colourful ? hex : null;
    const toggleHTML =
      flames || custom || disabled || [0, 3].includes(fx)
        ? ''
        : '<span class="grow"></span><small>Rainbow</small>' +
          '<button class="toggle ' +
          (colourful ? 'on' : '') +
          '" data-light="rainbow" role="switch" aria-label="Rainbow" aria-checked="' +
          colourful +
          '">' +
          icon(colourful ? 'check' : 'close', 14) +
          '<b></b></button>';
    return (
      (custom && s.colors ? gradientPanel() : '') +
      '<article class="light-block"><h2>Lighting</h2><div class="light-row light-tabs">' +
      customButton('effects', 'Effects', !custom && !flames) +
      customButton('custom', 'Per-key colour', custom, !s.colors) +
      '</div>' +
      effectMenu +
      '<p class="light-description">' +
      (flames
        ? s.colors
          ? 'Freeze frame captures the current colours so you can edit each key.'
          : 'This keyboard cannot save individual key colours.'
        : custom && !s.colors
          ? 'This keyboard did not return a compatible colour map.'
          : notes[fx] || 'The keyboard is using an onboard effect.') +
      '</p>' +
      (flames
        ? '<small class="fx-notice">Animation runs in the app only.</small>'
        : '<button type="button" class="flame-sample" data-light="flames"><i></i>Preview Flames</button>') +
      (reactive.includes(fx) ? customButton('demo', 'Test effect') : '') +
      (fx === 3
        ? '<small class="fx-notice">Neon uses the full spectrum. Picking a colour switches to Breathing.</small>'
        : fx === 0
          ? '<small class="fx-notice">Picking a colour turns on Static.</small>'
          : '') +
      '<div class="bottom light-status"><i' +
      (indicator ? ' style="background:' + indicator + '"' : '') +
      '></i>' +
      (off
        ? 'Off'
        : disabled
          ? 'Unavailable'
          : custom
            ? ids.filter((i) => s.colors[i].some((n) => n >= 8)).length +
              ' / ' +
              ids.length +
              ' keys lit'
            : colourful
              ? 'Full spectrum'
              : hex.toUpperCase()) +
      '</div></article>' +
      '<article class="light-block">' +
      settings +
      '</article>' +
      '<article class="light-block"><h2>' +
      (custom ? 'Brush colour' : 'Colour') +
      toggleHTML +
      '</h2>' +
      '<fieldset class="light-palette" ' +
      (disabled ? 'disabled' : '') +
      '><div class="light-mix">' +
      '<input type="color" id="rgb-custom" data-light="colour" aria-label="Custom colour" value="' +
      hex +
      '">' +
      '<button id="hex" type="button" title="Edit hex colour" data-light="hex">' +
      hex.toUpperCase() +
      '</button>' +
      '<input type="text" maxlength="7" spellcheck="false" aria-label="Hex colour" id="rgb-hex-input" data-light="hex-input" value="' +
      hex.toUpperCase() +
      '" hidden>' +
      '<span class="light-rgb-text">' +
      color.join(' · ') +
      '</span></div>' +
      picker(color) +
      '<div class="light-colours">' +
      palette
        .map(
          (h) =>
            '<button type="button" aria-label="Use colour ' +
            h +
            '" data-light="swatch" data-color="' +
            h +
            '" style="--swatch:' +
            h +
            '" aria-pressed="' +
            (hex === h && !colourful) +
            '">' +
            (hex === h && !colourful ? icon('check', 15) : '') +
            '</button>',
        )
        .join('') +
      '</div>' +
      '<div class="light-hue"><input aria-label="Colour spectrum" class="range" data-light="hue" type="range" min="0" max="359" value="' +
      hsv(color)[0] +
      '"></div>' +
      recentRow() +
      '</fieldset>' +
      (disabled ? '<small>' + 'Select a supported effect to edit colour.' + '</small>' : '') +
      '</article>' +
      (typeof sideLighting === 'undefined' ? '' : sideLighting.panel(s))
    );
  }
  function hueOf(c) {
    const [r, g, b] = c,
      hi = Math.max(...c),
      d = hi - Math.min(...c);
    if (!d) return 0;
    return (
      Math.round(
        360 * wrap((hi === r ? (g - b) / d : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6),
      ) % 360
    );
  }

  function chooseColor(value) {
    noteColor(value);
    if (flames) {
      updateLight({ rgb: value.slice(), bright: flames.bright || lastBright() });
      return;
    }
    if (painting(scene)) {
      brushRGB = value.slice();
      tool = 'brush';
      render();
      return;
    }
    const l = state().light,
      alt = l.effect === 3 ? 2 : l.effect === 0 ? 1 : null;
    const delta = alt ? { ...readFX(alt), effect: alt, option: 0 } : {};
    updateLight(
      {
        ...delta,
        rgb: value.slice(),
        rainbow: false,
        bright: delta.bright || l.bright || lastBright(),
      },
      true,
    );
  }

  function previewColor(value, heldHue = null) {
    const [h, s, v] = hsv(value);
    if (heldHue !== null) rememberedHue = heldHue;
    const plane = $('#colour-plane');
    plane.style.setProperty('--tone', colorHex(hsvRGB(heldHue ?? h, 1, 1)));
    if (!dragPlane) {
      plane.firstChild.style.left = s * 100 + '%';
      plane.firstChild.style.top = (1 - v) * 100 + '%';
    }
    if (heldHue === null) $('[data-light="hue"]').value = h;
    $('#hex').textContent = colorHex(value).toUpperCase();
    $('.light-rgb-text').textContent = value.join(' · ');
    if ($('#rgb-custom').value !== colorHex(value)) $('#rgb-custom').value = colorHex(value);
    if (flames) {
      scene.light = { ...flames, rgb: value.slice() };
      refresh();
      return;
    }
    if (!painting(scene)) {
      const draft = state();
      Object.assign(draft.light, {
        rgb: value,
        rainbow: false,
        bright: draft.light.bright || lastBright(),
      });
      if ([0, 3].includes(draft.light.effect)) draft.light.effect = draft.light.effect === 0 ? 1 : 2;
      lightPaint(draft);
      if (reactive.includes(draft.light.effect) && performance.now() > demoUntil - 500) demoPulse();
    }
  }
  let dragPlane = null;
  function adjustPlane(e) {
    const t = dragPlane,
      box = t.el.getBoundingClientRect();
    const x = clamp((e.clientX - box.left) / box.width, 0, 1),
      y = clamp((e.clientY - box.top) / box.height, 0, 1);
    t.el.firstChild.style.left = x * 100 + '%';
    t.el.firstChild.style.top = y * 100 + '%';
    t.value = hsvRGB(t.h, x, 1 - y);
    previewColor(t.value, t.h);
  }
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('#colour-plane');
    if (!el || el.closest('fieldset:disabled') || view !== 'rgb' || busy || dlg.open || e.button !== 0)
      return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    dragPlane = { id: e.pointerId, el, h: +$('[data-light="hue"]').value };
    adjustPlane(e);
  });
  document.addEventListener('pointermove', (e) => {
    if (e.pointerId === dragPlane?.id) adjustPlane(e);
  });
  document.addEventListener('pointerup', (e) => {
    if (e.pointerId !== dragPlane?.id) return;
    const t = dragPlane;
    dragPlane = null;
    if (view === 'rgb' && t.el.isConnected && !busy) chooseColor(t.value);
  });
  function cancelPlane() {
    if (!dragPlane) return;
    dragPlane = null;
    if (view === 'rgb') render();
  }
  document.addEventListener('pointercancel', cancelPlane);
  window.addEventListener('blur', cancelPlane);
  function fill(dots) {
    if (!dots.size || !painting(scene)) return;
    edit((p) => {
      const l = state().light;
      p.light = { ...l, ...customPatch(), bright: l.bright || lastBright() };
      const colors = (p.colors ??= {});
      for (const [i, value] of dots) colors[i] = value.slice();
    });
  }
  function useDropper(i) {
    if (!painting(scene)) return;
    brushRGB = scene.colors[i].slice();
    tool = 'brush';
    render();
  }
  function paintKey(i, e) {
    if (view !== 'rgb' || busy || !byId[i] || !scene) return;
    if (!painting(scene)) {
      demoPulse(i);
      return;
    }
    if (e?.button === 2 || e?.altKey || tool === 'pick') return useDropper(i);
    const value = tool === 'erase' ? black : brushRGB;
    if (stroke) {
      stroke.pending.set(i, value);
      return;
    }
    fill(new Map([[i, value]]));
  }
  function stopStroke(write = true) {
    const group = stroke;
    stroke = null;
    if (!group) return;
    if (
      write &&
      view === 'rgb' &&
      !busy &&
      painting(scene) &&
      group.profile === active() &&
      group.device === dev &&
      scene.slot === group.slot
    )
      fill(group.pending);
    else if (view === 'rgb') lightPaint(state());
  }
  const boardKey = (e) => e.target.closest?.('#board [data-key]');

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!onLightingPage() || busy || stroke || !scene || !e.isPrimary) return;
      const el = boardKey(e);
      if (!el) return;
      const id = +el.dataset.key;
      if (!painting(scene)) {
        if (e.button === 0 && reactive.includes(scene.light.effect)) {
          pointerKey = id;
          lightInput(id, true);
        }
        return;
      }
      if (view !== 'rgb' || (e.button !== 0 && e.button !== 2)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (tool === 'pick' || e.button === 2 || e.altKey) return useDropper(id);
      const rect = $('#board').getBoundingClientRect();
      stroke = {
        profile: active(),
        device: dev,
        slot: scene.slot,
        pointer: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        pending: new Map(),
        spacing: Math.max(4, rect.width / 48),
      };
      el.setPointerCapture?.(e.pointerId);
      const pendingStroke = stroke;
      if (!e.shiftKey && !e.ctrlKey && !e.metaKey)
        keyGear.arm(id, e, () => {
          if (stroke !== pendingStroke || stroke.pending.size !== 1) return false;
          stopStroke(false);
          return true;
        });
      paintKey(id, e);
      refresh();
    },
    true,
  );
  document.addEventListener('pointermove', (e) => {
    if (!stroke || e.pointerId !== stroke.pointer) return;
    const { x, y, spacing, pending } = stroke;
    const dx = e.clientX - x,
      dy = e.clientY - y;
    const count = clamp(Math.ceil(Math.hypot(dx, dy) / spacing), 1, 150);
    const before = pending.size;
    for (let j = 1; j <= count; j++) {
      const el = document
        .elementFromPoint(x + (dx * j) / count, y + (dy * j) / count)
        ?.closest('#board [data-key]');
      if (el) paintKey(+el.dataset.key);
    }
    stroke.x = e.clientX;
    stroke.y = e.clientY;
    if (pending.size !== before) refresh();
  });
  function releasePointer() {
    if (pointerKey == null) return;
    const id = pointerKey;
    pointerKey = null;
    lightInput(id, false);
  }
  // Key gear can capture the release in Quick Settings.
  window.addEventListener('pointerup', releasePointer, true);
  window.addEventListener('pointercancel', releasePointer, true);
  document.addEventListener('pointerup', (e) => {
    if (stroke && e.pointerId === stroke.pointer) stopStroke();
  });
  document.addEventListener('pointercancel', () => stopStroke(false));
  document.addEventListener('contextmenu', (e) => {
    if (view === 'rgb' && painting(scene) && boardKey(e)) e.preventDefault();
  });
  window.addEventListener('blur', () => {
    pointerKey = null;
    presses.clear();
    clearDemo();
    stopStroke(false);
    if (scene) queueMicrotask(refresh);
  });
  document.addEventListener('visibilitychange', () => {
    previous = null;
    refresh();
  });

  document.addEventListener(
    'click',
    (e) => {
      if (view !== 'rgb' || busy || !scene) return;
      const el = boardKey(e);
      if (el && e.detail === 0) return paintKey(+el.dataset.key, e);
      const b = e.target.closest('button[data-light]');
      if (!b || b.disabled) return;
      e.stopImmediatePropagation();
      const id = b.dataset.light;
      if (id === 'flames') return setMode('flames');
      if (id === 'discard-flames') {
        flames = null;
        render();
        return;
      }
      if (id === 'copy') return copyRGB();
      if (id === 'paste') return pasteRGB();
      if (id === 'freeze') return freeze();
      if (id === 'recent') return chooseColor(rgb(b.dataset.saved));
      if (id === 'demo') return demoPulse();
      if (id === 'swatch') return chooseColor(rgb(b.dataset.color));
      if (id === 'effects') {
        if (flames) {
          const fx = state().light.effect;
          setMode(fx === 13 ? lastEffect?.effect ?? 4 : fx);
        } else if (scene.light.effect === 13) setMode(lastEffect?.effect ?? 4);
        return;
      }
      if (id === 'custom') {
        if (scene.light.effect !== 13) setMode(13);
        return;
      }
      if (id === 'rainbow')
        return updateLight(
          { rainbow: !scene.light.rainbow, bright: scene.light.bright || lastBright() },
          true,
        );
      if (id === 'hex') {
        const input = $('#rgb-hex-input');
        b.hidden = true;
        input.hidden = false;
        input.select();
        return;
      }
      if (Object.hasOwn(tools, id)) {
        tool = id;
        render();
        return;
      }
      if (id.startsWith('fill-')) {
        const group = subsets[id.slice(5)];
        if (group) fill(new Map(group.map((i) => [i, tool === 'erase' ? black : brushRGB])));
      }
    },
    true,
  );
  const swatchInput = (e) => {
    if (view !== 'rgb' || busy || !scene || !e.target.dataset.light) return;
    const el = e.target,
      id = el.dataset.light;
    if (!['colour', 'hue', 'bright', 'speed', 'effect', 'direction', 'hex-input'].includes(id)) return;
    e.stopImmediatePropagation();
    const commit = e.type === 'change';
    if (id === 'effect') {
      if (commit) setMode(el.value === 'flames' ? el.value : +el.value);
      return;
    }
    if (id === 'direction') {
      if (commit) updateLight({ option: +el.value });
      return;
    }
    if (id === 'hex-input') {
      el.setCustomValidity('');
      const val = el.value.trim().replace(/^#/, '');
      if (e.type === 'input' && /^[0-9a-fA-F]{6}$/.test(val)) previewColor(rgb('#' + val));
      return;
    }
    if (id === 'colour' || id === 'hue') {
      const value = id === 'hue' ? hsvRGB(+el.value, 1, 1) : rgb(el.value);
      if (commit) chooseColor(value);
      else previewColor(value, id === 'hue' ? +el.value : null);
      return;
    }
    const n = +el.value;
    if (commit) {
      updateLight({ [id]: n });
      return;
    }
    el.style.setProperty('--fill', n * 25 + '%');
    $('[data-light-output="' + id + '"]').textContent = id === 'bright' ? n * 25 + '%' : n + 1 + ' / 5';
    if (flames) {
      flames[id] = n;
      const freezeButton = $('[data-light="freeze"]');
      if (freezeButton) freezeButton.disabled = !flames.bright || !scene.colors;
      refresh();
      return;
    }
    const draft = state();
    draft.light[id] = n;
    lightPaint(draft);
  };
  document.addEventListener('input', swatchInput, true);
  document.addEventListener('change', swatchInput, true);
  function endHex(field, commit) {
    const text = field.value.trim().replace(/^#/, '');
    const original = $('#hex');
    if (!original || field.hidden) return;
    field.hidden = true;
    original.hidden = false;
    field.value = original.textContent;
    const expanded = /^[0-9a-f]{3}$/i.test(text) ? [...text].map((x) => x + x).join('') : text;
    if (commit && /^[0-9a-f]{6}$/i.test(expanded)) chooseColor(rgb('#' + expanded));
    else {
      if (commit) toast('Invalid colour', 'Enter 3 or 6 hex digits.');
      render();
    }
  }
  document.addEventListener('focusout', (e) => {
    if (e.target.id === 'rgb-hex-input') endHex(e.target, true);
  });
  document.addEventListener('keydown', (e) => {
    if (view === 'rgb' && e.target.id === 'rgb-hex-input' && ['Escape', 'Enter'].includes(e.key)) {
      e.stopImmediatePropagation();
      e.preventDefault();
      endHex(e.target, e.key === 'Enter');
      return;
    }
    if (
      view === 'rgb' && !community.kind() &&
      !busy &&
      !dlg.open &&
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      !e.target.matches('input,textarea,select') &&
      ['KeyC', 'KeyV'].includes(e.code)
    ) {
      e.preventDefault();
      if (!e.repeat) (e.code === 'KeyC' ? copyRGB : pasteRGB)();
      return;
    }
    if (e.key === 'Escape' && stroke) {
      stopStroke(false);
      return;
    }
    if (
      !onLightingPage() ||
      busy ||
      e.repeat ||
      e.target.matches('input,select,textarea') ||
      $('dialog[open]')
    )
      return;
    const k = byCode[e.code];
    if (k)
      queueMicrotask(() => {
        if (held.has(k.i)) lightInput(k, true);
      });
  });
  document.addEventListener('keyup', (e) => {
    if (!onLightingPage()) return;
    const k = byCode[e.code];
    if (k) queueMicrotask(() => lightInput(k, false));
  });
  return {
    lightingPanel,
    lightPaint,
    paintKey,
    lightInput,
    rgbTools,
    previewGradient,
    applyGradient,
    rgbSample,
    presetPixels,
    applySharedLight,
  };
})();
