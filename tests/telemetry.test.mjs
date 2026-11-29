import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createTelemetry,
  buildResearchCommand,
  frameNetumAscii,
} from "../sdk/index.js";
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
test("telemetry reads initially and every five minutes; firmware is cached until reset", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let batteries = 0,
    firmwares = 0;
  const telemetry = createTelemetry({
    readBattery: async () => {
      batteries++;
      return 80;
    },
    readFirmware: async () => {
      firmwares++;
      return "test-firmware";
    },
  });
  let event;
  telemetry.on("battery", (e) => (event = e));
  telemetry.start();
  await settle();
  assert.equal(batteries, 1);
  assert.equal(firmwares, 1);
  assert.equal(event.percent, 80);
  t.mock.timers.tick(299999);
  await settle();
  assert.equal(batteries, 1);
  t.mock.timers.tick(1);
  await settle();
  assert.equal(batteries, 2);
  assert.equal(firmwares, 1);
  telemetry.reset();
  await telemetry.refresh();
  assert.equal(firmwares, 2);
  telemetry.destroy();
  t.mock.timers.tick(300000);
  await settle();
  assert.equal(batteries, 3);
});
test("polling skips unavailable connections, does not overlap, and discards late stopped reads", async () => {
  let available = false,
    resolve,
    reads = 0;
  const telemetry = createTelemetry({
    canRead: () => available,
    readBattery: () => {
      reads++;
      return new Promise((r) => (resolve = r));
    },
  });
  telemetry.start();
  await settle();
  assert.equal(reads, 0);
  available = true;
  const pending = telemetry.refresh();
  await settle();
  const second = telemetry.refresh();
  assert.equal(pending, second);
  assert.equal(reads, 1);
  telemetry.stop();
  resolve(50);
  await pending;
  assert.equal(telemetry.getState().battery, null);
  telemetry.destroy();
});
test("invalid battery values are errors, not displayed percentages", async () => {
  const telemetry = createTelemetry({ readBattery: async () => 255 });
  let error;
  telemetry.on("error", (e) => (error = e));
  await telemetry.refresh();
  assert.equal(telemetry.getState().battery, null);
  assert.equal(error.code, "telemetry-read-failed");
  telemetry.destroy();
});
test("research catalog bounds software scan windows and keeps destructive commands excluded", () => {
  assert.deepEqual(
    buildResearchCommand("battery").bytes,
    frameNetumAscii("%BAT_VOL#"),
  );
  assert.equal(
    buildResearchCommand("triggerScan", { seconds: 3 }).text,
    "%SCANTM#3#",
  );
  assert.throws(() => buildResearchCommand("triggerScan", { seconds: 8 }));
  assert.throws(() => buildResearchCommand("factoryReset"));
  assert.throws(() => buildResearchCommand("readScanMode"));
  assert.equal(buildResearchCommand("volumeLow").effect, "setting");
});

test("kit telemetry waits for resume, emits updates, and clears connection cache", async () => {
  const { createControllerKit } = await import("../sdk/index.js");
  let reads = 0;
  const updates = [];
  const kit = createControllerKit({
    simulation: true,
    required: ["scanner"],
    optional: [],
    telemetry: {
      readBattery: async () => {
        reads++;
        return 73;
      },
      readFirmware: async () => "test-firmware",
    },
  });
  kit.on("battery", (e) => updates.push(e));
  kit.telemetry.start();
  await settle();
  assert.equal(reads, 0);
  await kit.connectScanner();
  await settle();
  assert.equal(reads, 0);
  kit.resume();
  await settle();
  assert.equal(reads, 1);
  assert.equal(updates[0].percent, 73);
  kit.pause();
  await kit.telemetry.refresh();
  assert.equal(reads, 2);
  await kit.disconnectScanner();
  assert.equal(kit.getState().telemetry.firmware, null);
  await kit.destroy();
});
test("session telemetry carries source and slot identity independently of scan events", async () => {
  const { createControllerSession } = await import("../sdk/index.js");
  const session = createControllerSession({
    simulation: true,
    configuration: {
      version: 1,
      sources: [{ id: "scanner-a", type: "scanner" }],
      slots: [
        {
          id: "player-1",
          required: ["scanner"],
          optional: [],
          assignments: { scanner: "scanner-a" },
        },
      ],
    },
    telemetry: { "scanner-a": { readBattery: async () => 63 } },
  });
  let update;
  session.on("battery", (e) => (update = e));
  await session.connectScanner("scanner-a");
  session.resume();
  session.startTelemetry("scanner-a");
  await settle();
  assert.equal(update.sourceId, "scanner-a");
  assert.equal(update.slotId, "player-1");
  assert.equal(
    session.getState().slots["player-1"].telemetry.battery.percent,
    63,
  );
  session.stopTelemetry("scanner-a");
  await session.destroy();
});
