import { test } from "node:test";
import assert from "node:assert/strict";
import { createControllerSession, createScanAttempts } from "../sdk/index.js";
import { createRangeModel } from "../examples/qr-clay-range/range-model.js";
async function setup(ammunition = 15) {
  const session = createControllerSession({
    simulation: true,
    delivery: "events",
    configuration: {
      version: 1,
      sources: [{ id: "a", type: "scanner" }],
      slots: [
        { id: "one", required: ["scanner"], assignments: { scanner: "a" } },
      ],
    },
  });
  await session.connectScanner("a");
  session.resume();
  const game = createRangeModel({ runId: "RECOVERY", ammunition }),
    attempts = createScanAttempts(session);
  attempts.on("start", (e) => game.attempt(e.id));
  attempts.on("result", (e) =>
    game.resolveAttempt(e.id, { outcome: e.outcome, value: e.scan?.value }),
  );
  const off = session.on("scan", (e) => game.resolveScan(e.value));
  return {
    session,
    game,
    async close() {
      off();
      attempts.destroy();
      await session.destroy();
    },
  };
}
test("a real SDK ambiguous association after a miss no longer discards a valid game hit", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = await setup(2);
  try {
    const target = h.game.launch();
    h.session.simulateScanStart("a"); // empty shot remains pending
    h.session.simulateScanStart("a");
    h.session.simulateScan("a", target.value);
    assert.equal(h.game.getState().hits, 1);
    assert.equal(h.game.getState().ammoRemaining, 0);
    h.session.simulateScan("a", target.value);
    assert.equal(h.game.getState().hits, 1);
    t.mock.timers.tick(3000);
    assert.equal(h.game.getState().complete, true);
  } finally {
    await h.close();
  }
});
test("an unfunded later trigger cannot borrow an older pending bullet", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const h = await setup(1);
  try {
    const target = h.game.launch();
    h.session.simulateScanStart("a");
    h.session.simulateScanStart("a");
    h.session.simulateScan("a", target.value);
    assert.equal(h.game.getState().hits, 0);
    assert.equal(h.game.getState().ammoRemaining, 0);
    t.mock.timers.tick(3000);
    assert.equal(h.game.getState().complete, true);
  } finally {
    await h.close();
  }
});
test("a decoded wrong barcode spends the latest shot and cannot be followed by a free hit", async () => {
  const h = await setup();
  try {
    const target = h.game.launch();
    h.session.simulateScanStart("a");
    h.session.simulateScanStart("a");
    h.session.simulateScan("a", "WRONG");
    h.session.simulateScan("a", target.value);
    assert.equal(h.game.getState().hits, 0);
    h.session.simulateScanStart("a");
    h.session.simulateScan("a", target.value);
    assert.equal(h.game.getState().hits, 1);
    assert.equal(h.game.getState().attempts, 3);
  } finally {
    await h.close();
  }
});
