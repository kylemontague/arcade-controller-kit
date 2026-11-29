import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NetumSerialAdapter,
  NetumBleAdapter,
  DEFAULT_PROFILE,
  NETUM,
  frameNetumAscii,
  createControllerKit,
  validateProfile,
} from "../sdk/index.js";
function fixture() {
  let controller;
  const writes = [];
  const port = {
    opened: false,
    closed: false,
    getInfo: () => ({ usbVendorId: 123, usbProductId: 456 }),
    async open(options) {
      this.options = options;
      this.opened = true;
      this.readable = new ReadableStream({
        start(c) {
          controller = c;
        },
      });
      this.writable = new WritableStream({
        write(bytes) {
          writes.push([...bytes]);
        },
      });
    },
    async close() {
      assert.equal(this.readable.locked, false);
      assert.equal(this.writable.locked, false);
      this.closed = true;
    },
  };
  const serial = new EventTarget();
  serial.requestPort = async () => port;
  return {
    port,
    serial,
    writes,
    push(bytes) {
      controller.enqueue(Uint8Array.from(bytes));
    },
  };
}
test("USB serial reads bytes, requires command opt-in and closes all stream locks", async () => {
  const f = fixture(),
    adapter = new NetumSerialAdapter(
      {
        ...DEFAULT_PROFILE.scanner,
        transport: "serial",
        serialBaudRate: 19200,
      },
      { serial: f.serial },
    );
  let receive;
  const data = new Promise((resolve) => (receive = resolve));
  adapter.on("data", receive);
  await adapter.connect();
  assert.equal(f.port.options.baudRate, 19200);
  f.push([65, 13]);
  assert.deepEqual([...(await data).bytes], [65, 13]);
  await assert.rejects(adapter.testBeep(), /opt-in/);
  assert.equal(f.writes.length, 0);
  const result = await adapter.testBeep({ allowUnverified: true });
  assert.equal(result.effectConfirmed, false);
  assert.deepEqual(f.writes, [...[[...frameNetumAscii("$BUZZ#B1")]]]);
  await adapter.disconnect();
  assert.equal(f.port.closed, true);
  await adapter.destroy();
});
test("serial sources use the same normalized scan API without claiming hardware framing", async () => {
  const f = fixture(),
    target = new EventTarget(),
    document = new EventTarget();
  document.hasFocus = () => true;
  const { createDelimitedDecoder } = await import("../sdk/index.js");
  const profile = structuredClone(DEFAULT_PROFILE);
  profile.scanner.transport = "serial";
  profile.scanner.serialBaudRate = 19200;
  const kit = createControllerKit({
    profile,
    required: ["scanner"],
    optional: [],
    delivery: "events",
    scannerDecoder: createDelimitedDecoder({ delimiter: "\r" }),
    environment: { target, document, serial: f.serial },
  });
  let resolve;
  const scan = new Promise((r) => (resolve = r));
  kit.on("scan", resolve);
  await kit.connectScanner();
  kit.resume();
  f.push([65, 13]);
  assert.equal((await scan).value, "A");
  assert.equal(kit.getCapabilities().scanner.transport, "serial");
  assert.equal(kit.getCapabilities().feedback.beep, false);
  await kit.destroy();
  assert.equal(f.port.closed, true);
});
test("BLE beep test writes the SDK frame only after explicit opt-in", async () => {
  const writes = [];
  const write = {
    uuid: NETUM.write,
    properties: { write: true },
    writeValueWithResponse: async (bytes) => writes.push([...bytes]),
  };
  const d = new EventTarget();
  d.id = "beep-test";
  d.gatt = {
    connected: false,
    connect: async () => {
      d.gatt.connected = true;
      return {
        getPrimaryServices: async () => [
          { uuid: NETUM.service, getCharacteristics: async () => [write] },
        ],
      };
    },
    disconnect: () => {
      d.gatt.connected = false;
    },
  };
  const adapter = new NetumBleAdapter(DEFAULT_PROFILE.scanner, {
    bluetooth: { requestDevice: async () => d },
  });
  await adapter.connect();
  await assert.rejects(adapter.testBeep(), /opt-in/);
  assert.equal(writes.length, 0);
  const result = await adapter.testBeep({ allowUnverified: true });
  assert.equal(result.status, "transport-written");
  assert.deepEqual(writes, [[...frameNetumAscii("$BUZZ#B1")]]);
  adapter.destroy();
});
test("serial profiles require an explicit baud rate", () => {
  assert.throws(
    () =>
      validateProfile({
        ...DEFAULT_PROFILE,
        scanner: { ...DEFAULT_PROFILE.scanner, transport: "serial" },
      }),
    /baud/,
  );
});
test('serial cancellation while opening releases the port after open settles',async()=>{
 const f=fixture();const original=f.port.open;let finishOpen;f.port.open=async function(options){await new Promise(resolve=>finishOpen=resolve);return original.call(this,options);};
 const adapter=new NetumSerialAdapter({...DEFAULT_PROFILE.scanner,serialBaudRate:19200},{serial:f.serial});const pending=adapter.connect();await Promise.resolve();const closing=adapter.disconnect();finishOpen();await assert.rejects(pending,/cancelled/);await closing;assert.equal(f.port.closed,true);await adapter.destroy();
});
test('two serial adapters cannot open the same selected port concurrently',async()=>{
 const f=fixture(),a=new NetumSerialAdapter({...DEFAULT_PROFILE.scanner,serialBaudRate:19200},{serial:f.serial}),b=new NetumSerialAdapter({...DEFAULT_PROFILE.scanner,serialBaudRate:19200},{serial:f.serial});await a.connect();await assert.rejects(b.connect(),/another source/);assert.equal(f.port.closed,false);await a.destroy();await b.destroy();
});
