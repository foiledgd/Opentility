// Identify only the two untouched v4 factory records. Keep edited copies and
// user-created profiles. No game-specific preset data is shipped in the app.
function legacySignature(data) {
  let hash = 0xcbf29ce484222325n;
  for (const ch of JSON.stringify(data))
    hash = BigInt.asUintN(64, (hash ^ BigInt(ch.codePointAt(0))) * 0x100000001b3n);
  return hash;
}
function storedProfiles(rows) {
  const stored = rows.map((p) => safeProfile(p, true));
  if (!stored.some((p) => p.id === 'gd')) return stored;
  const kept = stored.filter((p) => p.id !== 'gd' || legacySignature(p) !== 0x1e4ef805048bc81fn);
  if (kept.length !== stored.length && !kept.some((p) => p.id === 'default'))
    kept.unshift(defaults()[0]);
  return kept;
}

const maxPadExtras = 32;
function cleanPadExtra(item) {
  if (typeof item?.name !== 'string' || !item.name.trim()) throw Error('Missing gamepad preset name.');
  return { name: item.name.trim().slice(0, 38), original: PadMath.clean(item.original) };
}
function cleanPadStore(data) {
  const n = PadMath.presetNames.length;
  if (
    !Array.isArray(data?.maps) ||
    data.maps.length < n ||
    data.maps.length > n + maxPadExtras ||
    !Number.isInteger(data.idx) ||
    data.idx < 0 ||
    data.idx >= data.maps.length
  )
    throw Error('Invalid gamepad presets.');
  const maps = data.maps.map(PadMath.clean);
  if (data.extras === undefined && maps.length === 4) {
    const extras = [];
    if (legacySignature(maps[3]) === 0xa69258be5ad1929en) maps.pop();
    else extras.push({ name: 'Custom gamepad', original: clone(maps[3]) });
    return { idx: data.idx < maps.length ? data.idx : 0, maps, extras };
  }
  if (!Array.isArray(data.extras) || data.extras.length + n !== maps.length)
    throw Error('Invalid custom gamepad presets.');
  return { idx: data.idx, maps, extras: data.extras.map(cleanPadExtra) };
}
const padNames = () => [...PadMath.presetNames, ...pcPads.extras.map((item) => item.name)];
const padExtra = () => pcPads.extras[pcPads.idx - PadMath.presetNames.length];
const initialPadMap = () => (padExtra() ? clone(padExtra().original) : PadMath.defaults(pcPads.idx));

action['remove-pad'] = () => {
  const item = padExtra();
  if (!item || padLock()) return;
  modal(
    'Remove gamepad preset?',
    '<p>Remove “' +
      esc(item.name) +
      '” and its edits from this computer? Your keyboard profiles will stay unchanged.</p>',
    'Remove',
    () =>
      updatePadConfig(() => {
        pcPads.extras.splice(pcPads.idx - PadMath.presetNames.length, 1);
        pcPads.maps.splice(pcPads.idx, 1);
        pcPads.idx = 0;
      }),
    true,
  );
};

function unusedPresetName(name, names) {
  const used = new Set(names.map((s) => s.toLowerCase()));
  let candidate = name;
  for (let i = 2; used.has(candidate.toLowerCase()); ++i) {
    const suffix = ' (' + i + ')';
    candidate = name.slice(0, 38 - suffix.length) + suffix;
  }
  return candidate;
}
function importPresetPack(data) {
  if (padLock()) throw Error('Stop gamepad output before importing presets.');
  const profile = safeProfile(data.profile);
  const pad = cleanPadExtra({ name: data.gamepad?.name, original: data.gamepad?.map });
  profile.name = unusedPresetName(
    profile.name,
    profiles.map((p) => p.name),
  );
  pad.name = unusedPresetName(pad.name, padNames());
  const row = (id, symbol, title, name, info) =>
    '<label class="pack-row"><input id="' +
    id +
    '" type="checkbox" checked>' +
    icon(symbol, 21) +
    '<span><small>' +
    title +
    '</small><strong>' +
    esc(name) +
    '</strong><small>' +
    esc(info) +
    '</small></span></label>';
  const count = Object.keys(profile.patch.keys).length;
  modal(
    'Import presets',
    '<p>Choose what to add on this computer. You can apply the keyboard profile later in My Profiles.</p>' +
      '<div id="preset-pack">' +
      row(
        'pack-keyboard',
        'keyboard',
        'Keyboard profile',
        profile.name,
        count +
          (count === 1 ? ' key' : ' keys') +
          (profile.patch.rate ? ' · ' + hz(profile.patch.rate) : ''),
      ) +
      row(
        'pack-gamepad',
        'game',
        'Gamepad preset',
        pad.name,
        pad.original.binds.filter(Boolean).length + ' bindings · Output stays off',
      ) +
      '</div>',
    'Import',
    () => {
      const addKeys = $('#pack-keyboard').checked;
      const addPad = $('#pack-gamepad').checked;
      if (addPad && (padLock() || pcPads.extras.length >= maxPadExtras))
        return explain(
          'Import unavailable',
          padLock()
            ? 'Stop gamepad output first.'
            : 'Remove a custom gamepad preset before adding another.',
        );
      if (addKeys && profiles.length >= 150)
        return explain('Import unavailable', 'Remove a profile before adding another.');
      if (addKeys) {
        profiles.push(profile);
        persist();
      }
      const padSaved =
        !addPad ||
        updatePadConfig(() => {
          pcPads.extras.push(pad);
          pcPads.maps.push(clone(pad.original));
          if (view === 'gamepad') pcPads.idx = pcPads.maps.length - 1;
        }, false);
      render();
      if ((addKeys && !storageOK) || !padSaved)
        return explain(
          'Storage unavailable',
          'Some presets could only be added for this session. Keep your file to import them again.',
        );
      toast(
        'Presets imported',
        addKeys
          ? 'Select ' + profile.name + ' in My Profiles to apply it.'
          : 'Find ' + pad.name + ' in Gamepad Mapping.',
      );
    },
  );
  $('#preset-pack').onchange = () => {
    $('#dialog [data-do="confirm"]').disabled = !$('#preset-pack input:checked');
  };
}
