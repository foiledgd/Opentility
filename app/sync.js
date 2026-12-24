// The last verified keyboard state (base) and the editing baseline (editRoot)
// are independent. Undo must still work after a successful device write.
let editRoot = null,
  syncSession = 0,
  sending = null,
  nextTarget = null,
  saveTimer = 0,
  failedSync = '',
  failedMacro = null,
  revision = 0;
let lastConfirmed = 0,
  slotChanging = false;
function editingBase() {
  return editRoot || base;
}
function syncing() {
  return !!(sending || nextTarget);
}
function syncReset() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  ++syncSession;
  nextTarget = null;
  sending = null;
  failedSync = '';
  failedMacro = null;
  lastConfirmed = 0;
  editRoot = null;
  revision = 0;
}
function syncLabel() {
  if (!dev) return '';
  const state = failedSync ? 'error' : syncing() ? 'saving' : lastConfirmed ? 'verified' : 'ready';
  const text = failedSync
    ? 'Sync paused'
    : sending
      ? 'Saving…'
      : nextTarget
        ? 'Pending…'
        : lastConfirmed
          ? 'Saved live'
          : 'Live sync';
  return (
    '<button class="syncBadge ' +
    state +
    '" data-do="sync-info" aria-label="' +
    text +
    '" title="Keyboard synchronization">' +
    (state === 'saving'
      ? '<i class="wheel"></i>'
      : icon(failedSync ? 'info' : lastConfirmed ? 'check' : 'bolt', 17)) +
    text +
    '</button>'
  );
}
function displaySync() {
  const host = $('#sync-status');
  if (host) host.innerHTML = syncLabel();
  const foot = $('#rate-state');
  if (foot && dev) {
    const rate = state().rate;
    foot.innerHTML = notice(
      (rate === base.rate ? 'Active · ' : failedSync ? 'Paused · ' : 'Pending · ') + hz(rate),
      rate === base.rate ? 'check' : 'info',
    );
  }
  const live = $('#live-report');
  if (live)
    live.textContent =
      failedSync ||
      (syncing()
        ? 'Writing to the active slot…'
        : lastConfirmed
          ? 'Verified at ' + new Date(lastConfirmed).toLocaleTimeString()
          : 'Ready to edit this slot.');
}
function requestSync() {
  if (!dev || failedSync) return;
  const target = clone(state());
  clearTimeout(saveTimer);
  // Never write on connect, on selection, or when a drag returns to its starting value.
  if (!sending && eq(target, base)) {
    nextTarget = null;
    displaySync();
    return;
  }
  const paint = target.light.effect === 13 && !eq(target.colors, base.colors);
  const wait = paint ? 1500 : prefs.autosave;
  nextTarget = { target, due: Date.now() + wait, rev: ++revision };
  saveTimer = setTimeout(pump, wait);
  displaySync();
}
function syncInfo() {
  if (!dev) return;
  const macroRecovery = failedSync && typeof macFailureRecovery === 'function'
    ? macFailureRecovery() : '';
  modal(
    failedSync ? 'Live sync paused' : 'Live keyboard sync',
    failedSync
      ? '<p>' +
          esc(failedSync) +
          '</p>' + (macroRecovery || ('<p>Check the cable and close other driver windows. Reading the keyboard reloads pending onboard edits. Saved macro drafts and local profiles remain on this PC.</p><div class="dlgfoot">' +
          btn('disconnect', 'Disconnect', 'usb') +
          btn('reread', 'Read keyboard', 'refresh', 'primary') +
          '</div>'))
      : '<p>Changes go to slot ' +
          (base.slot + 1) +
          ' automatically. Slider movements are grouped until you let go. Each write is checked against the keyboard.</p><p id="live-report"></p><div class="dlgfoot">' +
          btn('nav-settings', 'Backups', 'undo') +
          btn('cancel', 'Done', '', 'primary') +
          '</div>',
  );
  displaySync();
}
async function pump(force = false) {
  if (!dev || failedSync || !nextTarget) return;
  if (sending) return sending;
  clearTimeout(saveTimer);
  const { target, due } = nextTarget;
  if (!force && due > Date.now()) {
    saveTimer = setTimeout(pump, Math.max(1, due - Date.now()));
    return;
  }
  nextTarget = null;
  if (eq(target, base)) {
    displaySync();
    return;
  }
  const epoch = syncSession,
    d = dev;
  const operation = Promise.resolve()
    .then(async () => {
      if (epoch !== syncSession || dev !== d) return;
      try {
        backup();
      } catch {
        throw Error('The app could not store a local backup. Live saves are paused.');
      }
      const fresh = await d.apply(base, target, () => {}, { live: true });
      if (dev !== d || epoch !== syncSession) return;
      base = fresh;
      lastConfirmed = Date.now();
      if (view === 'settings' && !dlg.open) panels(state());
    })
    .catch((error) => {
      if (dev !== d || epoch !== syncSession) return;
      failedSync = error.message || 'The last write could not be verified.';
      failedMacro = typeof macSyncFailure === 'function' ? macSyncFailure(error, target) : null;
      nextTarget = null;
      clearTimeout(saveTimer);
      if (!dlg.open) syncInfo();
    })
    .finally(() => {
      if (epoch !== syncSession || dev !== d) return;
      sending = null;
      displaySync();
      if (nextTarget && !failedSync) pump();
    });
  sending = operation;
  displaySync();
  return operation;
}
async function flush() {
  while (dev && !failedSync && syncing()) {
    if (sending) await sending;
    else await pump(true);
  }
  return !!dev && !failedSync;
}
async function settled(fn) {
  if (busy || slotChanging) return;
  if (!dev) return fn();
  if (failedSync) return syncInfo();
  if (!syncing()) return fn();
  const d = dev;
  pending(true, 'Finishing keyboard changes…');
  const ok = await flush();
  pending(false);
  if (d === dev && ok) return fn();
}
function freshEdits() {
  editRoot = clone(base);
  deviceDraft();
  resetUndo();
  staged = null;
}
function selectProfile(id) {
  return settled(() => {
    const original = current;
    if (dev) freshEdits();
    current = id;
    try {
      state();
    } catch (err) {
      current = dev ? 'device' : original;
      render();
      explain('Profile unavailable', err.message);
      return;
    }
    goProfile(id);
    if (dev && id !== 'device') requestSync();
    $('main').scrollTop = 0;
  });
}
async function changeSlot(slot) {
  if (!dev || busy || slotChanging || slot === base.slot) return;
  if (padSession.active || padSession.starting)
    return explain('Gamepad active', 'Stop controller output before changing the onboard slot.');
  await settled(async () => {
    const d = dev;
    if (!d) return;
    slotChanging = true;
    pending(true, 'Switching to slot ' + (slot + 1) + '…');
    try {
      const fresh = await d.switchSlot(slot);
      if (dev !== d || fresh.slot !== slot) throw Error('The keyboard did not confirm the slot change.');
      traceSamples = [];
      meterBad = d.travelAvailable === false ? d : null;
      syncReset();
      base = fresh;
      freshEdits();
      current = 'device';
      selection([82]);
      render();
      toast('Slot ' + (slot + 1) + ' active', 'Onboard settings loaded.');
    } catch (e) {
      if (dev === d) {
        failedSync = e.message;
        displaySync();
        syncInfo();
      }
    } finally {
      slotChanging = false;
      pending(false);
    }
  });
}
function beforeClosing(e) {
  if (dev && (syncing() || busy)) {
    e.preventDefault();
    e.returnValue = true;
  }
}
window.addEventListener('beforeunload', beforeClosing);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && nextTarget && !sending) pump(true);
});
function backupRestore(index) {
  const record = history[index];
  if (!record || !matches(record)) return;
  settled(() => {
    const old = record.snapshot;
    const target = clone(base);
    // v1 backups lack the advanced columns. Preserve any unrelated native settings.
    for (const key of [
      ...DIST,
      'mode',
      'map',
      'fn',
      'colors',
      'switches',
      'mt',
      'snap',
      'dks',
      'actions',
    ]) {
      if (!Array.isArray(old[key]) || !Array.isArray(target[key])) continue;
      for (const i of ids) {
        if (['fn', 'map'].includes(key) && i === 59) continue;
        if (key === 'mode' && !old.snap) target.mode[i] = (base.mode[i] & 127) | (old.mode[i] & 128);
        else target[key][i] = clone(old[key][i]);
      }
    }
    if (old.macros && target.macros) target.macros = clone(old.macros);
    if (old.layers && target.layers)
      for (const [n, layer] of old.layers.entries()) {
        if (!layer || !target.layers[n]) continue;
        for (const i of ids) target.layers[n][i] = clone(layer[i]);
      }
    if (old.options && target.options)
      for (const f of ['anti', 'swap', 'stab']) target.options[f] = old.options[f];
    target.rate = old.rate;
    target.light = clone(old.light);
    // Older backups omit side LEDs. Preserve the current setting in that
    // case, and never add a capability the connected keyboard did not verify.
    if (old.sideLight && target.sideLight) target.sideLight = clone(old.sideLight);
    const diff = changes(target);
    if (!diff.length && eq(target, base)) return toast('Already matches the keyboard');
    const lines = diff
      .map(
        (d) =>
          '<div class="pair"><span>' +
          esc(d.label) +
          '<small>' +
          esc(d.ids.length ? listKeys(d.ids, 5) : '') +
          '</small></span><strong>' +
          esc(d.value) +
          '</strong></div>',
      )
      .join('');
    modal(
      'Restore keyboard backup',
      '<p>Replace settings in slot ' +
        (base.slot + 1) +
        ' with the backup from ' +
        esc(new Date(record.time).toLocaleString()) +
        '?</p>' +
        (!eq(base.switches, target.switches)
          ? notice(
              'This changes the switch type. Check the physical switches and recalibrate after restoring.',
            )
          : '') +
        lines,
      'Restore',
      async () => {
        const d = dev;
        if (!d) return;
        pending(true, 'Restoring keyboard…');
        try {
          backup();
          const fresh = await d.apply(base, target, progress, { restore: true });
          if (dev !== d) return;
          base = fresh;
          syncReset();
          freshEdits();
          current = 'device';
          lastConfirmed = Date.now();
          render();
          toast('Backup restored');
        } catch (err) {
          if (dev === d) {
            failedSync = err.message;
            displaySync();
            syncInfo();
          }
        } finally {
          pending(false);
        }
      },
    );
  });
}
