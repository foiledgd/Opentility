// A name chosen in the picker can only grant an offline preview. Onboard
// controls require an identified device and its validated settings snapshot.
// Reopening this report reuses the snapshot. USB checks go through Connect.
const keyboardCapabilities = (() => {
  const titles = {
    travel: 'Analog travel', quick: 'Onboard settings', act: 'Actuation point',
    rapid: 'Rapid Trigger', snap: 'Snappy Tappy', rgb: 'RGB effects',
    colors: 'Per-key lighting', sideLight: 'Side lighting', remap: 'Key remapping', fn: 'Fn layer',
    dks: 'Dynamic Keystroke', mt: 'Mod Tap', advanced: 'Toggle keys',
    macros: 'Macros', dead: 'Bottom dead zone', top: 'Top dead zone',
    options: 'Keyboard options', switches: 'Switch type', rate: 'Polling rate',
  };
  function inspect(source, verified, snapshot, preview) {
    if (source?.aula) {
      const ready = !!source.aula.snapshot, caps = source.aula.capabilities || {};
      const available = Object.fromEntries(Object.keys(titles).map(key => [key, ready && caps[key] === true]));
      Object.assign(available, {travel: source.travelAvailable === true, quick: ready,
        profiles: true, performance: ready && caps.rate === true, test: false,
        universal: true, lab: true, gamepad: true});
      return {available, mode: ready ? 'Onboard' : 'Digital', local: false, editing: ready,
        reason: key => available[key] ? '' : 'This AULA controller did not verify support for ' + (titles[key] || 'this setting').toLowerCase() + '.'};
    }
    const local = !source && !!preview;
    const editing = local || !!(source && verified && snapshot);
    const s = editing && snapshot ? snapshot : {};
    const rate = rates.includes(s.rate);
    // A successful sensor sample is independent of the presence of settings.
    const travel = source?.travelAvailable === true;
    const lamps = source?.lamp?.connected && source.lamp.rgbCount>0;
    const direct = !!(lamps || source?.rgbLight);
    const available = {
      travel, quick: editing, profiles: true,
      act: !!(s.act && s.rel), rapid: !!(s.press && s.lift && s.mode),
      snap: !!s.snap, rgb: !!s.light || direct, colors: !!(s.light && s.colors) || !!(lamps && source.lamp.rgbCount>1),
      sideLight: !!s.sideLight, remap: !editing || !!s.map, fn: !!s.fn,
      dks: !!(s.dks && s.actions && s.layers), mt: !!(s.mt && s.layers),
      advanced: !!s.mode, macros: !!s.macros,
      dead: !!s.dead, top: !!s.top, options: !!s.options, switches: !!s.switches,
      performance: !!(s.switches || s.options || rate), rate,
      test: editing, universal: true, lab: true, gamepad: true,
    };
    const mode = local ? 'Preview' : editing ? 'Onboard' : direct ? (travel ? 'Analog + RGB' : 'RGB') : travel ? 'Analog' : 'Digital';
    const reason = key => {
      if (available[key]) return '';
      if (key === 'travel')
        return source ? 'A live sensor sample was unavailable.' : 'Connect a supported USB keyboard to test travel.';
      if (direct && !editing) return 'Opentility has not verified this setting on the connected USB interface.';
      if (source && !editing) return 'Opentility has not verified onboard editing for this firmware and USB interface.';
      if (!source && !local) return 'This layout supports digital input. Connect a supported USB keyboard for onboard editing.';
      return 'No usable ' + (titles[key] || 'settings').toLowerCase() + ' data was returned. The keyboard may support it through another interface or driver.';
    };
    return { available, mode, local, editing, reason };
  }
  const snapshotPrecision = () => base?.precision ?? (base?.firmware?.startsWith('V5') ? 2 : 1);
  function currentReport() {
    return inspect(padSource(), !!dev, base, supportedEditor());
  }
  const stateText = (report, key) => !report.available[key] ? 'Unavailable' :
    key === 'remap' && !report.editing ? 'Software' : report.local ? 'Preview' : key === 'travel' ? 'Measured' : 'Available';

  function button() {
    const status = currentReport().mode;
    return '<button type="button" class="cap-open" data-do="capabilities" title="Check keyboard capabilities">' +
      icon('test', 16) + 'Keyboard check<span class="cap-mode" data-mode="' + status + '">' + status + '</span></button>';
  }
  function show() {
    const source = padSource(), report = currentReport();
    const model = modelInfo();
    const message = source
      ? report.editing
        ? 'Available controls come from the last successful USB read. Checking again reads the keyboard without changing its settings.'
        : source.lamp?.protocol ? 'The Wooting RGB interface responded. Changes last for this session. The grid uses SDK positions and may include unused keys.'
        : source.lamp ? 'Detected '+source.lamp.rgbCount+' colour lamps. Changes stay live while the keyboard is connected. Disconnect to restore its own lighting.'
        : source.rgbLight ? 'The keyboard returned its lighting settings. You can edit the verified RGB controls below.'
        : 'No editable settings were verified. This does not rule out lighting controlled by the keyboard itself. ' +
          (window.AttackRGB?.supports(source.deviceId) ? 'If you use a custom picture or music preset, select Static in GearHub and check again.' : 'Check USB mode and close other configuration tools.')
      : report.local
        ? 'You are editing a local preview. Connect your keyboard to check which features its firmware reports.'
        : 'Key Tester, Input Lab and gamepad mapping work with ordinary key presses. Connect to read the USB interfaces and check for RGB, VIA keymaps and analog input. Some keyboards only offer lighting shortcuts on the keyboard.';
    const summary = (source ? esc(source.firmware) + ' · ID ' + esc(source.deviceId) : 'Local workspace');
    const device = source?.device;
    const usbID = value => Number(value || 0).toString(16).toUpperCase().padStart(4,'0');
    const usbDetail = device ? '<p class="usb-checks">USB '+ usbID(device.vendorId) + ':' + usbID(device.productId) +
      ' · '+esc(device.productName || 'Keyboard')+'</p>' : '';
    const precision = source && !source.aula && report.editing && base?.firmware !== 'Preview' && [1, 2, 10].includes(snapshotPrecision())
      ? '<p>Settings step: ' + unit(1 / snapshotPrecision()) + ' (reported by firmware).</p>' : '';
    const entries = Object.entries(titles).map(([key, title]) => {
      const ready = report.available[key];
      const status = !source && (!ready || key==='travel') ? 'Check USB' :
        source?.lamp && key==='rgb' ? 'Live colour' : source?.rgbLight && key==='rgb' ? 'Onboard' : stateText(report,key);
      return '<div class="cap-row' + (ready ? '' : ' cap-missing') + '" title="' + esc(report.reason(key)) + '">' +
        '<span>' + title + '</span><strong>' + status + '</strong></div>';
    });
    modal('Keyboard check',
      '<div class="cap-summary"><strong>' + esc(displayModel(model)) + '</strong><small>' + summary + '</small></div>' +
      usbDetail + precision + '<p>' + message + '</p>' +
      (source?.readIssue ? notice(esc(source.readIssue)) : '') +
      '<div id="cap-digital" role="status">' + icon('keyboard', 20) +
        '<span>Press a letter key to test digital input</span></div>' +
      '<div class="cap-grid">' + entries.join('') + '</div>' +
      (!source && !navigator.hid?.requestDevice
        ? '<p>USB access needs desktop Chrome or Edge in a secure window.</p>' : '') +
      '<div class="dlgfoot cap-actions">' +
        (source
          ? (report.available.rgb ? btn('nav-rgb','RGB Settings','rgb') : '') + btn('disconnect', 'Disconnect', 'usb') + btn('reread', 'Check again', 'refresh', 'primary', !!(syncing() || padSession.active || padSession.starting))
          : btn('via-hardware','Edit VIA','usb') + btn('cap-digital', 'Use any keyboard', 'keyboard') +
            btn('usb-picker', 'Connect Keyboard', 'usb', 'primary')) +
      '</div>');
  }
  // The dialog confirms that a keydown reached this window without displaying
  // the character, logging a key sequence, or inferring a device identity.
  document.addEventListener('keydown', e => {
    if (!dlg.open || e.repeat || !/^Key[A-Z]$/.test(e.code) || e.ctrlKey || e.altKey || e.metaKey) return;
    const result = $('#cap-digital');
    if (!result || result.classList.contains('cap-seen')) return;
    result.classList.add('cap-seen');
    result.innerHTML = icon('check', 20) + '<span>Digital input detected in this window</span>';
  });
  return { inspect, currentReport, button, show };
})();
action.capabilities = keyboardCapabilities.show;
action['cap-home'] = () => navigate(supportedEditor() || padSource()?.aula?.snapshot ? 'quick' : 'universal');
function runDigital() {
  if (padSource()) return deviceDialog();
  chooseModel(catalogItems.findIndex(m => m.name === 'Other keyboard'));
}
action['cap-digital'] = runDigital;
