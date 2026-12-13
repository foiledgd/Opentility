// Original AULA WIN KB2 adapter. Protocol references: docs/aula-pro-protocol.md.
// No reset, calibration, bootloader or firmware writes.
(() => {
  "use strict";
  const pids = Array.from({ length: 11 }, (_, i) => 0x1901 + i);
  const filters = Object.freeze(
    pids.map((productId) =>
      Object.freeze({
        vendorId: 0x1ca2,
        productId,
        usagePage: 0xffa0,
        usage: 1,
      }),
    ),
  );
  const rates = [8000, 4000, 2000, 1000, 500, 250, 125],
    codes = new Map([[1, "Fn"]]);
  const add = (first, names) =>
    names.forEach((name, i) => codes.set(first + i, name));
  add(
    4,
    Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (c) => "Key" + c),
  );
  add(
    30,
    Array.from("1234567890", (c) => "Digit" + c),
  );
  add(40, [
    "Enter",
    "Escape",
    "Backspace",
    "Tab",
    "Space",
    "Minus",
    "Equal",
    "BracketLeft",
    "BracketRight",
    "Backslash",
    "IntlHash",
    "Semicolon",
    "Quote",
    "Backquote",
    "Comma",
    "Period",
    "Slash",
    "CapsLock",
  ]);
  add(
    58,
    Array.from({ length: 12 }, (_, i) => "F" + (i + 1)),
  );
  add(70, [
    "PrintScreen",
    "ScrollLock",
    "Pause",
    "Insert",
    "Home",
    "PageUp",
    "Delete",
    "End",
    "PageDown",
    "ArrowRight",
    "ArrowLeft",
    "ArrowDown",
    "ArrowUp",
  ]);
  codes.set(101, "ContextMenu");
  add(224, [
    "ControlLeft",
    "ShiftLeft",
    "AltLeft",
    "MetaLeft",
    "ControlRight",
    "ShiftRight",
    "AltRight",
    "MetaRight",
  ]);
  const effects = [
    "Static",
    "Rippling water",
    "Tide",
    "Soft ripples",
    "Spinning storm",
    "Rainbow",
    "Rainbow pulse",
    "Glow",
    "Moving panes",
    "Wave",
    "Shape shift",
    "Sine wave",
    "Flow",
    "Bloom",
    "Mosaic",
    "Rain",
    "Pulse",
    "Trail",
    "Reactive trail",
    "Laser",
    "Ripple",
  ].map((name, id) => ({ id, name }));
  const copy = (v) => JSON.parse(JSON.stringify(v)),
    int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max,
    same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const need = (ok, msg) => {
      if (!ok) throw Error(msg);
    },
    word = (p, i) => p[i] | (p[i + 1] << 8),
    sum = (p) => (53 + p[0] + p[1] + p[2] + (p[1] ? p[p[1] + 3] : 0)) & 255;
  function packet(command, data) {
    need(
      data.length <= 60 && data.every((v) => int(v, 0, 255)),
      "Invalid AULA packet.",
    );
    const p = new Uint8Array(64);
    p.set([92, data.length, command, 0]);
    p.set(data, 4);
    p[3] = sum(p);
    return p;
  }
  function report64(r) {
    return (
      r.reportId === 0 &&
      r.items?.length &&
      r.items.every(
        (i) => int(i.reportSize, 1, 512) && int(i.reportCount, 1, 512),
      ) &&
      r.items.reduce((n, i) => n + i.reportSize * i.reportCount, 0) === 512
    );
  }
  function vendorInterface(cs, inside = false) {
    for (const c of cs || []) {
      const v = inside || (c.usagePage === 0xffa0 && c.usage === 1);
      if (
        v &&
        c.inputReports?.some(report64) &&
        c.outputReports?.some(report64)
      )
        return true;
      if (vendorInterface(c.children, v)) return true;
    }
    return false;
  }
  const matches = (d) =>
    d?.vendorId === 0x1ca2 &&
    pids.includes(d.productId) &&
    vendorInterface(d.collections);
  const model = (name) =>
    /^(?:AULA\s*)?WIN\s*(60|68)\s*HE\s+(PRO|MAX|ULTRA)$/i.exec(
      String(name || "")
        .trim()
        .replace(/\s+/g, " "),
    );
  const supportsName = (name) => {
    const m = model(name);
    return !!m && (m[2].toUpperCase() !== "ULTRA" || m[1] === "68");
  };
  const bounded = (v, l) =>
    typeof v === "number" &&
    Number.isFinite(v) &&
    v >= l.min &&
    v <= l.max &&
    Math.abs(v / l.step - Math.round(v / l.step)) < 0.00001;
  class WinKB2 {
    travelAvailable = false;
    normalized = false;
    #pending = null;
    #queue = Promise.resolve();
    #closed = false;
    #failed = false;
    #state = null;
    #caps = {};
    #registers = new Map();
    #light = null;
    #global = null;
    #patch = 0;
    constructor(device) {
      this.device = device;
      this.deviceId = device.productId;
      this.firmware = "KB2";
      this.board = {
        name: "AULA WIN keyboard",
        brand: "AULA",
        codes: {},
        writable: false,
      };
      const s = this;
      this.aula = Object.freeze({
        get snapshot() {
          return s.#state && copy(s.#state);
        },
        get capabilities() {
          return s.#closed || s.#failed ? {} : { ...s.#caps };
        },
        setKeys: (ids, p) => s.#edit(() => s.#setKeys(ids, p)),
        setLighting: (p) => s.#edit(() => s.#setLighting(p)),
        setBinding: (id, u, l = 0) => s.#edit(() => s.#setBinding(id, u, l)),
      });
      device.addEventListener("inputreport", this.#receive);
    }
    #receive = (e) => {
      if (
        !this.#pending ||
        e.device !== this.device ||
        e.reportId !== 0 ||
        this.#closed ||
        e.data?.byteLength !== 64
      )
        return;
      const p = new Uint8Array(
        e.data.buffer,
        e.data.byteOffset,
        e.data.byteLength,
      );
      if (p[0] !== 92 || p[2] !== (this.#pending.command | 128)) return;
      if (p[1] < 1 || p[1] > 60 || p[3] !== sum(p)) {
        this.#pending.reject(
          Error("Invalid AULA response. Reconnect before editing."),
        );
        return;
      }
      const data = Array.from(p.slice(4, 4 + p[1]));
      if (this.#pending.accept && !this.#pending.accept(data)) return;
      this.#pending.resolve(data);
    };
    #exchange(command, data, accept) {
      need(
        !this.#closed && !this.#failed && this.device.opened,
        "AULA connection is unavailable. Reconnect the keyboard.",
      );
      need(!this.#pending, "AULA request is already in progress.");
      return new Promise((resolve, reject) => {
        const finish = (error, value) => {
          if (this.#pending !== pending) return;
          clearTimeout(pending.timer);
          this.#pending = null;
          if (error) {
            this.#failed = true;
            reject(error);
          } else resolve(value);
        };
        const pending = {
          command,
          accept,
          resolve: (v) => finish(null, v),
          reject: (e) => finish(e),
          timer: null,
        };
        pending.timer = setTimeout(
          () =>
            pending.reject(
              Error("AULA did not reply. Reconnect before editing."),
            ),
          1800,
        );
        this.#pending = pending;
        Promise.resolve()
          .then(() => this.device.sendReport(0, packet(command, data)))
          .catch(pending.reject);
      });
    }
    #serial(fn) {
      const work = this.#queue.then(fn);
      this.#queue = work.catch(() => {});
      return work;
    }
    #edit(fn) {
      return this.#serial(async () => {
        need(
          this.#state && !this.#failed && !this.#closed,
          "Read the AULA keyboard before editing.",
        );
        try {
          await this.#assertProfile();
          await fn();
          await this.#assertProfile();
          return copy(this.#state);
        } catch (e) {
          if (this.#failed)
            this.readIssue =
              "AULA sync stopped. Changes may be partial; reconnect to read the keyboard.";
          throw e;
        }
      });
    }
    async #assertProfile() {
      const p = await this.#command(112);
      if (!int(this.#state?.profile, 0, 3) || p[2] !== this.#state.profile) {
        this.#failed = true;
        throw Error(
          "AULA onboard profile changed or is unavailable. Reconnect to read the current profile.",
        );
      }
    }
    #command(op) {
      return this.#exchange(
        0,
        [op, 255, 255],
        (p) => p.length >= 3 && p[0] === 0 && p[1] === op,
      );
    }
    async #readRegisters(requests) {
      const found = new Map();
      for (let start = 0; start < requests.length; start += 12) {
        const group = requests.slice(start, start + 12),
          p = await this.#exchange(
            35,
            [0, ...group.flatMap(([id, col]) => [id, col, 0, 0])],
            (p) => p[0] === 0,
          );
        for (const [id, col] of group) {
          const values = [];
          for (let i = 1; i + 3 < p.length; i += 4)
            if (p[i] === id && p[i + 1] === col) values.push(word(p, i + 2));
          need(
            values.length === 1,
            "AULA returned incomplete or duplicate key data.",
          );
          found.set(id + ":" + col, values[0]);
        }
      }
      return found;
    }
    async #save() {
      await this.#assertProfile();
      const p = await this.#command(2);
      if (!same(p.slice(0, 4), [0, 2, 255, 255])) {
        this.#failed = true;
        throw Error("AULA did not confirm saving to keyboard memory.");
      }
    }
    async #writeRegisters(entries) {
      try {
        await this.#assertProfile();
        for (let i = 0; i < entries.length; i += 12) {
          await this.#assertProfile();
          const group = entries.slice(i, i + 12);
          await this.#exchange(
            35,
            [1, ...group.flatMap(([id, col, v]) => [id, col, v & 255, v >> 8])],
            (p) => p[0] === 1,
          );
        }
        await this.#save();
        const actual = await this.#readRegisters(
          entries.map(([id, col]) => [id, col]),
        );
        if (
          !entries.every(([id, col, v]) => actual.get(id + ":" + col) === v)
        ) {
          this.#failed = true;
          throw Error(
            "AULA settings could not be verified. Reconnect to read the keyboard.",
          );
        }
        for (const [k, v] of actual) this.#registers.set(k, v);
        this.#refreshKeys();
      } catch (e) {
        this.#failed = true;
        throw e;
      }
    }
    inspect(progress) {
      return this.#serial(async () => {
        need(
          !this.#closed && !this.#failed,
          "Reconnect the AULA keyboard to read it again.",
        );
        this.#state = null;
        this.#caps = {};
        try {
          progress?.("Reading AULA model and protocol");
          await this.device.sendReport(0, packet(1, [1, 2, 3, 4, 255, 255]));
          await new Promise((r) => setTimeout(r, 80));
          const version = await this.#command(1);
          need(version.length >= 4, "Incomplete AULA protocol version.");
          const major = version[3] & 15,
            minor = version[2] >> 4,
            patch = version[2] & 15;
          need(
            major === 1 && minor === 0 && patch >= 7 && patch <= 9,
            "This AULA KB2 protocol revision is not verified for editing yet.",
          );
          this.#patch = patch;
          this.firmware = "KB2 " + [major, minor, patch].join(".");
          const named = await this.#command(38),
            nameBytes = named.slice(2),
            end = nameBytes.findIndex((v) => v === 0 || v === 255),
            textBytes = end < 0 ? nameBytes : nameBytes.slice(0, end);
          need(
            textBytes.length > 0 &&
              textBytes.length <= 32 &&
              textBytes.every((v) => v >= 32 && v <= 126) &&
              (end < 0 ||
                nameBytes.slice(end).every((v) => v === 0 || v === 255)),
            "Invalid AULA model response.",
          );
          const name = new TextDecoder()
              .decode(Uint8Array.from(textBytes))
              .trim()
              .replace(/\s+/g, " ")
              .toUpperCase(),
            m = model(name);
          need(
            m && supportsName(name),
            "This USB controller is not a verified AULA WIN model.",
          );
          const count = m[1] === "60" ? 61 : 68,
            rows = [],
            ids = [];
          for (let row = 0; row < 6; row += 2) {
            const p = await this.#exchange(
              43,
              [0, row, row + 1],
              (p) =>
                p.length >= 45 &&
                p[0] === 0 &&
                p[1] === row &&
                p[23] === row + 1,
            );
            rows[row] = p.slice(2, 23);
            rows[row + 1] = p.slice(24, 45);
          }
          for (const row of rows) for (const id of row) if (id) ids.push(id);
          need(
            ids.length === count &&
              new Set(ids).size === count &&
              ids.every((id) => codes.has(id)) &&
              [1, 4, 7, 22, 26, 40, 41, 44].every((id) => ids.includes(id)),
            "Unexpected AULA key matrix. Editing remains disabled.",
          );
          const step = m[2] === "PRO" ? 0.02 : m[2] === "ULTRA" ? 0.001 : 0.01,
            limits = {
              actuation: { min: 0.1, max: 3.4, step },
              rapid: { min: Math.max(0.01, step), max: 3.4, step },
              top: { min: 0, max: 1, step },
              bottom: { min: 0, max: 1, step },
            };
          progress?.("Reading AULA keys and lighting");
          const initialProfile = await this.#command(112);
          this.#registers = await this.#readRegisters(
            ids.flatMap((id) =>
              [0, 1, 4, 8, 20, 21, 22, 23].map((col) => [id, col]),
            ),
          );
          const global = await this.#exchange(
            41,
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
            (p) => p.length >= 9 && p[0] === 0,
          );
          this.#global = {
            actuation: word(global, 3) / 1000,
            top: word(global, 5) / 1000,
            bottom: word(global, 7) / 1000,
          };
          const rawLight = await this.#exchange(
            24,
            Array(44).fill(0),
            (p) => p.length >= (patch >= 9 ? 44 : 43) && p[0] === 0,
          );
          this.#light = rawLight.slice(0, patch >= 9 ? 44 : 43);
          const light = this.#decodeLight(this.#light),
            rate = await this.#command(80),
            profile = await this.#command(112);
          need(
            profile[2] === initialProfile[2],
            "AULA profile changed during reading. Reconnect and try again.",
          );
          this.#state = {
            name: "AULA WIN" + m[1] + " HE " + m[2],
            firmware: this.firmware,
            keys: ids.map((id) => ({ id, code: codes.get(id) })),
            limits,
            lighting: light,
            pollingHz: rates[rate[2]] || null,
            pollingRates: rates.slice(),
            profile: int(profile[2], 0, 3) ? profile[2] : null,
          };
          this.#refreshKeys();
          const keys = this.#state.keys.filter((k) => k.editable);
          this.#caps = {
            act: keys.every(
              (k) =>
                Number.isFinite(k.actuation) &&
                k.actuation >= 0.1 &&
                k.actuation <= 3.4,
            ),
            rapid: keys.every(
              (k) =>
                k.rt &&
                [k.rt.press, k.rt.release].every(
                  (n) => Number.isFinite(n) && n >= 0 && n <= 3.4,
                ),
            ),
            top: keys.every(
              (k) => Number.isFinite(k.top) && k.top >= 0 && k.top <= 1,
            ),
            dead: keys.every(
              (k) =>
                Number.isFinite(k.bottom) && k.bottom >= 0 && k.bottom <= 1,
            ),
            remap: keys.some((k) => k.remappable),
            fn: keys.some((k) => k.remappable),
            rgb: !!light,
            rate: false,
            snap: false,
          };
          if (!keys.length)
            for (const cap of ["act", "rapid", "top", "dead"])
              this.#caps[cap] = false;
          if (this.#state.profile === null) this.#caps = {};
          this.board = Object.freeze({
            name: this.#state.name,
            brand: "AULA",
            layout: m[1] === "60" ? "60" : "65",
            codes: Object.fromEntries(ids.map((id) => [codes.get(id), id])),
            rows: rows
              .filter((row) => row.some(Boolean))
              .map((row) => row.filter(Boolean).map((id) => codes.get(id))),
            writable: false,
          });
          this.readIssue =
            "AULA KB2 settings were read. Polling changes and advanced actions remain in the manufacturer app.";
          return null;
        } catch (e) {
          this.#state = null;
          this.#caps = {};
          this.#failed = true;
          throw e;
        }
      });
    }
    #refreshKeys() {
      if (!this.#state) return;
      for (const k of this.#state.keys) {
        const get = (col) => this.#registers.get(k.id + ":" + col),
          mode = get(8),
          global = mode >> 4 === 0;
        need(int(mode, 0, 255) && mode >> 4 <= 2, "Unknown AULA trigger mode.");
        Object.assign(k, {
          actuation: global ? this.#global.actuation : get(4) / 1000,
          top: global ? this.#global.top : get(22) / 1000,
          bottom: global ? this.#global.bottom : get(23) / 1000,
          rt: {
            enabled: mode >> 4 === 2,
            press: get(20) / 1000,
            release: get(21) / 1000,
          },
          binding: get(0),
          fnBinding: get(1),
          advanced: mode & 15,
          protected: k.id === 1 || int(get(0), 0xf000, 0xf003),
          editable:
            k.id !== 1 &&
            !int(get(0), 0xf000, 0xf003) &&
            [0, 8].includes(mode & 15),
          remappable:
            k.id !== 1 && !int(get(0), 0xf000, 0xf003) && (mode & 15) === 0,
        });
      }
    }
    #decodeLight(p) {
      if (
        !p ||
        !int(p[38], 0, 4) ||
        !int(p[39], 0, 21) ||
        !int(p[40], 0, 4) ||
        !int(p[42], 0, 7) ||
        (this.#patch >= 9 && !int(p[43], 0, 7))
      )
        return null;
      const index = p[39] > 0 && this.#patch >= 9 ? p[43] : p[42],
        at = 5 + 4 * Math.min(index, 6);
      return {
        effect: p[39],
        brightness: p[37] & 1 ? p[38] : 0,
        speed: p[40],
        rgb: [p[at + 2], p[at + 1], p[at]],
        rainbow: index === 7,
        dynamicColor: this.#patch >= 9,
        effects: effects.slice(),
        maxBrightness: 4,
        maxSpeed: 4,
      };
    }
    #key(id) {
      const k = this.#state.keys.find((k) => k.id === id);
      need(k && !k.protected, "Choose an editable AULA key. Fn is protected.");
      return k;
    }
    async #setKeys(ids, patch) {
      need(
        Array.isArray(ids) &&
          ids.length &&
          ids.length <= 68 &&
          new Set(ids).size === ids.length,
        "Choose distinct AULA keys.",
      );
      need(
        patch &&
          Object.keys(patch).length &&
          Object.keys(patch).every((k) =>
            ["actuation", "rt", "top", "bottom"].includes(k),
          ),
        "Invalid AULA key setting.",
      );
      for (const [field, cap] of [
        ["actuation", "act"],
        ["top", "top"],
        ["bottom", "dead"],
      ])
        if (field in patch)
          need(
            this.#caps[cap] && bounded(patch[field], this.#state.limits[field]),
            "AULA " + field + " is outside the supported range.",
          );
      if ("rt" in patch)
        need(
          patch.rt &&
            typeof patch.rt === "object" &&
            !Array.isArray(patch.rt) &&
            Object.keys(patch.rt).length,
          "Invalid Rapid Trigger setting.",
        );
      if (patch.rt) {
        need(
          this.#caps.rapid &&
            Object.keys(patch.rt).every((k) =>
              ["enabled", "press", "release"].includes(k),
            ),
          "Invalid AULA Rapid Trigger setting.",
        );
        if ("enabled" in patch.rt)
          need(
            typeof patch.rt.enabled === "boolean",
            "Choose whether Rapid Trigger is enabled.",
          );
        for (const field of ["press", "release"])
          if (field in patch.rt)
            need(
              bounded(patch.rt[field], this.#state.limits.rapid),
              "Rapid Trigger is outside the supported range.",
            );
      }
      ids.forEach((id) =>
        need(
          [0, 8].includes(this.#key(id).advanced),
          "Remove the advanced action in the AULA app before editing this key.",
        ),
      );
      const fresh = await this.#readRegisters(
        ids.flatMap((id) => [0, 4, 8, 20, 21, 22, 23].map((col) => [id, col])),
      );
      for (const [k, v] of fresh) this.#registers.set(k, v);
      if (ids.some((id) => this.#registers.get(id + ":8") >> 4 === 0)) {
        const g = await this.#exchange(
          41,
          [0, 0, 0, 0, 0, 0, 0, 0, 0],
          (p) => p.length >= 9 && p[0] === 0,
        );
        this.#global = {
          actuation: word(g, 3) / 1000,
          top: word(g, 5) / 1000,
          bottom: word(g, 7) / 1000,
        };
      }
      this.#refreshKeys();
      const entries = [];
      for (const id of ids) {
        const k = this.#key(id);
        need(
          [0, 8].includes(k.advanced),
          "The AULA key changed. Read it again before editing.",
        );
        const next = { ...k, ...patch, rt: { ...k.rt, ...(patch.rt || {}) } };
        for (const [field, col] of [
          ["actuation", 4],
          ["top", 22],
          ["bottom", 23],
        ]) {
          need(
            Number.isFinite(next[field]) &&
              next[field] >= 0 &&
              next[field] <= 3.4,
            "Invalid stored AULA threshold.",
          );
          entries.push([id, col, Math.round(next[field] * 1000)]);
        }
        if (
          next.rt.enabled ||
          patch.rt?.press !== undefined ||
          patch.rt?.release !== undefined
        ) {
          need(
            next.rt.press >= this.#state.limits.rapid.min &&
              next.rt.release >= this.#state.limits.rapid.min &&
              next.rt.press <= 3.4 &&
              next.rt.release <= 3.4,
            "Set both Rapid Trigger sensitivities before enabling it.",
          );
          entries.push(
            [id, 20, Math.round(next.rt.press * 1000)],
            [id, 21, Math.round(next.rt.release * 1000)],
          );
        }
        // Populate inherited global thresholds before selecting per-key mode.
        entries.push([id, 8, (next.rt.enabled ? 32 : 16) | k.advanced]);
      }
      await this.#writeRegisters(entries);
    }
    async #setBinding(id, usage, layer) {
      need(
        this.#caps.remap &&
          [0, 1].includes(layer) &&
          (int(usage, 4, 115) || int(usage, 224, 231)),
        "Choose a standard keyboard assignment and layer.",
      );
      this.#key(id);
      const fresh = await this.#readRegisters([
        [id, 0],
        [id, 8],
      ]);
      for (const [k, v] of fresh) this.#registers.set(k, v);
      this.#refreshKeys();
      need(
        this.#key(id).advanced === 0,
        "Remove the advanced action before remapping this AULA key.",
      );
      await this.#writeRegisters([[id, layer, usage]]);
    }
    async #setLighting(patch) {
      need(
        this.#caps.rgb &&
          patch &&
          Object.keys(patch).length &&
          Object.keys(patch).every((k) =>
            ["effect", "brightness", "speed", "rgb", "rainbow"].includes(k),
          ),
        "Invalid AULA lighting setting.",
      );
      if ("effect" in patch)
        need(int(patch.effect, 0, 20), "Choose a supported AULA effect.");
      for (const field of ["brightness", "speed"])
        if (field in patch)
          need(int(patch[field], 0, 4), "AULA lighting uses levels 0–4.");
      if ("rainbow" in patch)
        need(typeof patch.rainbow === "boolean", "Invalid rainbow setting.");
      if ("rgb" in patch)
        need(
          Array.isArray(patch.rgb) &&
            patch.rgb.length === 3 &&
            patch.rgb.every((v) => int(v, 0, 255)),
          "Choose a valid RGB color.",
        );
      const p = await this.#exchange(
          24,
          Array(44).fill(0),
          (p) => p.length >= this.#light.length && p[0] === 0,
        ),
        old = this.#decodeLight(p);
      need(old, "AULA lighting could not be read.");
      const next = { ...old, ...patch };
      if (this.#patch < 9 && next.effect > 0 && next.effect < 21) {
        need(
          !("rgb" in patch) || same(patch.rgb, old.rgb),
          "This AULA firmware only edits color in Static mode.",
        );
        need(
          !("rainbow" in patch) || patch.rainbow === old.rainbow,
          "This AULA firmware chooses the colors for animated effects.",
        );
      }
      if (next.effect === 21 && ("rgb" in patch || "rainbow" in patch))
        next.effect = 0;
      const out = p.slice(0, this.#light.length);
      out[0] = 1;
      out[37] = (out[37] & ~1) | (next.brightness ? 1 : 0);
      out[38] = next.brightness;
      out[39] = next.effect;
      out[40] = next.speed;
      if ("rgb" in patch || "rainbow" in patch || "effect" in patch) {
        const dynamic = next.effect > 0 && this.#patch >= 9,
          index = next.rainbow && !("rgb" in patch) ? 7 : 0;
        out[42] = dynamic ? 0 : index;
        if (dynamic) out[43] = index;
        if (index === 0)
          out.splice(5, 4, next.rgb[2], next.rgb[1], next.rgb[0], 255);
      }
      try {
        await this.#assertProfile();
        await this.#exchange(24, out, (p) => p[0] === 1);
        await this.#save();
        const check = await this.#exchange(
          24,
          Array(44).fill(0),
          (p) => p.length >= out.length && p[0] === 0,
        );
        if (!same(check.slice(1, out.length), out.slice(1))) {
          this.#failed = true;
          throw Error(
            "AULA lighting could not be verified. Reconnect to read its state.",
          );
        }
        this.#light = check.slice(0, out.length);
        this.#state.lighting = this.#decodeLight(this.#light);
      } catch (e) {
        this.#failed = true;
        throw e;
      }
    }
    async close() {
      this.#closed = true;
      this.device.removeEventListener("inputreport", this.#receive);
      this.#pending?.reject(Error("AULA connection closed."));
      if (this.device.opened) await this.device.close();
    }
  }
  window.AulaPro = Object.freeze({
    filters,
    matches,
    supportsName,
    async open(device) {
      need(
        matches(device),
        "This is not a supported AULA WIN configuration interface.",
      );
      if (!device.opened) await device.open();
      return new WinKB2(device);
    },
  });
})();
