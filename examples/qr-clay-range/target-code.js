// SPDX-License-Identifier: Apache-2.0
import qrcode from "../../vendor/qrcode.mjs";
// Tiny opaque identifiers, not serialized game state. Version 1 is fixed deliberately.
export function createTargetQr(value) {
  if (typeof value !== "string" || !/^[A-Z0-9]{1,20}$/.test(value)) {
    throw new Error("Target QR requires 1–20 uppercase letters or digits");
  }
  const qr = qrcode(1, "M");
  qr.addData(value, "Alphanumeric");
  qr.make();
  return qr;
}
