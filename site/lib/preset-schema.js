// Shared by the desktop app and the upload service. Validate the public v1
// JSON envelope without relying on the editor, touching hardware or mutating
// input. Keep ranges and physical key IDs in sync with model.js.
function validPreset(payload) {
  const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const only = (v, fields) => record(v) && Object.keys(v).every((k) => fields.includes(k));
  const integer = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

  function publicText(s, max) {
    if (typeof s !== 'string' || s.length > max) return false;
    // Reject line breaks, bidi overrides, invisible separators, and broken UTF-16.
    // Allow emoji joiners and variation selectors, ignoring them for link checks.
    if (
      /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]|(?![\u200c\u200d\ufe0e\ufe0f])\p{Default_Ignorable_Code_Point}/u.test(
        s,
      )
    )
      return false;
    const text = s.normalize('NFKC').replace(/[\u200c\u200d\ufe0e\ufe0f]/g, '');
    if (s && !/[\p{L}\p{N}\p{S}\p{P}]/u.test(text)) return false;
    if (
      /<\/?[a-z!][^>]*>|:\/\/|\b(?:https?|ftp|mailto|javascript|file):|\bdata:\w+\/|\bwww\d*\.|\]\s*\(/i.test(
        text,
      )
    )
      return false;
    if (
      /[\p{L}\p{N}-][.。](?:\p{L}{2,}|xn--[\w-]+)(?![\p{L}\p{N}_-])|\b(?:\d{1,3}\.){3}\d{1,3}\b/u.test(
        text,
      )
    )
      return false;
    return !/(?:github_pat_|gh[pousr]_|\bsk-|xox[bpars]-|\bbearer\s+)[a-z0-9_-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(
      text,
    );
  }

  if (
    !only(payload, ['v', 'kind', 'name', 'description', 'patch', 'focus']) ||
    payload.v !== 1 ||
    !payload.name ||
    !publicText(payload.name, 38) ||
    !publicText(payload.description, 160) ||
    !record(payload.patch) ||
    !record(payload.patch.keys)
  )
    return false;
  // Matrix addresses are sparse. Neither sequential key indices nor USB
  // scan codes are interchangeable with this set of 66 positions.
  const ids = new Set([
    1, 7, 13, 19, 25, 31, 37, 43, 49, 55, 61, 67, 73, 79, 85, 2, 8, 14, 20, 26, 32, 38, 44, 50, 56,
    62, 68, 74, 80, 86, 3, 9, 15, 21, 27, 33, 39, 45, 51, 57, 63, 69, 81, 87, 4, 16, 22, 28, 34, 40,
    46, 52, 58, 64, 70, 76, 82, 5, 17, 23, 41, 59, 65, 77, 83, 89,
  ]);
  const keyId = (s) => ids.has(+s) && String(+s) === s;
  const p = payload.patch;
  if (payload.kind === 'lighting') {
    const l = p.light;
    const rgb = (a) =>
      Array.isArray(a) && a.length === 3 && Array.from(a).every((n) => integer(n, 255));
    if (
      Object.hasOwn(payload, 'focus') ||
      !only(p, ['keys', 'light', 'colors', 'sideLight']) ||
      Object.keys(p.keys).length ||
      !only(l, ['effect', 'speed', 'bright', 'option', 'rainbow', 'rgb']) ||
      !integer(l.effect, 19) ||
      !integer(l.speed, 4) ||
      !integer(l.bright, 4) ||
      !integer(l.option, l.effect === 4 ? 3 : [7, 11, 12, 15].includes(l.effect) ? 1 : 0) ||
      typeof l.rainbow !== 'boolean' ||
      !rgb(l.rgb)
    )
      return false;
    if (Object.hasOwn(p, 'sideLight')) {
      const side = p.sideLight;
      if (!only(side, ['effect', 'speed', 'bright', 'option', 'rainbow', 'rgb']) ||
          !integer(side.effect, 5) || !integer(side.speed, 3) || !integer(side.bright, 4) ||
          side.option !== 0 || typeof side.rainbow !== 'boolean' || !rgb(side.rgb)) return false;
    }
    if (l.effect !== 13) return !Object.hasOwn(p, 'colors');
    return (
      !l.rainbow &&
      record(p.colors) &&
      Object.keys(p.colors).length === ids.size &&
      Object.entries(p.colors).every(([k, v]) => keyId(k) && rgb(v))
    );
  }

  if (payload.kind !== 'keyboard' || !only(p, ['keys', 'rate', 'options', 'advanced']))
    return false;
  const focus = payload.focus;
  if (
    Object.hasOwn(payload, 'focus') &&
    (!Array.isArray(focus) ||
      focus.length > ids.size ||
      new Set(focus).size !== focus.length ||
      !focus.every((n) => ids.has(n)))
  )
    return false;
  const limits = {
    act: [10, 340],
    rel: [1, 349],
    press: [0.1, 200],
    lift: [0.1, 200],
    dead: [0, 100],
    top: [0, 100],
  };
  for (const [key, row] of Object.entries(p.keys)) {
    if (!keyId(key) || !record(row) || !Object.keys(row).length) return false;
    for (const [field, v] of Object.entries(row)) {
      if (field === 'rt') {
        if (typeof v !== 'boolean') return false;
      } else {
        if (!Object.hasOwn(limits, field) || typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v * 10 - Math.round(v * 10)) > 1e-7)
          return false;
        const [min, max] = limits[field];
        if (v < min || v > max) return false;
      }
    }
    if (row.rel !== undefined && row.act !== undefined && row.rel >= row.act) return false;
  }
  if (Object.hasOwn(p, 'rate') && ![125, 250, 500, 1000, 2000, 4000, 8000].includes(p.rate))
    return false;
  if (
    Object.hasOwn(p, 'options') &&
    (!only(p.options, ['anti', 'stab']) ||
      !Object.entries(p.options).every(([k, v]) => integer(v, k === 'anti' ? 1 : 4)))
  )
    return false;
  if (Object.hasOwn(p, 'advanced')) {
    if (!record(p.advanced)) return false;
    for (const [key, pair] of Object.entries(p.advanced)) {
      if (
        !keyId(key) ||
        +key === 59 ||
        !only(pair, ['kind', 'partner']) ||
        pair.kind !== 7 ||
        !ids.has(pair.partner) ||
        pair.partner === +key ||
        pair.partner === 59 ||
        p.advanced[pair.partner]?.partner !== +key
      )
        return false;
    }
  }
  return !!(
    Object.keys(p.keys).length ||
    p.rate ||
    Object.keys(p.options || {}).length ||
    Object.keys(p.advanced || {}).length
  );
}
export {validPreset};
