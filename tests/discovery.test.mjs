import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PROFILE,
  validateProfile,
  NetumBleAdapter,
  NETUM,
} from "../sdk/index.js";
import { buildDiscoveryOptions } from "../sdk/discovery.js";
test("service/name restrictions combine; explicit all-device fallback removes restrictions", () => {
  const profile = validateProfile({
    ...DEFAULT_PROFILE,
    scanner: {
      ...DEFAULT_PROFILE.scanner,
      discovery: "fff0",
      namePrefix: "Arcade-",
      excludeNames: ["Arcade-old"],
      excludeNamePrefixes: ["Arcade-test-"],
    },
  });
  const result = buildDiscoveryOptions(profile.scanner);
  assert.deepEqual(result.filters, [
    { services: [NETUM.service], namePrefix: "Arcade-" },
  ]);
  assert.deepEqual(result.exclusionFilters, [
    { name: "Arcade-old" },
    { namePrefix: "Arcade-test-" },
  ]);
  const fallback = buildDiscoveryOptions(profile.scanner, "all");
  assert.equal(fallback.acceptAllDevices, true);
  assert.equal("filters" in fallback, false);
  assert.equal("exclusionFilters" in fallback, false);
  assert.throws(() =>
    validateProfile({
      ...DEFAULT_PROFILE,
      scanner: { ...DEFAULT_PROFILE.scanner, excludeNames: [""] },
    }),
  );
});
function device(id) {
  const d = new EventTarget();
  d.id = id;
  d.name = "Mock scanner";
  d.gatt = {
    connected: false,
    connect: async () => {
      d.gatt.connected = true;
      return { getPrimaryServices: async () => [] };
    },
    disconnect: () => {
      d.gatt.connected = false;
    },
  };
  return d;
}
test("permission-based reconnect targets only the selected ID and never opens chooser", async () => {
  const d = device("granted"),
    bluetooth = {
      getDevices: async () => [d],
      requestDevice: () => {
        throw Error("Unexpected chooser");
      },
    };
  const adapter = new NetumBleAdapter(DEFAULT_PROFILE.scanner, { bluetooth });
  assert.deepEqual(await adapter.listPermittedDevices(), [
    { id: "granted", name: "Mock scanner" },
  ]);
  await adapter.connect({ deviceId: "granted" });
  assert.equal(adapter.deviceInfo.id, "granted");
  assert.equal(d.gatt.connected, true);
  adapter.disconnect();
  await assert.rejects(
    adapter.connect({ deviceId: "missing" }),
    /permission is unavailable/,
  );
  assert.equal(d.gatt.connected, false);
  adapter.destroy();
});
test("new discovery begins synchronously for a user-gesture launch and supports broad retry", async () => {
  let options,
    calls = 0;
  const d = device("gesture");
  const adapter = new NetumBleAdapter(
    { ...DEFAULT_PROFILE.scanner, discovery: "fff0" },
    {
      bluetooth: {
        requestDevice: (o) => {
          options = o;
          calls++;
          return Promise.resolve(d);
        },
      },
    },
  );
  const pending = adapter.connect();
  assert.equal(calls, 1);
  assert.deepEqual(options.filters, [{ services: [NETUM.service] }]);
  await pending;
  adapter.disconnect();
  await adapter.connect({ discovery: "all" });
  assert.equal(options.acceptAllDevices, true);
  adapter.destroy();
});
