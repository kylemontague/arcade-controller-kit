import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createControllers,
  DEFAULT_PROFILE,
  validateProfile,
  bindingConflicts,
  saveProfile,
  loadProfile,
  NETUM,
} from "../sdk/index.js";
class Surface extends EventTarget {
  hidden = false;
  hasFocus() {
    return true;
  }
}
function fixture(profile = DEFAULT_PROFILE, bluetooth) {
  const target = new Surface(),
    document = new Surface();
  const kit = createControllers({
    profile,
    environment: { target, document, bluetooth },
  });
  const key = (type, code, options = {}) => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { code, repeat: false, ...options });
    target.dispatchEvent(event);
    return event;
  };
  return { kit, target, document, key };
}
test("double trigger synchronizes, persists through keyup, suppresses repeats and duplicates", () => {
  const { kit, key } = fixture();
  const changes = [];
  kit.pedal.on("change", (e) => changes.push(e));
  kit.pedal.arm();
  key("keydown", "KeyB");
  assert.equal(kit.pedal.state.pressed, false);
  key("keydown", "KeyV");
  assert.equal(kit.pedal.state.active, true);
  key("keydown", "KeyB");
  key("keyup", "KeyB");
  assert.equal(kit.pedal.state.pressed, true);
  const count = changes.length;
  key("keydown", "KeyB", { repeat: true });
  key("keydown", "KeyB");
  assert.equal(changes.length, count);
  key("keydown", "KeyV");
  assert.equal(kit.pedal.state.pressed, false);
  key("keydown", "KeyB", { ctrlKey: true });
  assert.equal(kit.pedal.state.pressed, false);
  kit.destroy();
});
test("held key mode, focus reset, rearming, escape and cleanup", () => {
  const p = validateProfile(DEFAULT_PROFILE);
  p.pedal.mode = "held-key";
  const { kit, key, target } = fixture(p);
  kit.pedal.arm();
  key("keyup", "KeyB");
  key("keydown", "KeyB");
  assert.equal(kit.pedal.state.pressed, true);
  key("keyup", "KeyB");
  assert.equal(kit.pedal.state.pressed, false);
  key("keydown", "KeyB");
  target.dispatchEvent(new Event("blur"));
  assert.deepEqual(kit.pedal.state, {
    pressed: false,
    armed: false,
    active: false,
  });
  key("keydown", "KeyB");
  assert.equal(kit.pedal.state.pressed, false);
  kit.pedal.arm();
  key("keyup", "KeyB");
  key("keydown", "KeyB");
  let reset;
  kit.pedal.on("change", (e) => (reset = e));
  kit.pedal.arm();
  assert.equal(reset.reset, true);
  assert.equal(reset.pressed, false);
  key("keyup", "KeyB");
  key("keydown", "Escape");
  assert.equal(kit.pedal.state.armed, false);
  kit.destroy();
  key("keydown", "KeyB");
  assert.equal(kit.pedal.state.pressed, false);
});
test("hidden page resets and new profile changes bindings", () => {
  const p = validateProfile(DEFAULT_PROFILE);
  p.pedal.pressCode = "KeyX";
  p.pedal.releaseCode = "KeyZ";
  const { kit, key, document } = fixture(p);
  kit.pedal.arm();
  key("keydown", "KeyZ");
  key("keydown", "KeyB");
  assert.equal(kit.pedal.state.pressed, false);
  key("keydown", "KeyX");
  assert.equal(kit.pedal.state.pressed, true);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(kit.pedal.state.armed, false);
  kit.destroy();
});
test("profile round trip, version/duplicate validation, and host binding conflicts", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  saveProfile(DEFAULT_PROFILE, storage);
  assert.deepEqual(loadProfile(storage), validateProfile(DEFAULT_PROFILE));
  assert.throws(() => validateProfile({ ...DEFAULT_PROFILE, version: 5 }));
  assert.throws(() =>
    validateProfile({
      ...DEFAULT_PROFILE,
      pedal: { ...DEFAULT_PROFILE.pedal, releaseCode: "KeyB" },
    }),
  );
  assert.deepEqual(
    bindingConflicts(DEFAULT_PROFILE, { throwBomb: "KeyB", jump: "Space" }),
    [{ action: "throwBomb", code: "KeyB" }],
  );
  assert.throws(() =>
    validateProfile({
      ...DEFAULT_PROFILE,
      scanner: { discovery: "all", optionalServices: ["invalid"] },
    }),
  );
});
function bleFixture() {
  const characteristic = new Surface();
  characteristic.uuid = NETUM.notify;
  characteristic.properties = { notify: true };
  characteristic.startNotifications = async () => characteristic;
  characteristic.stopNotifications = async () => {};
  const device = new Surface();
  device.name = "Mock NETUM";
  device.gatt = {
    connected: false,
    connect: async () => {
      device.gatt.connected = true;
      return {
        getPrimaryServices: async () => [
          {
            uuid: NETUM.service,
            getCharacteristics: async () => [characteristic],
          },
        ],
      };
    },
    disconnect: () => {
      device.gatt.connected = false;
    },
  };
  let options;
  const bluetooth = {
    requestDevice: async (o) => {
      options = o;
      return device;
    },
  };
  return {
    device,
    characteristic,
    bluetooth,
    get options() {
      return options;
    },
  };
}
test("BLE fallback, inventory, copied raw notifications, disconnect cleanup; no command writes", async () => {
  const ble = bleFixture(),
    { kit } = fixture(DEFAULT_PROFILE, ble.bluetooth);
  let data, inventory;
  kit.scanner.on("data", (e) => (data = e));
  kit.scanner.on("inventory", (e) => (inventory = e));
  await kit.scanner.connect();
  assert.equal(ble.options.acceptAllDevices, true);
  assert.equal(inventory[0].characteristic, NETUM.notify);
  const source = new Uint8Array([65, 66]);
  ble.characteristic.value = new DataView(source.buffer);
  ble.characteristic.dispatchEvent(new Event("characteristicvaluechanged"));
  source[0] = 90;
  assert.deepEqual([...data.bytes], [65, 66]);
  kit.scanner.disconnect();
  data = null;
  ble.characteristic.dispatchEvent(new Event("characteristicvaluechanged"));
  assert.equal(data, null);
  assert.equal(ble.device.gatt.connected, false);
  kit.destroy();
});
test("BLE optional filters and cancellation while device chooser is pending", async () => {
  const ble = bleFixture(),
    p = validateProfile(DEFAULT_PROFILE);
  p.scanner.discovery = "18f0";
  const { kit } = fixture(p, ble.bluetooth);
  await kit.scanner.connect();
  assert.deepEqual(ble.options.filters, [{ services: [NETUM.alternate] }]);
  assert.equal("acceptAllDevices" in ble.options, false);
  kit.destroy();
  let resolve;
  const pending = new Promise((r) => (resolve = r));
  const f = fixture(DEFAULT_PROFILE, { requestDevice: () => pending });
  const connect = f.kit.scanner.connect();
  f.kit.scanner.disconnect();
  resolve(ble.device);
  await assert.rejects(connect, /cancelled/);
  assert.equal(ble.device.gatt.connected, false);
  f.kit.destroy();
});
