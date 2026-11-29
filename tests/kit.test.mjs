import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createControllerKit,
  createDelimitedDecoder,
  NETUM,
} from "../sdk/index.js";
const simulated = (options = {}) =>
  createControllerKit({ simulation: true, ...options });
test("frame queue drains once; events broadcast without consuming; snapshots do not mutate state", async () => {
  const kit = simulated();
  await kit.connectScanner();
  assert.equal(kit.getState().ready, false);
  kit.resume();
  assert.equal(kit.getState().ready, true);
  const received = [];
  const off = kit.on("scan", (e) => received.push(e));
  kit.simulation.scan("duck:1");
  kit.simulation.scan("duck:1");
  assert.equal(received.length, 2);
  const frame = kit.readFrame();
  assert.equal(frame.scans.length, 2);
  assert.equal(kit.readFrame().scans.length, 0);
  assert.equal(Object.isFrozen(frame.scans[0]), true);
  const copy = kit.getState();
  copy.pedal.pressed = true;
  assert.equal(kit.getState().pedal.pressed, false);
  off();
  kit.simulation.scan("duck:2");
  assert.equal(received.length, 2);
  assert.equal(kit.readFrame().scans[0].value, "duck:2");
  kit.destroy();
});
test("duplicate window measures from last accepted matching value, queue is bounded", async () => {
  let now = 0;
  const kit = simulated({
    filtering: { scanDuplicateWindowMs: 100, maxQueuedScans: 2 },
    now: () => now,
  });
  await kit.connectScanner();
  kit.resume();
  let overflow;
  kit.on("overflow", (e) => (overflow = e));
  kit.simulation.scan("A");
  now = 99;
  kit.simulation.scan("A");
  kit.simulation.scan("B");
  now = 100;
  kit.simulation.scan("A");
  assert.deepEqual(
    kit.readFrame().scans.map((s) => s.value),
    ["B", "A"],
  );
  assert.equal(overflow.droppedScans, 1);
  kit.pause();
  kit.resume();
  kit.simulation.scan("A");
  assert.equal(kit.readFrame().scans.length, 1);
  kit.destroy();
});
test("press debounce cancels brief press, release/reset are immediate; destroy clears timers", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const kit = simulated({
    required: ["pedal"],
    optional: [],
    filtering: { pedalPressDebounceMs: 25 },
  });
  kit.resume();
  kit.simulation.setPedalPressed(true);
  assert.equal(kit.getState().pedal.pressed, false);
  t.mock.timers.tick(10);
  kit.simulation.setPedalPressed(false);
  t.mock.timers.tick(30);
  assert.equal(kit.getState().pedal.pressed, false);
  kit.simulation.setPedalPressed(true);
  t.mock.timers.tick(25);
  assert.equal(kit.getState().pedal.pressed, true);
  kit.simulation.setPedalPressed(false);
  assert.equal(kit.getState().pedal.pressed, false);
  kit.simulation.setPedalPressed(true);
  kit.pause();
  t.mock.timers.tick(30);
  assert.equal(kit.getState().pedal.pressed, false);
  kit.resume();
  kit.simulation.setPedalPressed(true);
  kit.destroy();
  t.mock.timers.tick(30);
  assert.equal(kit.getState().destroyed, true);
  assert.throws(() => kit.resume(), /destroyed/);
});
test("pause discards backlog, blocks scans and resume rearms", async () => {
  const kit = simulated();
  await kit.connectScanner();
  kit.resume();
  kit.simulation.scan("before");
  kit.simulation.setPedalPressed(true);
  kit.pause();
  kit.simulation.scan("during");
  assert.equal(kit.readFrame().scans.length, 0);
  assert.equal(kit.getState().pedal.pressed, false);
  kit.resume();
  assert.equal(kit.getState().ready, true);
  kit.simulation.scan("after");
  assert.equal(kit.readFrame().scans[0].value, "after");
  kit.destroy();
});
test("delimiter decoder handles split UTF-8 and delimiters, coalesced frames, limits and reset", () => {
  const decoder = createDelimitedDecoder({ maxBufferLength: 8 });
  const bytes = new TextEncoder().encode("é\r\nx\r\n");
  assert.deepEqual(decoder.push({ bytes: bytes.slice(0, 1) }), []);
  assert.deepEqual(decoder.push({ bytes: bytes.slice(1, 4) }), ["é"]);
  assert.deepEqual(decoder.push({ bytes: bytes.slice(4) }), ["x"]);
  decoder.push({ bytes: new TextEncoder().encode("partial") });
  decoder.reset();
  assert.deepEqual(
    decoder.push({ bytes: new TextEncoder().encode("fresh\r\n") }),
    ["fresh"],
  );
  assert.throws(
    () => decoder.push({ bytes: new TextEncoder().encode("123456789") }),
    /limit/,
  );
  assert.deepEqual(
    decoder.push({ bytes: new TextEncoder().encode("ok\r\n") }),
    ["ok"],
  );
  assert.throws(() => decoder.push({ bytes: new Uint8Array([255]) }));
  assert.throws(() => createDelimitedDecoder({ delimiter: "" }));
});
function bleEnvironment() {
  const target = new EventTarget(),
    document = new EventTarget();
  document.hasFocus = () => true;
  document.hidden = false;
  const c = new EventTarget();
  c.uuid = NETUM.notify;
  c.properties = { notify: true };
  c.startNotifications = async () => {};
  c.stopNotifications = async () => {};
  const device = new EventTarget();
  device.gatt = {
    connected: false,
    connect: async () => {
      device.gatt.connected = true;
      return {
        getPrimaryServices: async () => [
          { uuid: NETUM.service, getCharacteristics: async () => [c] },
        ],
      };
    },
    disconnect: () => {
      device.gatt.connected = false;
    },
  };
  return {
    target,
    document,
    bluetooth: { requestDevice: async () => device },
    packet(text) {
      const bytes = new TextEncoder().encode(text);
      c.value = new DataView(bytes.buffer);
      c.dispatchEvent(new Event("characteristicvaluechanged"));
    },
  };
}
test("real facade requires decoder for scanner readiness and never assumes packet boundaries", async () => {
  const env = bleEnvironment(),
    kit = createControllerKit({
      required: ["scanner"],
      optional: [],
      environment: env,
    });
  await kit.connectScanner();
  kit.resume();
  env.packet("a\r\n");
  assert.equal(kit.readFrame().scans.length, 0);
  assert.equal(kit.getState().ready, false);
  assert.equal(kit.getCapabilities().scanner.triggerPress, false);
  kit.destroy();
  const decoded = createControllerKit({
    required: ["scanner"],
    optional: [],
    environment: env,
    scannerDecoder: createDelimitedDecoder(),
  });
  await decoded.connectScanner();
  decoded.resume();
  assert.equal(decoded.getState().ready, true);
  decoded.on("rawdata", (p) => p.bytes.fill(0));
  env.packet("tar");
  env.packet("get\r\n");
  assert.equal(decoded.readFrame().scans[0].value, "target");
  env.packet("stale");
  decoded.pause();
  decoded.resume();
  env.packet("new\r\n");
  assert.equal(decoded.readFrame().scans[0].value, "new");
  env.target.dispatchEvent(new Event("blur"));
  assert.equal(decoded.getState().paused, false);
  assert.equal(decoded.getState().ready, true);
  decoded.destroy();
});
test("invalid options fail early", () => {
  assert.throws(() =>
    simulated({ required: ["scanner"], optional: ["scanner"] }),
  );
  assert.throws(() => simulated({ filtering: { pedalPressDebounceMs: -1 } }));
  assert.throws(() => simulated({ filtering: { maxQueuedScans: 0 } }));
  assert.throws(() =>
    simulated({
      scannerDecoder: {
        push() {
          return [];
        },
      },
    }),
  );
});
test("event delivery broadcasts without building a frame backlog", async () => {
  const kit = simulated({
    delivery: "events",
    required: ["scanner"],
    optional: [],
    filtering: { maxQueuedScans: 1 },
  });
  await kit.connectScanner();
  kit.resume();
  let scans = 0,
    overflows = 0;
  kit.on("scan", () => scans++);
  kit.on("overflow", () => overflows++);
  for (let i = 0; i < 200; i++) kit.simulation.scan("A");
  assert.equal(scans, 200);
  assert.equal(overflows, 0);
  assert.equal(kit.getState().queuedScans, 0);
  assert.equal(kit.readFrame().scans.length, 0);
  kit.destroy();
});
