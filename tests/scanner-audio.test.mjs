import { test } from "node:test";
import assert from "node:assert/strict";
import { createControllerSession } from "../sdk/index.js";
import { prepareScannerAudio } from "../examples/qr-clay-range/scanner-audio.js";
async function setup() {
  const s = createControllerSession({
    simulation: true,
    delivery: "events",
    configuration: {
      version: 1,
      sources: [{ id: "scanner-a", type: "scanner" }],
      slots: [
        {
          id: "range-player",
          required: ["scanner"],
          assignments: { scanner: "scanner-a" },
        },
      ],
    },
  });
  await s.connectScanner("scanner-a");
  s.resume();
  return s;
}
test("round cue sequences existing named commands then mutes before gameplay", async () => {
  const s = await setup(),
    sent = [];
  const off = s.on("command", (e) => sent.push(e.command));
  try {
    await prepareScannerAudio(s, { count: 3, wait: async () => {} });
    assert.deepEqual(sent, ["volumeLow", "beep", "beep", "beep", "volumeMute"]);
    assert.equal(s.getState().slots["range-player"].scanner.connected, true);
  } finally {
    off();
    await s.destroy();
  }
});
test("aborting a cue prevents further beeps and remutes the connected scanner", async () => {
  const s = await setup(),
    abort = new AbortController(),
    sent = [];
  s.on("command", (e) => sent.push(e.command));
  try {
    await assert.rejects(
      prepareScannerAudio(s, {
        signal: abort.signal,
        wait: async () => abort.abort(),
      }),
      (e) => e.name === "AbortError",
    );
    assert.deepEqual(sent, ["volumeLow", "beep", "volumeMute"]);
  } finally {
    await s.destroy();
  }
});
test("a failed beep still remutes and reports failure rather than claiming sound success", async () => {
  const sent = [],
    s = {
      getState: () => ({
        destroyed: false,
        slots: { "range-player": { assignments: { scanner: "a" } } },
        sources: { a: { scanner: { connected: true } } },
      }),
      getCapabilities: () => ({ commands: { setVolume: true, beep: true } }),
      commands: {
        setVolume: async ({ volume }) => {
          sent.push(volume);
        },
        beep: async () => {
          throw new Error("write failed");
        },
      },
    };
  await assert.rejects(prepareScannerAudio(s), /write failed/);
  assert.deepEqual(sent, ["low", "mute"]);
});
