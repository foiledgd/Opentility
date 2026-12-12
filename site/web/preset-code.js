// Offline codes contain the entire reviewed preset. AT1. is followed by
// unpadded base64url of UTF-8 JSON or its gzip stream. A valid JSON document
// cannot start with the gzip signature. Callers validate the preset settings.
const PresetCode = (() => {
  const maxRaw = 32768;
  const maxInput = 56000; // Includes whitespace or a legacy GitHub post.
  const invalid = () => Error('This preset code is invalid. Copy the entire code and try again.');
  const tooLarge = () => Error('This preset is too large. Try sharing fewer keys.');
  const base64 = (bytes) =>
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

  function safeField(key, value) {
    if (
      key === '__proto__' ||
      key === 'prototype' ||
      key === 'constructor' ||
      (typeof value === 'number' && !Number.isFinite(value))
    )
      throw invalid();
    return value;
  }

  function check(value) {
    if (
      value?.v !== 1 ||
      !['lighting', 'keyboard'].includes(value.kind) ||
      typeof value.name !== 'string' ||
      !value.name.trim() ||
      typeof value.description !== 'string' ||
      !value.patch ||
      typeof value.patch !== 'object' ||
      Array.isArray(value.patch) ||
      !Object.keys(value).every((k) =>
        ['v', 'kind', 'name', 'description', 'patch', 'focus'].includes(k),
      )
    )
      throw invalid();
    return value;
  }

  // Count actual output bytes. A small compressed frame may expand past the limit.
  async function transform(bytes, codec) {
    const reader = new Blob([bytes]).stream().pipeThrough(codec).getReader();
    const out = new Uint8Array(maxRaw);
    let offset = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return out.subarray(0, offset);
        if (offset + value.byteLength > maxRaw) {
          reader.cancel().catch(() => {});
          throw tooLarge();
        }
        out.set(value, offset);
        offset += value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
  }

  async function encode(payload) {
    let raw;
    try {
      raw = new TextEncoder().encode(JSON.stringify(check(payload), safeField));
    } catch {
      throw Error('This preset could not be encoded. Check the selected settings.');
    }
    if (raw.length > maxRaw) throw tooLarge();
    if (typeof CompressionStream === 'function') {
      try {
        const compressed = await transform(raw, new CompressionStream('gzip'));
        if (compressed.length < raw.length) raw = compressed;
      } catch {} // Raw JSON remains portable if compression fails or expands.
    }
    return 'AT1.' + base64(raw);
  }

  async function decode(text) {
    if (typeof text !== 'string' || text.length > maxInput) throw invalid();
    if (!text.trim()) throw Error('Paste a preset code to preview it.');
    // Also read the single fenced j./g. data block emitted by v5.1 and v5.2.
    const fences = text.match(/^```attackting-v1\r?$/gm);
    const match = fences
      ? fences.length === 1 &&
        !/^AT\d+\./m.test(text) &&
        /^```attackting-v1\r?\n([jg])\.([\w-]+)\r?\n```\r?$/m.exec(text)
      : /^(AT1|[jg])\.([\w-]+)$/.exec(text.replace(/\s/g, ''));
    if (!match || match[2].length > Math.ceil((maxRaw * 4) / 3)) throw invalid();
    try {
      const binary = atob(match[2].replace(/-/g, '+').replace(/_/g, '/'));
      let bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      if (base64(bytes) !== match[2]) throw invalid();
      const gzip = bytes[0] === 31 && bytes[1] === 139;
      if (match[1] !== 'AT1' && gzip !== (match[1] === 'g')) throw invalid();
      if (gzip) bytes = await transform(bytes, new DecompressionStream('gzip'));
      const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return check(JSON.parse(json, safeField));
    } catch {
      throw invalid();
    }
  }

  return Object.freeze({ encode, decode, maxInput });
})();
