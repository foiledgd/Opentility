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
  const profile = safeProfile(data.profile);
  profile.name = unusedPresetName(profile.name, profiles.map(p => p.name));
  modal('Import keyboard profile',
    '<p>Add ' + esc(profile.name) + ' to My Profiles? It stays local until you choose it.</p>',
    'Import', () => {
      if (profiles.length >= 150) return explain('Import unavailable', 'Remove a profile before adding another.');
      profiles.push(profile);
      persist();
      render();
      if (!storageOK) return explain('Storage unavailable', 'Keep your file to import this profile again.');
      toast('Profile imported', 'Select ' + profile.name + ' in My Profiles to apply it.');
    });
}
