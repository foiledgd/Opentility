// One private workspace, with the same portable settings as file import.
// Never export account identifiers, guest keys, device snapshots or active output.
// Mouse profile IDs are only local document keys; no hardware identity is included.
const cloudProfiles = (() => {
  const format = 'attackting-workspace-3';
  const maxProfiles = 150;
  const maxBytes = 1500000;
  const maxFileBytes = 3500000;
  const mouseAPI = () => typeof MouseCore !== 'undefined' ? MouseCore : null;
  const readMouse = () => {
    const api = mouseAPI(), state = api.load();
    if (api.storageStatus().error) throw Error(api.storageStatus().error);
    return state;
  };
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
  function checked(data, limit = maxBytes) {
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
    if (Object.hasOwn(data, 'mouse')) {
      if (!mouseAPI()) throw Error('Update Opentility to restore mouse profiles.');
      result.mouse = mouseAPI().sanitizeState(data.mouse);
    }
    if (new TextEncoder().encode(JSON.stringify(result)).length > limit)
      throw Error(limit === maxBytes ? 'This workspace exceeds the 1.5 MB cloud limit. Export a settings file instead.' : 'Settings file is too large.');
    return clone(result);
  }
  function capture(limit = maxBytes) {
    return checked({format, prefs, profiles, pads: pcPads,
      ...(mouseAPI() ? {mouse: readMouse()} : {})}, limit);
  }
  function inspect(data, limit = maxBytes) {
    const clean = checked(data, limit);
    return {count: clean.profiles.length, pads: clean.pads.maps.length,
      ...(clean.mouse ? {mouse: clean.mouse.profiles.length} : {})};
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
  // Mouse profiles merge by their content and name, just like keyboard profiles.
  // Keep the local selection; restoring a backup never changes active hardware.
  function mouseAdditions(incoming) {
    const api = mouseAPI(), local = readMouse();
    const signature = p => {
      const {id, name, ...content} = p;
      return JSON.stringify(content, (_key, value) => record(value)
        ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
    };
    const rows = [...local.profiles], seen = new Map(), ids = new Set(rows.map(p => p.id));
    const remember = p => {
      const key = p.name.toLowerCase();
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key).add(signature(p));
    };
    rows.forEach(remember);
    for (const p of incoming.profiles) {
      const mark = signature(p);
      for (let n = 1; ; ++n) {
        const suffix = n === 1 ? '' : ' (' + n + ')';
        const name = p.name.slice(0, 60 - suffix.length) + suffix;
        const existing = seen.get(name.toLowerCase());
        if (existing?.has(mark)) break;
        if (existing) continue;
        if (rows.length >= 40) throw Error('Restoring would exceed 40 mouse profiles. Remove a local profile and try again.');
        let id = p.id;
        // Generate a document ID only for a collision. There is no device ID.
        if (ids.has(id)) {
          for (let attempt = 0; attempt < 8 && ids.has(id); ++attempt) id = api.defaultProfile().id;
          if (ids.has(id)) throw Error('Could not create a mouse profile ID. Try again.');
        }
        const row = api.sanitizeProfile({...p, id, name});
        rows.push(row); ids.add(id); remember(row); break;
      }
    }
    return api.sanitizeState({...local, profiles: rows});
  }
  function install(data, limit = maxBytes) {
    if (busy || slotChanging || syncing() || failedSync || macSession || mapTrial)
      throw Error('Finish the current keyboard edit or resolve pending changes before restoring.');
    if (padSession.active || padSession.starting || padSession.listen >= 0 ||
        (typeof windowsRemap !== 'undefined' && windowsRemap.running()) ||
        (typeof mouseWindows !== 'undefined' && mouseWindows.running()))
      throw Error('Stop gamepad output, key capture and Windows actions before restoring.');

    const clean = checked(data, limit);
    const added = additions(clean.profiles);
    const nextMouse = clean.mouse ? mouseAdditions(clean.mouse) : null;
    const nextPrefs = {...prefs, ...portablePrefs(clean.prefs)};
    const local = {
      profiles: [...profiles, ...added], shared: sharedRemap,
      current: current === 'device' ? profiles[0].id : current, prefs: nextPrefs,
    };
    // Snapshot every affected record first. Only publish live objects after all
    // writes succeed; a quota failure rolls back prior records in reverse order.
    const writes = [[padSlot, JSON.stringify(clean.pads)],
      ...(nextMouse ? [[mouseAPI().storageKey, JSON.stringify(nextMouse)]] : []),
      [storeName, JSON.stringify(local)]];
    const prior = [];
    let written = 0;
    try {
      for (const [key] of writes) prior.push(localStorage.getItem(key));
      for (const [key, value] of writes) {
        localStorage.setItem(key, value);
        written++;
      }
    } catch {
      let rollbackFailed = false;
      for (let i = written - 1; i >= 0; --i) {
        try {
          if (prior[i] === null) localStorage.removeItem(writes[i][0]);
          else localStorage.setItem(writes[i][0], prior[i]);
        } catch { rollbackFailed = true; }
      }
      if (rollbackFailed) throw Error('Storage failed. Check your saved profiles and gamepad presets before continuing.');
      throw Error('Could not save this workspace. Check local storage and try again.');
    }
    profiles.push(...added);
    Object.assign(prefs, nextPrefs);
    Object.assign(pcPads, clean.pads);
    storageOK = true;
    if (typeof window !== 'undefined') {
      window.ProfileHistory?.observeKeyboard(profiles);
      if (nextMouse) window.ProfileHistory?.observeMouse(nextMouse);
    }
    if (nextMouse && typeof mouseWorkspace !== 'undefined') mouseWorkspace.reload?.();
    return added.length;
  }
  return Object.freeze({capture, inspect, install,
    captureFile: () => capture(maxFileBytes),
    inspectFile: data => inspect(data, maxFileBytes),
    installFile: data => install(data, maxFileBytes)});
})();
