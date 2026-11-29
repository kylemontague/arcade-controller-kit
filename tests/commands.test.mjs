import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createCommandChannel } from "../sdk/commands.js";
import {
  createControllerKit,
  createControllerSession,
  createDelimitedDecoder,
  frameNetumAscii,
} from "../sdk/index.js";
const tick = async () => {
  for (let i = 0; i < 16; i++) await Promise.resolve();
};
const bytes = (text) => new TextEncoder().encode(text);
function fixture(options = {}) {
  const scans = [],
    responses = [],
    writes = [],
    events = [];
  const decoder = createDelimitedDecoder({ delimiter: "\r" });
  const c = createCommandChannel({
    supported: true,
    isConnected: () => true,
    disconnect() {},
    onData: (p) => scans.push(...decoder.push(p)),
    onResponse: (r) => responses.push(r),
    onResult: (r) => events.push(r),
    send: async (id, parameters) => writes.push({ id, parameters }),
    ...options,
  });
  return {
    c,
    scans,
    responses,
    writes,
    events,
    push: (data) =>
      c.push({
        bytes: typeof data === "string" ? bytes(data) : data,
        time: 1,
        characteristic: "fff1",
      }),
  };
}
test("captured reply parsers survive every byte split, retain barcodes and suppress late replies", async () => {
  const capture = JSON.parse(
    await readFile(
      new URL("./fixtures/netum-c212-command-more.json", import.meta.url),
      "utf8",
    ),
  );
  const inputs = [
    ["readBattery", "BAT_VOL=3.93V 55%\r", { percent: 55, voltage: 3.93 }],
    [
      "readFirmware",
      "am01NT_RFSBTWDI32himgA_C212\r",
      "am01NT_RFSBTWDI32himgA_C212",
    ],
    [
      "readSleepSetting",
      capture.records.find((x) => x.type === "RX").text,
      { minutes: 3 },
    ],
    ["readModule", "NT212X\r", "NT212X"],
  ];
  for (const [method, text, value] of inputs) {
    for (let split = 0; split <= text.length; split++) {
      const f = fixture();
      const query = f.c.commands[method]();
      await tick();
      f.push("target:1\r");
      f.push(text.slice(0, split));
      f.push(text.slice(split) + "target:2\r");
      assert.deepEqual(await query, value);
      f.push(text);
      assert.deepEqual(f.scans, ["target:1", "target:2"]);
      f.c.destroy();
    }
  }
});
test("command echoes and short controls never pollute following scans; setters validate and serialize", async () => {
  let release;
  const order = [];
  const f = fixture({
    send: async (id) => {
      order.push(id);
      if (id === "volumeLow") await new Promise((r) => (release = r));
    },
  });
  const first = f.c.commands.setVolume("low"),
    second = f.c.commands.triggerScan({ seconds: 3 });
  await tick();
  assert.deepEqual(order, ["volumeLow"]);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(order, ["volumeLow", "triggerScan"]);
  f.push(frameNetumAscii("$BUZZ#B1"));
  f.push(Uint8Array.of(11));
  f.push(Uint8Array.of(11, 13));
  f.push(Uint8Array.of(11, 14, 11));
  f.push("normal\r");
  assert.deepEqual(f.scans, ["normal"]);
  await assert.rejects(
    f.c.commands.setVolume("loud"),
    /mute, low, medium or high/,
  );
  await assert.rejects(f.c.commands.triggerScan({ seconds: 8 }), /1–7/);
  await assert.rejects(f.c.commands.setScanMode("auto"), /held/);
  f.c.destroy();
});
test("query timeouts block further sends until reconnect, and disconnect cancels queued work", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture({ timeoutMs: 100 });
  const result = assert.rejects(
    f.c.commands.readBattery(),
    (e) => e.code === "command-timeout",
  );
  await tick();
  t.mock.timers.tick(100);
  await result;
  f.push("BAT_VOL=3.93V 55%\r");
  assert.deepEqual(f.scans, []);
  await assert.rejects(
    f.c.commands.beep(),
    (e) => e.code === "connection-reset-required",
  );
  assert.equal(f.writes.length, 1);
  f.c.reset();
  const read = assert.rejects(f.c.commands.readFirmware(), /connection ended/);
  const queued = assert.rejects(f.c.commands.beep(), /cancelled/);
  await tick();
  f.c.reset();
  await Promise.all([read, queued]);
  assert.equal(f.writes.length, 2);
  f.c.destroy();
});
test("malformed reserved battery reply errors rather than becoming a game scan", async () => {
  const f = fixture();
  const query = assert.rejects(f.c.commands.readBattery(), /Malformed/);
  await tick();
  f.push("BAT_VOL=3.93V 999%\r");
  await query;
  assert.deepEqual(f.scans, []);
  f.c.destroy();
});
function hardware() {
  const device = new EventTarget(),
    notify = new EventTarget(),
    writes = [];
  notify.uuid = "0000fff1-0000-1000-8000-00805f9b34fb";
  notify.properties = { notify: true };
  notify.startNotifications = async () => {};
  function push(text) {
    const data = typeof text === "string" ? bytes(text) : Uint8Array.from(text);
    notify.value = new DataView(data.buffer);
    notify.dispatchEvent(new Event("characteristicvaluechanged"));
  }
  const write = {
    uuid: "0000fff2-0000-1000-8000-00805f9b34fb",
    properties: { write: true },
    async writeValueWithResponse(b) {
      const text = new TextDecoder().decode(b.slice(3, -3));
      writes.push(text);
      if (text === "$SW#VER") push("am01NT_RFSBTWDI32himgA_C212\r");
      if (text === "%BAT_VOL#") push("BAT_VOL=3.93V 55%\r");
    },
  };
  const service = {
    uuid: "0000fff0-0000-1000-8000-00805f9b34fb",
    getCharacteristics: async () => [notify, write],
  };
  device.id = "command-test";
  device.name = "NT";
  device.gatt = {
    connected: false,
    async connect() {
      this.connected = true;
      return { getPrimaryServices: async () => [service] };
    },
    disconnect() {
      this.connected = false;
      device.dispatchEvent(new Event("gattserverdisconnected"));
    },
  };
  return {
    environment: {
      target: new EventTarget(),
      document: Object.assign(new EventTarget(), {
        hasFocus: () => true,
        hidden: false,
      }),
      bluetooth: { requestDevice: async () => device },
    },
    writes,
    push,
  };
}
test("kit reads real-path telemetry through mocked BLE while preserving gameplay and feedback", async () => {
  const h = hardware();
  const kit = createControllerKit({
    required: ["scanner"],
    optional: [],
    environment: h.environment,
    telemetry: { intervalMs: 300000 },
    scannerDecoder: createDelimitedDecoder({ delimiter: "\r" }),
  });
  let battery;
  kit.on("battery", (e) => (battery = e));
  await kit.connectScanner();
  assert.deepEqual(h.writes, []);
  kit.resume();
  await kit.telemetry.refresh();
  assert.equal(battery.percent, 55);
  assert.equal(
    kit.getState().telemetry.firmware.value,
    "am01NT_RFSBTWDI32himgA_C212",
  );
  assert.deepEqual(kit.readFrame().scans, []);
  h.push("duck\r");
  assert.equal(kit.readFrame().scans[0].value, "duck");
  assert.equal((await kit.feedback.beep()).status, "transport-written");
  assert.equal(kit.getCapabilities().feedback.powerOff, true);
  await kit.destroy();
});
test("session commands snapshot the intended source and reject unassigned targets", async () => {
  const s = createControllerSession({
    simulation: true,
    configuration: {
      version: 1,
      sources: [
        { id: "a", type: "scanner" },
        { id: "b", type: "scanner" },
      ],
      slots: [
        { id: "one", required: ["scanner"], assignments: { scanner: "a" } },
        { id: "two", required: ["scanner"], assignments: {} },
      ],
    },
  });
  await s.connectScanner("a");
  await s.connectScanner("b");
  s.resume();
  const pending = s.commands.beep({ slotId: "one" });
  s.assign("one", { scanner: "b" });
  const result = await pending;
  assert.equal(result.sourceId, "a");
  assert.equal(result.result.status, "simulated");
  await assert.rejects(s.commands.beep({ slotId: "two" }), /no assigned/);
  await s.destroy();
});

test("oversized reserved replies are discarded through their delimiter without leaking a tail scan", async () => {
  const f = fixture();
  const read = assert.rejects(f.c.commands.readBattery(), /Oversized/);
  await tick();
  f.push("BAT_VOL=" + "9".repeat(1100) + "\rnext\r");
  await read;
  assert.deepEqual(f.scans, ["next"]);
  f.c.destroy();
});

test("captured 0.8 API responses never become scans or corrupt interleaved complete barcodes", async () => {
  const evidence = JSON.parse(
    await readFile(
      new URL("./fixtures/netum-c212-api-v08.json", import.meta.url),
      "utf8",
    ),
  );
  const f = fixture();
  const expected = [];
  evidence.rawPackets.forEach((packet, i) => {
    f.push(Uint8Array.from(packet));
    const barcode = `target:${i}`;
    expected.push(barcode);
    f.push(barcode + "\r");
  });
  assert.deepEqual(f.scans, expected);
  assert.equal(f.responses.filter((r) => r.kind === "battery").length, 4);
  assert.equal(f.responses.filter((r) => r.kind === "firmware").length, 1);
  f.c.destroy();
});

test("scanner-only focus loss leaves scans and five-minute polling active; manual reads work during pause", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = hardware();
  const kit = createControllerKit({
    required: ["scanner"],
    optional: [],
    environment: h.environment,
    telemetry: { intervalMs: 300000 },
    scannerDecoder: createDelimitedDecoder({ delimiter: "\r" }),
  });
  await kit.connectScanner();
  kit.resume();
  kit.telemetry.start();
  await kit.telemetry.refresh();
  assert.equal(h.writes.filter((v) => v === "%BAT_VOL#").length, 1);
  h.environment.target.dispatchEvent(new Event("blur"));
  assert.equal(kit.getState().paused, false);
  t.mock.timers.tick(300000);
  await tick();
  assert.equal(h.writes.filter((v) => v === "%BAT_VOL#").length, 2);
  h.push("still-scanning\r");
  assert.equal(kit.readFrame().scans[0].value, "still-scanning");
  kit.pause();
  t.mock.timers.tick(300000);
  await tick();
  assert.equal(h.writes.filter((v) => v === "%BAT_VOL#").length, 2);
  await kit.telemetry.refresh();
  assert.equal(h.writes.filter((v) => v === "%BAT_VOL#").length, 3);
  await kit.destroy();
});
test("an enabled keyboard pedal still pauses its kit on genuine focus loss", async () => {
  const h = hardware();
  const kit = createControllerKit({ environment: h.environment });
  await kit.connectScanner();
  kit.resume();
  h.environment.target.dispatchEvent(new Event("blur"));
  assert.equal(kit.getState().paused, true);
  await kit.destroy();
});

test("physical BLE path strips a captured SSI start before decoding its following barcode", async () => {
  const h = hardware();
  const kit = createControllerKit({
    required: ["scanner"],
    optional: [],
    environment: h.environment,
    scannerDecoder: createDelimitedDecoder({ delimiter: "\r" }),
  });
  await kit.connectScanner();
  kit.resume();
  let starts = 0;
  kit.on("scanstart", () => starts++);
  h.push(Uint8Array.from([5, 246, 0]));
  h.push(
    Uint8Array.from([0, 2, 255, 3, ...new TextEncoder().encode("target\r")]),
  );
  assert.equal(starts, 1);
  assert.equal(kit.getState().scanner.scanStartObserved, true);
  assert.equal(kit.readFrame().scans[0].value, "target");
  await kit.destroy();
});

test("mute uses the exact earlier captured SDK frame without claiming acoustic confirmation", async () => {
  const capture = JSON.parse(
    await readFile(
      new URL("./fixtures/netum-c212-command-settings.json", import.meta.url),
      "utf8",
    ),
  );
  const sent = [];
  const f = fixture({
    send: async (id, parameters) => sent.push({ id, parameters }),
  });
  const result = await f.c.commands.setVolume("mute");
  assert.equal(sent[0].id, "volumeMute");
  assert.equal(result.effectConfirmed, false);
  const mute = capture.transactions.find((x) => x.command === "volumeMute");
  assert.equal(
    Buffer.from(frameNetumAscii("$BUZZ#0")).toString("hex"),
    mute.txHex.replaceAll(" ", ""),
  );
  f.c.destroy();
});
test("browser-scoped identity survives permitted-device reconnect and firmware is readable before slot assignment", async () => {
  const h = hardware(),
    selected = await h.environment.bluetooth.requestDevice();
  const kit = createControllerKit({
    required: ["scanner"],
    optional: [],
    environment: h.environment,
    scannerDecoder: createDelimitedDecoder({ delimiter: "\r" }),
  });
  await kit.connectScanner();
  assert.deepEqual(kit.getScannerIdentity(), {
    transport: "ble",
    scope: "browser-origin",
    id: "command-test",
    name: "NT",
  });
  await kit.destroy();
  assert.equal(kit.getScannerIdentity(), null);
  h.environment.bluetooth.getDevices = async () => [selected];
  h.environment.bluetooth.requestDevice = async () => {
    throw new Error("Should reconnect without chooser");
  };
  const session = createControllerSession({
    environment: h.environment,
    configuration: {
      version: 1,
      sources: [{ id: "scan", type: "scanner" }],
      slots: [{ id: "one", required: ["scanner"], assignments: {} }],
    },
  });
  try {
    await session.connectScanner("scan", { deviceId: "command-test" });
    assert.equal(session.getScannerIdentity("scan").id, "command-test");
    assert.equal(
      await session.readScannerFirmware("scan"),
      "am01NT_RFSBTWDI32himgA_C212",
    );
    assert.deepEqual(session.getState().slots.one.assignments, {});
  } finally {
    await session.destroy();
  }
});
