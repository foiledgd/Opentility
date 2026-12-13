const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
const script = fs.readFileSync(
  path.join(
    __dirname,
    __dirname.includes("/desktop/")
      ? "../app/aula-pro.js"
      : "../web/aula-pro.js",
  ),
  "utf8",
);
const rows = [
  [],
  [41, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 45, 46, 42],
  [43, 20, 26, 8, 21, 23, 28, 24, 12, 18, 19, 47, 48, 49],
  [57, 4, 22, 7, 9, 10, 11, 13, 14, 15, 51, 52, 0, 40],
  [225, 0, 29, 27, 6, 25, 5, 17, 16, 54, 55, 56, 229],
  [224, 227, 226, 0, 0, 0, 44, 0, 0, 230, 101, 228, 1],
];
const sum = (p) => (53 + p[0] + p[1] + p[2] + (p[1] ? p[p[1] + 3] : 0)) & 255;
const report = () => ({
  reportId: 0,
  items: [{ reportCount: 64, reportSize: 8 }],
});
function fixture(options = {}) {
  const matrix =
    options.size === 68
      ? [
          [],
          [41, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 45, 46, 42, 73],
          [43, 20, 26, 8, 21, 23, 28, 24, 12, 18, 19, 47, 48, 49, 76],
          [57, 4, 22, 7, 9, 10, 11, 13, 14, 15, 51, 52, 0, 40, 75],
          [225, 0, 29, 27, 6, 25, 5, 17, 16, 54, 55, 56, 229, 82, 78],
          [224, 227, 226, 0, 0, 0, 44, 0, 0, 230, 1, 228, 0, 80, 81, 79],
        ]
      : rows;
  const context = {
    window: {},
    Uint8Array,
    TextDecoder,
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(script, context);
  class Device extends EventTarget {
    vendorId = 0x1ca2;
    productId = 0x1902;
    productName = "Do not trust this";
    opened = false;
    collections = [
      {
        usagePage: 0xffa0,
        usage: 1,
        inputReports: [report()],
        outputReports: [report()],
      },
    ];
    trace = [];
    registers = new Map();
    light = Array(44).fill(0);
    saveCount = 0;
    global = [500, 150, 150];
    profile = 0;
    constructor() {
      super();
      for (const id of matrix.flat().filter(Boolean))
        for (const [c, v] of [
          [0, id === 1 ? 0xf001 : id],
          [1, 1],
          [4, 500],
          [8, 32],
          [20, 150],
          [21, 150],
          [22, 150],
          [23, 150],
        ])
          this.registers.set(id + ":" + c, v);
      for (let i = 0; i < 7; i++)
        this.light.splice(5 + i * 4, 4, 20 + i, 40 + i, 60 + i, 255);
      this.light[37] = 19;
      this.light[38] = 4;
      this.light[39] = 1;
      this.light[40] = 2;
      this.light[42] = 0;
      this.light[43] = 7;
    }
    async open() {
      this.opened = true;
    }
    async close() {
      this.opened = false;
    }
    async sendReport(reportId, bytes) {
      assert.equal(reportId, 0);
      const p = Array.from(bytes);
      assert.equal(p.length, 64);
      assert.equal(p[3], sum(p));
      this.trace.push(p);
      const c = p[2],
        data = p.slice(4, 4 + p[1]);
      if (c === 1) return;
      let out;
      if (c === 0) {
        if (data[0] === 1) out = [0, 1, options.version ?? 9, 1];
        else if (data[0] === 38)
          out = [
            0,
            38,
            ...new TextEncoder().encode(options.name || "WIN 60 HE MAX"),
          ];
        else if (data[0] === 80) out = [0, 80, 3];
        else if (data[0] === 112) out = [0, 112, this.profile];
        else if (data[0] === 2) {
          this.saveCount++;
          out = [0, 2, options.saveFailure ? 0 : 255, 255];
        } else throw Error("Unexpected generic command");
      } else if (c === 43) {
        out = Array(45).fill(0);
        out[1] = data[1];
        out[23] = data[2];
        for (const [row, at] of [
          [data[1], 2],
          [data[2], 24],
        ])
          (matrix[row] || []).forEach((id, i) => (out[at + i] = id));
        if (options.badMatrix && data[1] === 0) out[2] = 250;
      } else if (c === 35) {
        out = [data[0]];
        for (let i = 1; i + 3 < data.length; i += 4) {
          const k = data[i] + ":" + data[i + 1];
          if (data[0] === 1 && !options.dropWrites)
            this.registers.set(k, data[i + 2] | (data[i + 3] << 8));
          const v = this.registers.get(k) ?? 0;
          out.push(data[i], data[i + 1], v & 255, v >> 8);
        }
        if (options.badReadback && this.saveCount) out = out.slice(0, 1);
      } else if (c === 41)
        out = [0, 0, 0, ...this.global.flatMap((v) => [v & 255, v >> 8])];
      else if (c === 24) {
        if (data[0] === 1) this.light = data.slice();
        out = this.light.slice(0, (options.version ?? 9) < 9 ? 43 : 44);
        out[0] = data[0];
      } else throw Error("Unexpected AULA operation " + c);
      if (c === 35 && data[0] === 1 && options.switchAfterWrite)
        this.profile = 1;
      if (c === 35 && data[0] === 0 && options.switchDuringRead)
        this.profile = 1;
      const response = new Uint8Array(64);
      response.set([92, out.length, c | 128, 0]);
      response.set(out, 4);
      response[3] = sum(response);
      if (options.badChecksum) response[3] ^= 1;
      const event = new Event("inputreport");
      Object.defineProperties(event, {
        device: { value: this },
        reportId: { value: 0 },
        data: { value: new DataView(response.buffer) },
      });
      this.dispatchEvent(event);
    }
  }
  const device = new Device();
  return { api: context.window.AulaPro, device };
}
async function connected(options) {
  const f = fixture(options);
  f.source = await f.api.open(f.device);
  await f.source.inspect();
  return f;
}
const writes = (d) =>
  d.trace.filter((p) => (p[2] === 35 || p[2] === 24) && p[4] === 1);
test("WIN KB2 requires exact vendor report shape, never product label", () => {
  const { api, device } = fixture();
  assert.ok(api.matches(device));
  device.vendorId = 0x8089;
  assert.equal(api.matches(device), false);
  device.vendorId = 0x1ca2;
  device.productId = 0x1912;
  assert.equal(api.matches(device), false);
  device.productId = 0x1902;
  device.collections[0].usagePage = 0xffb0;
  assert.equal(api.matches(device), false);
  device.collections[0].usagePage = 0xffa0;
  device.collections[0].outputReports[0].items[0].reportCount = 63;
  assert.equal(api.matches(device), false);
  assert.ok(api.supportsName("AULA WIN68 HE Pro"));
  assert.ok(api.supportsName("WIN 60 HE MAX"));
  assert.ok(api.supportsName("AULA WIN68 HE Ultra"));
  assert.equal(api.supportsName("AULA WIN60 HE Ultra"), false);
  assert.equal(api.supportsName("HERO 68 HE PRO"), false);
});
test("probe is read-only with checked keys, thresholds and capabilities", async () => {
  const f = await connected();
  assert.equal(f.source.board.name, "AULA WIN60 HE MAX");
  assert.equal(f.source.aula.snapshot.keys.length, 61);
  assert.equal(f.source.board.codes.KeyA, 4);
  assert.equal(f.source.aula.snapshot.pollingHz, 1000);
  assert.equal(f.source.aula.snapshot.lighting.rainbow, true);
  assert.equal(f.source.aula.capabilities.rgb, true);
  assert.equal(f.source.aula.capabilities.rate, false);
  assert.equal(writes(f.device).length, 0);
  assert.equal(f.device.saveCount, 0);
  assert.equal(
    f.source.aula.snapshot.keys.find((k) => k.id === 1).editable,
    false,
  );
  assert.ok(
    f.source.board.rows.every((row) => row.every((k) => typeof k === "string")),
  );
  await f.source.close();
});
test("writes selected thresholds, preserves other keys, saves and verifies", async () => {
  const f = await connected();
  await f.source.aula.setKeys([4], {
    actuation: 0.2,
    rt: { enabled: true, press: 0.1, release: 0.2 },
    top: 0.05,
    bottom: 0.1,
  });
  assert.equal(f.device.registers.get("4:4"), 200);
  assert.equal(f.device.registers.get("4:20"), 100);
  assert.equal(f.device.registers.get("7:4"), 500);
  assert.equal(f.device.saveCount, 1);
  assert.equal(
    f.source.aula.snapshot.keys.find((k) => k.id === 4).actuation,
    0.2,
  );
  await f.source.close();
});
test("main and Fn remapping preserve physical IDs and protect Fn", async () => {
  const f = await connected();
  await f.source.aula.setBinding(4, 80, 1);
  assert.equal(f.device.registers.get("4:1"), 80);
  assert.equal(f.device.registers.get("4:0"), 4);
  assert.equal(
    f.source.aula.snapshot.keys.find((k) => k.id === 4).fnBinding,
    80,
  );
  await assert.rejects(f.source.aula.setBinding(1, 4), /Fn/);
  await f.source.close();
});
test("effect color selects literal RGB and preserves unrelated palette and flags", async () => {
  const f = await connected(),
    before = f.device.light.slice();
  await f.source.aula.setLighting({
    rgb: [17, 219, 160],
    effect: 2,
    brightness: 3,
    speed: 4,
  });
  assert.deepEqual(f.device.light.slice(5, 9), [160, 219, 17, 255]);
  assert.deepEqual(f.device.light.slice(9, 33), before.slice(9, 33));
  assert.equal(f.device.light[37], 19);
  assert.equal(f.device.light[43], 0);
  assert.equal(f.source.aula.snapshot.lighting.rainbow, false);
  assert.equal(f.device.saveCount, 1);
  await f.source.close();
});
test("RGB off preserves beast/direction flags and restores brightness", async () => {
  const f = await connected();
  await f.source.aula.setLighting({ brightness: 0 });
  assert.equal(f.device.light[37], 18);
  await f.source.aula.setLighting({ brightness: 4 });
  assert.equal(f.device.light[37], 19);
  await f.source.close();
});
test("invalid selections and limits produce no settings writes", async () => {
  const f = await connected();
  for (const [ids, patch] of [
    [[4], { actuation: 0 }],
    [[1], { actuation: 0.2 }],
    [[4, 4], { actuation: 0.2 }],
    [[4], { rt: { press: 9 } }],
    [[4], { rt: null }],
  ])
    await assert.rejects(f.source.aula.setKeys(ids, patch));
  await assert.rejects(f.source.aula.setLighting({ effect: 99 }));
  assert.equal(writes(f.device).length, 0);
  await f.source.close();
});
test("unknown protocol/model/matrix and corrupt frames cannot enable editing", async () => {
  for (const options of [
    { version: 10 },
    { name: "HERO 68 HE PRO" },
    { badMatrix: true },
    { badChecksum: true },
  ]) {
    const f = fixture(options),
      s = await f.api.open(f.device);
    await assert.rejects(s.inspect());
    assert.equal(writes(f.device).length, 0);
    assert.equal(s.aula.snapshot, null);
    await s.close();
  }
});
test("mismatched or malformed readback and save rejection pause subsequent writes", async () => {
  for (const options of [
    { dropWrites: true },
    { saveFailure: true },
    { badReadback: true },
  ]) {
    const f = await connected(options);
    await assert.rejects(f.source.aula.setKeys([4], { actuation: 0.2 }));
    const n = writes(f.device).length;
    assert.equal(Object.keys(f.source.aula.capabilities).length, 0);
    await assert.rejects(f.source.aula.setLighting({ brightness: 1 }));
    assert.equal(writes(f.device).length, n);
    await f.source.close();
  }
});
test("queued changes serialize whole save/readback operations", async () => {
  const f = await connected();
  await Promise.all([
    f.source.aula.setKeys([4], { actuation: 0.2 }),
    f.source.aula.setKeys([7], { actuation: 0.3 }),
    f.source.aula.setLighting({ brightness: 2 }),
  ]);
  assert.equal(f.device.saveCount, 3);
  assert.equal(f.device.registers.get("4:4"), 200);
  assert.equal(f.device.registers.get("7:4"), 300);
  await f.source.close();
});
test("Check again rereads and global to per-key preserves fresh global thresholds", async () => {
  const f = await connected();
  f.device.registers.set("4:8", 0);
  f.device.global = [600, 200, 100];
  await f.source.inspect();
  assert.equal(
    f.source.aula.snapshot.keys.find((k) => k.id === 4).actuation,
    0.6,
  );
  f.device.global = [700, 250, 50];
  await f.source.aula.setKeys([4], { actuation: 0.2 });
  assert.equal(f.device.registers.get("4:22"), 250);
  assert.equal(f.device.registers.get("4:23"), 50);
  await f.source.close();
});
test("changing onboard profiles stops stale edits before any settings write", async () => {
  const f = await connected();
  f.device.profile = 1;
  await assert.rejects(
    f.source.aula.setKeys([4], { actuation: 0.2 }),
    /profile changed/,
  );
  assert.equal(writes(f.device).length, 0);
  assert.equal(Object.keys(f.source.aula.capabilities).length, 0);
  await f.source.close();
});
test("key settings preserve existing SOCD mode but block DKS/macro edits", async () => {
  const f = await connected();
  f.device.registers.set("4:8", 40);
  await f.source.inspect();
  await f.source.aula.setKeys([4], { actuation: 0.2 });
  assert.equal(f.device.registers.get("4:8"), 40);
  assert.equal(
    f.source.aula.snapshot.keys.find((k) => k.id === 4).remappable,
    false,
  );
  await assert.rejects(f.source.aula.setBinding(4, 80), /advanced/);
  f.device.registers.set("7:8", 33);
  await f.source.inspect();
  assert.equal(
    f.source.aula.snapshot.keys.find((k) => k.id === 7).editable,
    false,
  );
  await assert.rejects(
    f.source.aula.setKeys([7], { actuation: 0.2 }),
    /advanced/,
  );
  await f.source.close();
});
test("custom lighting switches to static for an edited uniform color", async () => {
  const f = await connected();
  f.device.light[39] = 21;
  await f.source.inspect();
  await f.source.aula.setLighting({ rgb: [10, 20, 30] });
  assert.equal(f.device.light[39], 0);
  assert.equal(f.source.aula.snapshot.lighting.effect, 0);
  await f.source.close();
});
test("WIN68 Pro, Max and Ultra use verified 68-key matrices and protocol ranges", async () => {
  for (const [version, edition, step] of [
    [7, "PRO", 0.02],
    [8, "MAX", 0.01],
    [9, "ULTRA", 0.001],
  ]) {
    const f = await connected({
      size: 68,
      name: "WIN 68 HE " + edition,
      version,
    });
    assert.equal(f.source.aula.snapshot.keys.length, 68);
    assert.equal(f.source.aula.snapshot.limits.actuation.step, step);
    assert.equal(f.source.board.codes.ArrowUp, 82);
    await f.source.aula.setKeys([4], { actuation: 0.2 });
    await f.source.aula.setLighting({ effect: 0, rgb: [10, 30, 50] });
    assert.equal(f.device.registers.get("4:4"), 200);
    assert.equal(f.device.light[39], 0);
    assert.equal(f.source.aula.capabilities.rate, false);
    await f.source.close();
  }
});
test("embedded padding cannot turn an unknown model into a supported name", async () => {
  const f = fixture({ name: "WIN 60\x00 HE MAX" }),
    s = await f.api.open(f.device);
  await assert.rejects(s.inspect(), /model response/);
  assert.equal(writes(f.device).length, 0);
  await s.close();
});
test("profile change during inspection does not label a mixed snapshot as usable", async () => {
  const f = fixture({ switchDuringRead: true }),
    s = await f.api.open(f.device);
  await assert.rejects(s.inspect(), /profile changed during reading/);
  assert.equal(s.aula.snapshot, null);
  assert.equal(Object.keys(s.aula.capabilities).length, 0);
  assert.equal(writes(f.device).length, 0);
  await s.close();
});
test("a profile change after the first write stops later register batches and saving", async () => {
  const options = {},
    f = await connected(options);
  options.switchAfterWrite = true;
  await assert.rejects(
    f.source.aula.setKeys([4, 7, 22], { actuation: 0.2 }),
    /profile changed/,
  );
  assert.equal(writes(f.device).length, 1);
  assert.equal(f.device.saveCount, 0);
  assert.equal(Object.keys(f.source.aula.capabilities).length, 0);
  await f.source.close();
});
test("older KB2 exposes effect-managed dynamic colors and permits static color edits", async () => {
  const f = await connected({ version: 7 });
  assert.equal(f.source.aula.snapshot.lighting.dynamicColor, false);
  await assert.rejects(
    f.source.aula.setLighting({ rgb: [10, 20, 30] }),
    /Static mode/,
  );
  assert.equal(writes(f.device).length, 0);
  await f.source.aula.setLighting({ effect: 0, rgb: [10, 20, 30] });
  assert.deepEqual(f.device.light.slice(5, 9), [30, 20, 10, 255]);
  await f.source.close();
});
