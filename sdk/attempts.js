// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
/** Optional association policy. No hardware failure/target hit is inferred by the core. */
export function createScanAttempts(
  controls,
  { timeoutMs = 3000, maxPending = 128, now = () => performance.now() } = {},
) {
  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs < 100 ||
    timeoutMs > 60000 ||
    !Number.isInteger(maxPending) ||
    maxPending < 1 ||
    maxPending > 10000
  )
    throw new Error("Invalid scan-attempt bounds");
  const events = new Events(),
    pending = new Map();
  let sequence = 0,
    destroyed = false;
  const key = (e) => e.sourceId ?? e.source;
  function finish(attempt, outcome, scan) {
    if (!pending.has(attempt.id)) return;
    pending.delete(attempt.id);
    clearTimeout(attempt.timer);
    events.emit(
      "result",
      Object.freeze({
        id: attempt.id,
        start: attempt.start,
        outcome,
        scan: scan ?? null,
        inferred: outcome !== "cancelled",
        association: "time-window",
        timeoutMs,
      }),
    );
  }
  function expire() {
    for (const a of [...pending.values()])
      if (now() >= a.expiresAt)
        finish(a, a.ambiguous ? "ambiguous" : "no-scan-observed");
  }
  function cancel(predicate = () => true) {
    for (const a of [...pending.values()])
      if (predicate(a)) finish(a, "cancelled");
  }
  const off = [
    controls.on("scanstart", (start) => {
      if (destroyed) return;
      expire();
      if (destroyed) return;
      if (pending.size >= maxPending) {
        const oldest = pending.values().next().value;
        finish(oldest, "cancelled");
        events.emit("overflow", { policy: "cancel-oldest" });
      }
      if (destroyed) return;
      const attempt = {
        id: ++sequence,
        start,
        ambiguous: false,
        expiresAt: now() + timeoutMs,
      };
      attempt.timer = setTimeout(
        () =>
          finish(attempt, attempt.ambiguous ? "ambiguous" : "no-scan-observed"),
        timeoutMs,
      );
      pending.set(attempt.id, attempt);
      events.emit("start", Object.freeze({ id: attempt.id, start }));
    }),
    controls.on("scan", (scan) => {
      if (destroyed) return;
      expire();
      if (destroyed) return;
      const candidates = [...pending.values()].filter(
        (a) => key(a.start) === key(scan) && a.start.slotId === scan.slotId,
      );
      if (candidates.length === 1 && !candidates[0].ambiguous)
        finish(candidates[0], "decoded", scan);
      else {
        for (const a of candidates) a.ambiguous = true;
        events.emit("unassociatedscan", {
          scan,
          reason: candidates.length ? "ambiguous" : "no-pending-start",
        });
      }
    }),
    controls.on("status", (state) => {
      if (state.paused || state.destroyed) {
        cancel();
        return;
      }
      cancel((a) =>
        state.sources
          ? !state.sources[key(a.start)]?.scanner.connected
          : !state.scanner.connected,
      );
    }),
    controls.on("assignment", () => cancel()),
  ];
  return {
    on: (type, listener) => events.on(type, listener),
    getState: () => ({ pending: pending.size, destroyed }),
    reset: () => cancel(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      off.forEach((fn) => fn());
      cancel();
      events.clear();
    },
  };
}
