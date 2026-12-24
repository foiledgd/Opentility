// Public posts carry only a portable subset of the profile format. Validate
// both cached and network data before displaying or importing anything.
const CommunityData = (() => {
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const exactly = (x, allowed) => obj(x) && Object.keys(x).every((k) => allowed.includes(k));
  const cleanText = (s, n) =>
    s
      .replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, ' ')
      .trim()
      .slice(0, n);
  const tuning = [...DIST, 'rt'];
  const counts = (p) => [
    ...new Set([...Object.keys(p.keys), ...Object.keys(p.advanced || {})].map(Number)),
  ];
  function parse(data) {
    const invalid = () => {
      throw Error('Unsupported community preset.');
    };
    if (
      !obj(data) ||
      data.v !== 1 ||
      typeof data.name !== 'string' ||
      typeof data.description !== 'string' ||
      data.name.length > 38 ||
      data.description.length > 160
    )
      invalid();
    const name = cleanText(data.name, 38),
      description = cleanText(data.description, 160),
      { kind, patch: p } = data;
    if (!name || !obj(p) || !obj(p.keys)) invalid();
    let patch;
    if (kind === 'lighting') {
      const fields = ['effect', 'speed', 'bright', 'option', 'rainbow', 'rgb'];
      if (
        !exactly(p, ['keys', 'light', 'colors', 'sideLight']) ||
        Object.keys(p.keys).length ||
        !exactly(p.light, fields) ||
        fields.some((f) => !Object.hasOwn(p.light, f)) ||
        (p.sideLight !== undefined && (!exactly(p.sideLight, fields) ||
          fields.some(f => !Object.hasOwn(p.sideLight, f))))
      )
        invalid();
      patch = sanitizePatch(p);
      const l = patch.light;
      if (l.effect === 13) {
        if (
          l.rainbow ||
          l.option ||
          !patch.colors ||
          Object.keys(patch.colors).length !== ids.length
        )
          invalid();
      } else if (
        patch.colors ||
        (lightOptions[l.effect] && l.option >= lightOptions[l.effect].length)
      )
        invalid();
    } else if (kind === 'keyboard') {
      if (
        !exactly(p, ['keys', 'rate', 'options', 'advanced']) ||
        (p.options && !exactly(p.options, ['stab', 'anti']))
      )
        invalid();
      for (const row of Object.values(p.keys))
        if (!exactly(row, tuning) || !Object.keys(row).length) invalid();
      if (p.advanced) {
        for (const spec of Object.values(p.advanced))
          if (!exactly(spec, ['kind', 'partner']) || spec.kind !== 7) invalid();
      }
      patch = sanitizePatch(p);
      if (!counts(patch).length && !patch.rate && !Object.keys(patch.options || {}).length)
        invalid();
    } else invalid();
    const out = { v: 1, kind, name, description, patch };
    if (kind === 'keyboard') {
      const focus = Array.isArray(data.focus) ? data.focus.filter((id) => ids.includes(id)) : [];
      out.focus = focus.length ? [...new Set(focus)] : counts(patch).slice(0, 4);
      if (!out.focus.length) out.focus = [14];
    }
    return out;
  }
  function lighting(s) {
    const { effect, speed, bright, option, rgb, rainbow } = s.light;
    const light = {
      effect,
      speed,
      bright,
      option: lightOptions[effect] ? option : 0,
      rgb: clone(rgb),
      rainbow,
    };
    const p = { keys: {}, light };
    if (s.sideLight) p.sideLight = semanticSideLight(s.sideLight);
    if (!Object.hasOwn(effects, effect) || (effect === 13 && !s.colors))
      throw Error('Choose a supported RGB effect first.');
    if (effect === 13) {
      light.rainbow = false;
      p.colors = Object.fromEntries(ids.map((i) => [i, clone(s.colors[i])]));
    }
    return p;
  }
  // Copy only explicit edits by default. Never include macros, recorded
  // keystrokes, remaps, calibration, switch codes or device identifiers.
  function keyboard(profile, full = false) {
    const src = profile.id === 'device' ? capture() : profile.patch;
    const out = blank();
    const all = full && profile.id !== 'device' ? state(src) : null;
    for (const i of ids) {
      const row = {};
      if (all) {
        for (const f of DIST)
          if (all[f] && validNum(all[f][i], lows[f], highs[f])) row[f] = all[f][i];
        row.rt = rt(all, i);
        if (row.act != null && row.rel >= row.act) row.rel = Math.max(1, Math.floor(row.act / 2));
      } else if (src.keys[i]) {
        for (const f of tuning) if (src.keys[i][f] != null) row[f] = src.keys[i][f];
      }
      if (Object.keys(row).length) out.keys[i] = row;
    }
    const system = all || src;
    if (system.rate) out.rate = system.rate;
    for (const k of ['anti', 'stab'])
      if (system.options?.[k] != null) (out.options ??= {})[k] = system.options[k];
    for (const [id, pair] of Object.entries(src.advanced || {})) {
      if (pair.kind === 7) (out.advanced ??= {})[id] = { kind: 7, partner: pair.partner };
    }
    if (!counts(out).length && !out.rate && !out.options)
      throw Error('This profile has no tuning edits. Choose all keys or another profile.');
    return out;
  }

  // Offline examples are marked separately from real GitHub authors.
  function starters() {
    const result = [];
    function add(kind, name, description, patch, focus) {
      const payload = parse({ v: 1, kind, name, description, patch, focus });
      result.push({ id: 'sample-' + result.length, payload, author: 'Opentility', stars: 0 });
    }
    function gradient(name, description, stops, angle) {
      const c = stops.map(rgb);
      const colors = {};
      for (const k of keys) {
        const pos =
          (((k.x + k.w / 2) / 16) * 0.72 + ((angle ? k.y : 4 - k.y) / 4) * 0.28) *
          (stops.length - 1);
        const index = Math.floor(pos),
          f = pos - index;
        colors[k.i] = c[index].map((v, i) => Math.round(v + f * (c[index + 1][i] - v)));
      }
      add('lighting', name, description, {
        keys: {},
        light: { ...demo().light, effect: 13, rainbow: false },
        colors,
      });
    }
    gradient(
      'Northern Lights',
      'A diagonal fade from violet through turquoise to mint.',
      ['#712bff', '#2956ff', '#02d7c3', '#a4ffbd'],
      true,
    );
    gradient(
      'Afterglow',
      'A warm wash of magenta, coral and amber.',
      ['#9020f2', '#ff246a', '#ff612e', '#ffe58e'],
      false,
    );
    function effect(name, description, id, hex, rainbow, option = 0) {
      add('lighting', name, description, {
        keys: {},
        light: { effect: id, speed: 3, bright: 4, option, rainbow, rgb: rgb(hex) },
      });
    }
    effect(
      'Tidal Wave',
      'Cool blue light rolls across the keys from right to left.',
      4,
      '#38cfff',
      false,
      1,
    );
    effect('Orbit', 'A clockwise spectrum centred on the board.', 15, '#6b4cff', true, 1);
    effect(
      'Impact',
      'Press a key to send a turquoise pulse across the surrounding keys.',
      5,
      '#23ffbc',
      false,
    );
    gradient(
      'Blue Hour',
      'An icy per-key gradient from indigo to soft pink.',
      ['#2217c6', '#298aff', '#79dbff', '#cea1ff', '#ff8dd4'],
      true,
    );
    const wasd = [14, 9, 15, 21],
      arrows = [77, 82, 83, 89];
    const tune = (which, act, press, lift) =>
      uniform(which, { act, rel: act / 2, rt: true, press, lift });
    add(
      'keyboard',
      'Quick strafe',
      'Light movement keys with a short, even reset on WASD.',
      tune(wasd, 50, 20, 20),
      wasd,
    );
    add(
      'keyboard',
      'Steady typing',
      'Deeper actuation on the letter keys. Rapid Trigger is off for this group.',
      uniform(
        keys.filter((k) => k.code.startsWith('Key')).map((k) => k.i),
        { act: 200, rel: 135, rt: false },
      ),
      [14],
    );
    add(
      'keyboard',
      'Arrow sprint',
      'A quick press with a slightly longer release on the four arrows.',
      tune(arrows, 75, 20, 35),
      arrows,
    );
    add(
      'keyboard',
      'A & D priority',
      'Last input wins when A and D overlap. Check your game’s rules before using Snappy Tappy.',
      {
        ...tune([9, 21], 80, 30, 30),
        advanced: { 9: { kind: 7, partner: 21 }, 21: { kind: 7, partner: 9 } },
      },
      [9, 21],
    );
    add(
      'keyboard',
      'Feather touch',
      'Adjust only Space and the two Shift keys for a light press.',
      tune([41, 4, 76], 60, 15, 25),
      [41, 4, 76],
    );
    add(
      'keyboard',
      'Number row',
      'A deliberate press for the top number row. All other keys keep their settings.',
      uniform(
        keys.filter((k) => k.code.startsWith('Digit')).map((k) => k.i),
        { act: 225, rel: 150, rt: false },
      ),
      [7],
    );
    return result;
  }
  return { parse, lighting, keyboard, counts, starters };
})();
