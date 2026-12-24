const labels = {
  mouse: 'Mouse',
  gamepad: 'Gamepad',
  universal: 'Key Tester',
  quick: 'Quick Settings',
  lab: 'Input Lab',
  advanced: 'Advanced Keys',
  macros: 'Macros',
  snap: 'Snappy Tappy',
  profiles: 'My Profiles',
  act: 'Actuation Point',
  rapid: 'Rapid Trigger',
  rgb: 'RGB Settings',
  remap: 'Remap',
  dead: 'Dead Zone',
  performance: 'Performance',
  test: 'Key Tester',
  settings: 'Settings',
  help: 'Help',
  support: 'Support',
};
const descriptions = {
  act: 'A key activates once it reaches this depth. A smaller number makes it more sensitive. The release point follows when you adjust this setting.',
  rapid:
    'Rapid Trigger resets the key as it moves up. Press sensitivity sets how far the key must move down again to retrigger.',
  rate: 'Polling rate controls how often the keyboard can report to your PC. Higher rates can increase CPU use. The setting applies to the whole keyboard.',
  split:
    'Separate values let you choose how far a key moves down to activate again and up to deactivate. Turn this off to use the press value for both.',
  dead: 'The bottom dead zone ignores small movements at full travel. Increase it if a held key releases too easily when you press it all the way down.',
  rel: 'This is the release point for a normal keypress. It stays closer to the top than the actuation point. Rapid Trigger adds movement-based releases.',
};
const btn = (id, text, ico = '', cls = '', disabled = false) =>
  '<button type="button" class="btn ' +
  cls +
  '" data-do="' +
  id +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  (ico ? icon(ico, 16) : '') +
  esc(text) +
  '</button>';
const ib = (id, ico, title, off = false) =>
  '<button type="button" data-do="' +
  id +
  '" class="ib" aria-label="' +
  esc(title) +
  '" title="' +
  esc(title) +
  '" ' +
  (off ? 'disabled' : '') +
  '>' +
  icon(ico) +
  '</button>';
const ask = (id) =>
  '<button class="ask" data-do="tip-' +
  id +
  '" title="' +
  esc(descriptions[id]) +
  '" aria-label="Learn about ' +
  esc(id) +
  '">' +
  icon('help', 16) +
  '</button>';
const toggle = (id, on, label, off = false) =>
  '<button role="switch" aria-checked="' +
  on +
  '" aria-label="' +
  esc(label) +
  '" class="toggle ' +
  (on ? 'on' : '') +
  '" data-do="' +
  id +
  '" ' +
  (off ? 'disabled' : '') +
  '>' +
  icon(on ? 'check' : 'close', 14) +
  '<b></b></button>';
const notice = (content, type = 'info') =>
  '<div class="note ' + type + '"><span>' + icon(type, 16) + '</span><div>' + content + '</div></div>';
const option = (value, label, now) =>
  '<option value="' + value + '" ' + (value === now ? 'selected' : '') + '>' + esc(label) + '</option>';
function miniBoard() {
  return (
    '<span class="mini"><i class="' +
    (dev ? 'online' : '') +
    '"></i><span>' +
    keys
      .map(
        (k) =>
          '<b style="left:' +
          k.x * 6.25 +
          '%;top:' +
          k.y * 20 +
          '%;width:' +
          (k.w * 6.25 - 1.25) +
          '%;background:hsl(' +
          (232 - k.x * 7 - k.y * 3) +
          ' 78% 43%)"></b>',
      )
      .join('') +
    '</span></span>'
  );
}
function profileIcon(id) {
  return id === 'device'
    ? 'usb'
    : id === 'typing' || id === 'default'
      ? 'keyboard'
      : id === 'fps'
        ? 'bolt'
        : 'game';
}
function sidebar() {
  $('#rail').innerHTML =
    '<button id="brand" aria-label="' + appDisplayName() + '" data-do="cap-home">' +
    MARK +
    '</button>' +
    [
      ['keyboard', 'Keyboard'],
      ['mouse', 'Mouse'],
      ['game', 'Gamepad'],
      ['gear', 'Settings'],
      ['help', 'Help'],
      ['support', 'Support'],
    ]
      .map(
        ([i, name]) =>
          '<button class="rail-item ' +
          (page === name.toLowerCase() ? 'active' : '') +
          '" data-do="nav-' +
          name.toLowerCase() +
          '">' +
          icon(i, 18) +
          name +
          '</button>',
      )
      .join('') +
    (typeof accounts!=='undefined'?accounts.rail():'') +
    '<button class="expand" data-do="collapse" aria-label="Expand menu">' +
    icon('collapse') +
    '</button>';
  if (view === 'mouse') { $('#sidebar').innerHTML = mouseWorkspace.sidebar(); return; }
  const report = keyboardCapabilities.currentReport();
  const item = (k) =>
    '<button class="menu ' +
    (view === 'advanced'
      ? (advTool.tab === 7 ? 'snap' : 'advanced') === k
        ? 'active'
        : ''
      : view === k
        ? 'active'
        : '') +
    '" data-do="nav-' +
    k +
    '"' +
    (report.available[k] === false ? ' disabled aria-disabled="true" title="' + esc(report.reason(k)) + '"' : '') +
    '>' +
    icon(k === 'gamepad' ? 'game' : k === 'universal' || k === 'lab' ? 'test' : k, 17) +
    labels[k] +
    '</button>';
  $('#sidebar').innerHTML =
    '<div class="sidehead"><strong class="wordmark">' + appWordmark() + '</strong>' +
    ib('collapse', 'collapse', 'Collapse menu') +
    '</div>' +
    '<button id="device" data-do="device">' +
    (modelInfo().brand || modelInfo().name === 'Other keyboard'
      ? '<span class="mini generic">' + icon('keyboard', 25) + '</span>' : miniBoard()) +
    '<span><small>' +
    (padSource()
      ? (dev ? 'Connected' : report.mode) + ' · ' + esc(padSource().firmware)
      : 'Choose keyboard') +
    '</small><strong>' +
    esc(displayModel(modelInfo())) +
    '</strong></span>' +
    icon('down', 15) +
    '</button>' +
    keyboardCapabilities.button() +
    (report.editing
      ? '<div class="group">Profiles</div>' +
        ['quick', 'profiles'].map(item).join('') +
        '<div class="group">Keyboard Configuration</div>' +
        [
          'act',
          'rapid',
          'snap',
          'rgb',
          'remap',
          'advanced',
          'macros',
          'dead',
          'performance',
          padSource()?.aula ? 'universal' : 'test',
          'lab',
        ]
          .map(item)
          .join('')
      : '<div class="group">PC tools</div>' +
        item('universal') +
        item('remap') +
        item('profiles') +
        item('lab') +
        item('gamepad') +
        (report.available.rgb ? item('rgb') : '') +
        '<div class="mode-note">' +
        (travelDevice
          ? report.available.rgb ? (travelDevice.lamp ? 'USB lighting is available while connected.' : 'Onboard lighting is available. Other controls follow your firmware.')
            : report.available.travel ? 'Live travel is available. Onboard settings are read only.' : 'USB connected. Live travel is unavailable.'
          : modelTier(modelInfo()) === 'Analog'
            ? 'Connect a compatible revision to read key travel.'
            : 'Test keys with this window in focus. Onboard settings need a supported USB device.') +
        '</div><div class="group">Onboard settings</div>' +
        ['quick', 'act', 'rapid', 'snap', 'rgb', 'advanced', 'macros', 'dead', 'performance']
          .filter(k=>k!=='rgb'||!report.available.rgb).map(item).join('')) +
    updates.badge();
}
function top(s) {
  if (view === 'mouse') { $('#top').innerHTML = mouseWorkspace.top(); return; }
  if (view === 'support') {
    $('#top').innerHTML = '<div class="support-top">' + icon('support', 23) + '<span>' + appDisplayName() + ' Support</span></div>';
    return;
  }
  const profile = active();
  if (padSource()?.aula || ['gamepad', 'universal', 'lab'].includes(view) || (!supportedEditor() && !['remap','profiles'].includes(view))) {
    $('#top').innerHTML =
      '<button id="profile" data-do="device"><span class="avatar">' +
      icon(view === 'gamepad' ? 'game' : 'keyboard', 25) +
      '</span><strong>' +
      esc(modelInfo().brand || modelInfo().name === 'Other keyboard' ? displayModel(modelInfo()) : modelInfo().name) +
      '</strong><span class="kind">' +
      (padSource() ? 'USB' : 'PC') +
      '</span>' +
      icon('down', 16) +
      '</button>' +
      '<div id="toolbar">' +
      (dev
        ? '<span id="sync-status" aria-live="polite">' + syncLabel() + '</span>'
        : travelDevice
          ? btn('disconnect', 'Disconnect', 'usb')
          : btn('connect', 'Connect Keyboard', 'usb', 'primary')) +
      '</div>';
    return;
  }
  $('#top').innerHTML =
    '<button id="profile" data-do="pick"><span class="avatar">' +
    (current === 'device' ? MARK : icon(profileIcon(current), 25)) +
    '</span><strong>' +
    esc(profile.name) +
    '</strong><span class="kind">' +
    (dev ? 'Slot ' + (s.slot + 1) : 'Local') +
    '</span>' +
    icon('down', 16) +
    '</button>' +
    '<div id="toolbar">' +
    ib('undo', 'undo', 'Undo (Ctrl + Z)', !undoStack.length) +
    ib('redo', 'redo', 'Redo (Ctrl + Y)', !redoStack.length) +
    (dev
      ? '<span id="sync-status" aria-live="polite">' + syncLabel() + '</span>'
      : travelDevice ? btn('disconnect','Disconnect','usb') : btn('connect', 'Connect Keyboard', 'usb', 'primary')) +
    '</div>';
}
let keyDOM = {},
  painted = '',
  rgbPaused = false;
function boardInit() {
  $('#board').innerHTML = keys
    .map(
      (k) =>
        '<button class="key" data-key="' +
        k.i +
        '" aria-label="' +
        esc(k.name) +
        '" style="left:' +
        k.x * 6.25 +
        '%;top:' +
        k.y * 20 +
        '%;width:' +
        k.w * 6.25 +
        '%"><span><em></em><b></b><i></i></span></button>',
    )
    .join('');
  keyDOM = Object.fromEntries(keys.map((k) => [k.i, $('[data-key="' + k.i + '"]')]));
}
function board(s) {
  const color = view === 'quick' || view === 'rgb';
  const selectable = canSelect();
  const editor = view === 'remap' && supportedEditor();
  $('#board').classList.remove('rgb-brush', 'rgb-pick');
  $('#case').className = view;
  for (const k of keys) {
    const el = keyDOM[k.i],
      cap = el.firstChild,
      i = k.i,
      isRT = rt(s, i);
    let label = k.label,
      corner = '',
      bg = '#2a2d30',
      title = k.name;
    if (view === 'rapid') {
      bg = isRT ? '#403d91' : '#292d30';
      corner = isRT ? mm(s.press[i]) : '';
      title += ' · ' + (isRT ? unit(s.press[i]) + ' down / ' + unit(s.lift[i]) + ' up' : 'Off');
    } else if (view === 'act' || view === 'dead') {
      const val = s[view][i];
      bg =
        view === 'act'
          ? 'hsl(' + Math.round(246 - val * 0.025) + ' 55% ' + Math.round(56 - val * 0.098) + '%)'
          : 'hsl(' + (211 + val * 0.55) + ' 54% 34%)';
      corner = mm(val);
      title += ' · ' + unit(val);
    } else if (view === 'performance' && s.switches) {
      const code = s.switches[i];
      bg =
        ['#324f50', '#205b4b', '#315369', '#4a4464', '#614858', '#63513a'][code] ||
        (code === 46 ? '#783e4c' : '#34383e');
      corner = switchName(code)
        .split(' ')
        .map((w) => w[0])
        .join('');
      title += ' · ' + switchName(code);
    } else if (view === 'remap') {
      const fn = editor && mapLayer === 'fn' && !!s.fn;
      const binding = fn ? s.fn[i] : s.map[i];
      const changed = editor && !eq(binding, fn ? [0, 0, 0, 0] : k.hid ? [0, 0, k.hid, 0] : [10, 1, 0, 0]);
      label = remapLegend(i, s, fn);
      if (changed || label !== k.label) {
        corner = k.label;
        bg = fn ? '#145e60' : '#484494';
        title += ' → ' + remapName(mapValue(s,i,fn),fn);
      } else if (fn) bg = '#222629';
    } else if (view === 'test' && tested.has(i)) bg = '#155d54';
    // The RGB renderer paints both previews from the same effect and time.
    if (!color) cap.style.setProperty('--key', bg);
    cap.className = '';
    if (view === 'quick' && prefs.showNumbers) corner = mm(s.act[i]);
    cap.children[0].textContent = corner;
    cap.children[1].textContent = label;
    cap.children[1].className =
      label.length > 5 && k.w === 1
        ? 'tiny'
        : k.code.startsWith('Arrow') && label === k.label
          ? 'arrow'
          : '';
    el.removeAttribute('title');
    el.setAttribute('aria-label', title);
    el.classList.toggle('chosen', selectable && selected.has(i));
    el.setAttribute('aria-pressed', String(selectable && selected.has(i)));
    el.classList.toggle('lit', held.has(i));
    el.classList.toggle('readonly', !selectable);
    el.tabIndex = selectable || ['advanced', 'macros', 'rgb'].includes(view) ? 0 : -1;
    cap.lastChild.style.height = (testing ? Math.min(100, (depths[i] || 0) / 3.5) : 0) + '%';
  }
  lightPaint(s);
  if (view === 'advanced') advancedPaint(s);
  if (view === 'macros') macrosPaint(s);
  refreshMeter(s);
}
function slider(s, k, label, lo = distanceBounds(k).min, hi = distanceBounds(k).max, vertical = false, ends = ['HIGH', 'LOW']) {
  const mix = someMixed(s, k),
    v = s[k][first()],
    val = clamp(v, lo, hi);
  const valstr = mix ? '' : mm(v);
  return (
    '<div class="slider ' +
    (vertical ? 'vert' : '') +
    '">' +
    (label ? '<label for="range-' + k + '">' + esc(label) + '</label>' : '') +
    '<div class="track"><div><input class="range" type="range" aria-label="' +
    names[k] +
    '" id="range-' +
    k +
    '" data-range="' +
    k +
    '" min="' +
    lo +
    '" max="' +
    hi +
    '" step="' +
    step() +
    '" value="' +
    val +
    '" style="--fill:' +
    ((val - lo) * 100) / (hi - lo || 1) +
    '%">' +
    (vertical
      ? ''
      : '<div class="ends"><span>' + ends[0] + '</span><span>' + ends[1] + '</span></div>') +
    '</div>' +
    '<input class="num" inputmode="decimal" type="number" aria-label="' +
    names[k] +
    ' in millimetres" data-value="' +
    k +
    '" min="' +
    lo / 100 +
    '" max="' +
    hi / 100 +
    '" step="' +
    step() / 100 +
    '" placeholder="Mix" value="' +
    valstr +
    '"><span class="mm">mm</span></div></div>'
  );
}
function actCard(s) {
  return (
    '<article><h2>' +
    (view === 'act' ? 'Set Actuation Point' : 'Actuation Point') +
    ' ' +
    ask('act') +
    '</h2><p>Set how far a key travels before it activates.</p>' +
    (view === 'act'
      ? '<label>Changing actuation point for</label><strong class="yellow">' +
        selected.size +
        (selected.size === 1 ? ' key' : ' keys') +
        '</strong>'
      : '') +
    '<div class="actbox"><div class="gauge" role="button" tabindex="0" aria-label="Press or drag to preview switch travel">' +
    switchDrawing +
    '<div class="slot"><i id="depth"></i><b id="threshold" style="top:' +
    s.act[first()] / 3.5 +
    '%"></b></div></div>' +
    slider(s, 'act', '', 10, distanceBounds('act').max, true) +
    '</div>' +
    '<div class="feedback"><label>Visual feedback</label><p id="feedback">' +
    (dev ? 'Press a key to see switch travel.' : 'Press a key or drag the switch.') +
    '</p></div></article>'
  );
}
function rtCard(s) {
  const on = selected.size > 0 && [...selected].every((i) => rt(s, i)),
    split = isSplit(s);
  return (
    '<article><h2>Rapid Trigger ' +
    ask('rapid') +
    '<span class="grow"></span>' +
    toggle('rt', on, 'Rapid Trigger') +
    '</h2>' +
    '<p>Reset a key as you lift it and activate it again on the way down.</p>' +
    (on
      ? '<div class="subrow"><strong>Split sensitivity</strong>' +
        ask('split') +
        toggle('split', split, 'Split sensitivity') +
        '</div>' +
        slider(s, 'press', split ? 'Key press activate' : 'Sensitivity', step(), 200) +
        (split ? slider(s, 'lift', 'Key release deactivate', step(), 200) : '')
      : '<div class="bottom">' +
        notice(
          [...selected].some((i) => rt(s, i))
            ? 'Rapid Trigger is on for some selected keys.'
            : 'Turn on Rapid Trigger to set sensitivity.',
        ) +
        '</div>') +
    '</article>'
  );
}
function rateCard(s) {
  return (
    '<article><h2>Polling Rate ' +
    ask('rate') +
    '<span class="grow"></span>' +
    toggle('fast', s.rate === 8000, '8K polling') +
    '</h2>' +
    '<p>Choose how often the keyboard reports input to your PC.</p>' +
    '<label for="rate">USB polling rate</label><select id="rate">' +
    rates.map((n) => option(n, hz(n), s.rate)).join('') +
    '</select>' +
    '<div class="bottom" id="rate-state">' +
    notice(
      (dev ? (s.rate === base.rate ? 'Active · ' : 'Pending · ') : 'Profile · ') + hz(s.rate),
      dev && s.rate === base.rate ? 'check' : 'info',
    ) +
    '</div></article>'
  );
}
function selectionCard(s) {
  return (
    '<article><h2>Selected Keys</h2><p>Click or drag across keys. Hold Ctrl to add or remove keys. Double-click a key to select matching settings.</p><label>Current selection</label><div class="value">' +
    esc(listKeys([...selected])) +
    '</div><div class="bottom buttons">' +
    btn('wasd', 'WASD') +
    btn('arrow', '↑') +
    btn('space', 'Space') +
    '</div></article>'
  );
}
function testPanel() {
  return (
    '<article><h2>Input Test</h2><p>Press any key while this window is active. Fn may be handled inside the keyboard.</p><div id="last" class="bigkey">' +
    esc(lastEvent) +
    '</div></article>' +
    '<article><h2>Key Activity</h2><dl><dt>Keys tested</dt><dd id="tested">' +
    tested.size +
    ' / 66</dd><dt>Key presses</dt><dd id="count">' +
    count +
    '</dd><dt>Held now</dt><dd id="held">' +
    held.size +
    '</dd></dl><div class="bottom">' +
    btn('clear-test', 'Clear test', 'refresh') +
    '</div></article>' +
    '<article><h2>Live Travel</h2><p>' +
    (dev?.travelAvailable === false
      ? 'Live travel is unavailable. Open Keyboard check to try again.'
      : dev
      ? 'Watch the deepest key on each USB sample.'
      : 'Connect the keyboard to measure travel in millimetres.') +
    '</p><div class="bar"><i id="travel-bar"></i></div><div class="value" id="reading">–</div><div class="bottom">' +
    (dev
      ? btn('live', testing ? 'Stop measuring' : 'Start measuring', testing ? 'pause' : 'play', '', dev.travelAvailable === false)
      : btn('connect', 'Connect Keyboard', 'usb')) +
    '</div></article>'
  );
}
function profileList() {
  return (
    '<div class="list">' +
    (dev ? [deviceProfile, ...profiles] : profiles)
      .map((p) => {
        const n = Object.keys(p.patch.keys).length;
        return (
          '<div class="entry ' +
          (current === p.id ? 'chosen' : '') +
          '"><button class="entryname" data-choose="' +
          p.id +
          '">' +
          icon(profileIcon(p.id), 22) +
          '<span><strong>' +
          esc(p.name) +
          '</strong><small>' +
          (p.id === 'device'
            ? 'Onboard slot ' + (base.slot + 1)
            : (p.gdKey ? byId[p.gdKey].name + ' · ' : '') +
              n +
              ' key' +
              (n === 1 ? '' : 's') +
              (p.patch.rate ? ' · ' + hz(p.patch.rate) : '') +
              (p.patch.light ? ' · RGB' : '')) +
          '</small></span></button><div class="entryactions" data-id="' +
          p.id +
          '">' +
          (p.id === 'device'
            ? ib('copy', 'copy', 'Copy profile')
            : ib('rename', 'edit', 'Rename profile') +
              ib('copy', 'copy', 'Duplicate profile') +
              ib('export', 'download', 'Export profile') +
              ib('delete', 'trash', 'Delete profile', profiles.length === 1)) +
          '</div></div>'
        );
      })
      .join('') +
    '</div>'
  );
}
function settingsPage() {
  const backups = history
    .map(
      (b, i) =>
        '<div class="entry"><div class="entryname"><span><strong>' +
        esc(new Date(b.time).toLocaleString()) +
        '</strong><small>' +
        esc(X68Boards.byId[b.id]?.name || 'Keyboard') +
        ' · ' +
        esc(b.id) +
        ' · ' +
        esc(b.snapshot.firmware) +
        ' · Slot ' +
        (b.snapshot.slot + 1) +
        '</small></span></div>' +
        btn('backup-' + i, 'Review', 'undo', '', !matches(b)) +
        '</div>',
    )
    .join('');
  return settingCards(backups);
}
function helpPage() {
  return (
    '<article class="wide"><h2>Keyboard support</h2><p>Choose your keyboard or add a custom layout. Any keyboard can use the digital tester and keyboard mapping preview. Keyboard check shows the remapping, lighting and analog controls verified for your device and firmware. Connecting reads settings without applying changes.</p><div class="buttons">' +
    (padSource()
      ? btn('device', 'Connected device', 'usb')
      : btn('models', 'Choose keyboard', 'keyboard')) +
    btn('controller-help', 'Gamepad setup', 'game') +
    '</div></article>' +
    '<article class="wide"><h2>Remap</h2><p>Select a key, then pick or drag an action. Try in app lets you test a draft without saving. Apply accepts the draft and Discard clears it. Link local profiles to Global Remap to share assignments. For system-wide shortcuts, symbols and integrations, open the Windows app and review Start actions. F12 stops output.</p></article>' +
    '<article class="wide"><h2>Snappy Tappy pairs</h2><p>Add multiple pairs without replacing the ones already configured. Each key can belong to one pair. Select a pair to adjust its settings or remove it independently. On supported keyboards, all enabled pairs work together and edits save live.</p></article>' +
    '<article class="wide"><h2>Profiles and saving</h2><p>Keyboard profiles stay local until applied. On supported devices, edits save to the active onboard slot automatically. Wait for the save confirmation before unplugging. Available profile slots and undo support depend on the connected interface.</p><p>Use Import presets in My Profiles or Gamepad to add an optional keyboard profile, controller map or both. Choose the profile in My Profiles to apply it. Select a controller map in Gamepad Mapping before starting output.</p><p>Open Settings to review backups. If a save is interrupted, reconnect and read the keyboard before restoring a backup. Backups cover readable settings on this slot. For calibration, use Device tools in Settings.</p></article>' +
    '<article class="wide"><h2>RGB Settings</h2><p>Connect your keyboard and open Keyboard check to see its verified lighting controls. Effects, brightness, speed and per-key colours depend on the device and firmware.</p><p>When Colour Studio is available, choose Per-key colour to paint keys or apply a gradient. Supported effects can be saved as presets. The lighting panel shows whether changes save onboard or last for the current session.</p></article>' +
    '<article class="wide"><h2>Community presets</h2><p>Choose Community in RGB Settings or My Profiles. Select Upload preset, review the settings and choose Publish preset. Your preset name, description and settings appear publicly under your username or guest ID. Macros and remaps stay private.</p><p>To share privately, choose Copy code on the review screen. Paste code opens a preview in the matching gallery. Nothing is applied until you choose Apply lighting or add and select a profile.</p><p>To remove a post, sign in to its account or use its original guest profile and choose Remove post. Clearing browser data loses access to your guest ID. Saved copies stay on their devices. Use Report to flag and hide spam.</p></article>' +
    '<article class="wide"><h2>Gamepad and Input Lab</h2><p>Drag the 3D controller to rotate it. Click a button to assign a key or drag a stick to test it. The same 3D model runs at reduced resolution when WebGL 2 is unavailable.</p><p>Input Lab measures keyboard events received by this window. Opposite-key rules in the lab are previews. In Gamepad, Deeper key wins applies to the virtual controller only.</p></article>' +
    '<article class="wide"><h2>Copy key settings</h2><p>When Quick Settings is available, hold a key until the gear appears. Drag to a different key or release and click a destination. Esc cancels. Ctrl + Z undoes one copy.</p><p>Quick Settings copies actuation, fixed release, Rapid Trigger sensitivities and dead zones. For one group, use Actuation Point, Rapid Trigger, Dead Zone or the Per-key colour brush. Remaps, macros, switch types and paired actions stay in place.</p></article>' +
    '<article class="wide"><h2>Shortcuts</h2><dl><dt>Multi-select</dt><dd>Ctrl + click or drag</dd><dt>Select matching settings</dt><dd>Double-click a key</dd><dt>Select all keys</dt><dd>Ctrl + A</dd><dt>Clear selection</dt><dd>Esc</dd><dt>Undo / Redo</dt><dd>Ctrl + Z / Ctrl + Y</dd></dl></article>' +
    '<article class="wide"><h2>About Opentility</h2><p>Search for a keyboard by brand, choose Add custom or import a VIA layout. Open Keyboard check to review USB support. Opentility is independent software and is not affiliated with keyboard manufacturers.</p>' +
    btn('licenses', 'Credits and licences', 'info') +
    '</article>'
  );
}
function panels(s) {
  if (view === 'mouse') { mouseWorkspace.renderPanel(); return; }
  if (padSource()?.aula && typeof aulaEditor !== 'undefined' && aulaEditor.handles(view, padSource())) {
    $('#overview').hidden = true;
    $('#hint').hidden = true;
    $('#digital-bindings')?.remove();
    $('#community-nav').replaceChildren();
    $('#community-nav').hidden = true;
    aulaEditor.mount(padSource(), view);
    return;
  }
  const selectable = ['quick', 'act', 'rapid', 'dead', 'performance'].includes(view);
  if (view==='rgb' && !supportedEditor() && hardwareTools.hasLighting(padSource())) {
    $('#overview').hidden=true;
    $('#hint').hidden=true;
    $('#digital-bindings')?.remove();
    $('#community-nav').replaceChildren();
    $('#community-nav').hidden=true;
    hardwareTools.mount(padSource());
    return;
  }
  const gallery = community.kind();
  const visible = !gallery && (selectable || ['remap', 'test', 'rgb', 'advanced', 'macros'].includes(view));
  $('#overview').hidden = !visible;
  remapSurface(s);
  const hint = $('#hint');
  hint.hidden = !visible;
  hint.textContent = selectable
    ? selected.size
      ? listKeys([...selected], 7)
      : 'Select one or more keys to adjust their settings'
    : {
        advanced: advTool.tab === 7 ? 'Select two keys to link' : 'Choose a key for an advanced action',
        macros: 'Choose a key to assign a macro',
        remap: 'Select a key or drag an assignment onto it',
        rgb: 'Lighting preview',
        test: 'Press keys to see them light up',
      }[view] || '';
  if (selectable && selected.size)
    hint.innerHTML =
      '<span class="selection-count">' +
      selected.size +
      ' selected</span>' +
      esc(listKeys([...selected], 7));
  if (['quick', 'act', 'rapid', 'dead'].includes(view) && selected.size < 5)
    hint.insertAdjacentHTML(
      'beforeend',
      '<span class="gear-instruction">' + icon('gear', 14) + 'Hold a key to copy settings</span>',
    );
  const movable =
    view === 'quick' &&
    active().gdKey &&
    selected.size === 1 &&
    first() !== active().gdKey &&
    first() !== 59;
  const actions = view === 'universal'
    ? universalLayoutPicker(modelInfo())
    : selectable
    ? (movable
        ? btn('move-settings', 'Move settings to ' + byId[first()].name, 'game', 'primary')
        : '') +
      btn('all', 'Select all keys', '', '', selected.size === 66) +
      btn('none', 'Discard selection', '', '', !selected.size)
    : view === 'profiles'
      ? transferButton() +
        btn('import', 'Import presets', 'upload') +
        btn('new', 'New profile', 'plus', 'primary')
      : view === 'rgb'
        ? rgbTools() +
          btn(
            'pause',
            rgbPaused ? 'Play preview' : 'Pause preview',
            rgbPaused ? 'play' : 'pause',
            '',
            !prefs.motion,
          )
        : '';
  $('#heading').innerHTML =
    '<h1>' +
    (gallery ? (gallery === 'keyboard' ? 'Keyboard presets' : 'Lighting presets') : labels[view]) +
    '</h1><div class="buttons">' +
    (gallery ? community.heading() : view === 'gamepad' ? padHeading() : view === 'lab' ? labHeading() : actions) +
    '</div>';
  const panel = $('#panel');
  const tabBar = $('#community-nav');
  tabBar.innerHTML = community.tabs();
  tabBar.hidden = !tabBar.childElementCount;
  panel.className = view;
  if (gallery) panel.dataset.communityView = gallery;
  else delete panel.dataset.communityView;
  if (gallery) {
    panel.innerHTML = community.body();
    community.mount();
    return;
  }
  let content = '';
  if (view === 'gamepad') content = gamepadPanel();
  if (view === 'lab') content = labPanel();
  if (view === 'universal')
    content = universalPanel(
      modelInfo(),
      travelDevice?.board || dev?.board || boardsFor(modelInfo().name)[0] || null,
    );
  if (view === 'quick') content = actCard(s) + rtCard(s) + rateCard(s);
  if (view === 'act')
    content =
      actCard(s) +
      meterCard(s) +
      '<article class="wide release-extra"><details><summary>Release Point</summary>' +
      ask('rel') +
      '<p>Set the depth where a normal keypress resets.</p>' +
      slider(
        s,
        'rel',
        'Release depth',
        Math.min(
          10,
          Math.floor(Math.min(...(selected.size ? [...selected].map((i) => s.act[i]) : [150])) / 2),
        ),
        Math.min(
          distanceBounds('rel').max,
          quantizeDistance(Math.min(...(selected.size ? [...selected].map((i) => s.act[i]) : [150])) - step()),
        ),
        false,
        ['TOP', 'BOTTOM'],
      ) +
      '<div class="bottom">' +
      notice('Changing actuation also adjusts the release point.') +
      '</div></details></article>';
  if (view === 'rapid')
    content =
      rtCard(s) +
      '<article><h2>Trigger Travel</h2><p>Smaller distances make the switch respond to smaller movements.</p><dl><dt>First press</dt><dd>' +
      unit(s.act[first()]) +
      '</dd><dt>Press again ↓</dt><dd id="press-read">' +
      unit(s.press[first()]) +
      '</dd><dt>Release ↑</dt><dd id="lift-read">' +
      unit(s.lift[first()]) +
      '</dd></dl></article>' +
      selectionCard(s);
  if (view === 'dead')
    content =
      '<article><h2>Dead Zones ' +
      ask('dead') +
      '</h2><p>Ignore small movements near either end of switch travel.</p>' +
      (s.top
        ? slider(s, 'top', 'Distance from top', 0, distanceBounds('top').max, false, ['0 MM', unit(distanceBounds('top').max)])
        : notice('This firmware only provides the bottom dead zone.')) +
      slider(s, 'dead', 'Distance from bottom', 0, 100, false, ['0 MM', '1 MM']) +
      '</article><article><h2>Switch Travel</h2><div class="drawdead">' +
      switchDrawing +
      (s.top ? '<p id="toptxt">' + unit(s.top[first()]) + ' at the top</p>' : '') +
      '<div class="bar dead-track"><i id="topbar" style="width:' +
      (s.top?.[first()] || 0) / 3.5 +
      '%"></i><i id="deadbar" style="width:' +
      s.dead[first()] / 3.5 +
      '%"></i></div><p id="deadtxt">' +
      unit(s.dead[first()]) +
      ' at the bottom</p></div></article>' +
      selectionCard(s);
  if (view === 'performance') content = performancePanel(s);
  if (view === 'remap') content = remap(s);
  if (view === 'rgb') content = lightingPanel(s);
  if (view === 'advanced') {
    content = advancedPanel(s);
    $$('.menu').forEach((m) =>
      m.classList.toggle('active', m.dataset.do === (advTool.tab === 7 ? 'nav-snap' : 'nav-advanced')),
    );
  }
  if (view === 'macros') content = macrosPanel(s);
  if (view === 'test') content = testPanel() + (dev?.travelAvailable ? travelGraph() : '');
  if (view === 'profiles')
    content =
      (dev ? '<article class="wide"><h2>Onboard Profiles</h2>' + slotButtons() + '</article>' : '') +
      '<article class="wide"><h2>Profiles on this computer</h2><p>' +
      (dev
        ? 'Selecting a local profile immediately applies its changes to slot ' + (base.slot + 1) + '.'
        : supportedEditor()
          ? 'Connect your keyboard, then choose a profile to apply it.'
          : 'Use profiles for software remaps. Onboard settings stay local until you connect a compatible keyboard and choose a profile.') +
      '</p>' +
      profileList() +
      '</article><article class="wide"><h2>Factory presets</h2><p>Add a fresh copy of a preset without changing your profiles.</p><div class="buttons">' +
      defaults()
        .map((p) => btn('preset-' + p.id, p.name, profileIcon(p.id)))
        .join('') +
      '</div></article>';
  if (view === 'settings') content = settingsPage();
  if (view === 'help') content = helpPage();
  if (view === 'support') content = support.page();
  const restoreOpen = panel.querySelector('.release-extra details')?.open;
  panel.innerHTML = content;
  if (view === 'advanced') {
    for (const tab of $$('.adv-tabs [data-adv^="tab-"]')) {
      if (advAvailable(s, Number(tab.dataset.adv.slice(4)))) continue;
      tab.disabled = true;
      tab.title = 'This keyboard did not report support for this action.';
    }
  }
  if (view === 'universal') mountUniversal();
  if (view === 'lab') mountLab();
  if (view === 'gamepad') mountPad3D();
  if (view === 'support') support.mount();
  meterSeen = null;
  if (view === 'test' && dev?.travelAvailable) drawSample();
  if (view === 'act' && restoreOpen) panel.querySelector('.release-extra details').open = true;
  if (selectable && view !== 'performance' && !selected.size)
    for (const e of $$(
      view === 'act' ? '#panel article:not(.movement)' : '#panel article:not(:nth-child(3))',
    ))
      e.inert = true;
  if (!storageOK)
    panel.insertAdjacentHTML(
      'beforeend',
      '<div class="wide">' +
        notice('Local storage is unavailable. Export your profile to keep a copy.') +
        '</div>',
    );
}
function render() {
  if (!canMenu(view)) {
    view = 'universal';
    page = 'keyboard';
  }
  community.beforeRender();
  companion.validate();
  keyGear.validate();
  const s = state();
  if (view === 'advanced' && !advAvailable(s, advTool.tab)) {
    advTool.tab = [2, 3, 4].find(k => advAvailable(s, k));
    advTool.pick = advTool.draft = null;
    advTool.warning = '';
  }
  document.body.classList.toggle('compact', prefs.compact);
  if (view !== 'test') {
    traceSamples = [];
    testing = false;
    depths = [];
  }
  if (!s.fn) mapLayer = 'map';
  applyAppearance();
  sidebar();
  top(s);
  if (view !== 'mouse') board(s);
  panels(s);
}
