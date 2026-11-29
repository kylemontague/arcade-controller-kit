import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createControllerSession,
  createControllerKit,
  createCoverShooterInput,
  DEFAULT_PROFILE,
  validateSessionConfiguration,
  saveSessionConfiguration,
  loadSessionConfiguration,
  frameNetumAscii,
} from "../sdk/index.js";
export function configuration() {
  const profile = structuredClone(DEFAULT_PROFILE);
  profile.pedal.pressCode = "KeyN";
  profile.pedal.releaseCode = "KeyM";
  return {
    version: 1,
    sources: [
      { id: "scanA", type: "scanner" },
      { id: "pedalA", type: "pedal" },
      { id: "scanB", type: "scanner" },
      { id: "pedalB", type: "pedal", profile },
    ],
    slots: [
      { id: "one", required: ["scanner", "pedal"], assignments: {} },
      { id: "two", required: ["scanner", "pedal"], assignments: {} },
    ],
  };
}
async function session(options = {}) {
  const s = createControllerSession({
    configuration: configuration(),
    simulation: true,
    ...options,
  });
  await s.connectScanner("scanA");
  await s.connectScanner("scanB");
  s.resume();
  return s;
}
function enroll(s, slot, scanner, pedal, token) {
  s.join.start(slot, { token });
  s.simulateScan(scanner, token);
  s.simulatePedal(pedal, true);
  s.simulatePedal(pedal, false);
  s.simulateScan(scanner, token);
  s.simulatePedal(pedal, true);
  s.simulatePedal(pedal, false);
}
test("two-pass enrollment consumes joins, assigns separate sources and scopes scans", async () => {
  const s = await session({
    filtering: {
      scanA: { scanDuplicateWindowMs: 10000 },
      scanB: { scanDuplicateWindowMs: 10000 },
    },
  });
  enroll(s, "one", "scanA", "pedalA", "CKJOIN:one");
  enroll(s, "two", "scanB", "pedalB", "CKJOIN:two");
  assert.equal(s.join.getState(), null);
  assert.equal(s.getState().slots.one.ready, true);
  assert.equal(s.readFrame().scans.length, 0);
  s.simulateScan("scanA", "duck");
  s.simulateScan("scanA", "duck");
  s.simulateScan("scanB", "duck");
  const scans = s.readFrame().scans;
  assert.deepEqual(
    scans.map((e) => [e.slotId, e.sourceId]),
    [
      ["one", "scanA"],
      ["two", "scanB"],
    ],
  );
  assert.equal(s.readFrame().scans.length, 0);
  s.simulatePedal("pedalB", true);
  assert.equal(s.getState().slots.one.pedal.pressed, false);
  assert.equal(s.getState().slots.two.pedal.pressed, true);
  s.destroy();
});
test("unassigned inputs do not reach gameplay and ambiguity does not assign", async () => {
  const s = await session();
  let scans = 0;
  s.on("scan", () => scans++);
  s.simulateScan("scanA", "unassigned");
  assert.equal(scans, 0);
  s.join.start("one", { token: "CKJOIN:ambiguous" });
  s.simulateScan("scanA", "CKJOIN:ambiguous");
  s.simulateScan("scanB", "CKJOIN:ambiguous");
  assert.equal(s.join.getState(), null);
  assert.deepEqual(s.getState().slots.one.assignments, {});
  s.join.start("one", { token: "CKJOIN:pedals" });
  s.simulateScan("scanA", "CKJOIN:pedals");
  s.simulatePedal("pedalA", true);
  s.simulatePedal("pedalB", true);
  assert.equal(s.join.getState(), null);
  assert.equal(s.getState().slots.one.ready, false);
  s.destroy();
});
test("configuration round trip and exclusive assignment validate every pedal key", async () => {
  const config = configuration();
  assert.throws(
    () =>
      validateSessionConfiguration({
        ...config,
        sources: config.sources.map((s) =>
          s.id === "pedalB" ? { ...s, profile: DEFAULT_PROFILE } : s,
        ),
      }),
    /shared/,
  );
  const store = new Map(),
    storage = {
      getItem: (k) => store.get(k),
      setItem: (k, v) => store.set(k, v),
    };
  saveSessionConfiguration(config, storage);
  assert.equal(loadSessionConfiguration(storage).slots.length, 2);
  const s = await session();
  s.assign("one", { scanner: "scanA", pedal: "pedalA" });
  assert.throws(() => s.assign("two", { scanner: "scanA" }), /already used/);
  assert.throws(() => s.assign("two", { scanner: "pedalB" }), /wrong type/);
  s.unassign("one");
  assert.equal(s.getState().slots.one.ready, false);
  s.destroy();
});
test("cover helper gates at scan time, underlying stream stays ungated", async () => {
  const s = await session({ delivery: "events" });
  s.assign("one", { scanner: "scanA", pedal: "pedalA" });
  const helper = createCoverShooterInput(s);
  let scans = 0;
  s.on("scan", () => scans++);
  s.simulateScan("scanA", "covered");
  s.simulatePedal("pedalA", true);
  s.simulateScan("scanA", "exposed");
  s.simulatePedal("pedalA", false);
  assert.equal(scans, 2);
  assert.deepEqual(
    helper.readFrame().targets.map((e) => e.value),
    ["exposed"],
  );
  assert.equal(helper.isExposed("one"), false);
  s.simulatePedal("pedalA", true);
  s.simulateScan("scanA", "pending");
  s.pause();
  assert.equal(helper.readFrame().targets.length, 0);
  helper.destroy();
  s.destroy();
});
test("simulated feedback is targeted and opt-in shutdown reports results", async () => {
  const s = await session();
  s.assign("one", { scanner: "scanA", pedal: "pedalA" });
  s.assign("two", { scanner: "scanB", pedal: "pedalB" });
  let event;
  s.on("feedback", (e) => (event = e));
  const result = await s.feedback.beep({ slotId: "two" });
  assert.equal(result.status, "simulated");
  assert.equal(result.effectConfirmed, false);
  assert.equal(event.sourceId, "scanB");
  await s.feedback.powerOff({ slotId: "two" });
  assert.equal(s.getState().slots.one.ready, true);
  assert.equal(s.getState().slots.two.ready, false);
  const results = await s.shutdown({ powerOffScanners: true });
  assert.equal(
    results.find((r) => r.sourceId === "scanA").scanner.status,
    "simulated",
  );
  assert.equal(
    results.find((r) => r.sourceId === "scanB").scanner.status,
    "failed",
  );
  assert.equal(s.getState().destroyed, true);
});
test("join timeout/cancel and disconnect never commit partial assignments", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = await session();
  s.join.start("one", { token: "CKJOIN:timeout", timeoutMs: 100 });
  t.mock.timers.tick(100);
  assert.equal(s.join.getState(), null);
  s.join.start("one", { token: "CKJOIN:disconnect" });
  s.simulateScan("scanA", "CKJOIN:disconnect");
  s.disconnectScanner("scanA");
  assert.equal(s.join.getState(), null);
  assert.deepEqual(s.getState().slots.one.assignments, {});
  s.destroy();
});
test("real feedback rejects without writing and ASCII framing matches weighted checksum", async () => {
  const target = new EventTarget(),
    document = new EventTarget();
  document.hasFocus = () => true;
  const kit = createControllerKit({
    required: [],
    optional: [],
    environment: { target, document },
  });
  assert.equal(kit.getCapabilities().feedback.beep, false);
  await assert.rejects(
    kit.feedback.powerOff(),
    (e) => e.code === "unsupported-command",
  );
  kit.destroy();
  const bytes = frameNetumAscii("$POWER#OFF");
  assert.equal(bytes[0], 2);
  assert.equal(bytes[1], 14);
  assert.equal(bytes.at(-1), 3);
  let sum = 0;
  for (let i = 1; i < bytes.length - 3; i++)
    sum += bytes[i] * (bytes.length - 3 - i);
  assert.equal((sum + (bytes.at(-3) << 8) + bytes.at(-2)) & 65535, 0);
  assert.throws(() => frameNetumAscii("é"));
});
test("claiming the same BLE device twice is rejected without disconnecting its owner", async () => {
  const { NetumBleAdapter } = await import("../sdk/index.js");
  const device = new EventTarget();
  device.id = "same-browser-device";
  device.gatt = {
    connected: false,
    connect: async () => {
      device.gatt.connected = true;
      return { getPrimaryServices: async () => [] };
    },
    disconnect: () => {
      device.gatt.connected = false;
    },
  };
  const environment = { bluetooth: { requestDevice: async () => device } },
    a = new NetumBleAdapter(DEFAULT_PROFILE.scanner, environment),
    b = new NetumBleAdapter(DEFAULT_PROFILE.scanner, environment);
  await a.connect();
  await assert.rejects(b.connect(), /another source/);
  assert.equal(device.gatt.connected, true);
  a.disconnect();
  await b.connect();
  assert.equal(device.gatt.connected, true);
  a.destroy();
  b.destroy();
});
test("invalid join tokens leave enrollment state clean", async () => {
  const s = await session();
  assert.throws(() => s.join.start("one", { token: 123 }));
  assert.equal(s.join.getState(), null);
  s.destroy();
});
test("pause delivers released resets to assigned event-only consumers", async () => {
  const s = await session({ delivery: "events" });
  s.assign("one", { scanner: "scanA", pedal: "pedalA" });
  let last;
  s.on("pedalchange", (e) => (last = e));
  s.simulatePedal("pedalA", true);
  assert.equal(last.pressed, true);
  s.pause();
  assert.equal(last.pressed, false);
  assert.equal(last.reset, true);
  assert.equal(last.slotId, "one");
  s.destroy();
});
