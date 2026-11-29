import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createNetumStreamRouter,
  createDelimitedDecoder,
  createControllerKit,
  createControllerSession,
  createScanAttempts,
  frameNetumAscii,
} from "../sdk/index.js";
const event = [5, 246, 0, 0, 2, 255, 3],
  encode = (s) => new TextEncoder().encode(s);
const evidence = JSON.parse(
  await readFile(
    new URL("./fixtures/netum-c212-trigger-events.json", import.meta.url),
    "utf8",
  ),
);
test("real capture yields 17 starts and ten clean barcodes under arbitrary packet boundaries", () => {
  const stream = Uint8Array.from(
    evidence.records
      .filter((r) => r.kind === "RX")
      .flatMap((r) => r.data.bytes),
  );
  for (const size of [1, 2, 6, 7, 31, stream.length]) {
    const decoder = createDelimitedDecoder({ delimiter: "\r" }),
      scans = [],
      starts = [];
    const router = createNetumStreamRouter({
      onData: (p) => scans.push(...decoder.push(p)),
      onFrame() {},
      onScanStart: (p) => starts.push(p),
    });
    for (let i = 0; i < stream.length; i += size)
      router.push({ bytes: stream.slice(i, i + size) });
    assert.equal(starts.length, 17);
    assert.deepEqual(scans, Array(10).fill("TRIGTEST:SUCCESS"));
  }
});
test("SSI start and framed command echo can coalesce without interpreting payload bytes as starts", () => {
  const decoder = createDelimitedDecoder({ delimiter: "\r" }),
    scans = [],
    order = [];
  const router = createNetumStreamRouter({
    onData: (p) => scans.push(...decoder.push(p)),
    onFrame: () => order.push("frame"),
    onScanStart: () => order.push("start"),
  });
  router.push({
    bytes: Uint8Array.from([
      ...event,
      ...frameNetumAscii("$BUZZ#B1"),
      ...event,
      ...encode("target\r"),
    ]),
  });
  assert.deepEqual(order, ["start", "frame", "start"]);
  assert.deepEqual(scans, ["target"]);
  router.push({ bytes: Uint8Array.from(event.slice(0, 4)) });
  router.reset();
  router.push({ bytes: encode("fresh\r") });
  assert.deepEqual(scans, ["target", "fresh"]);
});
async function simulatedKit() {
  const k = createControllerKit({ simulation: true, optional: [] });
  await k.connectScanner();
  k.resume();
  return k;
}
test("core exposes start events independently and does not invent release or failure", async () => {
  const k = await simulatedKit();
  const starts = [];
  k.on("scanstart", (e) => starts.push(e));
  k.simulation.scanStart();
  k.simulation.scan("hit");
  assert.equal(starts.length, 1);
  assert.equal(k.readFrame().scans.length, 1);
  assert.equal(k.getCapabilities().scanner.scanStart, true);
  assert.equal(k.getCapabilities().scanner.triggerPress, false);
  assert.equal(k.getCapabilities().scanner.missedShots, false);
  k.pause();
  k.simulation.scanStart();
  assert.equal(starts.length, 1);
  await k.disconnectScanner();
  assert.equal(k.getState().scanner.scanStartObserved, false);
  await k.destroy();
});
test("optional association helper resolves decoded, timed out, overlapping and cancelled attempts", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const k = await simulatedKit(),
    helper = createScanAttempts(k, { timeoutMs: 1000 }),
    results = [],
    unassociated = [];
  helper.on("result", (r) => results.push(r));
  helper.on("unassociatedscan", (r) => unassociated.push(r));
  k.simulation.scanStart();
  k.simulation.scan("first");
  assert.equal(results[0].outcome, "decoded");
  k.simulation.scanStart();
  t.mock.timers.tick(1000);
  assert.equal(results[1].outcome, "no-scan-observed");
  k.simulation.scanStart();
  k.simulation.scanStart();
  k.simulation.scan("uncertain");
  assert.equal(unassociated[0].reason, "ambiguous");
  t.mock.timers.tick(1000);
  assert.deepEqual(
    results.slice(2).map((r) => r.outcome),
    ["ambiguous", "ambiguous"],
  );
  k.simulation.scanStart();
  k.pause();
  assert.equal(results.at(-1).outcome, "cancelled");
  helper.destroy();
  await k.destroy();
});
test("sessions expose unassigned source diagnostics but route runtime starts only to assigned scanner slots", async () => {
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
      ],
    },
  });
  await s.connectScanner("a");
  await s.connectScanner("b");
  s.resume();
  const starts = [],
    diagnostic = [];
  s.on("scanstart", (e) => starts.push(e));
  s.on("sourcescanstart", (e) => diagnostic.push(e));
  s.simulateScanStart("b");
  s.simulateScanStart("a");
  assert.equal(starts.length, 1);
  assert.equal(starts[0].slotId, "one");
  assert.equal(starts[0].sourceId, "a");
  assert.equal(diagnostic.length, 2);
  await s.destroy();
});
