// R68 HE side LEDs. Protocol references and limits: docs/r68-side-light.md.
// This codec has no USB handle. The owning transport supplies serialized,
// identity-checked I/O and controls whether writes are allowed.
(() => {
  'use strict';
  const effects = Object.freeze([
    Object.freeze({id:0, name:'Off'}),
    Object.freeze({id:1, name:'Static'}),
    Object.freeze({id:2, name:'Breathing'}),
    Object.freeze({id:3, name:'Neon'}),
    Object.freeze({id:4, name:'Wave'}),
    Object.freeze({id:5, name:'Snake'}),
  ]);
  const palette = [0xff0000, 0xff8000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff];
  const equal = (a,b) => a.length === b.length && a.every((value,i) => value === b[i]);
  const whole = (value,max) => Number.isInteger(value) && value >= 0 && value <= max;
  const bytes = (value,length) => Array.isArray(value) && value.length === length &&
    Array.from(value).every(byte => whole(byte,255));
  const requireValue = (ok,message) => { if (!ok) throw new Error(message); };
  const white = color => equal(color,[250,255,250]) ? [255,255,255] : color;
  function validate(light) {
    requireValue(light && whole(light.effect,5) && whole(light.speed,3) &&
      whole(light.bright,4) && light.option === 0 && typeof light.rainbow === 'boolean' &&
      bytes(light.rgb,3), 'Unsupported R68 side lighting settings.');
    return true;
  }
  function values(light) {
    validate(light);
    return [light.effect,light.speed,light.bright,light.option,
      light.effect === 3 || light.rainbow,...white(light.rgb)];
  }
  function same(a,b) {
    if (a == null || b == null) return a == null && b == null;
    try { return equal(values(a),values(b)); } catch { return false; }
  }
  function decode(raw) {
    requireValue(bytes(raw,7), 'Invalid R68 side lighting reply.');
    const [effect,speed,bright,flags,r,g,b] = raw;
    const mode = flags & 15;
    requireValue(mode <= 8, 'Unknown R68 side lighting colour mode.');
    const color = mode < 7 ? [palette[mode] >>> 16,palette[mode] >>> 8 & 255,palette[mode] & 255] : [r,g,b];
    const light = {effect,speed,bright,option:flags >> 4,
      rainbow:effect === 3 || mode === 8,rgb:[...white(color)],raw:[...raw]};
    validate(light);
    return light;
  }
  function encode(light) {
    validate(light);
    // Retained bytes are only usable if they decode to the current settings.
    // This preserves indexed colours and their unused RGB bytes during undo.
    if (light.raw !== undefined) {
      const original = decode(light.raw);
      if (same(original,light)) return [...light.raw];
    }
    const color = equal(light.rgb,[255,255,255]) ? [250,255,250] : light.rgb;
    return [light.effect,light.speed,light.bright,light.effect === 3 || light.rainbow ? 8 : 7,...color];
  }
  async function read(io) {
    const request = io.packet([0x88]);
    const get = async () => {
      const report = await io.transfer([0x88],12);
      requireValue(report?.length === 64 && report[0] === 0x88 &&
        !equal(Array.from(report),Array.from(request)), 'No usable R68 side lighting reply.');
      return Array.from(report.slice(1,8));
    };
    const raw = await get();
    requireValue(equal(raw,await get()), 'R68 side lighting changed while reading.');
    return decode(raw);
  }
  async function write(io,light) {
    const fields = encode(light);
    await io.send(io.packet([0x08,...fields],[],8),100);
    const saved = await read(io);
    requireValue(equal(saved.raw,fields), 'The keyboard did not confirm the side lighting change.');
    return saved;
  }
  window.R68SideLight = Object.freeze({effects,validate,same,decode,encode,read,write});
})();
