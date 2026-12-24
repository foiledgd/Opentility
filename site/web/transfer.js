// Build a sparse plan from saved settings. Planning and previewing touch neither
// the destination profile nor USB. Confirmation creates one normal edit.
const transferButton = (() => {
  const sections = {
    act: ['Actuation', 'act'],
    rapid: ['Rapid Trigger', 'rapid'],
    dead: ['Dead zones', 'dead'],
    lighting: ['RGB lighting', 'rgb'],
    map: ['Main remaps', 'remap'],
    fn: ['Fn remaps', 'keyboard'],
    advanced: ['Advanced Keys', 'advanced'],
    performance: ['Performance', 'performance'],
  };
  const fieldSection = {
    act: 'act',
    rel: 'act',
    press: 'rapid',
    lift: 'rapid',
    rt: 'rapid',
    top: 'dead',
    dead: 'dead',
    map: 'map',
    fn: 'fn',
  };
  const lightNames = {
    effect: 'Effect',
    speed: 'Effect speed',
    bright: 'Brightness',
    rainbow: 'Rainbow',
    option: 'Effect option',
    rgb: 'Colour',
  };
  const optionNames = {
    anti: 'Accidental press protection',
    swap: 'WASD swap',
    stab: 'RT stabilization',
  };
  const pretty = (k, x) => {
    if (DIST.includes(k)) return unit(x);
    if (k === 'map' || k === 'fn') return mapped(x, k === 'fn');
    if (k === 'effect') return effects[x] || 'Onboard effect';
    if (k === 'bright' || k === 'stab') return x * 25 + '%';
    if (k === 'speed') return x + 1 + ' / 5';
    if (k === 'option') return String(x + 1);
    if (k === 'rate') return hz(x);
    if (k === 'rgb') return colorHex(x).toUpperCase();
    return x ? 'On' : 'Off';
  };
  const defaultAssignment = (i) => [0, 0, byId[i].hid, 0];
  const total = (n) => n + ' setting' + (n === 1 ? '' : 's');
  function planCopy(input) {
    const source = sanitizePatch(input),
      dst = active().patch,
      s = state(),
      onboard = current === 'device';
    const jobs = [],
      skipped = new Set();
    const add = (section, label, field, prev, target, explicit, set) => {
      // A local profile can store a value even when it happens to match the
      // current keyboard. In that case show that it only pins the value.
      const same = eq(prev, target);
      if (same && (onboard || explicit)) return;
      const line = same
        ? 'Keep ' + pretty(field, target)
        : pretty(field, prev) + ' → ' + pretty(field, target);
      jobs.push({ section, label, line, same, set });
    };
    for (const [id, row] of Object.entries(source.keys)) {
      const i = +id,
        own = dst.keys[i] || {},
        label = byId[i].name,
        kind = advKind(s, i),
        origin = source.advanced?.[i]?.kind;
      for (const [k, val] of Object.entries(row)) {
        let target = val;
        const prev = k === 'rt' ? rt(s, i) : s[k]?.[i];
        if (['map', 'fn'].includes(k)) {
          if (k === 'map' && [2, 3].includes(origin)) continue;
          if (
            !prev ||
            [9, 10].includes(prev[0]) ||
            isMacroBinding(val) ||
            (k === 'fn' && [2370, 2901].includes(dev?.deviceId) && prev[0] === 14) ||
            (k === 'map' && [2, 3].includes(kind))
          ) {
            skipped.add(label + ' · protected ' + (k === 'fn' ? 'Fn' : 'main') + ' assignment');
            continue;
          }
        } else if (DIST.includes(k)) {
          if (k === 'act' || k === 'rel') {
            if (origin === 2) continue;
            if (kind === 2) {
              skipped.add(label + ' · Dynamic Keystroke owns the actuation point');
              continue;
            }
          }
          if (prev == null) {
            skipped.add(names[k] + ' unavailable on this firmware');
            continue;
          }
          try { target = editableDistance(k, val); }
          catch (error) { skipped.add(label + ' · ' + error.message); continue; }
        }
        add(
          fieldSection[k],
          label + ' · ' + (k === 'fn' ? 'Fn remap' : names[k]),
          k,
          prev,
          target,
          Object.hasOwn(own, k),
          (p) => {
            (p.keys[i] ??= {})[k] = clone(target);
          },
        );
      }
    }
    if (source.light) {
      const result = { ...s.light, ...source.light };
      if (
        !Object.hasOwn(effects, result.effect) ||
        (result.effect === 13 && (!s.colors || result.rainbow || result.option !== 0))
      ) {
        skipped.add('This RGB effect needs a compatible colour map.');
      } else {
        for (const [key, val] of Object.entries(source.light)) {
          add(
            'lighting',
            lightNames[key],
            key,
            s.light[key],
            val,
            Object.hasOwn(dst.light || {}, key),
            (p) => {
              (p.light ??= {})[key] = clone(val);
            },
          );
        }
        if (result.effect === 13) {
          for (const [key, col] of Object.entries(source.colors || {})) {
            add(
              'lighting',
              byId[key].name + ' · LED',
              'rgb',
              s.colors[key],
              col,
              !!dst.colors?.[key],
              (p) => {
                (p.colors ??= {})[key] = clone(col);
              },
            );
          }
        }
      }
    }
    if (source.sideLight) {
      if (!s.sideLight) skipped.add('Side lighting has not been verified on this keyboard.');
      else {
        const light = semanticSideLight(source.sideLight), currentLight = semanticSideLight(s.sideLight);
        if (!eq(light, currentLight) || (!onboard && !dst.sideLight))
          jobs.push({ section: 'lighting', label: 'Side lighting', line: 'Apply side lighting settings',
            same: eq(light, currentLight), set: p => { p.sideLight = clone(light); } });
      }
    }
    if (source.rate)
      add(
        'performance',
        'Polling rate',
        'rate',
        s.rate,
        source.rate,
        !!dst.rate,
        (p) => (p.rate = source.rate),
      );
    if (source.options && !s.options)
      skipped.add('Additional performance options unavailable on this firmware.');
    else
      for (const [key, val] of Object.entries(source.options || {})) {
        add(
          'performance',
          optionNames[key],
          key,
          s.options[key],
          val,
          Object.hasOwn(dst.options || {}, key),
          (p) => {
            (p.options ??= {})[key] = val;
          },
        );
      }

    // Never break an existing SOCD pair, clear an action, or replace a macro.
    // A DKS assignment owns its primary map and actuation depth. Mod Tap owns
    // its primary map. Treat each complete action, including a pair, as one job.
    for (const [id, spec] of Object.entries(source.advanced || {})) {
      const i = +id,
        kind = spec.kind;
      if (!kind || (kind === 7 && i > spec.partner)) continue;
      const group = kind === 7 ? [i, spec.partner] : [i],
        label = listKeys(group);
      if (eq(advSpec(s, i), spec)) continue;
      if (
        group.some((key) => advKind(s, key) || [9, 10].includes(s.map[key][0])) ||
        ([2, 3].includes(kind) && (!eq(s.map[i], defaultAssignment(i)) || dst.keys[i]?.map)) ||
        (kind === 2 && (dst.keys[i]?.act != null || dst.keys[i]?.rel != null))
      ) {
        skipped.add(label + ' · existing assignment or custom actuation');
        continue;
      }
      const data = Object.fromEntries(group.map((key) => [key, source.advanced[key]]));
      try {
        applyAdvanced(clone(s), { advanced: data });
      } catch (e) {
        skipped.add(label + ' · ' + e.message);
        continue;
      }
      let line = advNames[kind];
      if (kind === 2)
        line +=
          ' · ' +
          unit(spec.first) +
          ' / ' +
          unit(spec.second) +
          ' · ' +
          spec.maps
            .filter((_, j) => spec.actions[j])
            .map((v) => mapped(v))
            .join(', ');
      if (kind === 3)
        line += ' · tap ' + mapped(spec.tap) + ' / hold ' + mapped(spec.hold) + ' · ' + spec.ms + ' ms';
      jobs.push({
        section: 'advanced',
        label,
        line,
        same: false,
        set: (p) => Object.assign((p.advanced ??= {}), clone(data)),
      });
    }
    if (source.macros && Object.keys(source.macros).length)
      skipped.add('Shared macro recordings stay on this keyboard.');
    return { jobs, skipped: [...skipped] };
  }

  function merged(list) {
    const patch = clone(active().patch);
    for (const job of list) job.set(patch);
    if (current !== 'device') sanitizePatch(patch);
    const before = state(),
      after = state(patch);
    for (const i of ids) {
      if (before.act[i] === after.act[i] && before.rel[i] === after.rel[i]) continue;
      const lo = Math.min(10, Math.floor(after.act[i] / 2));
      if (after.rel[i] >= after.act[i] || after.rel[i] < lo)
        throw Error('Check the release point for ' + byId[i].name + ' in the source profile.');
    }
    if (ids.filter((i) => i !== 59 && eq(after.map[i], defaultAssignment(i))).length < 40)
      throw Error('Keep at least 40 factory assignments so the keyboard layout stays recognizable.');
    if (dev) X68Extras.validate(before, after, { deviceId: dev.deviceId });
    return patch;
  }

  function openTransfer() {
    if (failedSync) return syncInfo();
    const destination = active(),
      board = dev,
      slot = base.slot,
      original = clone(destination.patch);
    const sources = profiles.filter((p) => p.id !== destination.id);
    if (!sources.length)
      return explain('Copy settings', 'Add or import another local profile to copy its settings here.');
    const name = current === 'device' ? 'Onboard slot ' + (slot + 1) : destination.name;
    const form =
      '<div id="transfer"><div class="tr-route"><div><label for="tr-from">Copy from</label><select id="tr-from">' +
      sources.map((p, i) => option(i, p.name, 0)).join('') +
      '</select></div>' +
      icon('right', 18) +
      '<div><label>Into active profile</label><strong>' +
      esc(name) +
      '</strong></div></div>' +
      '<div class="tr-head"><strong>Choose what to copy</strong><button type="button" id="tr-all">Select all</button></div>' +
      '<div class="tr-options"></div><div class="tr-foot"></div>' +
      '<details id="tr-preview" hidden><summary></summary><div class="tr-rows"></div></details>' +
      '<details id="tr-skipped" hidden><summary>Excluded settings</summary><div class="tr-rows"></div></details>' +
      '<div id="tr-note" role="status"></div></div>';
    let jobs = [],
      chosen = [];
    modal('Copy settings', form, 'Copy selected', () => {
      if (
        board !== dev ||
        slot !== base.slot ||
        destination !== active() ||
        !eq(original, destination.patch)
      )
        return explain('Profile changed', 'Reopen Copy settings to review the current profile.');
      if (!chosen.length) return;
      let patch;
      try {
        patch = merged(chosen);
      } catch (e) {
        return explain('Incompatible settings', e.message);
      }
      edit((p) => Object.assign(p, patch));
      if (eq(destination.patch, patch))
        toast(total(chosen.length) + ' copied', name + ' · Ctrl + Z to undo');
    });
    const select = $('#tr-from'),
      container = $('#transfer .tr-options'),
      footer = $('#transfer .tr-foot'),
      all = $('#tr-all'),
      confirm = $('#dialog [data-do="confirm"]'),
      preview = $('#tr-preview'),
      exclusions = $('#tr-skipped');
    const inputs = () => $$('#transfer [data-tr]');
    function review() {
      const checks = inputs(),
        sectionsOn = checks.filter((c) => c.checked).map((c) => c.dataset.tr);
      chosen = jobs.filter((job) => sectionsOn.includes(job.section));
      all.hidden = !checks.length;
      all.textContent = checks.length === sectionsOn.length ? 'Clear all' : 'Select all';
      const pins = chosen.filter((job) => job.same).length;
      footer.textContent = pins
        ? 'Matching values stay saved in this profile when you switch keyboards.'
        : '';
      preview.hidden = !chosen.length;
      preview.firstElementChild.textContent = 'Review ' + total(chosen.length);
      preview.lastElementChild.innerHTML = chosen
        .map(
          (job) =>
            '<div><span>' + esc(job.label) + '</span><strong>' + esc(job.line) + '</strong></div>',
        )
        .join('');
      let error = '';
      if (chosen.length)
        try {
          merged(chosen);
        } catch (e) {
          error = e.message;
        }
      confirm.disabled = !chosen.length || !!error;
      const note = $('#tr-note');
      note.classList.toggle('invalid', !!error);
      note.textContent =
        error ||
        (dev
          ? 'Changes apply immediately to slot ' + (slot + 1) + '.'
          : 'Only the selected settings will change on this computer.');
    }
    function load() {
      let skipped;
      try {
        ({ jobs, skipped } = planCopy(sources[+select.value].patch));
      } catch (e) {
        jobs = [];
        skipped = [e.message];
      }
      container.innerHTML =
        Object.entries(sections)
          .map(([id, [title, ico]]) => {
            const n = jobs.filter((j) => j.section === id).length;
            if (!n) return '';
            return (
              '<label class="tr-section">' +
              icon(ico, 18) +
              '<strong>' +
              title +
              '</strong><span title="' +
              total(n) +
              '">' +
              n +
              '</span>' +
              '<input type="checkbox" aria-label="' +
              title +
              '" data-tr="' +
              id +
              '"></label>'
            );
          })
          .join('') || '<p>No different settings to copy from this profile.</p>';
      preview.open = exclusions.open = false;
      exclusions.hidden = !skipped.length;
      exclusions.lastElementChild.innerHTML = skipped
        .map((line) => '<div>' + esc(line) + '</div>')
        .join('');
      review();
    }
    select.onchange = load;
    container.onchange = review;
    all.onclick = () => {
      const checks = inputs(),
        on = checks.some((c) => !c.checked);
      for (const c of checks) c.checked = on;
      review();
    };
    load();
  }
  action['copy-settings'] = () => settled(openTransfer);
  return () => btn('copy-settings', 'Copy settings', 'copy');
})();
