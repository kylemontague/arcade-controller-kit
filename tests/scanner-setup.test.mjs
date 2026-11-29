import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { STEPS, BLE_SEQUENCE, RESET_SEQUENCE } from "../scanner-setup-data.js";
test("guide reset order and Bluetooth path match the official model manual", () => {
  assert.deepEqual(RESET_SEQUENCE, [
    "reset1",
    "reset2",
    "reset3",
    "reset4",
    "transmission",
    "ble",
  ]);
  assert.deepEqual(BLE_SEQUENCE, ["transmission", "ble"]);
});
test("generated guide images match recorded hashes, command values and symbology metadata", async () => {
  const base = new URL("../assets/netum-nt1228bl/", import.meta.url);
  const source = JSON.parse(
    await readFile(new URL("sources.json", base), "utf8"),
  );
  const expected = {
    "scan-trigger": "2050200",
    "scan-auto": "2050209",
    "scan-continuous": "2050204",
    "usb-virtual-com": "%#IFSNO$3",
    "reset-1": "303FFF0",
    "reset-2": "3030010",
    "reset-3": "2090107",
    "reset-4": "%#IFSNO$B",
    "bluetooth-transmission": "%#IFSNO$4",
    "ble-mode": "AT+MODE=3",
    "beep-off": "$BUZZ#0",
    "beep-high": "$BUZZ#1",
  };
  for (const step of Object.values(STEPS)) {
    const asset = source.assets.find((a) => a.id === step.id);
    assert.ok(asset);
    assert.equal(asset.file, step.file);
    assert.equal(asset.symbology, "Code 128 (]C0)");
    assert.match(asset.method, /Fresh Code 128/);
    const requiresProgramming = [
      "reset-1",
      "reset-2",
      "reset-3",
      "scan-trigger",
      "scan-auto",
      "scan-continuous",
    ].includes(step.id);
    assert.equal(asset.readerInit, requiresProgramming);
    assert.equal(asset.verifiedReaderInit, requiresProgramming);
    assert.equal(asset.pdfPage, step.page);
    const bytes = await readFile(new URL(step.file, base));
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      asset.sha256,
    );
    assert.deepEqual(asset.decodedPayloads, [expected[step.id]]);
  }
});

test("trigger-event research images preserve documented event-only settings and exclude GPIO variants", async () => {
  const base = new URL("../assets/trigger-event/", import.meta.url);
  const source = JSON.parse(
    await readFile(new URL("sources.json", base), "utf8"),
  );
  assert.equal(source.assets.length, 2);
  for (const a of source.assets) {
    assert.equal(a.payload, a.mode === "enable" ? "3030A31" : "3030A30");
    assert.equal(a.symbology, "Code 128 (]C0)");
    assert.equal(a.readerInit, true);
    assert.equal(a.verifiedReaderInit, true);
    const bytes = await readFile(new URL(a.file, base));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), a.sha256);
    assert.notEqual(a.sha256, a.referenceSHA256);
  }
});
