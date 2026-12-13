/* The keyboard shares a small set of macro slots across hardware profiles.
   Bindings live in the ordinary main/Fn remap tables. No keystrokes are
   observed by this editor unless its recording dialog is open and focused. */
let macSlot = 0,
  macLayer = 'map',
  macMode = 0,
  macSession = null,
  macContext = '';
const macMouse = ['Left click', 'Right click', 'Middle click', 'Back button', 'Forward button'];
const macEventHid = Object.fromEntries(keys.filter((k) => k.hid).map((k) => [k.code, k.hid]));
Object.assign(macEventHid, {
  Backquote: 53,
  Insert: 73,
  Home: 74,
  End: 77,
  AltRight: 230,
  MetaRight: 231,
  ScrollLock: 71,
  Pause: 72,
  PrintScreen: 70,
  NumLock: 83,
  NumpadDivide: 84,
  NumpadMultiply: 85,
  NumpadSubtract: 86,
  NumpadAdd: 87,
  NumpadEnter: 88,
  NumpadDecimal: 99,
  Numpad0: 98,
  ContextMenu: 101,
});
for (let n = 1; n <= 12; n++) macEventHid['F' + n] = 57 + n;
for (let n = 13; n <= 24; n++) macEventHid['F' + n] = 91 + n;
for (let n = 1; n <= 9; n++) macEventHid['Numpad' + n] = 88 + n;
const macChoices = Object.entries(macEventHid).map(([code, hid]) => [
  hid,
  byCode[code]?.name || code.replace('Numpad', 'Num '),
]);
macMouse.forEach((text, i) => macChoices.push([240 + i, text]));
const macTitles = new Map(macChoices);
const macKeyName = (code) => macTitles.get(code) || 'Key ' + code;
const macEmpty = () => ({ repeat: 1, events: [] });
const macAction = (row) => Array.isArray(row) && X68Extras.isBinding(row);
const macIndex = (row) => (macAction(row) ? row[2] / 2 : -1);
const macCount = (m) => m.events.reduce((n, e) => n + e.delay, 0);
const macLabel = (i) => 'Macro ' + (i + 1);
function macNormal(m) {
  if (!m || m.locked || !Array.isArray(m.events) || m.events.length > 124)
    throw Error('Invalid macro sequence.');
  const clean = {
    repeat: m.repeat,
    events: m.events.map((e) => ({ hid: e.hid, down: e.down, delay: e.delay })),
  };
  X68Extras.validateMacro(clean);
  return clean;
}
function sanitizeMacros(raw) {
  const patch = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid macro slots.');
  for (const [i, record] of Object.entries(raw)) {
    if (!/^[0-7]$/.test(i)) throw Error('Invalid macro slot.');
    patch[i] = macNormal(record);
  }
  return patch;
}
function applyMacros(s, p) {
  const records = p.macros || {};
  if (!s.macros) {
    if (
      Object.keys(records).length ||
      Object.values(p.keys || {}).some((r) => macAction(r.map) || macAction(r.fn))
    )
      throw Error('The keyboard did not return its macro slots. Choose a profile without macro edits.');
    return;
  }
  for (const [i, m] of Object.entries(records)) {
    if (s.macros[i]?.locked)
      throw Error(macLabel(+i) + ' contains a sequence this editor cannot change.');
    s.macros[i] = clone(m);
  }
}
function captureMacros(s) {
  const out = {};
  s.macros?.forEach((m, i) => {
    if (m && !m.locked && m.events.length) out[i] = macNormal(m);
  });
  return out;
}
function macroChanges(a, b) {
  if (!a?.macros || !b?.macros) return [];
  return b.macros.flatMap((m, i) =>
    eq(a.macros[i], m)
      ? []
      : [
          macLabel(i) +
            (m.events.length
              ? ' · ' + m.events.length + ' events · ' + macCount(m) + ' ms · ' + m.repeat + '×'
              : ' · Cleared'),
        ],
  );
}
function macNamesKey() {
  return 'x68.macronames.' + (current === 'device' ? 'board-' + dev?.deviceId : current);
}
function macDraftsKey(profile = current) {
  return 'opentility.macro-drafts.v1.' +
    (profile === 'device' ? 'board-' + dev?.deviceId + '-' + base.firmware : profile);
}
function macDrafts(key = macDraftsKey()) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    return sanitizeMacros(saved);
  } catch { return {}; }
}
function macKeepDraft(slot, record, key = macDraftsKey()) {
  const saved = macDrafts(key);
  saved[slot] = macNormal(record);
  // Save before entering the live USB queue. Reading the keyboard resets the
  // onboard patch, but must never discard a user's unconfirmed sequence.
  localStorage.setItem(key, JSON.stringify(saved));
}
function macSyncFailure(error, target) {
  const details = error?.macroVerification;
  const match = /\bMacro ([1-8]) could not be verified\b/.exec(error?.message || '');
  const slot = Number.isInteger(details?.slot) ? details.slot : match ? +match[1] - 1 : -1;
  if (slot < 0 || slot > 7) return null;
  let record;
  try {
    // Another edit can arrive while the first USB save is in flight. Preserve
    // the latest local sequence, never replace it with the failed older send.
    record = macNormal(active().patch.macros?.[slot] || target?.macros?.[slot]);
  } catch { return null; }
  const key = macDraftsKey();
  try { macKeepDraft(slot, record, key); } catch { /* The dialog reports whether it was kept. */ }
  return { slot, record, key, details: details ? clone(details) : null };
}
function macFailureRecovery() {
  if (!failedMacro) return '';
  const { slot, record, key, details } = failedMacro;
  const kept = eq(macDrafts(key)[slot], record);
  const compatible = dev?.macroReadFormat === 'indexed';
  const currentFormat = dev?.macroReadFormat === 'block' ? 'Compatibility' : 'Standard';
  let diagnostic = '';
  if (details) {
    const observed = { empty: 'An empty slot', different: details.observedEvents + ' events that did not match',
      unsupported: 'An unsupported sequence', unavailable: 'No readable reply' }[details.observed] || 'No matching reply';
    diagnostic = '<details><summary>Readback details</summary><p>Firmware: ' + esc(details.firmware) +
      ' · Read format: ' + esc(details.format === 'block' ? 'Compatibility' : 'Standard') +
      '</p><p>Expected: ' + esc(details.expectedEvents) + ' events · ' + esc(details.expectedBytes) +
      ' bytes. Returned: ' + esc(observed) + '.</p><p>Write address: ' + esc(details.writeAddress) +
      ' · Read address: ' + esc(details.readAddress) +
      (details.readError ? ' · USB read error: ' + esc(details.readError) : '') + '</p></details>';
  }
  return '<p>' + (kept ? esc(macLabel(slot)) + ' is saved as a local draft. It has not been confirmed on the keyboard.' :
    'The sequence is still in the editor, but a local draft could not be saved. Keep this window open and enable local storage before re-reading.') +
    '</p><p>' + (compatible ? 'Try Compatibility readback. This only reads the keyboard; it does not resend or assign the macro.' :
      'Check the USB cable and close other keyboard apps, then read the keyboard again.') +
    (dev?.macroReadFormat ? ' Current read format: ' + currentFormat + '.' : '') +
    '</p><p>' + (kept ? 'Macro drafts and local profiles are kept. ' : '') +
    'Other pending onboard edits will be reloaded only after a safe local copy is available.</p>' +
    diagnostic + '<div class="dlgfoot">' + btn('cancel', 'Keep editing draft') +
    macBtn('recover-read', 'Read keyboard', 'refresh', compatible ? '' : 'primary') +
    (compatible ? macBtn('recover-compat', 'Try Compatibility', '', 'primary') : '') + '</div>';
}
async function macRecover(kind) {
  if (!failedMacro || !dev) return false;
  const recovery = failedMacro;
  try {
    macKeepDraft(recovery.slot, recovery.record, recovery.key);
    macKeepDraft(recovery.slot, recovery.record, macDraftsKey('device'));
  } catch {
    explain('Macro draft could not be saved', 'Enable local storage before re-reading. Your sequence is still in the editor and no keyboard read was started.');
    return false;
  }
  macSlot = recovery.slot;
  const ok = kind === 'compat' ? await macSetReadFormat('block') : await macReloadMacros(d => d.read());
  if (!ok) return false;
  view = 'macros';
  page = 'keyboard';
  macSlot = recovery.slot;
  const actual = base.macros?.[macSlot];
  const matchesDraft = eq(actual, recovery.record);
  render();
  modal(matchesDraft ? 'Macro read successfully' : 'Macro draft ready to restore',
    '<p>' + (matchesDraft ? 'The keyboard returned the complete ' + esc(macLabel(macSlot)) +
      ' sequence. Review it before assigning a trigger.' :
      esc(macLabel(macSlot)) + ' is still saved locally. The keyboard returned a different sequence; restore the draft to retry saving.') +
    '</p><div class="dlgfoot">' + macBtn('reviewmacro', 'Review macro', '', matchesDraft ? 'primary' : '') +
    (!matchesDraft ? macBtn('retrydraft', 'Restore draft', 'undo', 'primary', !actual || actual.locked) : '') + '</div>');
  return true;
}
function macForgetDraft(slot) {
  const saved = macDrafts();
  delete saved[slot];
  localStorage.setItem(macDraftsKey(), JSON.stringify(saved));
}
function macDraftNotice(s, saved) {
  const m = saved[macSlot];
  if (!m) return '';
  if (!eq(m, s.macros[macSlot]))
    return '<div class="mac-warning" role="status"><p>A local draft is available. Restore it to retry saving.</p>' +
      macBtn('restore', 'Restore draft', 'undo', '', s.macros[macSlot].locked) +
      macBtn('discard', 'Discard draft') + '</div>';
  return typeof failedSync !== 'undefined' && failedSync
    ? '<p class="mac-warning" role="status">Live save paused. This macro is kept on this computer. After reading the keyboard, select this slot and restore the draft.</p>'
    : '';
}
function macReadFormatControl() {
  return dev?.macroReadFormat
    ? '<div class="mac-options">' + macBtn('readformat',
      'Read format: ' + (dev.macroReadFormat === 'block' ? 'Compatibility' : 'Standard')) + '</div>'
    : '';
}
function macReadFormatDialog() {
  if (!dev?.macroReadFormat) return;
  modal('V504 macro read format',
    '<p>If a macro cannot be verified, try compatibility readback. This rereads the keyboard without writing.</p>' +
    '<p>This only reads the keyboard. Local profiles and macro drafts are kept; pending onboard edits are discarded. The choice is remembered for this keyboard model and firmware.</p>' +
    '<div class="dlgfoot">' + macBtn('format-indexed', 'Standard') +
    macBtn('format-block', 'Compatibility', '', 'primary') + '</div>');
}
async function macSetReadFormat(format) {
  if (!dev?.macroReadFormat || !['indexed', 'block'].includes(format)) return false;
  const ok = await macReloadMacros(d => d.setMacroReadFormat(format));
  if (ok && dev?.macroReadFormatRemembered === false && typeof toast === 'function')
    toast('Read format changed', 'Local storage is unavailable, so this choice could not be remembered.');
  return ok;
}
async function macReloadMacros(read) {
  if (!dev) return false;
  if (busy || syncing()) {
    explain('Keyboard is busy', 'Wait for the current keyboard operation to finish before changing the read format.');
    return false;
  }
  try {
    for (const [slot, record] of Object.entries(active().patch.macros || {})) macKeepDraft(slot, record);
  } catch {
    explain('Macro draft could not be saved', 'Enable local storage before re-reading the keyboard. Your current edits have been left in place.');
    return false;
  }
  const d = dev, slot = macSlot;
  pending(true, 'Reading every macro slot…');
  try {
    const fresh = await read(d);
    if (dev !== d) return false;
    if (fresh.macros?.length !== 8) throw Error('The keyboard did not return all macro slots.');
    base = fresh;
    syncReset();
    current = 'device';
    freshEdits();
    macSlot = slot;
    macContext = macContextKey(base);
    return true;
  } catch (error) {
    failedSync = error.message || 'The macro slots could not be read.';
    explain('Macro read failed', failedSync + ' Your local macro drafts are still available.');
    return false;
  } finally {
    pending(false);
    render();
  }
}
function macName(i) {
  try {
    return (
      JSON.parse(localStorage.getItem(macNamesKey()) || '{}')
        [i]?.trim()
        .slice(0, 30) || macLabel(i)
    );
  } catch {
    return macLabel(i);
  }
}
function macRename(slot, value) {
  try {
    const key = macNamesKey(),
      names = JSON.parse(localStorage.getItem(key) || '{}');
    if (value.trim()) names[slot] = value.trim().slice(0, 30);
    else delete names[slot];
    localStorage.setItem(key, JSON.stringify(names));
  } catch {
    explain('Name unavailable', 'Browser storage is disabled. Macro names stay on this computer.');
  }
}
function macBindings(s, slot) {
  return ['map', 'fn'].flatMap((layer) =>
    ids
      .filter((i) => i !== 59 && macIndex(s[layer]?.[i]) === slot)
      .map((i) => ({ i, layer, name: (layer === 'fn' ? 'Fn + ' : '') + byId[i].name })),
  );
}
const macBtn = (op, label, ico = '', cls = '', disabled = false) =>
  '<button type="button" data-macro="' +
  op +
  '" class="btn ' +
  cls +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  (ico ? icon(ico, 15) : '') +
  esc(label) +
  '</button>';
const macIcon = (op, label, ico, disabled = false) =>
  '<button type="button" data-macro="' +
  op +
  '" class="ib" title="' +
  esc(label) +
  '" aria-label="' +
  esc(label) +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  icon(ico, 16) +
  '</button>';
const macNum = (name, n, min, max, title, disabled = false) =>
  '<input class="num" type="number" data-macro-value="' +
  name +
  '" value="' +
  n +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="1" aria-label="' +
  esc(title) +
  '" title="' +
  esc(title) +
  '"' +
  (disabled ? ' disabled' : '') +
  '>';
function macKeysHtml(hid) {
  return (
    '<select aria-label="Event key" id="mac-which">' +
    (macTitles.has(hid) ? '' : option(hid, macKeyName(hid), hid)) +
    macChoices.map(([v, n]) => option(v, n, hid)).join('') +
    '</select>'
  );
}
function macCanAssign(s, i) {
  return (
    !!byId[i] &&
    i !== 59 &&
    !!s[macLayer]?.[i] &&
    s[macLayer][i][0] !== 10 &&
    (macLayer !== 'map' || !(s.mode[i] & 127))
  );
}
function macrosPaint(s) {
  if (view !== 'macros') return;
  const context = macContextKey(s);
  if (macContext !== context) {
    macContext = context;
    macLayer = 'map';
    macMode = 0;
    macSlot = 0;
  }
  if (!s.fn) macLayer = 'map';
  for (const i of ids) {
    const k = keyDOM[i],
      cap = k.firstChild,
      row = s[macLayer]?.[i],
      slot = macIndex(row);
    const chosen = selected.size === 1 && selected.has(i) && i !== 59;
    const reserved = !macCanAssign(s, i);
    k.classList.toggle('readonly', reserved || !s.macros);
    k.classList.toggle('chosen', chosen);
    k.setAttribute('aria-pressed', String(chosen));
    if (slot >= 0) {
      cap.style.setProperty('--key', slot === macSlot ? '#4d4298' : '#34335b');
      cap.firstChild.textContent = 'M' + (slot + 1);
      k.dataset.description = byId[i].name + ' · ' + macName(slot);
      k.setAttribute('aria-label', k.dataset.description);
    }
    if (reserved) cap.style.setProperty('--key', '#202225');
  }
}
function macContextKey(s) {
  return current + '-' + s.slot + '-' + s.firmware + '-' + (dev?.deviceId || 0);
}
function macrosKey(i, e) {
  if (view !== 'macros' || busy || macSession || !byId[i]) return;
  const s = state();
  if (!s.macros) return;
  if (i === 59) {
    explain(
      'Fn is reserved',
      'Select another key. Choose the Fn layer to assign a shortcut that uses Fn.',
    );
    return;
  }
  const row = s[macLayer]?.[i],
    slot = macIndex(row);
  selection([i]);
  if (slot >= 0) {
    macSlot = slot;
    macMode = row[1];
  }
  render();
}
function macRows(m) {
  if (!m.events.length)
    return (
      '<div class="mac-blank">' +
      icon('keyboard', 34) +
      '<strong>Record your first sequence</strong><small>Capture a shortcut or add keys and clicks one at a time.</small></div>'
    );
  return m.events
    .map(
      (e, n) =>
        '<div class="mac-event ' +
        (e.down ? 'press' : 'release') +
        '" data-step="' +
        n +
        '"><small>' +
        String(n + 1).padStart(2, '0') +
        '</small>' +
        '<button type="button" data-macro="change-' +
        n +
        '" class="mac-key" title="Change this press and its matching release">' +
        esc(macKeyName(e.hid)) +
        '</button>' +
        '<span class="mac-kind">' +
        (e.down ? '↓ Press' : '↑ Release') +
        '</span><span class="mac-gap">' +
        macNum('delay-' + n, e.delay, 1, 60000, 'Delay after event ' + (n + 1)) +
        ' ms</span>' +
        '<div class="mac-tools">' +
        macIcon('up-' + n, 'Move event earlier', 'down', n === 0 || m.events[n - 1].hid === e.hid) +
        macIcon(
          'down-' + n,
          'Move event later',
          'down',
          n === m.events.length - 1 || m.events[n + 1].hid === e.hid,
        ) +
        macIcon('remove-' + n, 'Remove press and release', 'close') +
        '</div></div>',
    )
    .join('');
}
function macrosPanel(s) {
  if (!s.macros)
    return '<article class="wide"><h2>Macro slots unavailable</h2><p>This keyboard did not return readable macro data. Close other drivers, reconnect and try again.</p>' + macReadFormatControl() + '</article>';
  const saved = macDrafts();
  const m = s.macros[macSlot],
    locked = !!m.locked,
    empty = !m.events.length;
  const i = selected.size === 1 ? first() : null,
    key = i && byId[i],
    value = key ? s[macLayer][i] : null;
  const assigned = macIndex(value) === macSlot,
    disallowed = !macCanAssign(s, i);
  const mode = assigned ? value[1] : macMode,
    bindings = macBindings(s, macSlot);
  const slots = s.macros
    .map(
      (v, j) =>
        '<button type="button" data-macro="slot-' +
        j +
        '" aria-pressed="' +
        (j === macSlot) +
        '" title="' +
        esc(macName(j)) +
        (saved[j] && !eq(saved[j], v) ? ' · Local draft available' : '') +
        (v.events.length ? ' · Drag onto a key' : '') +
        '" draggable="' +
        !!v.events.length +
        '" aria-label="Macro ' +
        (j + 1) +
        '" class="' +
        (v.events.length ? 'used' : '') +
        '">' +
        (v.locked ? icon('save', 14) : 'M' + (j + 1)) +
        (saved[j] && !eq(saved[j], v) ? ' · Draft' : '') +
        '</button>',
    )
    .join('');
  const record = macBtn('record', empty ? 'Record' : 'Record more', '', 'mac-record', locked);
  return (
    '<article class="mac-assignment"><h2>Shared macro slots</h2><div class="mac-slots">' +
    slots +
    '</div>' +
    macReadFormatControl() +
    '<div class="mac-label"><label for="mac-layer">Trigger</label><strong>' +
    esc(key && i !== 59 ? key.name : 'Select a key') +
    '</strong></div>' +
    '<div class="mac-options"><select id="mac-layer" aria-label="Macro layer">' +
    option('map', 'Main layer', macLayer) +
    (s.fn ? option('fn', 'Fn layer', macLayer) : '') +
    '</select>' +
    '<select id="mac-play" aria-label="Macro playback" ' +
    (locked || (assigned && disallowed) ? 'disabled' : '') +
    '>' +
    ['Repeat', 'Toggle', 'While held'].map((n, j) => option(j, n, mode)).join('') +
    '</select></div>' +
    (mode === 0
      ? '<div class="mac-repeat"><span>Play count</span>' +
        macNum('repeat', m.repeat, 1, 65534, 'Repeat count', empty || locked) +
        '</div>'
      : '<small class="mac-describe">' +
        (mode === 1 ? 'Press once to start and again to stop.' : 'Release the trigger key to stop.') +
        '</small>') +
    '<div class="mac-bind">' +
    (assigned
      ? macBtn('unbind', 'Unassign ' + key.name, 'close', '', locked || disallowed)
      : macBtn(
          'bind',
          disallowed ? 'Assign key' : 'Assign to ' + (macLayer === 'fn' ? 'Fn + ' : '') + key.name,
          'plus',
          'primary',
          empty || locked || disallowed,
        )) +
    '</div>' +
    (disallowed && key
      ? '<small class="mac-warning">Select a standard key without an advanced action.</small>'
      : '') +
    (bindings.length
      ? '<div class="mac-links">' +
        bindings
          .map(
            (b) =>
              '<button type="button" data-macro="link-' +
              b.layer +
              '-' +
              b.i +
              '">' +
              esc(b.name) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    '</article><article class="mac-editor"><div class="mac-topline"><h2 title="' +
    esc(macName(macSlot)) +
    '">' +
    esc(macName(macSlot)) +
    '</h2>' +
    macIcon('rename', 'Rename on this computer', 'edit', locked) +
    '<span class="grow"></span>' +
    record +
    macIcon('delete', 'Delete macro', 'trash', locked || empty) +
    '</div>' +
    macDraftNotice(s, saved) +
    (locked
      ? '<div class="mac-blank">' +
        icon('save', 30) +
        '<strong>Protected sequence</strong><small>This macro uses unsupported events and will be left unchanged.</small></div>'
      : '<div class="mac-status"><span>' +
        m.events.length +
        ' events</span><span>' +
        macCount(m) +
        ' ms</span><span class="grow"></span><span>' +
        X68Extras.encodedLength(m) +
        ' / 250 B</span></div>' +
        '<div class="mac-steps" id="mac-steps">' +
        macRows(m) +
        '</div>' +
        '<div class="mac-controls">' +
        macBtn('add', 'Add key', 'plus') +
        macBtn('text', 'Add text') +
        macBtn('fixed', 'Set delays', '', '', empty) +
        '</div>') +
    '</article>'
  );
}
function macCommit(record, { end = false } = {}) {
  let clean;
  try {
    clean = macNormal(record);
    state({ ...active().patch, macros: { ...active().patch.macros, [macSlot]: clean } });
  } catch (err) {
    explain('Check your sequence', err.message);
    render();
    return false;
  }
  try { macKeepDraft(macSlot, clean); }
  catch {
    explain('Macro draft could not be saved',
      'Local storage is full or unavailable. The macro has not been sent to the keyboard. Free some space or enable storage, then try again.');
    return false;
  }
  const previous = $('#mac-steps')?.scrollTop || 0;
  if (failedSync) {
    // A paused USB queue must not prevent correction of the protected local
    // draft. This stays local until the user reads the keyboard and retries.
    const old = checkpoint();
    (active().patch.macros ??= {})[macSlot] = clean;
    if (failedMacro?.slot === macSlot && failedMacro.key === macDraftsKey())
      failedMacro.record = clone(clean);
    remember(old);
    render();
  } else edit((p) => {
      (p.macros ??= {})[macSlot] = clean;
    });
  const list = $('#mac-steps');
  if (list) list.scrollTop = end ? list.scrollHeight : previous;
  return eq(active().patch.macros?.[macSlot], clean);
}
let macInputSubmit = null;
function macInputModal(title, body, label, build) {
  const profile = active(), slot = macSlot;
  modal(title, body + '<p id="mac-input-error" role="alert" hidden></p>' +
    '<div class="dlgfoot">' + macBtn('inputcancel', 'Cancel') +
    macBtn('submit', label, '', 'primary') + '</div>');
  macInputSubmit = () => {
    if (active() !== profile || macSlot !== slot || !$('#mac-input-error')) return;
    let record;
    try {
      record = macNormal(build());
      state({ ...profile.patch, macros: { ...profile.patch.macros, [slot]: record } });
    } catch (error) {
      const message = $('#mac-input-error');
      message.textContent = error.message;
      message.hidden = false;
      return;
    }
    if (macCommit(record, { end: true }) && $('#mac-input-error')) dlg.close();
  };
}
function macUnassign(p, i, layer) {
  // Where a previous ordinary remap is available restore it. Otherwise the
  // main layer returns to the physical key and Fn returns to transparency.
  const record = macOriginal.get(macSource(i, layer));
  // Dropping the override restores even a vendor-specific function, without
  // copying that unknown mapping into profiles for other keyboards.
  if (record && eq(record, editingBase()[layer]?.[i])) {
    if (p.keys[i]) {
      delete p.keys[i][layer];
      if (!Object.keys(p.keys[i]).length) delete p.keys[i];
    }
    return;
  }
  const fallback = layer === 'fn' ? [0, 0, 0, 0] : [0, 0, byId[i].hid, 0];
  (p.keys[i] ??= {})[layer] = record && isUserMapping(record) ? clone(record) : fallback;
}
const macOriginal = new Map();
const macSource = (i, layer) =>
  current + '/' + (dev?.deviceId || 0) + '/' + base.slot + '/' + i + '/' + layer;
function macDelete() {
  const s = state(),
    used = macBindings(s, macSlot);
  if (used.some(({ i, layer }) => layer === 'map' && s.mode[i] & 127)) {
    return explain('Advanced key in use', 'Remove the advanced action from this macro’s trigger first.');
  }
  modal(
    'Delete ' + macName(macSlot) + '?',
    '<p>The sequence will be cleared from this shared macro slot.' +
      (used.length
        ? ' Its bindings on this profile will be removed from ' +
          esc(used.map((b) => b.name).join(', ')) +
          '.'
        : '') +
      '</p>',
    'Delete',
    () => {
      macRename(macSlot, '');
      edit((p) => {
        (p.macros ??= {})[macSlot] = macEmpty();
        for (const b of used) macUnassign(p, b.i, b.layer);
      });
      if (!state().macros[macSlot].events.length) {
        try { macForgetDraft(macSlot); }
        catch { explain('Draft not removed', 'Local storage is unavailable. The previous local draft is still available.'); }
      }
    },
    true,
  );
}
function macBind(undo = false) {
  const s = state(),
    i = first();
  if (!s.macros || selected.size !== 1 || !macCanAssign(s, i)) return;
  const old = s[macLayer][i],
    m = s.macros[macSlot];
  if (!m || m.locked) return;
  if (undo) {
    edit((p) => macUnassign(p, i, macLayer));
    return;
  }
  if (!m.events.length) return;
  const bind = () => {
    if (!macAction(old)) macOriginal.set(macSource(i, macLayer), clone(old));
    edit((p) => {
      // Keep a binding to an existing device macro portable offline too.
      (p.macros ??= {})[macSlot] = macNormal(m);
      (p.keys[i] ??= {})[macLayer] = X68Extras.binding(macSlot, macMode);
    });
  };
  const standard = macLayer === 'fn' ? [0, 0, 0, 0] : [0, 0, byId[i].hid, 0];
  if (!eq(standard, old) && macIndex(old) !== macSlot) {
    modal(
      'Replace this assignment?',
      '<p>The current action for ' +
        esc((macLayer === 'fn' ? 'Fn + ' : '') + byId[i].name) +
        ' will be replaced by ' +
        esc(macName(macSlot)) +
        '.</p>',
      'Replace',
      bind,
    );
  } else bind();
}
let macDrag = null;
function macDragEnd() {
  macDrag = null;
  $('.mac-drop')?.classList.remove('mac-drop');
}
document.addEventListener('dragstart', (e) => {
  if (view !== 'macros' || busy) return;
  const slot = e.target.closest('.mac-slots [draggable="true"]');
  if (!slot) return;
  const index = Number(slot.dataset.macro.split('-')[1]);
  macDrag = {
    index,
    profile: active(),
    layer: macLayer,
    mode: index === macSlot ? +$('#mac-play').value : 0,
  };
  e.dataTransfer.effectAllowed = 'copy';
  e.dataTransfer.setData('text/plain', macLabel(index));
});
document.addEventListener('dragend', macDragEnd);
window.addEventListener('blur', macDragEnd);
$('#board').addEventListener('dragover', (e) => {
  if (!macDrag || view !== 'macros' || busy) return;
  const key = e.target.closest('.key:not(.readonly)');
  $('.mac-drop')?.classList.remove('mac-drop');
  if (!key) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  key.classList.add('mac-drop');
});
$('#board').addEventListener('drop', (e) => {
  if (!macDrag) return;
  const drag = macDrag,
    key = e.target.closest('.key:not(.readonly)');
  macDragEnd();
  if (!key || view !== 'macros' || busy || drag.profile !== active() || drag.layer !== macLayer) return;
  e.preventDefault();
  const i = +key.dataset.key;
  if (macIndex(state()[macLayer][i]) === drag.index) return macrosKey(i);
  macSlot = drag.index;
  macMode = drag.mode;
  selection([i]);
  render();
  macBind();
});
function macPair(events, index) {
  const target = events[index],
    step = target.down ? 1 : -1;
  for (let n = index + step; events[n]; n += step) if (events[n].hid === target.hid) return n;
  return -1;
}
function macTap(hid, hold = 40, gap = 40) {
  return [
    { hid, down: true, delay: hold },
    { hid, down: false, delay: gap },
  ];
}
function macText(text) {
  if (/[^\t\n -~]/.test(text)) throw Error('Choose characters available on a US keyboard.');
  const shifted = '~!@#$%^&*()_+{}|:"<>?',
    plain = "`1234567890-=[]\\;',./";
  const table = Object.fromEntries(
    keys.filter((k) => k.label.length === 1).map((k) => [k.label.toLowerCase(), k.hid]),
  );
  Object.assign(table, { ' ': 44, '\n': 40, '\t': 43, '`': 53 });
  const events = [];
  for (const ch of text) {
    const shift = shifted.includes(ch) || /[A-Z]/.test(ch),
      hid = table[shifted.includes(ch) ? plain[shifted.indexOf(ch)] : ch.toLowerCase()];
    if (!hid) throw Error('Choose characters available on a US keyboard.');
    if (shift) events.push({ hid: 225, down: true, delay: 16 });
    events.push(...macTap(hid, 20, 20));
    if (shift) events.push({ hid: 225, down: false, delay: 16 });
  }
  return events;
}
function macInt(t) {
  return clamp(Math.round(Number(t.value) || 1), +t.min, +t.max);
}
function macActionClick(op) {
  const [kind, n, id] = op.split('-');
  if (kind === 'recover') return macRecover(n);
  if (kind === 'reviewmacro') { dlg.close(); view = 'macros'; page = 'keyboard'; render(); return; }
  if (kind === 'retrydraft') {
    dlg.close();
    const record = macDrafts()[macSlot];
    if (record) macCommit(record, { end: true });
    return;
  }
  if (kind === 'readformat') return macReadFormatDialog();
  if (kind === 'format') return macSetReadFormat(n);
  const s = state();
  if (!s.macros) return;
  const index = +n,
    m = clone(s.macros[macSlot]);
  if (kind === 'slot') {
    macSlot = index;
    render();
    return;
  }
  if (kind === 'link') {
    macLayer = n;
    macrosKey(+id);
    return;
  }
  if (kind === 'submit') return macInputSubmit?.();
  if (kind === 'inputcancel') return dlg.close();
  if (kind === 'discard') {
    try { macForgetDraft(macSlot); render(); }
    catch { explain('Draft not removed', 'Local storage is unavailable. Try again after enabling storage.'); }
    return;
  }
  if (m.locked) return;
  if (kind === 'restore') {
    const record = macDrafts()[macSlot];
    if (record) macCommit(record, { end: true });
    return;
  }
  if (kind === 'delete') return macDelete();
  if (kind === 'bind' || kind === 'unbind') return macBind(kind === 'unbind');
  if (kind === 'record') return macStart(m);
  if (kind === 'stop') return macEnd(true);
  if (kind === 'abort') return macEnd(false);
  if (kind === 'rename')
    return modal(
      'Name this macro',
      '<input aria-label="Macro name" id="title-input" type="text" maxlength="30" value="' +
        esc(macName(macSlot)) +
        '"><p>Names are stored on this computer.</p>',
      'Rename',
      () => {
        macRename(macSlot, $('#title-input').value);
        render();
      },
    );
  if (kind === 'add')
    return macInputModal(
      'Add a key or click',
      '<label for="mac-which">Key or mouse button</label>' +
        macKeysHtml(4) +
        '<div class="mac-repeat">Hold for ' +
        macNum('hold', 40, 1, 60000, 'Hold duration in milliseconds') +
        ' ms</div><div class="mac-repeat">Wait after release ' +
        macNum('gap', 40, 1, 60000, 'Delay after release in milliseconds') +
        ' ms</div>',
      'Add',
      () => {
        const next = clone(m);
        next.events.push(
          ...macTap(
            +$('#mac-which').value,
            macInt($('[data-macro-value="hold"]')),
            macInt($('[data-macro-value="gap"]')),
          ),
        );
        return next;
      },
    );
  if (kind === 'text')
    return macInputModal(
      'Add text',
      '<textarea id="mac-text" maxlength="62" aria-label="Macro text" placeholder="Type a short phrase"></textarea><small>US keyboard layout. Each letter uses at least two events.</small>',
      'Add',
      () => {
        const next = clone(m);
        next.events.push(...macText($('#mac-text').value));
        return next;
      },
    );
  if (kind === 'fixed')
    return modal(
      'Set all delays',
      '<div class="mac-repeat">After each event ' +
        macNum('all', 40, 1, 60000, 'Delay in milliseconds') +
        ' ms</div>',
      'Set delays',
      () => {
        const delay = macInt($('[data-macro-value="all"]'));
        m.events.forEach((e) => (e.delay = delay));
        macCommit(m);
      },
    );
  if (!m.events[index]) return;
  const partner = macPair(m.events, index);
  if (partner < 0) return;
  if (kind === 'change')
    return modal(
      'Change key',
      macKeysHtml(m.events[index].hid) + '<p>This changes the matching press and release together.</p>',
      'Change',
      () => {
        m.events[index].hid = m.events[partner].hid = +$('#mac-which').value;
        macCommit(m);
      },
    );
  if (kind === 'remove') {
    if (m.events.length === 2) return macDelete();
    m.events = m.events.filter((_, j) => j !== index && j !== partner);
    macCommit(m);
  }
  if (kind === 'up' || kind === 'down') {
    const other = index + (kind === 'up' ? -1 : 1);
    if (!m.events[other]) return;
    [m.events[index], m.events[other]] = [m.events[other], m.events[index]];
    macCommit(m);
  }
}
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-macro]');
  if (busy || !target || target.disabled) return;
  if (view !== 'macros' && !['recover-read', 'recover-compat', 'reviewmacro', 'retrydraft'].includes(target.dataset.macro)) return;
  macActionClick(target.dataset.macro);
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (view !== 'macros' || busy || dlg.open) return;
  if (t.id === 'mac-layer') {
    macLayer = t.value;
    render();
    return;
  }
  const s = state();
  if (!s.macros) return;
  if (t.id === 'mac-play') {
    macMode = +t.value;
    if (selected.size === 1 && macIndex(s[macLayer]?.[first()]) === macSlot) macBind();
    else render();
    return;
  }
  if (!t.dataset.macroValue) return;
  const [kind, n] = t.dataset.macroValue.split('-'),
    m = clone(s.macros[macSlot]);
  if (kind === 'repeat') m.repeat = macInt(t);
  else if (kind === 'delay') m.events[+n].delay = macInt(t);
  else return;
  macCommit(m);
});
function macStart(m) {
  modal(
    'Recording ' + macName(macSlot),
    '<div id="mac-capture" tabindex="0"><div><i></i><strong>Recording</strong></div><p>Press keys or click inside this area.</p><div id="mac-tape" aria-live="polite"></div></div><div class="mac-status"><span id="mac-timer">0 events</span><span class="grow"></span><span>Esc cancels</span></div><div class="dlgfoot">' +
      macBtn('abort', 'Cancel') +
      macBtn('stop', 'Stop recording', '', 'primary', true) +
      '</div>',
  );
  macSession = { m, events: [], held: new Set(), t: 0, profile: active(), slot: macSlot };
  const pad = $('#mac-capture');
  pad.focus();
  pad.oncontextmenu = pad.onauxclick = (e) => e.preventDefault();
  const mouse = (e, down) => {
    const hid = [240, 242, 241, 243, 244][e.button];
    if (!hid) return;
    e.preventDefault();
    if (down) pad.setPointerCapture(e.pointerId);
    macRecordEvent(hid, down);
  };
  pad.onpointerdown = (e) => mouse(e, true);
  // During a chord, browsers send intermediate mouse clicks as pointermove.
  pad.onpointermove = (e) => {
    if (e.button < 0 || !pad.hasPointerCapture(e.pointerId)) return;
    mouse(e, !!(e.buttons & [1, 4, 2, 8, 16][e.button]));
  };
  pad.onpointerup = (e) => mouse(e, false);
  pad.onpointercancel = () => macEnd(false);
}
function macReady() {
  return !!(
    macSession &&
    view === 'macros' &&
    dlg.open &&
    $('#mac-capture') &&
    document.hasFocus() &&
    !document.hidden &&
    !busy &&
    macSession.profile === active() &&
    macSession.slot === macSlot
  );
}
function macRecordEvent(hid, down) {
  if (!macReady()) return;
  const r = macSession,
    events = r.events;
  if (r.held.has(hid) === down) return;
  const time = performance.now(),
    last = events.at(-1);
  if (last) last.delay = clamp(Math.round(time - r.t), 1, 60000);
  down ? r.held.add(hid) : r.held.delete(hid);
  events.push({ hid, down, delay: 20 });
  r.t = time;
  const bytes = X68Extras.encodedLength({ repeat: r.m.repeat, events: r.m.events.concat(events) });
  const enough = bytes <= 250;
  const finish = $('[data-macro="stop"]');
  finish.disabled = !enough || r.held.size > 0;
  $('#mac-timer').textContent = enough
    ? events.length +
      ' events · ' +
      bytes +
      ' / 250 B' +
      (r.held.size ? ' · Release keys to finish' : '')
    : 'Slot full. Shorten the recording.';
  $('#mac-tape').innerHTML = events
    .slice(-5)
    .map(
      (v) =>
        '<span class="' +
        (v.down ? 'press' : 'release') +
        '">' +
        (v.down ? '↓ ' : '↑ ') +
        esc(macKeyName(v.hid)) +
        '</span>',
    )
    .join('');
  if (!enough) {
    macEnd(false);
    explain(
      'Recording too long',
      'The sequence exceeds the space in one macro slot. Your previous sequence is unchanged.',
    );
  }
}
function macrosInput(e, down) {
  if (!macReady()) return false;
  e.preventDefault();
  if (e.code === 'Escape') {
    if (down) macEnd(false);
    return true;
  }
  const hid = macEventHid[e.code];
  if (hid && !e.repeat) macRecordEvent(hid, down);
  return true;
}
function macEnd(commit) {
  const r = macSession;
  if (!r) return;
  const valid = macReady() && r.events.length && !r.held.size;
  macSession = null;
  if (dlg.open && $('#mac-capture')) dlg.close();
  if (commit && valid) {
    r.m.events.push(...r.events);
    macCommit(r.m, { end: true });
  }
}
window.addEventListener('blur', () => macEnd(false));
window.addEventListener('pagehide', () => macEnd(false));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) macEnd(false);
});
$('#dialog').addEventListener('close', () => {
  if (!dlg.open || !$('#mac-capture')) macSession = null;
});
