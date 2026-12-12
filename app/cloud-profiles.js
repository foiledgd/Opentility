// One private workspace, with the same portable settings as file import.
// Never export local identifiers, guest keys, device snapshots or active output.
const cloudProfiles = (() => {
  const format = 'attackting-workspace-3';
  const maxProfiles = 150;
  const maxBytes = 1500000;
  const record = value => !!value && typeof value === 'object' && !Array.isArray(value);

  function portablePrefs(data) {
    const out = {};
    for (const k of ['tips', 'meter', 'showNumbers', 'motion', 'compact'])
      if (typeof data[k] === 'boolean') out[k] = data[k];
    for (const [k, choices] of Object.entries(prefsOptions))
      if (choices.some(([value]) => value === data[k])) out[k] = data[k];
    if (digitalLayouts.some(layout => layout.id === data.digitalLayout))
      out.digitalLayout = data.digitalLayout;
    return out;
  }
  function checked(data) {
    if (!record(data) || data.format !== format || !record(data.prefs) ||
        !Array.isArray(data.profiles) || !data.profiles.length || data.profiles.length > maxProfiles)
      throw Error('Choose a workspace with 1 to 150 keyboard profiles.');
    // Use the file import validators, including legacy migrations. Rebuild
    // only the fields that can travel with a profile, never its local links.
    const rows = storedProfiles(data.profiles).map(({name, patch, focus, gdKey}) => ({
      name, patch, focus, ...(gdKey === undefined ? {} : {gdKey}),
    }));
    const result = {
      format, prefs: { ...portablePrefs(data.prefs), autoConnect: false },
      profiles: rows, pads: cleanPadStore(data.pads),
    };
    if (new TextEncoder().encode(JSON.stringify(result)).length > maxBytes)
      throw Error('This workspace exceeds the 1.5 MB cloud limit. Export a settings file instead.');
    return clone(result);
  }
  function capture() {
    return checked({format, prefs, profiles, pads: pcPads});
  }
  function inspect(data) {
    const clean = checked(data);
    return {count: clean.profiles.length, pads: clean.pads.maps.length};
  }

  // Selection changes and JSON property order do not make new settings.
  const fingerprint = p => JSON.stringify([p.gdKey, p.patch], (_key, value) =>
    record(value) ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
  function additions(rows) {
    const names = new Map();
    function remember(name, signature) {
      const key = name.toLowerCase();
      if (!names.has(key)) names.set(key, new Set());
      names.get(key).add(signature);
    }
    for (const p of profiles) remember(p.name, fingerprint(p));
    const added = [];
    for (const p of rows) {
      const signature = fingerprint(p);
      // Also compare previous conflict copies, so repeating a restore is safe.
      for (let n = 1; ; n++) {
        const suffix = n === 1 ? '' : ' (' + n + ')';
        const name = p.name.slice(0, 38 - suffix.length) + suffix;
        const existing = names.get(name.toLowerCase());
        if (existing?.has(signature)) break;
        if (existing) continue;
        if (profiles.length + added.length >= maxProfiles)
          throw Error('Restoring would exceed 150 profiles. Remove a local profile and try again.');
        added.push(safeProfile({...p, name}));
        remember(name, signature);
        break;
      }
    }
    return added;
  }
  function install(data) {
    if (busy || slotChanging || syncing() || failedSync || macSession || mapTrial)
      throw Error('Finish the current keyboard edit or resolve pending changes before restoring.');
    if (padSession.active || padSession.starting || padSession.listen >= 0 ||
        (typeof windowsRemap !== 'undefined' && windowsRemap.running()))
      throw Error('Stop gamepad output, key capture and Windows actions before restoring.');

    const clean = checked(data);
    const added = additions(clean.profiles);
    const nextPrefs = {...prefs, ...portablePrefs(clean.prefs)};
    const local = {
      profiles: [...profiles, ...added], shared: sharedRemap,
      current: current === 'device' ? profiles[0].id : current, prefs: nextPrefs,
    };
    // Stage both records before touching live objects. persist() would
    // propagate Global Remap to existing linked profiles during a restore.
    let previousPads, padsWritten = false;
    try {
      previousPads = localStorage.getItem(padSlot);
      localStorage.setItem(padSlot, JSON.stringify(clean.pads));
      padsWritten = true;
      localStorage.setItem(storeName, JSON.stringify(local));
    } catch {
      if (padsWritten) {
        try {
          if (previousPads === null) localStorage.removeItem(padSlot);
          else localStorage.setItem(padSlot, previousPads);
        } catch {
          throw Error('Storage failed. Check your saved gamepad presets before continuing.');
        }
      }
      throw Error('Could not save this workspace. Check local storage and try again.');
    }
    profiles.push(...added);
    Object.assign(prefs, nextPrefs);
    Object.assign(pcPads, clean.pads);
    storageOK = true;
    return added.length;
  }
  return Object.freeze({capture, inspect, install});
})();
