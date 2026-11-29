// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
/** Headless functional tutorial. No settings writes, identity claims or game rules. */
export function createScannerVerification(
  session,
  {
    sourceId,
    token,
    quick = false,
    requireScanStart = true,
    quietMs = 1000,
    emptySettleMs = 800,
    timeoutMs = 15000,
    now = () => performance.now(),
  } = {},
) {
  if (
    typeof sourceId !== "string" ||
    typeof token !== "string" ||
    !token.length ||
    token.length > 128
  )
    throw new Error("Provide source and verification token");
  for (const value of [quietMs, emptySettleMs, timeoutMs])
    if (!Number.isFinite(value) || value < 100 || value > 60000)
      throw new Error("Invalid verification timer");
  const events = new Events();
  let phase = "idle",
    reason = null,
    timer = null,
    pairTimer = null,
    emptyTimer = null,
    starts = 0,
    decoded = false,
    targetStarts = 0,
    emptyStarts = 0,
    quietEvents = 0,
    startedAt = 0;
  function state() {
    return {
      sourceId,
      phase,
      reason,
      token,
      quick,
      requireScanStart,
      quietEvents,
      targetStarts,
      emptyStarts,
      simulated: session.getCapabilities(sourceId).simulation,
    };
  }
  function clearTimers() {
    clearTimeout(timer);
    clearTimeout(pairTimer);
    clearTimeout(emptyTimer);
  }
  function emit() {
    events.emit("status", state());
  }
  function fail(why) {
    if (["idle", "complete", "failed", "destroyed"].includes(phase)) return;
    clearTimers();
    phase = "failed";
    reason = why;
    emit();
  }
  function readySource() {
    const s = session.getState();
    return (
      !s.paused &&
      !s.destroyed &&
      s.sources[sourceId]?.scanner.connected &&
      s.sources[sourceId]?.scanner.receiving &&
      s.sources[sourceId]?.scanner.decodedInput
    );
  }
  function complete() {
    clearTimers();
    phase = "complete";
    emit();
    events.emit("complete", {
      scanModeRequested: requireScanStart ? "held" : null,
      method: quick ? "quick" : "tutorial",
      quietEvents,
      attemptEvents: targetStarts + emptyStarts,
      targetScans: 1,
      emptyEvents: emptyStarts,
      verifiedAt: Date.now(),
      simulated: state().simulated,
    });
  }
  function enterTarget() {
    clearTimeout(timer);
    phase = "target";
    starts = 0;
    decoded = false;
    startedAt = now();
    timer = setTimeout(() => fail("target-timeout"), timeoutMs);
    emit();
  }
  function pair() {
    if (!decoded || (requireScanStart && starts !== 1)) return;
    targetStarts = starts;
    clearTimers();
    if (quick || !requireScanStart) complete();
    else {
      phase = "clear";
      timer = setTimeout(() => fail("empty-timeout"), timeoutMs);
      emit();
    }
  }
  const off = [
    session.on("sourcescanstart", (e) => {
      if (e.sourceId !== sourceId) return;
      if (phase === "quiet") {
        quietEvents++;
        fail("idle-events");
      } else if (phase === "target") {
        if (now() - startedAt > timeoutMs) return fail("target-timeout");
        starts++;
        if (starts > 1) return fail("multiple-starts");
        pair();
      } else if (phase === "clear") {
        emptyStarts++;
        if (emptyStarts > 1) return fail("multiple-starts");
        emptyTimer = setTimeout(() => {
          if (phase === "clear" && readySource()) complete();
        }, emptySettleMs);
        emit();
      }
    }),
    session.on("sourcescaninput", (e) => {
      if (e.sourceId !== sourceId) return;
      if (phase === "quiet") fail("unexpected-scan");
      else if (phase === "target") {
        if (e.value !== token) return fail("unexpected-scan");
        if (decoded) return fail("repeated-scan");
        decoded = true;
        if (requireScanStart && starts === 0)
          pairTimer = setTimeout(() => fail("missing-start"), 350);
        pair();
      } else if (phase === "clear") fail("unexpected-scan");
    }),
    session.on("status", () => {
      if (
        !["idle", "complete", "failed", "destroyed"].includes(phase) &&
        !readySource()
      )
        fail("interrupted");
    }),
  ];
  return {
    on: (type, listener) => events.on(type, listener),
    getState: state,
    start() {
      if (phase !== "idle") throw new Error("Create a fresh check to retry");
      if (!readySource())
        throw new Error(
          "Connect and resume a scanner with a configured decoder before verification",
        );
      if (quick || !requireScanStart) enterTarget();
      else {
        phase = "quiet";
        timer = setTimeout(enterTarget, quietMs);
        emit();
      }
    },
    interrupt() {
      fail("interrupted");
    },
    destroy() {
      if (phase === "destroyed") return;
      clearTimers();
      off.forEach((fn) => fn());
      phase = "destroyed";
      events.clear();
    },
  };
}
