// SPDX-License-Identifier: Apache-2.0
const readingEvent = [5, 246, 0, 0, 2, 255, 3];
/** Counts the documented byte pattern without inferring physical button edges. */
export function createReadingEventCounter() {
  let tail = [];
  return {
    reset() {
      tail = [];
    },
    push(bytes) {
      const data = [...tail, ...bytes];
      let count = 0;
      for (let i = 0; i <= data.length - readingEvent.length; i++)
        if (readingEvent.every((byte, j) => data[i + j] === byte)) count++;
      tail = data.slice(-(readingEvent.length - 1));
      return count;
    },
  };
}
export function cleanupEvidence(phases) {
  const phase = phases.findLast((p) => p.step === "restored-taps");
  if (!phase || !Number.isInteger(phase.referenceEventPackets))
    return { status: "not-tested", eventCount: null };
  if (phase.referenceEventPackets > 0)
    return {
      status: "events-still-observed",
      eventCount: phase.referenceEventPackets,
    };
  return {
    status: phase.endedAt ? "no-event-observed" : "running",
    eventCount: 0,
  };
}
