// Reviewed starting points use the same validated, undoable edit path as the
// individual Advanced Keys controls. Looking at a card never changes a key.
const advancedPresets = (() => {
  const definitions = [
    { id: 'tap-control', title: 'Tap Esc, hold Ctrl', type: 'Mod Tap', feature: 'mt', kind: 3,
      keys: ['CapsLock'], description: 'Give Caps Lock two actions.',
      detail: 'Tap Caps Lock for Esc. Hold it for 200 ms for Left Ctrl.',
      spec: () => ({ kind: 3, tap: [0,0,41,0], hold: [0,0,224,0], ms: 200 }) },
    { id: 'walk-sprint', title: 'Walk / sprint', type: 'Dynamic Keystroke', feature: 'dks', kind: 2,
      keys: ['KeyW', 'KeyA', 'KeyS', 'KeyD'], description: 'Add a deeper Shift stage to WASD.',
      detail: 'W, A, S and D start at 0.80 mm. At 2.20 mm, the key also holds Left Shift. Your game must use Shift for sprint.',
      spec: key => ({ kind: 2, first: 80, second: 220, actions: [11,8,0,0],
        maps: [[0,0,key.hid,0], [0,0,225,0], [0,0,0,0], [0,0,0,0]] }) },
    { id: 'toggle-shift', title: 'Toggle Shift', type: 'Toggle', feature: 'advanced', kind: 4,
      keys: ['ShiftLeft'], description: 'Tap to hold Shift. Tap again to release.',
      detail: 'Left Shift stays held after the first tap and releases after the next tap.',
      spec: () => ({ kind: 4 }) },
    { id: 'movement-pairs', title: 'Two movement pairs', type: 'Snappy Tappy', feature: 'snap', kind: 7,
      keys: ['KeyA', 'KeyD', 'KeyW', 'KeyS'], description: 'Last-input priority for A + D and W + S.',
      detail: 'A + D and W + S become two independent pairs. Each pair sends the last key pressed when both are held. Other pairs keep their settings.',
      spec: (key, index, list) => ({ kind: 7, partner: list[index ^ 1].i }) },
  ];
  const get = id => definitions.find(item => item.id === id);
  function availability(item) {
    const report = keyboardCapabilities.currentReport();
    if (!report.editing || !report.available[item.feature])
      return report.reason(item.feature) || 'Onboard Advanced Keys are unavailable for this connection.';
    return '';
  }
  function card() {
    return '<article class="wide advanced-presets"><div class="advanced-presets-heading"><div><h2>Quick setups</h2>' +
      '<p>Review a starting point, then adjust it in Advanced Keys.</p></div></div><div class="advanced-preset-grid">' +
      definitions.map(item => {
        const offer = planAdvancedPreset(item.id);
        return '<section class="advanced-preset"><span>' + esc(item.type) + '</span><h3>' + esc(item.title) + '</h3>' +
          '<p>' + esc(item.description) + '</p><button type="button" class="btn" data-advanced-preset="' + item.id + '"' +
          (offer.ok ? '' : ' disabled') + '>' + (offer.ok ? 'Review setup' : offer.already ? 'Already applied' : 'Unavailable') + '</button>' +
          (!offer.ok && !offer.already ? '<small>' + esc(offer.reason) + '</small>' : '') + '</section>';
      }).join('') + '</div></article>';
  }
  function review(id) {
    const offer = planAdvancedPreset(id), item = get(id);
    if (!offer.ok) return explain('Setup unavailable', offer.reason);
    const report = keyboardCapabilities.currentReport();
    const body = '<div class="advanced-preset-review"><p>' + esc(item.detail) + '</p><dl><div><dt>Keys to change</dt><dd>' +
      offer.keys.map(i => '<kbd>' + esc(byId[i].label) + '</kbd>').join(' ') + '</dd></div><div><dt>Destination</dt><dd>' +
      esc(active().name || (current === 'device' ? 'Onboard profile' : 'Current profile')) +
      (report.local ? ' · local preview' : ' · live sync') + '</dd></div></dl>' +
      (item.kind === 2 ? '<p>The two DKS depths replace the actuation points on these four keys.</p>' : '') +
      '<p class="advanced-preset-note">Existing advanced actions, macros and remaps are protected. You can undo this setup in one step.</p></div>';
    modal(item.title, body, report.local ? 'Apply to preview' : 'Apply setup', () => {
      if (!offer.apply()) return explain('Setup changed', 'The keyboard or profile changed. Review the setup again.');
      advTool.tab = item.kind;
      advTool.key = offer.keys[0];
      advTool.draft = null;
      advTool.warning = '';
      advTool.context = '';
      if (item.kind === 7) {
        advTool.pair = [byCode.KeyA.i, byCode.KeyD.i];
        advTool.editPair = [...advTool.pair];
      }
      render();
      toast('Setup applied', report.local ? 'Saved to this local preview.' : 'Changes queued for live sync.');
    });
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-advanced-preset]');
    if (button && !button.disabled && view === 'advanced' && !busy && !dlg.open)
      review(button.dataset.advancedPreset);
  });
  return { get, availability, card, review };
})();

function planAdvancedPreset(id) {
  const reject = (reason, already = false) => ({ ok: false, reason, already, keys: [], changes: 0, apply: () => false });
  const item = advancedPresets.get(id);
  if (!item) return reject('Choose a listed setup.');
  if (busy || slotChanging) return reject('Wait for the keyboard to finish.');
  if (failedSync) return reject('Resolve the paused sync before applying a setup.');
  const unavailable = advancedPresets.availability(item);
  if (unavailable) return reject(unavailable);
  const profile = active(), keyboard = dev, session = syncSession, original = clone(profile.patch);
  let before, payload, changed, write;
  try {
    before = state();
    const list = item.keys.map(code => byCode[code]);
    if (list.some(key => !key || !ids.includes(key.i) || key.i === 59))
      return reject('This layout does not contain all the required keys.');
    payload = sanitizeAdvanced(Object.fromEntries(list.map((key, n) => [key.i, item.spec(key, n, list)])));
    changed = list.filter(key => !eq(advSpec(before, key.i), payload[key.i])).map(key => key.i);
    if (!changed.length) return reject('This setup is already applied.', true);
    for (const i of changed) {
      if (advKind(before, i)) return reject(byId[i].name + ' already has an advanced action. Remove it first.');
      if (!eq(before.map[i], [0,0,byId[i].hid,0]))
        return reject(byId[i].name + ' has a remap or macro. Restore its normal binding first.');
    }
    // Include reciprocal pairs in full, but leave every unrelated pair alone.
    const clean = Object.fromEntries(changed.map(i => [i, payload[i]]));
    write = p => {
      Object.assign((p.advanced ??= {}), clean);
      for (const i of changed) {
        if (!p.keys[i]) continue;
        if ([2,3].includes(item.kind)) delete p.keys[i].map;
        if (item.kind === 2) { delete p.keys[i].act; delete p.keys[i].rel; }
        if (!Object.keys(p.keys[i]).length) delete p.keys[i];
      }
    };
    const expected = clone(before), candidate = clone(original);
    applyAdvanced(expected, {advanced: clean});
    write(candidate);
    if (!eq(state(candidate), expected)) return reject('This setup conflicts with the current profile.');
  } catch (error) { return reject(error.message || 'These settings are unavailable.'); }
  let used = false;
  const apply = () => {
    if (used || busy || slotChanging || failedSync || active() !== profile || dev !== keyboard ||
        session !== syncSession || !eq(profile.patch, original) || advancedPresets.availability(item)) return false;
    try { if (!eq(state(), before)) return false; } catch { return false; }
    used = true;
    edit(write);
    return !eq(profile.patch, original);
  };
  return { ok: true, reason: '', keys: changed, changes: changed.length, apply };
}
