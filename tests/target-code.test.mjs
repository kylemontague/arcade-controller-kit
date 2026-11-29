import { test } from "node:test";
import assert from "node:assert/strict";
import { createTargetQr } from "../examples/qr-clay-range/target-code.js";
import qrcode from "../vendor/qrcode.mjs";
test("compact alphanumeric target codes stay at the smallest standard QR grid without lowering correction", () => {
  const old = qrcode(0, "M");
  old.addData("CLAY:ABC12345:1");
  old.make();
  assert.equal(old.getModuleCount(), 25);
  for (const code of ["ABC1234501", "1234567890ABCDEFGHIJ"])
    assert.equal(createTargetQr(code).getModuleCount(), 21);
  assert.throws(() => createTargetQr("a longer payload"), /uppercase/);
  assert.throws(() => createTargetQr("A".repeat(21)), /1–20/);
});
