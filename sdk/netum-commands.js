// SPDX-License-Identifier: Apache-2.0
// Research evidence only. These functions do not transmit anything.
// Source: locally supplied NETUM Android SDK, instruction/Scanner.java and ScannerUtil.java.
export const NETUM_COMMAND_EVIDENCE = Object.freeze({
  powerOff: Object.freeze({
    text: "$POWER#OFF",
    source: "Scanner.java:67",
    meaning: "Immediate power-off",
    hardwareVerified: false,
  }),
  readSleepTime: Object.freeze({
    text: "$RF#ST",
    source: "Scanner.java:63",
    meaning: "Read configured idle timeout",
    hardwareVerified: false,
  }),
  sleepAfterOneMinute: Object.freeze({
    text: "$RF#ST02",
    source: "Scanner.java:71",
    meaning: "Configure idle timeout; not immediate sleep",
    hardwareVerified: false,
  }),
  disableSleep: Object.freeze({
    text: "$RF#ST00",
    source: "Scanner.java:99",
    meaning: "Disable sleep timeout",
    hardwareVerified: false,
  }),
  customBeep: Object.freeze({
    text: "$BUZZ#B",
    source: "ScannerUtil.java:77",
    meaning: "Append level + 0x30 byte; level 0–26 documented",
    hardwareVerified: false,
  }),
});
export function frameNetumAscii(command) {
  if (
    typeof command !== "string" ||
    !command.length ||
    !/^[\x20-\x7e]+$/.test(command) ||
    command.length > 251
  )
    throw new Error("Expected 1–251 printable ASCII command characters");
  const payload = new TextEncoder().encode(command),
    length = payload.length + 4;
  const body = [length, 0x0a, ...payload];
  let sum = 0;
  body.forEach((byte, index) => {
    sum += byte * (body.length - index);
  });
  const checksum = -sum & 0xffff;
  return Uint8Array.from([2, ...body, checksum >> 8, checksum & 255, 3]);
}
