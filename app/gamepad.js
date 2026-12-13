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
const desktopPad = () =>
  location.origin === 'http://127.0.0.1:56868' && /^[a-f0-9]{32}$/.test(window.ATTACKTING_SESSION || '');
const padSession = {
  active: 0,
  starting: false,
  stopping: false,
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
const padDriver = 'https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0';
const padStates = {
  busy: 'Another Opentility window owns the controller. Stop output there first.',
  missing:
    'Could not open the bundled controller library. Check your free space or download the app again.',
  driver:
    'Windows could not connect to ViGEmBus. Install the optional driver or check your existing installation.',
  client: 'The controller client could not load. Download a fresh copy of Opentility.exe.',
  target:
    'Windows could not create the controller. Check the bus driver and available controller slots.',
  invalid: 'Check your controller bindings. Assign at least one button.',
  expired: 'The controller stopped because the app was unresponsive.',
  f12: 'F12 stopped gamepad output.',
  update: 'Windows stopped accepting controller reports.',
  off: 'Gamepad output stopped.',
};
function padPersist() {
  try {
    localStorage.setItem(padSlot, JSON.stringify(pcPads));
    return true;
  } catch {
    toast('Could not save your gamepad settings');
    return false;
  }
}
// A private owner ID prevents other local browser windows replacing this output.
const newPadOwner = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
let padOwner = newPadOwner();
let padStartPending = null, padStopPending = Promise.resolve({ok:true, mode:0});
async function padRequest(...args) {
  if (!desktopPad()) throw Error('Open Opentility.exe to create a Windows controller.');
  const response = await fetch('/pad', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'omit',
    headers: { 'X-Attackting': window.ATTACKTING_SESSION, 'X-Pad': args.join(','), 'X-Pad-Owner': padOwner },
    keepalive: args[0] === 0,
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error('The controller service is unavailable. Reopen Opentility.exe.');
  const result = await response.json();
  if (!result.ok) {
    const error = Error(padStates[result.status] || 'The controller service stopped.');
    error.status = result.status;
    throw error;
  }
  return result;
}
function padSetup(problem = '') {
  const desktop = desktopPad();
  modal(
    'Windows gamepad output',
    (problem ? '<p class="pad-alert">' + esc(problem) + '</p>' : '') +
      '<p>Create an Xbox 360 or PS4 (DualShock 4) controller in Windows games. Your keyboard keeps working while output is on.</p>' +
      (desktop
        ? '<div id="bus-card"><strong>ViGEmBus</strong><span id="bus-status" role="status">Checking driver…</span><div><button class="btn primary" id="bus-install" hidden>Install ViGEmBus</button><button class="btn" id="bus-check" disabled>Check again</button></div></div>'
        : '<p>For controller output and driver setup, open <b>Opentility.exe</b> on Windows.</p>') +
      '<p>The Windows app includes the archived <a href="' +
      padDriver +
      '" target="_blank" rel="noreferrer noopener">ViGEmBus 1.22.0 installer ↗</a>. Installing this optional system driver requires administrator approval. The project is retired.</p>' +
      '<p>Choose an input source and start output. Leave Gamepad open. Press <b>F12</b> to stop. To test, press Win + R and enter <b>joy.cpl</b>.</p>' +
      '<div class="dlgfoot">' +
      btn('cancel', desktop ? 'Close' : 'Continue preview', '', 'primary') +
      '</div>',
  );
  if (!desktop) return;
  const install = $('#bus-install'),
    check = $('#bus-check'),
    status = $('#bus-status');
  const messages = {
    installed: 'Connected. You can start gamepad output.',
    absent: 'No compatible driver detected. If you already installed it, try restarting Windows first.',
    installing: 'Finish setup in the Windows installer. This page will check again automatically.',
    reboot: 'Restart Windows to finish the installation.',
    recheck: 'Setup finished, but the driver is still unavailable. Check again or restart Windows.',
    cancelled: 'Installation cancelled. You can try again when ready.',
    failed: 'Setup did not finish. Review the Windows installer message and try again.',
    client:
      'Windows could not load the bundled controller library. Reopen a fresh copy of Opentility.exe.',
    extract:
      'Could not verify the bundled installer. Check your free space or get a fresh copy of the app.',
    unavailable: 'Lost the connection to Opentility.exe. Reopen the app and check again.',
  };
  async function probe(launch = false) {
    if (!dlg.open || !status.isConnected) return;
    check.disabled = install.disabled = true;
    let key = 'unavailable';
    try {
      const result = await padRequest(launch ? 8 : 7);
      if (Object.hasOwn(messages, result.status)) key = result.status;
    } catch {}
    if (!dlg.open || !status.isConnected) return;
    status.textContent = messages[key];
    status.dataset.state = key;
    install.hidden = !['absent', 'cancelled', 'failed'].includes(key);
    install.disabled = false;
    check.disabled = key === 'installing';
    if (check.disabled) setTimeout(() => probe(), 1000);
    if (key === 'installed' && padSession.error) {
      padSession.error = '';
      refreshPad();
    }
  }
  install.onclick = () => probe(true);
  check.onclick = () => probe();
  probe();
}
function refreshPad() {
  if (view === 'gamepad') {
    panels(state());
    paintPose();
  }
}
function stopPad(reason = '', repaint = true) {
  if (padSession.stopping) return padStopPending;
  const was = padSession.active || padSession.starting;
  padSession.epoch++;
  padSession.active = 0;
  padSession.starting = false;
  padSession.stopping = !!was && desktopPad();
  padSession.pose = PadMath.fresh();
  padSession.error = reason;
  padSession.buttons = {};
  padSession.travel = {};
  padSession.demo = null;
  padSession.listen = -1;
  if (was && desktopPad()) {
    // A Stop issued during Start must run after its response, never before it.
    const start = padStartPending;
    padStopPending = Promise.resolve(start).catch(() => {}).then(() => padRequest(0)).then(result => {
      if (result.mode !== 0) throw Error('Windows did not confirm the controller stopped.');
      return result;
    }).catch(e => {
      padSession.error = (reason ? reason + ' ' : '') + e.message + ' Press F12 if needed.';
      return {ok:false, mode:-1};
    }).finally(() => {
      padSession.stopping = false;
      if (repaint) refreshPad();
    });
  }
  if (repaint) refreshPad();
  return padStopPending;
}
function padFailure(e, epoch) {
  if (epoch !== padSession.epoch) return;
  stopPad(e.message || 'Controller unavailable.');
  if (['missing', 'driver', 'client', 'target'].includes(e.status) && !dlg.open) padSetup(e.message);
}
function startPad() {
  if (padSession.starting || padSession.active || padSession.stopping) return padStartPending;
  if (!desktopPad())
    return padSetup(
      'The HTML version supports interactive preview. Windows output needs the desktop launcher.',
    );
  const analog = wantsTravel();
  if (padCfg().mode === 'analog' && !canReadTravel())
    return explain(
      'Connect a magnetic keyboard',
      'Use Connect Keyboard to read supported USB travel sensors, or select Digital for any keyboard.',
    );
  const cfg = padCfg(), configKey=JSON.stringify(cfg), sourceDevice=padSource();
  if (!cfg.binds.some(Boolean))
    return explain('No assignments', 'Choose a gamepad control and assign a key.');
  if (analog && !cfg.binds.some((c) => c && Object.hasOwn(padSource().board.codes, c)))
    return explain('No matching keys', 'Assign a key present on this keyboard.');
  if (dev && (failedSync || syncing()))
    return explain(
      'Keyboard busy',
      'Finish live sync or reconnect the keyboard before starting output.',
    );
  // Rotate per run: a delayed Stop from a failed request cannot stop a later run.
  padOwner = newPadOwner();
  padSession.starting = true;
  padSession.error = '';
  padSession.demo = null;
  padSession.readError = false;
  const epoch = ++padSession.epoch;
  refreshPad();
  const run = (async () => {
  try {
    await window.DesktopWorkspace?.resumeManualOutput();
    if(epoch!==padSession.epoch)return;
    if(view!=='gamepad'||!desktopPad()||padCfg()!==cfg||JSON.stringify(cfg)!==configKey||(analog&&padSource()!==sourceDevice))throw Error('Gamepad settings changed. Start output again.');
    await padStopPending;
    if (epoch !== padSession.epoch) return;
    if (analog) {
      const probe = await padSource().travelByCode();
      if (epoch !== padSession.epoch) return;
      if (!Object.keys(probe).length) throw Error('No analog travel available.');
    }
    if(view!=='gamepad'||padCfg()!==cfg||JSON.stringify(cfg)!==configKey||(analog&&padSource()!==sourceDevice))throw Error('Gamepad settings changed. Start output again.');
    const controller = PadMath.controller(cfg);
    const start = analog ? await padRequest(controller === 'ds4' ? 9 : 1)
      : await padRequest(controller === 'ds4' ? 10 : 2, ...PadMath.digital(cfg));
    if (epoch !== padSession.epoch) return;
    if (start.mode !== (analog ? 1 : 2) || (start.controller || 'x360') !== controller)
      throw Error('Windows did not confirm the selected controller. Update Opentility and try again.');
    padSession.active = start.mode;
    padSession.starting = false;
    refreshPad();
    if (analog) analogRunner(epoch, padSource());
    else pingDigital(epoch);
  } catch (e) {
    padFailure(e, epoch);
  }
  })();
  padStartPending = run;
  run.finally(() => { if (padStartPending === run) padStartPending = null; });
  return run;
}
window.addEventListener('attackting-pulse', () => {
  const epoch = padSession.epoch;
  if (padSession.active === 2 && document.hidden) padRequest(4).catch((e) => padFailure(e, epoch));
});
async function pingDigital(epoch) {
  if (epoch !== padSession.epoch || padSession.active !== 2) return;
  try {
    const res = await padRequest(4);
    if (res.mode !== 2) throw Error('The virtual controller stopped.');
    setTimeout(() => pingDigital(epoch), 950);
  } catch (e) {
    padFailure(e, epoch);
  }
}
async function analogRunner(epoch, d) {
  try {
    const pace = async (ms) => {
      if (epoch !== padSession.epoch) throw Error('Stopped');
      await padRequest(6, ms);
    };
    while (epoch === padSession.epoch && padSession.active === 1 && padSource() === d) {
      const data = await d.travelByCode(pace);
      if (epoch !== padSession.epoch || d !== padSource()) return;
      padSession.travel = data;
      padSession.pose = PadMath.pose(padCfg(), data, true);
      await padRequest(3, ...PadMath.report(padSession.pose));
    }
  } catch (e) {
    padFailure(e, epoch);
  }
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
  if (padSession.active || padSession.starting || padSession.stopping) return;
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
const padLock = () => (padSession.active || padSession.starting || padSession.stopping ? 'disabled' : '');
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
  const on = padSession.active;
  return (
    btn('import', 'Import presets', 'upload', '', !!padLock()) +
    padBtn('setup', icon('help', 16) + ' Setup') +
    padBtn(
      on ? 'stop' : 'start',
      icon(on ? 'close' : 'game', 17) +
        (on ? ' Stop output · F12' : padSession.starting ? ' Starting…' : padSession.stopping ? ' Stopping…' : ' Start output'),
      on ? 'danger' : 'primary',
      padSession.starting || padSession.stopping,
    )
  );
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
    '<article class="pad-stage"><div class="p-top"><span class="p-stage-state ' +
    (on ? 'connected' : '') +
    '"><i></i>' +
    (on ? 'Output active · ' + esc(PadMath.controllerName(c)) : 'Input preview') +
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
    (on
      ? 'Keep this page open · F12 stops output.'
      : desktopPad()
        ? 'ViGEmBus installer included in Setup.'
        : 'Preview mode · Open the EXE to play.') +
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
  if (cmd === 'start') startPad();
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
