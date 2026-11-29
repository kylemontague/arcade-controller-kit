import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildResearchCommand } from "../sdk/index.js";
const capture = JSON.parse(
  await readFile(
    new URL("./fixtures/netum-c212-command-settings.json", import.meta.url),
    "utf8",
  ),
);
test("all 21 captured command frames reproduce exactly from the allowlist", () => {
  for (const tx of capture.transactions) {
    const actual = buildResearchCommand(tx.command, tx.parameters).bytes;
    const expected = Uint8Array.from(tx.txHex.split(" "), (b) =>
      parseInt(b, 16),
    );
    assert.deepEqual(actual, expected, `transaction ${tx.id}: ${tx.command}`);
    for (const rx of tx.rx)
      assert.equal(
        new TextDecoder().decode(
          Uint8Array.from(rx.hex.split(" "), (b) => parseInt(b, 16)),
        ),
        rx.text,
      );
  }
});
