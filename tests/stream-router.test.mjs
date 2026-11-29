import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createNetumStreamRouter,
  frameNetumAscii,
  createDelimitedDecoder,
} from "../sdk/index.js";
test("command echo does not corrupt the next barcode even when packet boundaries differ", () => {
  const bytes = Uint8Array.from([
    ...frameNetumAscii("$BUZZ#B1"),
    ...new TextEncoder().encode("CKTEST:ONE\r"),
  ]);
  for (const size of [1, 5, bytes.length]) {
    const decoder = createDelimitedDecoder({ delimiter: "\r" }),
      scans = [],
      frames = [];
    const router = createNetumStreamRouter({
      onData: (p) => scans.push(...decoder.push(p)),
      onFrame: (p) => frames.push(p),
    });
    for (let offset = 0; offset < bytes.length; offset += size)
      router.push({ bytes: bytes.slice(offset, offset + size) });
    assert.deepEqual(scans, ["CKTEST:ONE"]);
    assert.equal(frames.length, 1);
    assert.equal(new TextDecoder().decode(frames[0].payload), "$BUZZ#B1");
  }
});
test("bad command checksums are rejected without producing a barcode", () => {
  const bytes = frameNetumAscii("$BUZZ#B1");
  bytes[bytes.length - 2] ^= 1;
  let error,
    received = false;
  const router = createNetumStreamRouter({
    onData: () => (received = true),
    onFrame: () => (received = true),
    onError: (e) => (error = e),
  });
  router.push({ bytes });
  assert.equal(received, false);
  assert.equal(error.code, "invalid-command-frame");
});
