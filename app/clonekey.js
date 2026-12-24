// A drag previews the effective settings (including inherited onboard values).
// Only the drop calls edit(), so hover, cancellation and no-ops never sync.
function planKeyCopy(sourceId, targetId, group = 'tuning') {
  const reject = (reason) => ({ ok: false, reason, changes: 0, apply: () => false });
  if (!ids.includes(sourceId) || !ids.includes(targetId))
    return reject('Choose a key on this keyboard.');
  if (sourceId === targetId) return reject('Drop on a different key.');
  if (!['tuning', 'act', 'rapid', 'dead', 'color'].includes(group))
    return reject('Choose a setting to copy.');
  if (busy || slotChanging) return reject('Wait for the keyboard to finish.');
  if (failedSync) return reject('Resolve the paused sync before copying.');

  const profile = active(),
    keyboard = dev,
    session = syncSession;
  const original = clone(profile.patch);
  let before,
    write,
    changes = 0;
  try {
    before = state();
    const expected = clone(before);
    if (group === 'color') {
      const { effect, option, rainbow } = before.light;
      if (!before.colors || effect !== 13 || option !== 0 || rainbow)
        return reject('Switch to per-key colour first.');
      const colors = sanitizeColors({
        [sourceId]: before.colors[sourceId],
        [targetId]: before.colors[targetId],
      });
      if (eq(colors[sourceId], colors[targetId]))
        return reject('These keys already have the same colour.');
      changes = 1;
      expected.colors[targetId] = colors[sourceId];
      write = (p) => {
        (p.colors ??= {})[targetId] = colors[sourceId].slice();
      };
    } else {
      const fields = [];
      for (const i of [sourceId, targetId]) {
        const mode = before.mode[i];
        if (
          !Number.isInteger(mode) ||
          mode < 0 ||
          mode > 255 ||
          ![0, 2, 3, 4, 5, 7].includes(mode & 127)
        )
          return reject('This key uses an unsupported mode.');
      }
      if (group === 'tuning' || group === 'act') {
        if ([sourceId, targetId].some((i) => advKind(before, i) === 2))
          return reject(
            'Dynamic Keystroke controls the actuation point. Copy Rapid Trigger or dead zones instead.',
          );
        const act = before.act[sourceId],
          rel = before.rel[sourceId];
        // Some factory snapshots contain release values outside the editable
        // range. Matching inherited points can be left untouched, but must
        // never be copied into a profile or written to another switch.
        if (rel < Math.min(10, Math.floor(act / 2)) || rel >= act) {
          if (act !== before.act[targetId] || rel !== before.rel[targetId])
            return reject('Check the release point on the source key.');
        } else fields.push('act', 'rel');
      }
      if (group === 'tuning' || group === 'rapid') fields.push('rt', 'press', 'lift');
      if (group === 'tuning' || group === 'dead') {
        fields.push('dead');
        if (before.top != null) fields.push('top');
      }
      const row = {};
      for (const field of fields) {
        // Only the high mode bit belongs to Rapid Trigger. The destination
        // keeps its action, partner, Fn layer, bindings and switch type.
        if (field === 'rt') {
          row.rt = rt(before, sourceId);
          if (row.rt !== rt(before, targetId)) changes++;
          expected.mode[targetId] = advKind(before, targetId) | (row.rt ? 128 : 0);
          continue;
        }
        const value = before[field]?.[sourceId];
        if (
          !validNum(value, distanceBounds(field).min, distanceBounds(field).max) ||
          !distanceOnStep(value, step()) ||
          before[field]?.[targetId] == null
        )
          return reject(names[field] + ' cannot be copied on this keyboard.');
        row[field] = expected[field][targetId] = value;
        if (value !== before[field][targetId]) changes++;
      }
      if (!changes) return reject('These settings already match.');
      write = (p) => Object.assign((p.keys[targetId] ??= {}), row);
    }
    // Check the assembled result too. Advanced actions are applied after
    // ordinary key edits and can override or constrain their values.
    const candidate = clone(original);
    write(candidate);
    if (!eq(state(candidate), expected))
      return reject('These settings conflict with an advanced action.');
  } catch (error) {
    return reject(error.message || 'These settings are unavailable.');
  }

  let used = false;
  function apply() {
    if (
      used ||
      busy ||
      slotChanging ||
      failedSync ||
      active() !== profile ||
      dev !== keyboard ||
      session !== syncSession ||
      !eq(profile.patch, original)
    )
      return false;
    try {
      if (!eq(state(), before)) return false;
    } catch {
      return false;
    }
    used = true;
    edit((p) => {
      write(p);
      if (group === 'tuning' || group === 'rapid') splitOverride = null;
    });
    return !eq(profile.patch, original);
  }
  return { ok: true, reason: '', changes, apply };
}
