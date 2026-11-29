// SPDX-License-Identifier: Apache-2.0
// Game-owned round policy. Only named SDK commands, never raw writes.
export async function prepareScannerAudio(
  session,
  {
    slotId = "range-player",
    count = 2,
    signal,
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    report = () => {},
  } = {},
) {
  if (![2, 3].includes(count))
    throw new Error("Round cue must use two or three beeps");
  const sourceId = session.getState().slots[slotId]?.assignments.scanner;
  if (!sourceId) throw new Error("No scanner assigned");
  const caps = session.getCapabilities(sourceId).commands;
  if (!caps.setVolume || !caps.beep)
    throw new Error("Scanner sound control is unavailable");
  const check = () => {
    if (signal?.aborted)
      throw new DOMException("Round cancelled", "AbortError");
  };
  check();
  try {
    await session.commands.setVolume({ slotId, volume: "low" });
    for (let i = 0; i < count; i++) {
      check();
      const result = await session.commands.beep({ slotId });
      report("CUE_BEEP", result);
      if (i < count - 1) await wait(260);
    }
  } finally {
    // Also remute after a failed/cancelled cue, if the same scanner is still present.
    const state = session.getState();
    if (
      !state.destroyed &&
      state.slots[slotId]?.assignments.scanner === sourceId &&
      state.sources[sourceId]?.scanner.connected
    ) {
      const result = await session.commands.setVolume({
        slotId,
        volume: "mute",
      });
      report("SCANNER_MUTE", result);
    }
  }
  check();
}
