// The Colour Studio paints standard per-key RGB records. Only a finished
// edit enters the live write queue. Preview colours never touch the profile.
const gradientPanel = (() => {
  const themes = [
    ['Aurora', ['#5134ff', '#00c2fc', '#3aff8e']],
    ['Sunset', ['#811aff', '#ff3278', '#ffc342']],
    ['Ice', ['#1835f2', '#33adff', '#dcffff']],
    ['Ember', ['#a00026', '#ff3711', '#ffe057']],
    ['Orchid', ['#5219d8', '#cd50ff', '#ffbfdc']],
    ['Lagoon', ['#0845a9', '#00c1ae', '#d5ff67']],
  ];
  const gaming = new Set(
    'KeyW KeyA KeyS KeyD KeyQ KeyE KeyR KeyF KeyZ KeyX KeyC KeyV ShiftLeft ControlLeft Space Digit1 Digit2 Digit3 Digit4 Digit5'.split(
      ' ',
    ),
  );
  const zones = [
    ['All keys', keys],
    ['WASD', keys.filter((k) => /^Key[WASD]$/.test(k.code))],
    ['Arrows', keys.filter((k) => k.code.startsWith('Arrow'))],
    ['Gaming keys', keys.filter((k) => gaming.has(k.code))],
    ['Letters', keys.filter((k) => k.code.startsWith('Key'))],
    ['Number row', keys.filter((k) => k.y === 0)],
    ['Modifiers', keys.filter((k) => /^(Shift|Alt|Control|Meta|Fn)/.test(k.code))],
  ];
  const directions = ['Left to right', 'Top to bottom', 'Diagonal', 'Centre out', 'Radial'];
  let config = { zone: 0, direction: 0, spread: 100, stops: themes[0][1].slice() };
  let showing = null;
  const label = (cfg) => zones[cfg.zone][1].length + ' keys';
  const help = (cfg) => 'Pick or edit a gradient to paint ' + label(cfg);
  const options = (arr, idx) => arr.map((name, i) => option(i, name, idx)).join('');
  const selector = (key, name, arr, title) =>
    '<select id="gs-' +
    key +
    '" data-gs="' +
    key +
    '" aria-label="' +
    name +
    '" title="' +
    title +
    '">' +
    options(arr, config[key]) +
    '</select>';
  const brush =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17c2-4 5-4 6-1 2 4-4 5-7 5 2-1 1-3 1-4Zm5-2L18 3a2 2 0 0 1 3 3L10 17"/></svg>';
  const swap =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 7h18l-4-4m4 14H3l4 4"/></svg>';
  const css = (stops) => 'linear-gradient(to right,' + stops.join(',') + ')';
  const trackFill = (spread) => (spread - 20) * 1.25 + '%';
  const stopName = (n) => ['Start', 'Middle', 'End'][n] + ' colour';

  // Normalise positions within the current zone. E.g. WASD spans the
  // whole colour range even though it occupies just three columns.
  function colours(cfg) {
    const group = zones[cfg.zone][1];
    const xs = group.map((k) => k.x + k.w / 2),
      ys = group.map((k) => k.y);
    const scale = (a) => {
      const start = Math.min(...a),
        width = Math.max(...a) - start;
      return a.map((t) => (width ? (t - start) / width : 0.5));
    };
    const x = scale(xs),
      y = scale(ys);
    const projection = x.map(
      (u, i) => [u, y[i], u + y[i], Math.abs(u - 0.5), Math.hypot(u - 0.5, y[i] - 0.5)][cfg.direction],
    );
    const pos = Math.max(...projection) - Math.min(...projection) < 1e-6 ? x : scale(projection);
    const stops = cfg.stops.map(rgb);
    const result = {};
    for (let n = 0; n < group.length; n++) {
      const t = clamp(0.5 + ((pos[n] - 0.5) * 100) / cfg.spread, 0, 1) * 2;
      const j = t < 1 ? 0 : 1;
      result[group[n].i] = stops[j].map((a, c) => Math.round(a + (stops[j + 1][c] - a) * (t - j)));
    }
    return result;
  }

  function panel() {
    showing = null;
    const c = config;
    const themeButtons = themes
      .map(
        ([name, stops], i) =>
          '<button type="button" data-gs="theme" data-theme="' +
          i +
          '" id="gs-theme-' +
          i +
          '" title="Preview ' +
          name +
          ' on hover. Click to paint." aria-label="Paint ' +
          name +
          ' gradient" aria-pressed="' +
          eq(stops, c.stops) +
          '"><i style="background:' +
          css(stops) +
          '"></i><span>' +
          name +
          '</span></button>',
      )
      .join('');
    const stopInputs = c.stops
      .map(
        (hex, i) =>
          '<input type="color" data-gs="colour" id="gs-stop-' +
          i +
          '" data-stop="' +
          i +
          '" aria-label="' +
          stopName(i) +
          '" title="' +
          stopName(i) +
          ' · ' +
          hex.toUpperCase() +
          '" value="' +
          hex +
          '">',
      )
      .join('');
    return (
      '<article id="gradient-studio" class="wide" aria-labelledby="gs-title">' +
      '<div class="gs-titlebar"><h2 id="gs-title">Colour Studio</h2><output id="gs-status" aria-live="polite">' +
      help(c) +
      '</output>' +
      '<span class="grow"></span><label for="gs-zone">Zone</label>' +
      selector(
        'zone',
        'Gradient zone',
        zones.map(([name]) => name),
        'Choose which keys the next edit paints',
      ) +
      '</div>' +
      '<div class="gs-themes" role="group" aria-label="Gradient presets">' +
      themeButtons +
      '</div>' +
      '<div class="gs-controls"><div class="gs-colours"><div class="gs-stops" style="--gs-gradient:' +
      css(c.stops) +
      '">' +
      stopInputs +
      '</div>' +
      '<button type="button" id="gs-reverse" data-gs="reverse" class="btn" title="Reverse the gradient and paint this zone" aria-label="Reverse gradient">' +
      swap +
      '</button></div>' +
      selector(
        'direction',
        'Gradient direction',
        directions,
        'Set the gradient direction on this zone',
      ) +
      '<div class="gs-range"><label for="gs-spread">Spread</label><input id="gs-spread" type="range" class="range" data-gs="spread" aria-label="Gradient spread" title="Narrow the blend towards the middle" min="20" max="100" value="' +
      c.spread +
      '" style="--fill:' +
      trackFill(c.spread) +
      '"><output for="gs-spread" id="gs-percent">' +
      c.spread +
      '%</output></div>' +
      '<button id="gs-stamp" data-gs="stamp" type="button" class="btn primary" title="Paint the current gradient on this zone" aria-label="Stamp gradient">' +
      brush +
      'Stamp</button></div>' +
      '</article>'
    );
  }

  function control(e) {
    if (view !== 'rgb' || busy || dlg.open || !e.target?.closest) return null;
    return e.target.closest('#gradient-studio [data-gs]');
  }
  function status(text) {
    const out = $('#gs-status');
    if (out && out.textContent !== text) out.textContent = text;
  }
  function draft(el) {
    const c = { ...config, stops: config.stops.slice() };
    const key = el.dataset.gs;
    if (key === 'theme') c.stops = themes[+el.dataset.theme][1].slice();
    else if (key === 'colour') c.stops[+el.dataset.stop] = el.value;
    else if (key === 'reverse') c.stops.reverse();
    else if (key === 'spread' || key === 'direction' || key === 'zone') c[key] = +el.value;
    return c;
  }
  function strip(cfg) {
    const line = $('#gradient-studio .gs-stops');
    if (line) line.style.setProperty('--gs-gradient', css(cfg.stops));
    const input = $('#gs-spread');
    if (input) {
      input.style.setProperty('--fill', trackFill(cfg.spread));
      $('#gs-percent').textContent = cfg.spread + '%';
    }
  }
  function show(el) {
    if (!el || (showing === el && el.tagName === 'BUTTON')) return;
    const cfg = draft(el);
    showing = el;
    if (el.tagName !== 'BUTTON') strip(cfg);
    status('Preview · ' + label(cfg));
    previewGradient(colours(cfg));
  }
  function clear() {
    const el = showing;
    showing = null;
    if (!el?.isConnected || view !== 'rgb') return;
    if (el.dataset.gs === 'spread') el.value = String(config.spread);
    if (el.dataset.gs === 'colour') el.value = config.stops[+el.dataset.stop];
    strip(config);
    status(help(config));
    previewGradient(null);
  }
  function finish(el) {
    const cfg = draft(el);
    clear();
    config = cfg;
    if (el.dataset.gs === 'zone') {
      status(help(cfg));
      return;
    }
    const returnFocus = document.activeElement === el && el.matches(':focus-visible');
    applyGradient(colours(cfg));
    if (returnFocus && !dlg.open) document.getElementById(el.id)?.focus({ preventScroll: true });
  }
  const previewButton = (el) =>
    el?.tagName === 'BUTTON' && ['theme', 'reverse', 'stamp'].includes(el.dataset.gs);
  // A real pointer move avoids stale hover states after a new panel mounts
  // under the cursor, including immediately after undo/redo.
  document.addEventListener('pointermove', (e) => {
    if (e.buttons || e.pointerType === 'touch') return;
    const el = control(e);
    if (previewButton(el)) show(el);
  });
  document.addEventListener('pointerout', (e) => {
    if (previewButton(showing) && showing.contains(e.target) && !showing.contains(e.relatedTarget))
      clear();
  });
  document.addEventListener('click', (e) => {
    const el = control(e);
    if (previewButton(el)) finish(el);
  });
  document.addEventListener('input', (e) => {
    const el = control(e);
    if (el && ['spread', 'colour'].includes(el.dataset.gs)) show(el);
  });
  document.addEventListener('change', (e) => {
    const el = control(e);
    if (el && ['zone', 'direction', 'spread', 'colour'].includes(el.dataset.gs)) finish(el);
  });
  document.addEventListener('focusout', (e) => {
    if (showing === e.target) clear();
  });
  // Chromium can omit 'change' for a drag ending at its starting value.
  document.addEventListener('pointerup', () => {
    const el = showing;
    if (el?.dataset.gs !== 'spread') return;
    setTimeout(() => {
      if (showing === el && +el.value === config.spread) clear();
    });
  });
  document.addEventListener('pointercancel', clear);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.ctrlKey || e.metaKey) clear();
  });
  window.addEventListener('blur', clear);
  return panel;
})();
