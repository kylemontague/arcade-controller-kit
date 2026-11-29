import { test } from "node:test";
import assert from "node:assert/strict";
import { createRangeModel } from "../examples/qr-clay-range/range-model.js";
const model = (options) =>
  createRangeModel({ runId: "TEST", random: () => 0.4, ...options });
const decode = (m, id, value) => {
  assert.equal(m.attempt(id), true);
  return m.resolveAttempt(id, { outcome: "decoded", value });
};
test("round targets are unique; funded reads score once and foreign/late reads never score", () => {
  const m = model(),
    a = m.launch(),
    b = m.launch();
  assert.notEqual(a.value, b.value);
  assert.equal(decode(m, 1, a.value).outcome, "hit");
  assert.equal(decode(m, 2, a.value).outcome, "repeat");
  assert.equal(decode(m, 3, "CLAY:OLD:1").outcome, "unknown");
  assert.equal(
    m.resolveAttempt(1, { outcome: "decoded", value: b.value }).outcome,
    "unfunded",
  );
  assert.equal(m.getState().hits, 1);
  assert.equal(m.getState().score, 100);
  assert.equal(m.getState().ammoRemaining, 12);
});
test("round quota stops at five clays; all targets settling completes without a mid-round refill", () => {
  const m = model();
  for (let i = 1; i <= 5; i++) {
    const clay = m.launch();
    assert.equal(decode(m, i, clay.value).outcome, "hit");
  }
  assert.equal(m.launch(), null);
  assert.equal(m.getState().complete, true);
  assert.equal(m.getState().hits, 5);
  assert.equal(m.getState().ammoRemaining, 10);
  assert.equal(m.attempt(6), false);
  assert.equal(model().getState().ammoRemaining, 15);
});
test("last funded shot can score at zero ammunition, but unfunded or duplicate events cannot", () => {
  const m = model({ ammunition: 1 }),
    clay = m.launch();
  assert.equal(m.attempt(1), true);
  assert.equal(m.attempt(1), false);
  assert.equal(m.getState().ammoRemaining, 0);
  assert.equal(m.getState().complete, false);
  assert.equal(m.attempt(2), false);
  assert.equal(m.launch(), null);
  assert.equal(
    m.resolveAttempt(2, { outcome: "decoded", value: clay.value }).outcome,
    "unfunded",
  );
  assert.equal(
    m.resolveAttempt(1, { outcome: "decoded", value: clay.value }).outcome,
    "hit",
  );
  assert.equal(m.getState().complete, true);
  assert.equal(m.getState().score, 100);
});
test("empty, ambiguous and cancelled attempts spend ammunition without producing hits", () => {
  for (const outcome of ["no-scan-observed", "ambiguous", "cancelled"]) {
    const m = model({ ammunition: 1 });
    m.launch();
    m.attempt(1);
    m.resolveAttempt(1, { outcome });
    assert.equal(m.getState().hits, 0);
    assert.equal(m.getState().ammoRemaining, 0);
    assert.equal(m.getState().complete, true);
    assert.equal(m.getState().cancelled, 1);
  }
});
test("expiry uses game time and cutoff values cannot score even with a later funded decode", () => {
  const m = model(),
    a = m.launch({ durationMs: 1000 });
  m.advance(999);
  m.advance(999);
  assert.equal(m.getState().active, 1);
  assert.deepEqual(m.advance(1000), [a]);
  assert.equal(decode(m, 1, a.value).outcome, "expired");
  assert.equal(m.getState().escaped, 1);
  assert.throws(() => m.advance(999));
});
test("perspective emerges near the launcher, keeps its QR size until the cutoff and converges on the horizon", () => {
  const m = model(),
    a = m.launch({ durationMs: 5000 });
  const near = m.position(a, 1000, 600, 264, 96);
  assert.ok(near.y + near.size > 600);
  assert.ok(Math.abs(near.x + near.size / 2 - 500) < 30);
  m.advance(1200);
  const middle = m.position(a, 1000, 600, 264, 96);
  m.advance(4999);
  const far = m.position(a, 1000, 600, 264, 96);
  assert.ok(near.size === middle.size && middle.size === far.size);
  assert.ok(middle.y < near.y);
  assert.ok(far.y + far.size / 2 > middle.y + middle.size / 2);
  assert.ok(Math.abs(far.y + far.size / 2 - 600 * 0.4) < 2);
  assert.equal(far.size, 264);
  assert.ok(far.x > 0 && far.x + far.size < 1000);
});
test("practice allows unlimited launches and ammunition while bounding active targets", () => {
  const m = model({ practice: true, maxActive: 2 });
  for (let i = 1; i <= 30; i++) {
    const a = m.launch();
    decode(m, i, a.value);
  }
  const a = m.launch({ stationary: true, durationMs: 20000 });
  m.launch();
  assert.equal(m.launch(), null);
  const p = m.position(a, 375, 400, 200);
  m.advance(3000);
  assert.deepEqual(m.position(a, 375, 400, 200), { ...p, progress: 0.15 });
  assert.equal(m.getState().complete, false);
  assert.equal(m.getState().ammoRemaining, null);
  assert.equal(m.getState().claysRemaining, null);
  m.cancelTargets();
  assert.equal(m.getState().cancelled, 2);
  assert.equal(m.getState().escaped, 0);
});
test("a pending final shot delays round completion and cancelled attempts never refund it", () => {
  const m = model({ clayLimit: 1, ammunition: 1 });
  m.launch({ durationMs: 1000 });
  m.attempt(1);
  m.advance(1000);
  assert.equal(m.getState().complete, false);
  m.resolveAttempt(1, { outcome: "cancelled" });
  assert.equal(m.getState().complete, true);
  assert.equal(m.getState().ammoRemaining, 0);
  assert.equal(m.getState().escaped, 1);
});

test("launch speed changes early displacement without reducing target lifetime", () => {
  const m = model(),
    slow = m.launch({ durationMs: 6000, launchMs: 1200 }),
    fast = m.launch({ durationMs: 6000, launchMs: 550 });
  const origin = m.position(slow, 1000, 600, 264);
  m.advance(500);
  const a = m.position(slow, 1000, 600, 264),
    b = m.position(fast, 1000, 600, 264);
  const travel = (p) =>
    Math.hypot(
      p.x + p.size / 2 - origin.x - origin.size / 2,
      p.y + p.size / 2 - origin.y - origin.size / 2,
    );
  assert.ok(travel(b) > travel(a) * 1.4);
  assert.equal(b.size, a.size);
  m.advance(5999);
  assert.equal(m.getState().active, 2);
  m.advance(6000);
  assert.equal(m.getState().escaped, 2);
});
test("compact target tokens retain round identity and privacy classification after a hit", () => {
  const a = createRangeModel({ runId: "ABC12345" }),
    b = createRangeModel({ runId: "ABC12346" });
  const first = a.launch(),
    other = b.launch();
  assert.equal(first.value, "ABC1234501");
  assert.notEqual(first.value, other.value);
  assert.equal(decode(a, 1, first.value).outcome, "hit");
  assert.equal(a.ownsCode(first.value), true);
  assert.equal(a.ownsCode(other.value), false);
  assert.equal(decode(a, 2, other.value).outcome, "unknown");
});
