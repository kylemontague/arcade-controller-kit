import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createControllerSession,
  createScannerVerification,
} from "../sdk/index.js";
async function setup() {
  const session = createControllerSession({
    simulation: true,
    delivery: "events",
    configuration: {
      version: 1,
      sources: [
        { id: "a", type: "scanner" },
        { id: "b", type: "scanner" },
      ],
      slots: [{ id: "one", required: ["scanner"], assignments: {} }],
    },
  });
  await session.connectScanner("a");
  await session.connectScanner("b");
  session.resume();
  return session;
}
test("first-use tutorial checks hold-fire, a real target and one empty cycle without routing setup into gameplay", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = await setup();
  let gameplay = 0;
  s.on("scan", () => gameplay++);
  const check = createScannerVerification(s, {
      sourceId: "a",
      token: "CHECK1",
    }),
    evidence = [];
  check.on("complete", (e) => evidence.push(e));
  try {
    check.start();
    assert.equal(check.getState().phase, "quiet");
    t.mock.timers.tick(1000);
    assert.equal(check.getState().phase, "target");
    s.simulateScanStart("b");
    s.simulateScan("b", "CHECK1");
    assert.equal(check.getState().targetStarts, 0);
    s.simulateScanStart("a");
    s.simulateScan("a", "CHECK1");
    assert.equal(check.getState().phase, "clear");
    s.simulateScanStart("a");
    t.mock.timers.tick(800);
    assert.equal(evidence.length, 1);
    assert.equal(evidence[0].attemptEvents, 2);
    assert.equal(evidence[0].targetScans, 1);
    assert.equal(evidence[0].simulated, true);
    assert.equal(gameplay, 0);
  } finally {
    check.destroy();
    await s.destroy();
  }
});
test("returning-controller check still needs fresh start plus matching decode, then finishes without five empty pulls", async () => {
  const s = await setup(),
    check = createScannerVerification(s, {
      sourceId: "a",
      token: "CHECK2",
      quick: true,
    });
  let done = 0;
  check.on("complete", () => done++);
  try {
    check.start();
    assert.equal(check.getState().phase, "target");
    s.simulateScanStart("a");
    assert.equal(done, 0);
    s.simulateScan("a", "CHECK2");
    assert.equal(done, 1);
    assert.equal(check.getState().phase, "complete");
  } finally {
    check.destroy();
    await s.destroy();
  }
});
test("missing reporting, unsolicited cycles and wrong codes cannot become successful verification", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const failure of [
    "missing-start",
    "idle-events",
    "multiple-starts",
    "unexpected-scan",
  ]) {
    const s = await setup(),
      check = createScannerVerification(s, {
        sourceId: "a",
        token: "CHECK3",
        quick: failure !== "idle-events",
      });
    try {
      check.start();
      if (failure === "missing-start") {
        s.simulateScan("a", "CHECK3");
        t.mock.timers.tick(350);
      }
      if (failure === "idle-events") s.simulateScanStart("a");
      if (failure === "multiple-starts") {
        s.simulateScanStart("a");
        s.simulateScanStart("a");
      }
      if (failure === "unexpected-scan") s.simulateScan("a", "OTHER");
      assert.equal(check.getState().phase, "failed");
      assert.equal(check.getState().reason, failure);
    } finally {
      check.destroy();
      await s.destroy();
    }
  }
});
test("blank target is a no-decode check, not merely an invalid payload; pause and destruction cancel timers", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = await setup(),
    check = createScannerVerification(s, { sourceId: "a", token: "CHECK4" });
  let done = 0;
  check.on("complete", () => done++);
  try {
    check.start();
    t.mock.timers.tick(1000);
    s.simulateScanStart("a");
    s.simulateScan("a", "CHECK4");
    s.simulateScanStart("a");
    s.simulateScan("a", "ANY-CODE");
    assert.equal(check.getState().phase, "failed");
    assert.equal(check.getState().reason, "unexpected-scan");
    t.mock.timers.tick(20000);
    assert.equal(done, 0);
  } finally {
    check.destroy();
    await s.destroy();
  }
  const s2 = await setup(),
    c2 = createScannerVerification(s2, {
      sourceId: "a",
      token: "CHECK5",
      quick: true,
    });
  c2.start();
  s2.pause();
  assert.equal(c2.getState().reason, "interrupted");
  c2.destroy();
  t.mock.timers.tick(20000);
  assert.equal(c2.getState().phase, "destroyed");
  await s2.destroy();
});
test("decoded-only scanners can use the same SDK tutorial without invented start evidence", async () => {
  const s = await setup(),
    check = createScannerVerification(s, {
      sourceId: "a",
      token: "CHECK6",
      requireScanStart: false,
    });
  let evidence;
  check.on("complete", (e) => (evidence = e));
  try {
    check.start();
    s.simulateScan("a", "CHECK6");
    assert.equal(evidence.scanModeRequested, null);
    assert.equal(evidence.attemptEvents, 0);
  } finally {
    check.destroy();
    await s.destroy();
  }
});
test("simulation has no persistent physical identity and unassigned firmware reads obey capability checks", async () => {
  const s = await setup();
  try {
    assert.equal(s.getScannerIdentity("a"), null);
    await assert.rejects(
      s.readScannerFirmware("a"),
      (e) => e.code === "unsupported-command",
    );
  } finally {
    await s.destroy();
  }
});
test("a decode arriving just before its start can pair, but timeout and explicit interruption never succeed", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = await setup(),
    check = createScannerVerification(s, {
      sourceId: "a",
      token: "ORDER",
      quick: true,
    });
  let done = 0;
  check.on("complete", () => done++);
  try {
    check.start();
    s.simulateScan("a", "ORDER");
    t.mock.timers.tick(100);
    s.simulateScanStart("a");
    assert.equal(done, 1);
  } finally {
    check.destroy();
    await s.destroy();
  }
  const s2 = await setup(),
    c2 = createScannerVerification(s2, {
      sourceId: "a",
      token: "TIMEOUT",
      quick: true,
    });
  c2.start();
  t.mock.timers.tick(15000);
  assert.equal(c2.getState().reason, "target-timeout");
  c2.destroy();
  await s2.destroy();
  const s3 = await setup(),
    c3 = createScannerVerification(s3, {
      sourceId: "a",
      token: "CANCEL",
      quick: true,
    });
  c3.start();
  c3.interrupt();
  assert.equal(c3.getState().reason, "interrupted");
  c3.destroy();
  await s3.destroy();
});
