const padSlot = 'attackting.pc.gamepad.3';
const readPadConfig = () => {
  try {
    const data = JSON.parse(localStorage.getItem(padSlot));
    if (data) return cleanPadStore(data);
  } catch {}
  return { idx: 0, maps: PadMath.presetNames.map((_, i) => PadMath.defaults(i)), extras: [] };
};
const pcPads = readPadConfig(),
  padCfg = () => pcPads.maps[pcPads.idx];
const padSession = {
  active: 0,
  starting: false,
  epoch: 0,
  group: 0,
  listen: -1,
  buttons: {},
  travel: {},
  pose: PadMath.fresh(),
  error: '',
  last: 0,
  picked: 'lx',
  demo: null,
  readError: false,
};
const padSource = () => dev || travelDevice;
const canReadTravel = () => !!padSource() && padSource().travelAvailable !== false;
const wantsTravel = () => padCfg().mode !== 'digital' && canReadTravel();

function padPersist() {
  try {
    localStorage.setItem(padSlot, JSON.stringify(pcPads));
    return true;
  } catch {
    toast('Could not save your gamepad settings');
    return false;
  }
}
function padSetup() {
  modal('Keyboard to controller',
    '<p>Click a button on the controller to rebind it. Drag a stick to test its range, or drag the body to rotate the model.</p>' +
    '<p>For games, open Opentility 6.4 or later on Windows, then choose <b>Open Windows helper</b> here. Allow this browser session in the helper and select <b>Start output</b>. Install the included controller driver if prompted.</p>' +
    '<p>Digital output works while your game has focus. Keep both windows open; <b>F12</b> stops output. Use the Windows app directly for analog output.</p>' +
    '<div class="dlgfoot">' + btn('cancel', 'Close') + windowsLink() + '</div>');
}
function refreshPad() {
  if (view === 'gamepad') {
    panels(state());
    paintPose();
  }
}
function stopPad(reason = '', repaint = true) {
  if (padSession.active || padSession.starting) webPadBridge.stop();
  padSession.epoch++;
  padSession.active = 0;
  padSession.starting = false;
  padSession.pose = PadMath.fresh();
  padSession.error = reason;
  padSession.buttons = {};
  padSession.travel = {};
  padSession.demo = null;
  padSession.listen = -1;
  if (repaint) refreshPad();
}
let liveSampleBusy = false;
async function readPreview() {
  const d = padSource();
  if (
    !d ||
    d.travelAvailable === false ||
    document.hidden ||
    busy ||
    syncing() ||
    failedSync ||
    dlg.open ||
    liveSampleBusy ||
    padSession.active ||
    padSession.starting ||
    padSession.readError ||
    !(view === 'universal' || (view === 'gamepad' && wantsTravel()))
  )
    return;
  liveSampleBusy = true;
  try {
    const v = await d.travelByCode();
    if (d === padSource() && !padSession.active) {
      if (view === 'universal') setUniversalDepths(v);
      else padSession.travel = v;
    }
  } catch (e) {
    if (d === padSource()) {
      padSession.readError = true;
      padSession.error = 'Travel unavailable. Reconnect the keyboard or choose Digital.';
      if (view === 'gamepad') refreshPad();
      else toast('Travel unavailable', e.message);
    }
  } finally {
    liveSampleBusy = false;
  }
}
setInterval(readPreview, 65);
function updatePadConfig(fn, repaint = true) {
  if (padSession.active || padSession.starting || webPadBridge.stopping()) return;
  fn(padCfg());
  const saved = padPersist();
  padSession.listen = -1;
  padSession.error = '';
  padSession.readError = false;
  padSession.pose = PadMath.fresh();
  padSession.buttons = {};
  padSession.travel = {};
  if (repaint) refreshPad();
  return saved;
}
const padGroups = [
  ['Sticks', [0, 1, 2, 3, 4, 5, 6, 7]],
  ['Buttons', [20, 21, 22, 23, 16, 17, 14, 15]],
  ['Triggers', [8, 9, 18, 19]],
  ['D-pad', [10, 11, 12, 13]],
];
const padKeyName = (c) =>
  c ? byCode[c]?.label || c.replace(/^Key|^Digit/, '').replace('Numpad', 'Num ') : '—';
const padLock = () => (padSession.active || padSession.starting || webPadBridge.stopping() ? 'disabled' : '');
const padBtn = (cmd, text, cls = '', locked = false) =>
  '<button type="button" class="btn ' +
  cls +
  '" data-padcmd="' +
  cmd +
  '" ' +
  (locked ? 'disabled' : '') +
  '>' +
  text +
  '</button>';
function padHeading() {
  return btn('import', 'Import presets', 'upload', '', !!padLock()) +
    padBtn('setup', icon('help',16) + ' Setup') +
    padBtn(padSession.active ? 'stop' : 'start', icon(padSession.active ? 'close' : 'game',17) +
      (padSession.active ? ' Stop output · F12' : padSession.starting ? ' Starting…' : webPadBridge.stopping() ? ' Stopping…' : webPadBridge.ready() ? ' Start output' : ' Open Windows helper'),
      padSession.active ? 'danger' : 'primary', padSession.starting || webPadBridge.stopping());
}
function padBindingRows() {
  const c = padCfg(),
    g = padSession.group;
  const names = padGroups[g][1];
  return (
    '<div class="pad-bindings">' +
    names
      .map((n) => {
        const key = c.binds[n],
          missing = key && padSource() && wantsTravel() && !Object.hasOwn(padSource().board.codes, key);
        const label = g === 0 ? ['↑  Up', '↓  Down', '←  Left', '→  Right'][n % 4] : PadMath.name(n,c);
        return (
          '<button class="pad-binding ' +
          (padSession.listen === n ? 'listening' : '') +
          '" data-padbind="' +
          n +
          '" ' +
          padLock() +
          ' title="' +
          esc(missing ? 'Missing on this layout' : PadMath.name(n,c)) +
          '"><span>' +
          esc(label) +
          '</span><kbd class="' +
          (missing ? 'missing' : '') +
          '">' +
          (padSession.listen === n ? 'Press key' : esc(padKeyName(key))) +
          '</kbd></button>'
        );
      })
      .join('') +
    '</div>'
  );
}
function padRangeValue(value, suffix) {
  if (suffix !== 'mm') return value + ' ' + suffix;
  return padSource()?.normalized ? value / 4 + '%' : mm(value) + ' mm';
}
function padRange(k, label, suffix) {
  const n = padCfg()[k],
    [lo, hi] = PadMath.limits[k];
  return (
    '<div class="prange"><label for="pad-' +
    k +
    '">' +
    esc(label) +
    ' <output id="pout-' +
    k +
    '">' +
    padRangeValue(n, suffix) +
    '</output></label><input type="range" class="range" id="pad-' +
    k +
    '" data-padrange="' +
    k +
    '" min="' +
    lo +
    '" max="' +
    hi +
    '" step="1" value="' +
    n +
    '" style="--fill:' +
    (100 * (n - lo)) / (hi - lo) +
    '%" ' +
    padLock() +
    '></div>'
  );
}
function padGraph() {
  const c = padCfg(),
    analog = wantsTravel();
  let path = '';
  for (let x = 0; x <= 100; x++) {
    const v = analog
      ? PadMath.curve(x * 4, c)
      : (Math.min(1, (700 * x) / 100 / (c.ramp || 0.01)) * c.stick) / 100;
    path += (x ? ' L' : 'M') + (2 + 2.96 * x).toFixed(2) + ' ' + (74 - 69 * v).toFixed(2);
  }
  return (
    '<svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><path d="M2 5H298 M2 39.5H298 M2 74H298 M76 5V74 M150 5V74 M224 5V74" stroke="#ffffff26" stroke-dasharray="3 4"/><path d="' +
    path +
    ' L298 74 H2Z" fill="var(--hot)" opacity=".09"/><path d="' +
    path +
    '" stroke="var(--hot)" stroke-width="2.4" fill="none" vector-effect="non-scaling-stroke"/><circle id="pad-indicator" r="4.2" fill="white" stroke="var(--hot)" stroke-width="1.6" opacity="0"/></svg>'
  );
}
function gamepadPanel() {
  const a = wantsTravel(),
    c = padCfg(),
    p = padSession,
    on = p.active,
    g = p.group;
  return (
    webPadBridge.card() +
    '<article class="pad-stage"><div class="p-top"><span class="p-stage-state ' +
    (on ? 'connected' : '') +
    '"><i></i>' +
    (on ? 'Windows output active' : 'Input preview') +
    '</span><div class="pad-3d-nav"></div></div>' +
    '<div id="pad-model"><div class="pad-3d-message" role="status">Loading controller…</div></div>' +
    '<div id="pad-bars">' +
    [
      ['lt', PadMath.controller(c) === 'ds4' ? 'L2' : 'LT'],
      ['lx', 'LS'],
      ['rx', 'RS'],
      ['rt', PadMath.controller(c) === 'ds4' ? 'R2' : 'RT'],
    ]
      .map(
        ([k, label]) =>
          '<div><strong>' +
          label +
          '</strong><div><i id="meter-' +
          k +
          '"></i></div><small id="pct-' +
          k +
          '">0%</small></div>',
      )
      .join('') +
    '</div></article>' +
    '<article class="pad-map"><div class="p-top"><h2>Gamepad Mapping</h2><select id="pad-preset" aria-label="Gamepad preset" ' +
    padLock() +
    '>' +
    padNames()
      .map((name, n) => option(n, name, pcPads.idx))
      .join('') +
    '</select>' +
    (padExtra() ? ib('remove-pad', 'trash', 'Remove gamepad preset', !!padLock()) : '') +
    '</div>' +
    '<div class="p-tabs">' +
    padGroups
      .map(
        ([name], n) =>
          '<button data-padcmd="group-' + n + '" aria-pressed="' + (g === n) + '">' + name + '</button>',
      )
      .join('') +
    '</div>' +
    (g === 0
      ? '<div class="p-stick-titles"><span>Left stick</span><span>Right stick</span></div>'
      : '') +
    '<div id="pad-assignments">' +
    padBindingRows() +
    '</div>' +
    '<div class="p-hint" id="pad-hint">' +
    (on
      ? 'Stop output to change bindings.'
      : p.listen >= 0
        ? 'Press a key · Delete clears · Esc cancels'
        : 'Choose a binding, then press a key.') +
    '</div></article>' +
    '<article class="pad-config"><h2>Controller output</h2><select id="pad-controller" aria-label="Controller output" ' +
    padLock() + '>' + option('x360','Xbox 360',PadMath.controller(c)) +
    option('ds4','PS4 · DualShock 4',PadMath.controller(c)) +
    '<option value="dualsense" disabled>PS5 · DualSense unavailable</option></select>' +
    '<p>PS4 supports buttons, sticks and triggers. The included driver cannot create a PS5 controller.</p></article>' +
    '<article class="pad-config"><h2>Input Source<span class="grow"></span>' +
    padBtn('reset', icon('undo', 14) + ' Reset', 'small', !!padLock()) +
    '</h2>' +
    '<select id="pad-source" aria-label="Input source" ' +
    padLock() +
    '>' +
    option('auto', 'Auto · ' + (canReadTravel() ? 'Analog' : 'Digital'), c.mode) +
    (canReadTravel() ? option('analog', 'Analog · USB travel', c.mode)
      : '<option value="analog" disabled ' + (c.mode === 'analog' ? 'selected' : '') +
        '>Analog · USB travel unavailable</option>') +
    option('digital', 'Digital · Any keyboard', c.mode) +
    '</select>' +
    '<p>' +
    (p.error
      ? '<span class="pad-alert">' + esc(p.error) + '</span>'
      : c.mode === 'analog' && !canReadTravel()
        ? 'Connect a supported magnetic keyboard or choose another input source.'
        : a
        ? padSource()
          ? 'Key depth controls stick movement and trigger pressure.'
          : 'Connect a supported magnetic keyboard to read key depth.'
        : 'Use any keyboard. Hold a key to move the stick or press a trigger.') +
    '</p>' +
    (a
      ? '<div class="opposite-select"><label for="pad-priority">Opposite keys</label><select id="pad-priority" ' +
        padLock() +
        '>' +
        option('mix', 'Blend depths', c.priority) +
        option('depth', 'Deeper key wins', c.priority) +
        option('neutral', 'Cancel both', c.priority) +
        '</select></div><small class="opposite-detail">' +
        {
          mix: 'Opposing stick inputs subtract. Opposite D-pad buttons cancel.',
          depth: 'The deeper press wins on sticks and D-pad. Within ' + padRangeValue(3, 'mm') + ', both cancel.',
          neutral: 'Holding both directions centers the axis or releases the D-pad.',
        }[c.priority] +
        '</small>'
      : '') +
    '<div class="pad-platform">' +
    icon('info', 15) +
    (on ? 'Global keyboard input · F12 stops output.' : 'Keyboard preview here · Windows helper sends input to games.') +
    '</div></article>' +
    '<article class="pad-config"><h2>' +
    (a ? 'Analog Curve' : 'Stick Response') +
    '</h2><div id="pad-graph">' +
    padGraph() +
    '</div>' +
    (a ? padRange('power', 'Curve strength', '%') : padRange('ramp', 'Time to full input', 'ms')) +
    '</article>' +
    '<article class="pad-config"><h2>' +
    (a ? 'Key Travel' : 'Output Limits') +
    '</h2>' +
    (a
      ? padRange('min', 'Start movement', 'mm') +
        padRange('max', 'Full movement', 'mm') +
        padRange('threshold', 'Button press', 'mm')
      : padRange('stick', 'Maximum stick deflection', '%') +
        padRange('trigger', 'Maximum trigger pressure', '%')) +
    '</article>'
  );
}
function paintPose() {
  const p = padSession;
  if (view !== 'gamepad' || !$('#pad-model')) return;
  const v = { ...p.pose };
  if (p.demo) Object.assign(v, p.demo);
  const sig =
    Object.values(v)
      .map((n) => Math.round(n * 1000))
      .join('/') +
    '|' +
    Object.keys(p.buttons).join(',') +
    '|' +
    Object.values(p.travel).join(',') +
    '|' +
    p.listen;
  const model = $('#pad-model');
  if (model.__lastPose === sig) return;
  model.__lastPose = sig;
  updatePad3D(v);
  const marker = $('#pad-indicator'),
    cfg = padCfg();
  if (marker) {
    const a = wantsTravel();
    const raw = a ? Math.max(0, ...cfg.binds.slice(0, 10).map((k) => p.travel[k] || 0)) : 0;
    const value = a ? PadMath.curve(raw, cfg) : Math.max(Math.hypot(v.lx, v.ly), Math.hypot(v.rx, v.ry));
    const pos = a ? Math.min(1, raw / 400) : ((value / (cfg.stick / 100)) * cfg.ramp) / 700;
    marker.setAttribute('cx', 2 + 296 * pos);
    marker.setAttribute('cy', 74 - 69 * value);
    marker.setAttribute('opacity', (a ? raw : value) > 0 ? 1 : 0);
  }
  for (const k of ['lt', 'rt', 'lx', 'rx']) {
    const pct = Math.round(100 * (k.endsWith('x') ? Math.hypot(v[k], v[k[0] + 'y']) : v[k]));
    $('#meter-' + k).style.width = pct + '%';
    $('#pct-' + k).textContent = pct + '%';
  }
  for (const b of $$('.pad-binding')) {
    const n = +b.dataset.padbind;
    b.classList.toggle(
      'held',
      !!(wantsTravel() && padSource() ? p.travel[padCfg().binds[n]] : p.buttons[padCfg().binds[n]]),
    );
  }
}
function padFrame(now) {
  requestAnimationFrame(padFrame);
  if (view !== 'gamepad' || document.hidden) return;
  const p = padSession;
  if (now - p.last < 15) return;
  const dt = Math.min(100, now - p.last);
  p.last = now;
  if (p.active !== 1) {
    const analog = wantsTravel() && !!padSource();
    p.pose = PadMath.pose(padCfg(), analog ? p.travel : p.buttons, analog, p.pose, dt);
  }
  paintPose();
}
requestAnimationFrame(padFrame);
function padListen(n) {
  if (padLock()) return;
  const p = padSession;
  p.listen = p.listen === n ? -1 : n;
  p.buttons = {};
  p.pose = PadMath.fresh();
  $('#pad-assignments').innerHTML = padBindingRows();
  $('#pad-hint').textContent =
    p.listen < 0 ? 'Choose a binding, then press a key.' : 'Press a key · Delete clears · Esc cancels';
}
function padPick(part) {
  if (padLock() || busy || dlg.open || view !== 'gamepad') return;
  const idx = PadMath.codes.indexOf(part);
  if (idx < 0) return;
  padSession.group = padGroups.findIndex(([, arr]) => arr.includes(idx));
  padSession.listen = -1;
  refreshPad();
  padListen(idx);
}
document.addEventListener('click', (e) => {
  if (view !== 'gamepad' || busy || dlg.open) return;
  const b = e.target.closest('[data-padcmd],[data-padbind]');
  if (!b || b.disabled) return;
  if (b.dataset.padbind != null) return padListen(+b.dataset.padbind);
  const [cmd, n] = (b.dataset.padcmd || '').split('-');
  if (cmd === 'group') {
    padSession.group = +n;
    padSession.listen = -1;
    refreshPad();
  }
  if (cmd === 'setup') padSetup();
  if (cmd === 'start') webPadBridge.start();
  if (cmd === 'stop') stopPad();
  if (cmd === 'reset')
    modal(
      'Reset this gamepad preset?',
      '<p>Restore its default assignments and response settings on this computer.</p>',
      'Reset',
      () => updatePadConfig(() => (pcPads.maps[pcPads.idx] = initialPadMap())),
    );
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'pad-preset') updatePadConfig(() => (pcPads.idx = +e.target.value));
  if (e.target.id === 'pad-priority') updatePadConfig((c) => (c.priority = e.target.value));
  if (e.target.id === 'pad-source') updatePadConfig((c) => (c.mode = e.target.value));
  if (e.target.id === 'pad-controller' && ['x360','ds4'].includes(e.target.value))
    updatePadConfig(c => { if (e.target.value === 'ds4') c.controller = 'ds4'; else delete c.controller; });
});
document.addEventListener('input', (e) => {
  const el = e.target,
    k = el.dataset.padrange;
  if (!k || !Object.hasOwn(PadMath.limits, k)) return;
  let v = +el.value;
  if (k === 'min') v = Math.min(v, padCfg().max - 1);
  if (k === 'max') v = Math.max(v, padCfg().min + 1);
  updatePadConfig((c) => (c[k] = v), false);
  el.value = v;
  el.style.setProperty('--fill', ((v - el.min) / (el.max - el.min)) * 100 + '%');
  const suf = ['min', 'max', 'threshold'].includes(k) ? 'mm' : k === 'ramp' ? 'ms' : '%';
  $('#pout-' + k).textContent = padRangeValue(v, suf);
  $('#pad-graph').innerHTML = padGraph();
});
document.addEventListener('keydown', (e) => {
  const p = padSession;
  if (e.code === 'F12' && (p.active || p.starting)) {
    e.preventDefault();
    stopPad();
    return;
  }
  if (view !== 'gamepad' || dlg.open || busy) return;
  if (p.listen >= 0) {
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Escape') {
      padListen(p.listen);
      return;
    }
    if (e.code !== 'Delete' && !Object.hasOwn(PadMath.VK, e.code)) {
      $('#pad-hint').textContent = 'Unsupported key. Choose another key or press Esc.';
      return;
    }
    const idx = p.listen;
    return updatePadConfig((c) => {
      c.binds[idx] = e.code === 'Delete' ? '' : e.code;
    });
  }
  if (e.target.matches('input,select,textarea') && (!p.active || !e.target.disabled)) return;
  if (
    e.target.closest('button') &&
    e.target.matches(':focus-visible') &&
    ['Space', 'Enter'].includes(e.code)
  )
    return;
  if (padCfg().binds.includes(e.code)) {
    e.preventDefault();
    p.buttons[e.code] = 1;
  }
});
document.addEventListener('keyup', (e) => {
  delete padSession.buttons[e.code];
});
window.addEventListener('blur', () => {
  padSession.buttons = {};
  padSession.demo = null;
  if (view === 'gamepad' && padSession.listen >= 0) padListen(padSession.listen);
});
window.addEventListener('pagehide', () => stopPad('', false));
