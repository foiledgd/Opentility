// Passive WebHID adapter. Protocol fields from Wooting's public analog SDK
// (wooting-analog-sdk/src/{device.rs,plugin/wooting.rs}), USB families from
// their RGB SDK (src/wooting-usb.c). See WOOTING.md for source links.
(() => {
  'use strict';
  const modern = 0x31e3, legacy = 0x03eb;
  const families = new Map([
    [0x1100, 'One'], [0x1200, 'Two'], [0x1210, 'Two Lekker Edition'],
    [0x1220, 'Two HE'], [0x1230, 'Two HE'], [0x1300, '60HE'], [0x1310, '60HE'],
    [0x1320, '60HE+'], [0x1340, '60HE v2'], [0x1400, '80HE'], [0x1410, '80HE+'],
    [0x1500, 'UwU'], [0x1510, 'UwU RGB'],
  ]);
  const filters = Object.freeze([
    {vendorId: modern, usagePage: 0xff53}, {vendorId: modern, usagePage: 0xff54},
    {vendorId: legacy, productId: 0xff01, usagePage: 0xff54},
    {vendorId: legacy, productId: 0xff02, usagePage: 0xff54},
  ].map(Object.freeze));
  function model(d) {
    if (d.vendorId === legacy) return ({0xff01: 'One', 0xff02: 'Two'})[d.productId];
    if (d.vendorId === modern && (d.productId & 15) <= 2)
      return families.get(d.productId & 0xfff0);
  }
  const label = name => String(name).toLowerCase().replace(/^wooting\s*/, '').replace(/[\s-]/g, '');
  const supported = new Set([...families.values()].map(label));
  // HID keyboard usages are logical assignments. A remap can appear under
  // another code. These are not physical positions or a switch count.
  const keys = new Map();
  const add = (first, names) => names.forEach((name, i) => keys.set(first + i, name));
  add(4, Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', letter => 'Key' + letter));
  add(30, Array.from('1234567890', digit => 'Digit' + digit));
  add(40, ['Enter','Escape','Backspace','Tab','Space','Minus','Equal','BracketLeft',
    'BracketRight','Backslash','Backslash','Semicolon','Quote','Backquote','Comma','Period','Slash','CapsLock']);
  add(58, Array.from({length:12}, (_, i) => 'F' + (i + 1)));
  add(70, ['PrintScreen','ScrollLock','Pause','Insert','Home','PageUp','Delete','End','PageDown',
    'ArrowRight','ArrowLeft','ArrowDown','ArrowUp','NumLock','NumpadDivide','NumpadMultiply',
    'NumpadSubtract','NumpadAdd','NumpadEnter']);
  add(89, Array.from('1234567890', digit => 'Numpad' + digit));
  add(99, ['NumpadDecimal','IntlBackslash','ContextMenu','Power','NumpadEqual']);
  add(104, Array.from({length:12}, (_, i) => 'F' + (i + 13)));
  add(224, ['ControlLeft','ShiftLeft','AltLeft','MetaLeft','ControlRight','ShiftRight','AltRight','MetaRight']);
  const codes = Object.freeze(Object.fromEntries([...keys].map(([hid, code]) => [code, hid])));
  const idle = Object.freeze(Object.fromEntries(Object.keys(codes).map(code => [code, 0])));

  function reports(collections, page, inherited = false) {
    const result = [];
    for (const c of collections || []) {
      const inside = inherited || c.usagePage === page;
      if (inside) result.push(...(c.inputReports || []));
      result.push(...reports(c.children, page, inside));
    }
    return result;
  }
  function describe(d) {
    const name = model(d);
    if (!name) return null;
    for (const version of d.vendorId === modern ? [2, 1] : [1]) {
      const bytes = version === 2 ? 64 : 48;
      const matches = reports(d.collections, version === 2 ? 0xff53 : 0xff54).filter(report =>
        Number.isInteger(report.reportId) && report.reportId >= 0 && report.reportId <= 255 &&
        report.items?.length && report.items.every(i => Number.isInteger(i.reportSize) &&
          i.reportSize > 0 && Number.isInteger(i.reportCount) && i.reportCount > 0) &&
        report.items.reduce((n, i) => n + i.reportSize * i.reportCount, 0) === bytes * 8
      );
      if (matches.length === 1)
        return {version, bytes, report: matches[0].reportId, name: 'Wooting ' + name};
    }
    return null;
  }

  function decode(data, version, legacyScale) {
    const values = {};
    // Both reports contain the complete active set, up to sixteen entries.
    // Replacing the previous sample also releases any key missing here.
    for (let i = 0; i < data.byteLength; i += version === 2 ? 4 : 3) {
      const packed = data.getUint8(i + 2);
      const usage = version === 2 ? (((packed >> 2) & 15) << 8) | data.getUint8(i + 1)
        : data.getUint16(i, false);
      const raw = version === 2 ? (data.getUint8(i + 3) << 2) | (packed >>> 6) : packed;
      const code = keys.get(usage);
      if (!raw || !code) continue;
      const fraction = version === 2 ? raw / 1023 : Math.min(1, raw * (legacyScale ? 1.2 : 1) / 255);
      // Internal controller range 0–400. The UI displays percentages.
      values[code] = Math.max(values[code] || 0, 400 * fraction);
    }
    return Object.keys(values).length ? Object.freeze(values) : idle;
  }

  class AnalogInput {
    normalized = true;
    travelAvailable = false;
    readIssue = 'Read-only Wooting analog input. Depth is a percentage of full input. Key assignments follow the active keyboard profile.';
    #sample = null;
    #checked = false;
    #ready = null;
    #descriptor;
    #closed = false;
    constructor(device, descriptor) {
      this.device = device;
      this.#descriptor = descriptor;
      this.board = Object.freeze({name: descriptor.name, brand: 'Wooting', codes, writable: false});
      this.deviceId = device.productId;
      this.firmware = 'Analog v' + descriptor.version;
      device.addEventListener('inputreport', this.#input);
    }
    #input = (event) => {
      const {report, bytes, version} = this.#descriptor;
      if (this.#closed || event.reportId !== report || event.device !== this.device) return;
      if (event.data?.byteLength !== bytes || (event.data.getUint8(0) === 255 &&
          new Uint8Array(event.data.buffer, event.data.byteOffset, bytes).every(byte => byte === 255))) {
        this.#sample = null;
        this.travelAvailable = false;
        return;
      }
      this.#sample = decode(event.data, version, this.device.vendorId === legacy);
      this.travelAvailable = true;
      this.#ready?.();
    };
    async inspect(progress = () => {}) {
      if (this.#closed || !this.device.opened) throw Error('Keyboard disconnected.');
      // A manual recheck needs a new frame, including when the old one
      // represented a held key. A first report may arrive during open().
      if (this.#checked) {
        this.#sample = null;
        this.travelAvailable = false;
      }
      this.#checked = true;
      if (!this.#sample) {
        progress('Press a key on your Wooting to check analog input…');
        let timeout;
        try {
          await new Promise(resolve => {
            this.#ready = resolve;
            timeout = setTimeout(resolve, 4500);
          });
        } finally {
          this.#ready = null;
          clearTimeout(timeout);
        }
      }
      if (this.#closed || !this.device.opened) throw Error('Keyboard disconnected.');
      if (!this.#sample)
        throw Error('No Wooting analog report arrived. Check the analog SDK interface in Wootility and press a key during the connection check.');
      return null;
    }
    async travelByCode(pace) {
      // The desktop bridge uses this delay to pace its virtual controller.
      if (pace) await pace(4);
      if (this.#closed || !this.device.opened || !this.#sample) throw Error('Wooting input unavailable.');
      return this.#sample;
    }
    async close() {
      this.#closed = true;
      await this.lamp?.close().catch(()=>{});
      this.travelAvailable = false;
      this.#sample = null;
      this.#ready?.();
      this.device.removeEventListener('inputreport', this.#input);
      if (this.device.opened) await this.device.close();
    }
  }

  window.WootingHID = Object.freeze({
    filters,
    supportsName: name => supported.has(label(name)),
    matches: device => !!describe(device),
    async open(device) {
      const descriptor = describe(device);
      if (!descriptor) throw Error('No supported Wooting analog interface.');
      const source = new AnalogInput(device, descriptor);
      let timer;
      try {
        if (!device.opened) {
          const opening = device.open();
          await Promise.race([
            opening,
            new Promise((_, reject) => {
              timer = setTimeout(() => {
                opening.then(() => source.close()).catch(() => {});
                reject(Error('The Wooting interface did not open. Reconnect the keyboard and try again.'));
              }, 5000);
            }),
          ]);
        }
        return source;
      } catch (error) {
        await source.close().catch(() => {});
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },
  });
})();
