const dlg = $('#dialog');
let toastTimer,
  accept = null,
  staged = null,
  brush = null;
function toast(title, text = '') {
  clearTimeout(toastTimer);
  $('#notification').innerHTML =
    '<div class="toast"><span class="toasticon">' +
    icon('check', 16) +
    '</span><div><strong>' +
    esc(title) +
    '</strong>' +
    (text ? '<p>' + esc(text) + '</p>' : '') +
    '</div>' +
    ib('dismiss', 'close', 'Dismiss') +
    '</div>';
  toastTimer = setTimeout(() => $('#notification').replaceChildren(), 3700);
}
function modal(title, body, ok = '', callback = null, danger = false) {
  if (dlg.open) dlg.close();
  $('#notification').replaceChildren();
  held.clear();
  accept = callback;
  dlg.innerHTML =
    '<div class="dlghead"><h2 id="dialog-title">' +
    esc(title) +
    '</h2>' +
    ib('cancel', 'close', 'Close') +
    '</div>' +
    body +
    (ok
      ? '<div class="dlgfoot">' +
        btn('cancel', 'Cancel') +
        btn('confirm', ok, '', danger ? 'danger' : 'primary') +
        '</div>'
      : '');
  dlg.showModal();
  $('#title-input')?.select();
}
dlg.addEventListener('click', (e) => {
  if (e.target === dlg) {
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dlg.close();
  }
});
function explain(title, message) {
  modal(title, '<p>' + esc(message) + '</p>');
}
function progress(message) {
  $('#progress').textContent = message;
}
function pending(value, message = '') {
  busy = value;
  $('#busy').hidden = !value;
  $('#shell').inert = value;
  if (value) {
    if (dlg.open) dlg.close();
    testing = false;
    progress(message);
  }
}
function navigate(target) {
  community.leave();
  if (target === 'keyboard' && ['gamepad', 'settings', 'help', 'support', 'lab', 'mouse'].includes(view))
    target = supportedEditor() || padSource()?.aula?.snapshot ? 'quick' : 'universal';
  if (!canMenu(target)) target = 'universal';
  if (view === 'gamepad' && target !== 'gamepad') stopPad('', false);
  if (view === 'mouse' && target !== 'mouse') mouseWorkspace.leave();
  document.body.classList.remove('drawer');
  if (!padSource()?.aula && (target === 'snap' || target === 'advanced')) {
    const tab = target === 'snap' ? 7 : advTool.tab === 7 ? 2 : advTool.tab;
    target = 'advanced';
    advTool.tab = tab;
    advTool.pick = null;
    advTool.draft = null;
    advTool.warning = '';
    advResetTest();
  }
  if (target === 'keyboard') target = ['settings', 'help', 'support'].includes(view) ? 'quick' : view;
  page = ['settings', 'help', 'support', 'gamepad', 'mouse'].includes(target) ? target : 'keyboard';
  view = target;
  if (target === 'gamepad' || target === 'universal' || target === 'lab') held.clear();
  if (target === 'remap' && selected.size !== 1) selection([first()]);
  $('main').scrollTop = 0;
  render();
}
function deviceDraft() {
  draft = blank();
  restore = null;
  deviceProfile = { id: 'device', name: 'Onboard Profile', focus: [82], patch: draft };
}
async function disconnect(msg = true) {
  testing = false;
  stopPad('', false);
  padSession.readError = false;
  const old = dev || travelDevice;
  if (typeof aulaEditor !== 'undefined') aulaEditor.release?.(old);
  travelDevice = null;
  traceSamples = [];
  meterBad = null;
  syncReset();
  dev = null;
  base = demo();
  deviceDraft();
  if (current === 'device') current = profiles[0].id;
  resetUndo();
  render();
  if (old) await old.close().catch(() => {});
  if (msg) toast('Keyboard disconnected', 'Your local profiles are still available.');
}
async function waitForUSB(request) {
  const target = typeof document === 'undefined' ? null : document.getElementById('progress');
  if (!target) return request;
  const box = document.createElement('span');
  box.className = 'usb-wait';
  box.innerHTML = '<small>Choose your keyboard in the browser prompt. If it is missing, check the USB cable and close any other driver.</small>' +
    '<button type="button" class="btn">Cancel</button>';
  target.after(box);
  let timeout;
  try {
    const cancel = new Promise((_,reject) => {
      box.querySelector('button').onclick = () => reject(new DOMException('Cancelled.', 'AbortError'));
      timeout = setTimeout(() => reject(Error('The browser has not returned a device. Close any remaining chooser before trying again.')), 45000);
    });
    return await Promise.race([request,cancel]);
  } finally {
    clearTimeout(timeout);
    box.remove();
  }
}
function connectionHelp(error) {
  const empty = ['AbortError', 'NotFoundError'].includes(error.name);
  const issue = X68Device.usbIssue();
  const blocked = error.name === 'SecurityError' || error.name === 'NotAllowedError';
  const hint = issue || (blocked
    ? 'Allow HID access in the site permissions, then open the app directly in desktop Chrome or Edge.'
    : 'Connect by USB cable in wired mode and close other keyboard software. Look for your keyboard or its USB controller name in the chooser.');
  const reason = empty
    ? 'No device was selected. Close any open browser prompt before retrying. Only supported USB controllers appear in the list.'
    : error.message;
  modal(
    issue ? 'USB unavailable' : empty ? 'No keyboard selected' : 'Could not connect',
    (reason && reason !== hint ? '<p>' + esc(reason) + '</p>' : '') +
      '<p>' + esc(hint) + '</p><p>Any keyboard can use Key Tester, Input Lab and digital gamepad mapping without USB pairing.</p>' +
      '<div class="dlgfoot">' +
      (issue ? '' : btn('via-hardware', 'Edit VIA', 'keyboard') + btn('connect', 'Try USB again', 'usb')) +
      btn('cap-digital', 'Use any keyboard', 'keyboard', 'primary') + '</div>',
  );
}
async function connect(readAgain = false, paired = false, requested = null) {
  if (typeof GALLERY_ONLY !== 'undefined' && GALLERY_ONLY) return;
  if (busy) return;
  if (padSession.active || padSession.starting) {
    if (dlg.open) dlg.close();
    explain('Gamepad active', 'Stop output before connecting another device.');
    return;
  }
  if (dlg.open) dlg.close();
  if (!readAgain && padSource()) return deviceDialog();
  pending(
    true,
    readAgain ? 'Reading keyboard…' : paired ? 'Checking paired keyboards…' : 'Select a USB keyboard…',
  );
  let d, fresh;
  try {
    if (readAgain || paired) {
      d = readAgain ? padSource() : await X68Device.paired();
      if (!d) return;
      if (readAgain && d.aula && typeof aulaEditor !== 'undefined') aulaEditor.release(d);
      fresh = await d.inspect(progress);
    } else {
      d = await X68Device.choose(async (candidate) => {
        fresh = await candidate.inspect(progress);
      }, waitForUSB, hardwareTools, requested);
      if (d?.viaDevice) {
        const selected=d.viaDevice;
        d=null;
        pending(false);
        return ViaEditor.open(selected);
      }
    }
    if (!d.device.opened || (readAgain && padSource() !== d))
      throw Error('Keyboard disconnected during setup.');
    const board = d.board;
    padSession.readError = !d.travelAvailable;
    padSession.travel = {};
    padSession.error = '';
    traceSamples = [];
    meterBad = d.travelAvailable ? null : d;
    syncReset();
    if (!fresh) {
      // A failed recheck must never retain a previously writable session.
      if (dev) {
        dev = null;
        base = demo();
        freshEdits();
        if (current === 'device') current = profiles[0].id;
      }
      travelDevice = d;
      if (!d.lamp) prefs.keyboard = modelInfo().name;
      persist();
      if (d.aula?.snapshot && !paired && !readAgain) navigate('quick');
      else if (view!=='gamepad' && (d.lamp || (d.rgbLight && !paired && !readAgain))) navigate('rgb');
      else if (!canMenu(view)) navigate('universal');
      else render();
      if(!paired && !readAgain && !d.aula && !d.lamp && !d.rgbLight && !d.normalized && view!=='gamepad' && typeof keyboardCapabilities!=='undefined') {
        keyboardCapabilities.show();
        return;
      }
      toast(d.lamp ? 'RGB keyboard connected' : d.travelAvailable ? 'Analog keyboard connected' : 'Keyboard connected',
        board.name + ' · ' + (d.lamp ? d.lamp.rgbCount + (d.lamp.protocol ? ' RGB positions' : ' RGB lamps') : d.firmware + (d.aula?.snapshot ? ' · Onboard settings' : d.rgbLight ? ' · Lighting available' : ' · Read only')));
      return;
    }
    travelDevice = null;
    dev = d;
    prefs.keyboard = modelInfo().name;
    persist();
    base = fresh;
    freshEdits();
    current = 'device';
    selection([82]);
    if (!canMenu(view) || (view==='universal' && !readAgain && !paired)) navigate('quick');
    else render();
    toast('Keyboard connected', board.name + ' · ' + d.firmware + ' · Slot ' + (base.slot + 1));
  } catch (err) {
    if (d && d === padSource()) await disconnect(false);
    else if (d) await d.close().catch(() => {});
    if (paired) toast('Could not reconnect', err.message);
    else if (typeof usbPicker!=='undefined' && !readAgain && err.message!=='Cancelled.') {
      pending(false);
      usbPicker.retry(err);
    } else connectionHelp(err);
  } finally {
    pending(false);
  }
}
navigator.hid?.addEventListener?.('disconnect', (e) => {
  if (e.device === padSource()?.device || e.device === padSource()?.lamp?.device) {
    if (dlg.open) dlg.close();
    disconnect(false);
    explain(
      'Keyboard disconnected',
      'Reconnect the USB cable and read your settings again. If a save was in progress, check the latest backup in Settings.',
    );
  }
});
function deviceDialog() {
  if (!padSource()) return modelPicker();
  if (travelDevice)
    return modal(
      esc(travelDevice.board.name),
      (travelDevice.lamp ? '<p>USB lighting · ' : '<p>USB keyboard · ') +
        esc(travelDevice.firmware) +
        (travelDevice.normalized || travelDevice.lamp ? ' · USB product ID ' : ' · Revision ') +
        travelDevice.deviceId +
        '</p><p>Disconnect before choosing a different keyboard or using its official driver.</p><div class="dlgfoot">' +
        btn('capabilities', 'Keyboard check', 'test') + btn('disconnect', 'Disconnect', 'usb') +
        '</div>',
    );
  modal(
    esc(displayModel(modelInfo())),
    '<dl><dt>Device ID</dt><dd>' +
      dev.deviceId +
      '</dd><dt>Firmware</dt><dd>' +
      base.firmware +
      '</dd><dt>Onboard profile</dt><dd>Slot ' +
      (base.slot + 1) +
      '</dd><dt>Polling rate</dt><dd>' +
      hz(base.rate) +
      '</dd></dl>' +
      slotButtons() +
      '<div class="dlgfoot">' +
      btn('disconnect', 'Disconnect', 'usb') +
      btn('reread', 'Read keyboard', 'refresh', 'primary') +
      '</div>',
  );
}
function loadBackup(i) {
  backupRestore(i);
}
function pick() {
  modal(
    'Choose a profile',
    (dev ? slotButtons() + '<p>Choosing a local profile applies it immediately.</p>' : '') +
      '<div class="list">' +
      (dev ? [deviceProfile, ...profiles] : profiles)
        .map(
          (p) =>
            '<button class="entry" style="width:100%" data-choose="' +
            p.id +
            '">' +
            icon(profileIcon(p.id), 19) +
            '<strong style="margin-right:auto;overflow:hidden;text-overflow:ellipsis">' +
            esc(p.name) +
            '</strong>' +
            icon(current === p.id ? 'check' : 'right', 16) +
            '</button>',
        )
        .join('') +
      '</div><div class="dlgfoot">' +
      btn('nav-profiles', 'My Profiles', 'profiles') +
      btn('new', 'New profile', 'plus', 'primary') +
      '</div>',
  );
}
function capture() {
  const s = current === 'device' ? state() : base,
    patch = blank();
  for (const i of ids) {
    const row = { rt: rt(s, i) };
    for (const f of DIST) if (s[f] && validNum(s[f][i], lows[f], highs[f])) row[f] = s[f][i];
    if (row.act != null && row.rel >= row.act)
      row.rel = Math.max(5, Math.floor(row.act - Math.min(50, row.act / 2)));
    if (i !== 59 && isUserMapping(s.map[i])) row.map = s.map[i];
    if (i !== 59 && s.fn && (isUserMapping(s.fn[i]) || X68Extras.acceptsMap(s.fn[i], s)))
      row.fn = clone(s.fn[i]);
    if (i !== 59 && X68Extras.acceptsMap(s.map[i], s)) row.map = clone(s.map[i]);
    patch.keys[i] = row;
  }
  if (s.options) patch.options = { anti: s.options.anti, swap: s.options.swap, stab: s.options.stab };
  patch.rate = s.rate;
  if (Object.hasOwn(effects, s.light.effect)) {
    patch.light = clone(s.light);
    if (patch.light.option > 3) delete patch.light.option;
  }
  if (s.colors && s.light.effect === 13)
    patch.colors = Object.fromEntries(ids.map((i) => [i, clone(s.colors[i])]));
  if (s.sideLight) patch.sideLight = semanticSideLight(s.sideLight);
  if (s.macros) patch.macros = captureMacros(s);
  patch.advanced = captureAdvanced(s);
  if (active().patch.companion) patch.companion = clone(active().patch.companion);
  return patch;
}
function profileEditor(mode, p) {
  const name = mode === 'rename' ? p.name : mode === 'copy' ? p.name + ' copy' : 'New Profile';
  modal(
    mode === 'rename' ? 'Rename profile' : mode === 'copy' ? 'Duplicate profile' : 'New profile',
    '<input type="text" aria-label="Profile name" autocomplete="off" id="title-input" maxlength="38" value="' +
      esc(name) +
      '">' +
      (mode === 'new'
        ? '<p>Start with the current keyboard settings. This profile will remember only your changes.</p>'
        : p?.id === 'device'
          ? '<p>Copy editable values to a local profile. Unknown key actions are skipped. Release points outside the editable range are adjusted.</p>'
          : ''),
    mode === 'rename' ? 'Rename' : 'Create',
    () => {
      const name = $('#title-input').value.trim();
      if (!name) return;
      if (mode === 'rename') {
        p.name = name;
        persist();
        render();
        return;
      }
      const q = {
        name,
        id: newId(),
        patch: mode === 'new' ? blank() : p.id === 'device' ? capture() : clone(p.patch),
        focus: mode === 'new' ? [82] : [...p.focus],
        ...(mode === 'copy' && p.gdKey ? { gdKey: p.gdKey } : {}),
      };
      profiles.push(q);
      if (dev && mode === 'copy') {
        persist();
        navigate('profiles');
        toast('Profile duplicated', q.name);
      } else selectProfile(q.id);
    },
  );
}
function exportProfile(p) {
  const link = document.createElement('a'),
    file = new Blob([JSON.stringify({ format: 'X68-profile-1', profile: p }, null, 2)], {
      type: 'application/json',
    });
  link.href = URL.createObjectURL(file);
  link.download = 'Opentility-' + p.name.replace(/[^A-Za-z0-9_-]+/g, '-') + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
$('#file').onchange = async (e) => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 200000) throw Error('This profile is too large.');
    const data = JSON.parse(await f.text());
    if (data.format === 'Attackting-presets-1') return importPresetPack(data);
    if (data.format !== 'X68-profile-1') throw Error('Choose an Opentility profile or preset pack.');
    const p = safeProfile(data.profile);
    profiles.push(p);
    if (view === 'gamepad') {
      persist();
      toast('Profile imported', 'Open My Profiles to apply it on a supported keyboard.');
    } else if (dev) {
      persist();
      navigate('profiles');
      toast('Profile imported', 'Select the profile to apply it.');
    } else {
      selectProfile(p.id);
      toast('Profile imported', p.name);
    }
  } catch (err) {
    explain('Import failed', err.message);
  } finally {
    e.target.value = '';
  }
};
function setPreset(k) {
  const p = defaults().find((x) => x.id === k);
  if (!p) return;
  p.id = newId();
  profiles.push(p);
  if (dev) {
    persist();
    render();
    toast('Preset added', 'Select the new profile to apply it.');
  } else selectProfile(p.id);
}
async function live() {
  if (!dev || testing) return;
  const session = Symbol('travel');
  testing = session;
  traceSamples = [];
  peak = 0;
  render();
  const d = dev;
  try {
    while (testing === session && dev === d && view === 'test' && !busy) {
      const values = await d.travel();
      if (testing !== session || view !== 'test' || busy || dev !== d) return;
      depths = values;
      for (const i of ids)
        keyDOM[i].firstChild.lastChild.style.height = clamp(values[i] / 3.5, 0, 100) + '%';
      const i = ids.reduce((a, b) => (values[a] >= values[b] ? a : b));
      peak = Math.max(peak, values[i]);
      drawSample(i, values[i]);
      $('#travel-bar').style.width = clamp(values[i] / 3.5, 0, 100) + '%';
      $('#reading').textContent =
        (values[i] ? byId[i].name + ' · ' : '') + unit(values[i]) + ' · Peak ' + unit(peak);
      await new Promise((r) => setTimeout(r, 24));
    }
  } catch (err) {
    if (dev === d && testing === session) {
      testing = false;
      render();
      explain('Travel unavailable', err.message);
    }
  }
}
function stopLive() {
  testing = false;
  depths = [];
  render();
}
function moveSettings() {
  const profile = active(),
    from = profile.gdKey,
    to = first();
  if (!from || to === from || to === 59 || selected.size !== 1) return;
  const applyMove = () =>
    edit((p) => {
      const source = (p.keys[from] ??= {}),
        target = (p.keys[to] ??= {});
      for (const f of ['act', 'rel', 'press', 'lift', 'rt']) {
        if (Object.hasOwn(source, f)) {
          target[f] = source[f];
          delete source[f];
        }
      }
      if (!Object.keys(source).length) delete p.keys[from];
      profile.focus = [to];
      profile.gdKey = to;
    });
  const message =
    'Move the actuation and Rapid Trigger settings from ' +
    byId[from].name +
    ' to ' +
    byId[to].name +
    ' in this local profile?' +
    (dev ? ' This also returns the original key to its settings before the profile was applied.' : '');
  modal('Move key settings', '<p>' + esc(message) + '</p>', 'Move settings', applyMove);
}
const action = {
  'move-settings': moveSettings,
  'controller-help': padSetup,
  cancel: () => dlg.close(),
  dismiss: () => $('#notification').replaceChildren(),
  confirm: () => {
    if ($('#title-input') && !$('#title-input').value.trim()) return $('#title-input').focus();
    const fn = accept;
    dlg.close();
    fn?.();
  },
  collapse: () =>
    document.body.classList.toggle(matchMedia('(max-width:1090px)').matches ? 'drawer' : 'collapsed'),
  pick,
  device: deviceDialog,
  connect: () => connect(),
  'sync-info': syncInfo,
  disconnect: () => {
    dlg.close();
    if (failedSync) disconnect();
    else settled(() => disconnect());
  },
  reread: () => {
    dlg.close();
    if (failedSync) connect(true);
    else settled(() => connect(true));
  },
  undo: () => {
    if (undoStack.length) {
      redoStack.push(checkpoint());
      replaceDraft(undoStack.pop());
    }
  },
  redo: () => {
    if (redoStack.length) {
      undoStack.push(checkpoint());
      replaceDraft(redoStack.pop());
    }
  },
  all: () => {
    selection(ids);
    render();
  },
  none: () => {
    selection([]);
    render();
  },
  wasd: () => {
    selection([14, 9, 15, 21]);
    render();
  },
  arrow: () => {
    selection([82]);
    render();
  },
  space: () => {
    selection([41]);
    render();
  },
  rt: () => {
    const s = state(),
      on = ![...selected].every((i) => rt(s, i));
    edit((p) => {
      for (const i of selected) (p.keys[i] ??= {}).rt = on;
    });
  },
  split: () => {
    const s = state();
    splitOverride = !isSplit(s);
    if (!splitOverride)
      edit((p) => {
        for (const i of selected) (p.keys[i] ??= {}).lift = s.press[i];
      });
    else render();
  },
  fast: () => edit((p) => (p.rate = state().rate === 8000 ? 1000 : 8000)),
  original: () => assignBinding(-1),
  'map-main': () => {
    mapLayer = 'map';
    render();
  },
  'map-fn': () => {
    mapLayer = 'fn';
    render();
  },
  rainbow: () =>
    edit((p) => {
      const on = !state().light.rainbow;
      (p.light ??= {}).rainbow = on;
    }),
  pause: () => {
    rgbPaused = !rgbPaused;
    render();
  },
  live: () => (testing ? stopLive() : live()),
  'clear-test': () => {
    traceSamples = [];
    tested.clear();
    held.clear();
    count = 0;
    peak = 0;
    lastEvent = 'Press any key';
    render();
  },
  motion: () => {
    prefs.motion = !prefs.motion;
    persist();
    render();
  },
  compact: () => {
    prefs.compact = !prefs.compact;
    persist();
    render();
  },
  licenses: () => modal('Credits and licences', '<pre>' + esc(LICENSES) + '</pre>'),
  import: () => $('#file').click(),
  new: () => {
    dlg.close();
    profileEditor('new');
  },
  rename: (p) => profileEditor('rename', p),
  copy: (p) => profileEditor('copy', p),
  export: exportProfile,
  delete: (p) =>
    modal(
      'Delete profile',
      '<p>Delete “' + esc(p.name) + '” from this computer?</p>',
      'Delete',
      () =>
        settled(() => {
          profiles = profiles.filter((q) => q.id !== p.id);
          if (current === p.id) {
            if (dev) freshEdits();
            current = dev ? 'device' : profiles[0].id;
            selection(active().focus);
            resetUndo();
          }
          persist();
          render();
        }),
      true,
    ),
};
document.addEventListener('click', (e) => {
  if (busy) return;
  const b = e.target.closest('button');
  if (!b) {
    if (document.body.classList.contains('drawer') && !e.target.closest('#sidebar'))
      document.body.classList.remove('drawer');
    return;
  }
  if (b.disabled) return;
  const id = b.dataset.do;
  if (b.dataset.slot !== undefined) {
    dlg.close();
    changeSlot(+b.dataset.slot);
    return;
  }
  if (b.dataset.key && view === 'advanced') {
    advancedKey(+b.dataset.key, e);
    return;
  }
  if (b.dataset.key && view === 'macros') {
    macrosKey(+b.dataset.key, e);
    return;
  }
  if (id?.startsWith('nav-')) {
    dlg.close();
    navigate(id.slice(4));
    return;
  }
  if (id?.startsWith('tip-')) {
    const k = id.slice(4);
    explain(
      { rate: 'Polling Rate', rapid: 'Rapid Trigger', split: 'Split sensitivity' }[k] || names[k],
      descriptions[k],
    );
    return;
  }
  if (id?.startsWith('preset-')) {
    setPreset(id.slice(7));
    return;
  }
  if (id?.startsWith('backup-')) {
    loadBackup(+id.slice(7));
    return;
  }
  if (b.dataset.choose) {
    dlg.close();
    selectProfile(b.dataset.choose);
    $('main').scrollTop = 0;
    return;
  }
  if (b.dataset.color)
    edit((p) => Object.assign((p.light ??= {}), { rgb: rgb(b.dataset.color), rainbow: false }));
  if (b.dataset.key && e.detail === 0 && canSelect()) {
    selection([+b.dataset.key]);
    render();
  }
  if (failedSync && ['undo', 'redo'].includes(id)) return syncInfo();
  if (action[id]) {
    const pid = b.closest('[data-id]')?.dataset.id;
    action[id](pid === 'device' ? deviceProfile : profiles.find((p) => p.id === pid));
  }
});
function valuesChanged(target) {
  const k = target.dataset.range,
    f = target.dataset.rgb;
  if (!k && !f && target.id !== 'colour') return;
  if (failedSync) {
    render();
    syncInfo();
    return;
  }
  if (!staged) staged = checkpoint();
  const n = +target.value,
    p = active().patch;
  if (k) {
    if (!selected.size) return;
    try {
      modify(p, k, n);
    } catch (err) {
      staged = null;
      render();
      explain('Setting unavailable', err.message);
      return;
    }
    $('[data-value="' + k + '"]').value = mm(n);
    if (k === 'act') {
      $('#threshold').style.top = n / 3.5 + '%';
      const mark = $('.measuring b');
      if (mark) {
        mark.style.top = n / 3.5 + '%';
        mark.firstChild.textContent = unit(n);
      }
    }
    if (k === 'top') {
      $('#topbar').style.width = n / 3.5 + '%';
      $('#toptxt').textContent = unit(n) + ' at the top';
    }
    if (k === 'dead') {
      $('#deadbar').style.width = n / 3.5 + '%';
      $('#deadtxt').textContent = unit(n) + ' at the bottom';
    }
    if ($('#press-read')) {
      $('#press-read').textContent = unit(state().press[first()]);
      $('#lift-read').textContent = unit(state().lift[first()]);
    }
  } else if (f) {
    (p.light ??= {})[f] = n;
    $('[data-pct="' + f + '"]').textContent = n * 25 + '%';
  } else {
    Object.assign((p.light ??= {}), { rgb: rgb(target.value), rainbow: false });
    $('#hex').textContent = target.value.toUpperCase();
  }
  if (target.type === 'range')
    target.style.setProperty('--fill', ((n - target.min) * 100) / (target.max - target.min || 1) + '%');
  board(state());
}
document.addEventListener('input', (e) => {
  valuesChanged(e.target);
  if (e.target.id === 'title-input') $('[data-do="confirm"]').disabled = !e.target.value.trim();
});
function finishRange() {
  if (!staged) return;
  const prev = staged;
  staged = null;
  remember(prev);
  render();
}
document.addEventListener('change', (e) => {
  const t = e.target,
    k = t.dataset.value;
  if (staged) {
    const a = t.id,
      keyboard = t === document.activeElement && t.type === 'range';
    finishRange();
    if (keyboard) document.getElementById(a)?.focus({ preventScroll: true });
    return;
  }
  if (k) {
    if (t.value === '' || !Number.isFinite(+t.value)) {
      render();
      return;
    }
    const n = clamp(
      quantizeDistance(+t.value * 100),
      Math.round(+t.min * 1000) / 10,
      Math.round(+t.max * 1000) / 10,
    );
    edit((p) => modify(p, k, n));
  } else if (t.id === 'rate') edit((p) => (p.rate = +t.value));
  else if (t.id === 'effect')
    edit((p) => Object.assign((p.light ??= {}), { effect: +t.value, option: 0 }));
  else if (t.id === 'direction') edit((p) => ((p.light ??= {}).option = +t.value));
  else if (t.id === 'assign' && +t.value >= 0) assignBinding(+t.value);
});
const canSelect = () => ['quick', 'act', 'rapid', 'dead', 'remap', 'performance'].includes(view);
function refreshSelection() {
  splitOverride = null;
  const s = state();
  board(s);
  panels(s);
}
$('#board').addEventListener('pointerdown', (e) => {
  const key = e.target.closest('[data-key]');
  if (!key || !canSelect() || e.button !== 0) return;
  e.preventDefault();
  const id = +key.dataset.key;
  if (view === 'remap') {
    extraSource = 0;
    selection([id]);
    refreshSelection();
    return;
  }
  const multi = e.shiftKey || e.ctrlKey || e.metaKey,
    previous = [...selected];
  brush = { x: e.clientX, y: e.clientY, id, multi, previous, drag: false };
  if (multi) {
    selected.has(id) ? selected.delete(id) : selected.add(id);
  } else selection([id]);
  refreshSelection();
});
document.addEventListener('pointermove', (e) => {
  if (!brush) return;
  const { x, y, multi, previous } = brush;
  if (!brush.drag && Math.hypot(e.clientX - x, e.clientY - y) < 5) return;
  brush.drag = true;
  const x1 = Math.min(x, e.clientX),
    y1 = Math.min(y, e.clientY),
    x2 = Math.max(x, e.clientX),
    y2 = Math.max(y, e.clientY);
  const m = $('#marquee');
  m.hidden = false;
  Object.assign(m.style, {
    left: x1 + 'px',
    top: y1 + 'px',
    width: x2 - x1 + 'px',
    height: y2 - y1 + 'px',
  });
  const hit = ids.filter((i) => {
    const r = keyDOM[i].getBoundingClientRect();
    return r.left < x2 && r.right > x1 && r.top < y2 && r.bottom > y1;
  });
  selection(multi ? [...previous, ...hit] : hit);
  board(state());
});
function finishBrush() {
  if (!brush) return;
  brush = null;
  $('#marquee').hidden = true;
  refreshSelection();
}
document.addEventListener('pointerup', finishBrush);
document.addEventListener('pointercancel', finishBrush);
$('#board').addEventListener('dblclick', (e) => {
  const key = e.target.closest('[data-key]');
  if (!key || !canSelect() || view === 'remap') return;
  const s = state(),
    i = +key.dataset.key;
  selection(
    ids.filter((j) =>
      view === 'performance'
        ? s.switches?.[j] === s.switches?.[i]
        : view === 'act' || view === 'dead'
          ? s[view][j] === s[view][i] && (view !== 'dead' || s.top?.[i] === s.top?.[j])
          : rt(s, i) === rt(s, j) &&
            s.press[i] === s.press[j] &&
            s.lift[i] === s.lift[j] &&
            (view === 'rapid' || s.act[i] === s.act[j]),
    ),
  );
  refreshSelection();
});
function showKeys() {
  for (const i of ids) {
    const k = keyDOM[i];
    k.classList.toggle('lit', held.has(i));
    if (view === 'test' && tested.has(i)) k.firstChild.style.setProperty('--key', '#155d54');
  }
  if ($('#depth') && (!dev || meterBad === dev || !prefs.meter))
    paintMeter(lastKey, held.size ? 350 : 0, false);
  if (view === 'test') {
    $('#tested').textContent = tested.size + ' / 66';
    $('#count').textContent = count;
    $('#held').textContent = held.size;
    $('#last').textContent = lastEvent;
    $('#last').classList.toggle('key-down', !!held.size);
  }
}
document.addEventListener('keydown', (e) => {
  if (busy || (['gamepad', 'universal', 'lab', 'mouse'].includes(view) && !dlg.open)) return;
  if (view === 'macros' && macrosInput(e, true)) return;
  if (dlg.open) {
    if (e.key === 'Enter' && e.target.id === 'title-input') action.confirm();
    return;
  }
  if (e.target.matches('input,select,textarea')) {
    if (e.key === 'Enter' && e.target.matches('.num')) e.target.blur();
    return;
  }
  if (view !== 'test' && (e.ctrlKey || e.metaKey) && !e.altKey) {
    if (e.code === 'KeyA' && canSelect() && view !== 'remap') {
      e.preventDefault();
      action.all();
      return;
    }
    if (['KeyZ', 'KeyY'].includes(e.code)) {
      e.preventDefault();
      (e.code === 'KeyY' || e.shiftKey ? action.redo : action.undo)();
      return;
    }
  }
  if (e.key === 'Escape' && canSelect() && view !== 'remap') {
    action.none();
    return;
  }
  if (e.target.closest('button') && ['Space', 'Enter'].includes(e.code) && view !== 'test') return;
  const k = byCode[e.code];
  if (view === 'advanced' && k && !e.repeat) advancedInput(k, true);
  if (!k || !['quick', 'act', 'rapid', 'test', 'rgb', 'dead', 'advanced'].includes(view)) return;
  if (
    view === 'test' ||
    ['Space', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'PageUp', 'PageDown'].includes(e.code)
  )
    e.preventDefault();
  if (e.repeat) return;
  lastKey = k.i;
  held.add(k.i);
  if (view === 'test') {
    tested.add(k.i);
    count++;
    lastEvent = k.name;
  }
  showKeys();
});
document.addEventListener('keyup', (e) => {
  if (view === 'macros' && macrosInput(e, false)) return;
  const k = byCode[e.code];
  if (view === 'advanced' && k && !dlg.open) advancedInput(k, false);
  if (k && held.delete(k.i)) showKeys();
});
window.addEventListener('blur', () => {
  finishBrush();
  if (held.size) {
    held.clear();
    showKeys();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && testing) stopLive();
});
