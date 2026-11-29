import { test } from "node:test";
import assert from "node:assert/strict";
import { createControllerMemory } from "../sdk/index.js";
const record = (id = "opaque-a", verifiedAt = 1000) => ({
  version: 1,
  id,
  name: "NETUM",
  slotId: "player1",
  inputMode: "manual-attempts",
  method: "tutorial",
  firmware: "captured-firmware",
  verifiedAt,
  simulated: false,
});
function store() {
  const values = new Map();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
  };
}
test("known controllers survive fresh SDK instances and can be forgotten without changing browser permissions", () => {
  const storage = store(),
    a = createControllerMemory({ storage, now: () => 2000 });
  assert.equal(a.remember(record()), "saved");
  const b = createControllerMemory({ storage, now: () => 2000 });
  assert.deepEqual(b.get("opaque-a"), record());
  b.forget("opaque-a");
  assert.equal(
    createControllerMemory({ storage, now: () => 2000 }).list().length,
    0,
  );
});
test("memory isolates corruption, expires old evidence, rejects simulation and bounds device history", () => {
  const storage = store();
  storage.setItem("arcade-controller-known-devices-v1", "bad JSON");
  const a = createControllerMemory({
    storage,
    now: () => 2000,
    maxEntries: 2,
    maxAgeMs: 1500,
  });
  assert.deepEqual(a.list(), []);
  assert.throws(() => a.remember({ ...record(), simulated: true }), /Invalid/);
  assert.throws(() => a.remember(record("expired", 0)), /expired/);
  for (const [id, at] of [
    ["a", 1000],
    ["b", 1100],
    ["c", 1200],
  ])
    a.remember(record(id, at));
  assert.deepEqual(
    a.list().map((r) => r.id),
    ["c", "b"],
  );
  const copy = a.get("c");
  copy.name = "changed";
  assert.equal(a.get("c").name, "NETUM");
  a.clear();
  assert.deepEqual(a.list(), []);
});
test("storage denial never blocks input setup or claims a persistent save", () => {
  const a = createControllerMemory({
    storage: {
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("quota");
      },
    },
    now: () => 2000,
  });
  assert.equal(a.remember(record()), "unavailable");
  assert.equal(a.getState().persistent, false);
  assert.equal(a.get("opaque-a").id, "opaque-a");
});
test("stored keyboard mappings are validated and copied, never treated as USB identity", () => {
  const a = createControllerMemory({ storage: store(), now: () => 2000 });
  const r = {
    ...record(),
    pedal: {
      sourceId: "pedalA",
      inputKind: "keyboard",
      mode: "held-key",
      pressCode: "Space",
      releaseCode: "Space",
    },
  };
  a.remember(r);
  assert.equal(a.get(r.id).pedal.pressCode, "Space");
  assert.throws(
    () => a.remember({ ...r, pedal: { ...r.pedal, pressCode: "Escape" } }),
    /ordinary/,
  );
});
test("matching uses browser ID and live firmware, never name, firmware alone or simulated sources", () => {
  const m = createControllerMemory({ storage: store(), now: () => 2000 });
  m.remember(record());
  const identity = {
    transport: "ble",
    scope: "browser-origin",
    id: "opaque-a",
    name: "NETUM",
  };
  assert.equal(
    m.match(
      { ...identity, id: "other-id" },
      { firmware: "captured-firmware", inputMode: "manual-attempts" },
    ),
    null,
  );
  assert.equal(m.match(identity, { inputMode: "manual-attempts" }), null);
  assert.equal(
    m.match(identity, {
      firmware: "captured-firmware",
      inputMode: "decoded-only",
    }),
    null,
  );
  assert.equal(
    m.match(identity, {
      firmware: "captured-firmware",
      inputMode: "manual-attempts",
    }).id,
    "opaque-a",
  );
  assert.equal(
    m.match(identity, {
      firmware: "new-firmware",
      inputMode: "manual-attempts",
    }),
    null,
  );
  assert.equal(m.get(identity.id), null);
});
