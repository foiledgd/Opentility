let mapLayer = 'map',
  mapFilter = 'Shortcuts',
  dragBinding = -1;
function slotButtons() {
  if (!dev) return '';
  return (
    '<div class="slots" role="group" aria-label="Onboard slots">' +
    [0, 1, 2, 3]
      .map(
        (n) =>
          '<button class="btn" data-slot="' +
          n +
          '" aria-pressed="' +
          (n === base.slot) +
          '">' +
          icon(n === base.slot ? 'check' : 'profiles', 15) +
          'Slot ' +
          (n + 1) +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
function toolsCard() {
  const manufacturer = driverHref(modelInfo());
  const options = dev
    ? '<dl>' +
      [
        ['Snappy Tappy', base.snap],
        ['Dynamic Keystroke', base.dks && base.actions && base.layers],
        ['Mod Tap', base.mt && base.layers],
        ['Fn layer', base.fn],
        ['Macro slots', base.macros],
        ['Per-key RGB', base.colors],
      ]
        .map(
          ([name, yes]) => '<dt>' + name + '</dt><dd>' + (yes ? 'Available' : 'Unavailable') + '</dd>',
        )
        .join('') +
      '</dl>'
    : '';
  return (
    '<article class="wide"><h2>Device tools</h2>' +
    options +
    '<p>For calibration, factory reset or firmware updates, use your keyboard manufacturer’s tools. Disconnect here before opening another keyboard app.</p><div class="buttons">' +
    (dev ? btn('disconnect', 'Disconnect', 'usb') : '') +
    (manufacturer ? safeLink(manufacturer, 'Manufacturer support') : '') +
    '</div></article>'
  );
}
function bindingReason(s, i) {
  if (!byId[i]) return 'Select a key to remap it.';
  if (i === 59 || s.map[i][0] === 10) return 'Fn is reserved by the keyboard.';
  if (mapLayer === 'fn' && s.fn?.[i]?.[0] === 14) return 'This wireless shortcut is reserved.';
  if (mapLayer === 'fn') return s.fn ? '' : 'Fn is unavailable on this firmware.';
  if ((s.mode[i] & 127) !== 0) return 'Remove the advanced assignment first.';
  return '';
}
action['disable-key'] = () => assignBinding(-2);
action.shortcut = () => {
  const mods = ['Ctrl', 'Shift', 'Alt', 'Win', 'Right Ctrl', 'Right Shift', 'Right Alt', 'Right Win'];
  const modifier = (number, defaultValue) =>
    '<select aria-label="Modifier ' +
    number +
    '" id="mod' +
    number +
    '">' +
    (number === 2 ? option(0, 'None', defaultValue) : '') +
    mods.map((m, i) => option(224 + i, m, defaultValue)).join('') +
    '</select>';
  const i = first();
  modal(
    'Combination key',
    '<p>Choose up to two modifiers and a key for ' +
      esc(byId[i].name) +
      '.</p><div class="chord">' +
      modifier(1, 224) +
      modifier(2, 0) +
      '<select aria-label="Main key" id="mainkey">' +
      choices
        .filter((c) => !c[2] && c[1] <= 115)
        .map((c) => option(c[1], c[0], 6))
        .join('') +
      '</select></div>',
    'Assign',
    () => {
      const a = +$('#mod1').value,
        b = +$('#mod2').value;
      writeBinding(i, [0, a, +$('#mainkey').value, a === b ? 0 : b]);
    },
  );
};
// Actuation preview. Only a connected board supplies real analog values.
// Dragging the demonstration switch never changes the configuration.
let meterTimer = 0,
  meterRunning = false,
  meterBad = null,
  meterPointer = null,
  meterSeen = null,
  previewID = null;
function meterCard(s) {
  return (
    '<article class="movement"><h2>Visual Feedback</h2><p>Press a key or drag the switch to test the actuation point. Yellow means the key has activated.</p><label>Pressed key</label><div class="readout"><strong id="pressed-preview">' +
    esc(byId[first()].label) +
    '</strong>' +
    icon('right', 15) +
    '<div class="measuring"><i></i><b><span>' +
    unit(s.act[first()]) +
    '</span></b></div><span id="sensor-reading">' +
    (dev ? 'Waiting for input' : 'Preview') +
    '</span></div><div class="bottom buttons">' +
    btn('wasd', 'WASD') +
    btn('arrow', '↑') +
    btn('space', 'Space') +
    '</div></article>'
  );
}
function paintMeter(i, n, measured, manual = false) {
  const gauge = $('.gauge');
  if (!gauge || !byId[i]) return;
  const percent = clamp(n / 3.5, 0, 100),
    limit = previewID?.act[i] ?? 150,
    hit = n >= limit;
  const mark = $('.measuring b');
  gauge.style.setProperty('--travel', percent / 100);
  gauge.classList.toggle('activated', hit);
  $('#depth').style.height = percent + '%';
  $('#threshold').style.top = clamp(limit / 3.5, 0, 100) + '%';
  if (n || meterSeen !== null || manual) {
    meterSeen = i;
    $('#feedback').textContent =
      byId[i].name +
      ' · ' +
      (manual ? 'Preview · ' : '') +
      (measured || manual ? unit(n) : n ? 'Pressed' : 'Released');
  }
  if (!mark) return;
  $('.measuring i').style.height = percent + '%';
  $('.readout').classList.toggle('activated', hit);
  mark.style.top = clamp(limit / 3.5, 0, 100) + '%';
  mark.firstChild.textContent = unit(limit);
  $('#pressed-preview').textContent = byId[i].label;
  $('#sensor-reading').textContent = manual
    ? 'Preview · ' + unit(n)
    : measured
      ? unit(n)
      : n
        ? 'Pressed'
        : 'Released';
}
function allowedMeter() {
  return (
    dev &&
    prefs.meter &&
    dev !== meterBad &&
    ['act', 'quick', 'dead', 'rapid'].includes(view) &&
    !document.hidden &&
    !dlg.open &&
    !busy &&
    !syncing() &&
    !failedSync &&
    !meterPointer &&
    !testing
  );
}
function refreshMeter(s) {
  previewID = s;
  if (
    !meterTimer &&
    !meterRunning &&
    dev &&
    ['act', 'quick', 'rapid', 'dead'].includes(view) &&
    dev !== meterBad
  )
    meterTimer = setTimeout(readMeter, 95);
}
async function readMeter() {
  meterTimer = 0;
  const d = dev;
  if (!allowedMeter()) {
    if (
      prefs.meter &&
      !document.hidden &&
      d &&
      !failedSync &&
      ['act', 'quick', 'rapid', 'dead'].includes(view)
    )
      meterTimer = setTimeout(readMeter, 240);
    return;
  }
  meterRunning = true;
  try {
    const v = await d.travel();
    if (!allowedMeter() || dev !== d) return;
    let index = first();
    for (const i of ids) {
      if (v[i] > v[index]) index = i;
      const bar = keyDOM[i].firstChild.lastChild,
        h = clamp(v[i] / 3.5, 0, 100) + '%';
      if (bar.style.height !== h) bar.style.height = h;
    }
    if (!v[index] && meterSeen === null) return;
    paintMeter(v[index] ? index : meterSeen, v[index], true);
  } catch {
    if (d === dev) {
      meterBad = d;
      if ($('#feedback')) $('#feedback').textContent = 'Digital input only · Try Key Tester.';
    }
  } finally {
    meterRunning = false;
    if (dev && dev !== meterBad && !document.hidden && ['act', 'quick', 'rapid', 'dead'].includes(view))
      meterTimer = setTimeout(readMeter, 48);
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshMeter(state());
});
function gaugeDrag(e) {
  const slot = $('.gauge .slot');
  if (!slot) return;
  const r = (slot.clientHeight ? slot : slot.parentElement).getBoundingClientRect(),
    n = clamp(Math.round(((e.clientY - r.top) * 350) / r.height), 0, 350);
  paintMeter(first(), n, false, true);
}
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.gauge');
  if (!el || e.button !== 0) return;
  e.preventDefault();
  el.setPointerCapture(e.pointerId);
  meterPointer = e.pointerId;
  if (e.clientY < $('.gauge .slot').getBoundingClientRect().top) paintMeter(first(), 350, false, true);
  else gaugeDrag(e);
});
document.addEventListener('pointermove', (e) => {
  if (e.pointerId === meterPointer) gaugeDrag(e);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
  document.addEventListener(type, (e) => {
    if (meterPointer !== e.pointerId) return;
    meterPointer = null;
    paintMeter(first(), 0, false, true);
  });
for (const type of ['keydown', 'keyup'])
  document.addEventListener(type, (e) => {
    if (!e.target.closest('.gauge') || !['Enter', 'Space'].includes(e.code)) return;
    e.preventDefault();
    paintMeter(first(), type === 'keyup' ? 0 : 350, false, true);
  });

// Compact per-key summary appears above the physical key after a short hover.
const bubble = document.createElement('div');
bubble.id = 'key-summary';
bubble.hidden = true;
document.body.append(bubble);
let tipTimer = 0;
function closeKeyTip() {
  clearTimeout(tipTimer);
  bubble.hidden = true;
}
function showKeyTip(k) {
  if (!prefs.tips) return;
  closeKeyTip();
  if (!k || !['act', 'rapid', 'quick', 'dead', 'remap'].includes(view)) return;
  tipTimer = setTimeout(() => {
    if (keyGear.active() || brush || busy || dlg.open || !k.matches(':hover')) return;
    const s = state(),
      i = +k.dataset.key,
      key = byId[i],
      pair = advPartner(s, i);
    const detail = pair !== null ? 'Snappy Tappy · ' + byId[pair].label : advNames[advKind(s, i)] || '';
    bubble.innerHTML =
      '<strong>' +
      esc(key.name) +
      '</strong><span>' +
      unit(s.act[i]) +
      '</span><small>' +
      esc(
        view === 'remap'
          ? mapped(s[mapLayer][i], mapLayer === 'fn')
          : view === 'dead'
            ? unit(s.dead[i]) + ' bottom'
            : rt(s, i)
              ? 'RT ↓ ' + mm(s.press[i]) + ' ↑ ' + mm(s.lift[i]) + ' mm'
              : 'Rapid Trigger off',
      ) +
      (detail ? '<br>' + esc(detail) : '') +
      '</small>';
    const r = k.getBoundingClientRect();
    bubble.hidden = false;
    bubble.style.left =
      clamp(r.left + r.width / 2 - bubble.offsetWidth / 2, 8, innerWidth - bubble.offsetWidth - 8) +
      'px';
    bubble.style.top =
      (r.top > bubble.offsetHeight + 12 ? r.top - bubble.offsetHeight - 6 : r.bottom + 6) + 'px';
  }, 370);
}
$('#board').addEventListener('pointerover', (e) => {
  if (e.pointerType === 'mouse') showKeyTip(e.target.closest('.key'));
});
$('#board').addEventListener('pointerout', closeKeyTip);
document.addEventListener('scroll', closeKeyTip, true);
document.addEventListener('pointerdown', closeKeyTip, true);
window.addEventListener('blur', closeKeyTip);

const switchModels = {
  0: 'Outemu',
  1: 'Magnetic Jade',
  2: 'Magnetic Jade Pro',
  3: 'Magnetic Jade Gaming',
  4: 'Heavenly King',
  5: 'Magneto',
  46: 'Red Sky Axis',
  70: 'Li Yu (璃玉轴)',
};
const switchAllowed = (n) => Object.hasOwn(switchModels, n) &&
  (n !== 46 || [2901, 2902, 3650].includes(dev?.deviceId)) &&
  (n !== 70 || dev?.deviceId === 3650);
const switchName = (n) => switchModels[n] || 'Unknown switch ' + n;
function performancePanel(s) {
  const opt = s.options,
    i = first(),
    switches = s.switches;
  const code = !switches || !selected.size || someMixed(s, 'switches') ? -1 : switches[i];
  const canSwitch = dev && current === 'device' && switches && selected.size;
  return (
    (rates.includes(s.rate) ? rateCard(s) : '') +
    '<article><h2>RT Stabilization</h2><p>Reduce repeated triggers near the bottom of a press. Stronger filtering can add delay.</p><label for="stab">Stabilization strength</label><select ' +
    (!opt ? 'disabled' : '') +
    ' id="stab">' +
    (opt
      ? [0, 1, 2, 3, 4].map((n) => option(n, n ? n * 25 + '%' : 'Off', opt.stab)).join('') +
        (opt.stab === 5 ? option(5, '125% (onboard)', opt.stab) : '')
      : '<option>Unavailable</option>') +
    '</select>' +
    '<div class="bottom">' +
    btn('nav-rapid', 'Rapid Trigger', 'rapid') +
    '</div></article>' +
    '<article><h2>Keyboard Options</h2><div class="subrow"><strong>Anti-accidental trigger</strong>' +
    toggle('anti', !!opt?.anti, 'Anti-accidental trigger', !opt) +
    '</div><p>Filter small vibrations that could register as keypresses.</p>' +
    '<div class="subrow"><strong>Swap WASD and arrows</strong>' +
    toggle('swap', !!opt?.swap, 'Swap WASD and arrows', !opt) +
    '</div><p>Exchange these two key groups on the main layer. Check any custom mappings first.</p>' +
    (!opt ? notice('This keyboard did not report these options.') : '') +
    '</article>' +
    '<article><h2>Switch Type</h2><p>Match the installed switch on the selected keys. Recalibrate in the web driver after a replacement.</p><label for="switch-type">' +
    esc(selected.size ? listKeys([...selected], 4) : 'Select a key') +
    '</label>' +
    '<select id="switch-type" ' +
    (canSwitch ? '' : 'disabled') +
    '>' +
    option(
      -1,
      !switches ? 'Unavailable' : selected.size ? 'Mixed or unknown' : 'Select a key',
      Object.hasOwn(switchModels, code) ? code : -1,
    ) +
    Object.entries(switchModels)
      .filter(([n]) => switchAllowed(+n))
      .map(([n, name]) => option(+n, name, code))
      .join('') +
    '</select><div class="bottom">' +
    (!dev
      ? btn('connect', 'Connect Keyboard', 'usb')
      : current !== 'device'
        ? btn('use-onboard', 'Open onboard profile', 'usb')
        : btn('nav-settings', 'Device tools', 'gear')) +
    '</div></article>'
  );
}
function optionEdit(f, v) {
  if (state().options) edit((p) => ((p.options ??= {})[f] = v));
}
action.anti = () => optionEdit('anti', Number(!state().options.anti));
action.swap = () => optionEdit('swap', Number(!state().options.swap));
action['use-onboard'] = () =>
  settled(() => {
    freshEdits();
    current = 'device';
    render();
  });
document.addEventListener('change', (e) => {
  if (view !== 'performance' || busy) return;
  const n = +e.target.value;
  if (e.target.id === 'stab') return optionEdit('stab', n);
  if (e.target.id !== 'switch-type' || !switchAllowed(n) || !dev || current !== 'device')
    return;
  const group = [...selected];
  render();
  modal(
    'Confirm installed switch',
    '<p>Use <strong>' +
      esc(switchName(n)) +
      '</strong> for ' +
      esc(listKeys(group, 6)) +
      '? A different sensor profile can affect key travel. Recalibrate after replacing switches.</p>',
    'Use this switch',
    () => {
      edit((p) => {
        for (const i of group) (p.keys[i] ??= {}).switchType = n;
      });
    },
  );
});

// This short trace is in memory only. It plots the deepest physical key
// reported in each USB sample. Digital keyboard events never invent depth.
let traceSamples = [],
  traceZero = 0;
function travelGraph() {
  return '<article class="wide travel-history"><h2>Switch Travel<span class="grow"></span><small id="trace-label">Last 5 seconds</small></h2><div class="trace-plot"><div><span>4 mm</span><span>2 mm</span><span>0 mm</span></div><svg viewBox="0 0 1000 120" preserveAspectRatio="none" aria-label="Deepest measured key in millimetres"><path d="M0 1H1000 M0 60H1000 M0 119H1000 M200 0V120 M400 0V120 M600 0V120 M800 0V120" stroke="#414649" stroke-dasharray="5 4" fill="none"/><path id="trace-area" fill="#ffd05117"/><path id="trace-path" stroke="#ffd051" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" fill="none" vector-effect="non-scaling-stroke"/></svg></div></article>';
}
function drawSample(i, n) {
  const path = $('#trace-path');
  if (!path) return;
  const now = performance.now();
  if (i !== undefined) {
    traceZero = now;
    traceSamples.push([now, n, i]);
    while (traceSamples.length && traceSamples[0][0] < now - 5000) traceSamples.shift();
  }
  if (!traceSamples.length) return;
  const coords = traceSamples.map(([t, v]) => [
    (1000 - (traceZero - t) / 5).toFixed(1),
    (119 - clamp(v, 0, 400) * 0.295).toFixed(1),
  ]);
  const d = 'M' + coords.map((x) => x.join(' ')).join(' L');
  path.setAttribute('d', d);
  $('#trace-area').setAttribute('d', d + ' L1000 120 L' + coords[0][0] + ' 120 Z');
  const [, value, key] = traceSamples.at(-1);
  $('#trace-label').textContent = (value ? byId[key].name + ' · ' : '') + unit(value) + '  /  5 s';
}
