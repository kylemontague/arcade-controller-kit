// SPDX-License-Identifier: Apache-2.0
// Pure game rules and perspective projection. No SDK or browser imports.
export function createRangeModel({
  runId,
  random = Math.random,
  maxActive = 12,
  practice = false,
  clayLimit = 5,
  ammunition = 15,
} = {}) {
  if (typeof runId !== "string" || !/^[A-Z0-9]{1,8}$/.test(runId))
    throw new Error("Provide a 1–8 character uppercase alphanumeric run ID");
  for (const n of [maxActive, clayLimit, ammunition])
    if (!Number.isInteger(n) || n < 1)
      throw new Error("Round limits must be positive integers");
  let nextId = 0,
    clock = 0,
    complete = false,
    reason = null,
    latestAttemptId = null;
  const targets = new Map(),
    settled = new Map(),
    pending = new Set(),
    spent = new Set();
  const stats = { launched: 0, hits: 0, escaped: 0, attempts: 0, cancelled: 0 };
  function remember(value, outcome) {
    settled.set(value, outcome);
    if (settled.size > 512) settled.delete(settled.keys().next().value);
  }
  function finish() {
    if (practice || complete || pending.size) return;
    if (stats.attempts >= ammunition) {
      reason = "ammunition";
      stats.cancelled += targets.size;
      for (const target of targets.values())
        remember(target.value, "cancelled");
      targets.clear();
      complete = true;
    } else if (stats.launched >= clayLimit && !targets.size) {
      reason = "clays";
      complete = true;
    }
  }
  function state() {
    return {
      ...stats,
      active: targets.size,
      pending: pending.size,
      practice,
      complete,
      reason,
      score: stats.hits * 100,
      clayLimit: practice ? null : clayLimit,
      claysRemaining: practice ? null : Math.max(0, clayLimit - stats.launched),
      ammunition: practice ? null : ammunition,
      ammoRemaining: practice ? null : Math.max(0, ammunition - stats.attempts),
      targetRate: stats.launched ? stats.hits / stats.launched : null,
      attemptAccuracy:
        stats.attempts && stats.attempts >= stats.hits
          ? stats.hits / stats.attempts
          : null,
    };
  }
  function resolveAttempt(id, { outcome, value } = {}) {
    if (!pending.delete(id)) return { outcome: "unfunded", target: null };
    let result = { outcome, target: null };
    if (outcome === "decoded") {
      const target = targets.get(value);
      if (target) {
        targets.delete(value);
        remember(value, "repeat");
        stats.hits++;
        result = { outcome: "hit", target };
      } else
        result = { outcome: settled.get(value) ?? "unknown", target: null };
    }
    finish();
    return result;
  }
  return {
    launch({ durationMs = 6000, launchMs = 850, stationary = false } = {}) {
      if (
        complete ||
        (!practice &&
          (stats.launched >= clayLimit || stats.attempts >= ammunition)) ||
        targets.size >= maxActive
      )
        return null;
      if (!Number.isFinite(durationMs) || durationMs < 1000)
        throw new Error("Flight duration must be at least one second");
      if (!Number.isFinite(launchMs) || launchMs < 200 || launchMs > 3000)
        throw new Error("Launch time must be 200–3000 ms");
      const id = ++nextId;
      const target = Object.freeze({
        id,
        value: `${runId}${id.toString(36).toUpperCase().padStart(2, "0")}`,
        bornAt: clock,
        durationMs,
        launchMs,
        stationary,
        direction: random() < 0.5 ? 1 : -1,
        lane: 0.12 + random() * 0.76,
        spread: 0.2 + random() * 0.18,
        lift: 0.36 + random() * 0.08,
      });
      targets.set(target.value, target);
      stats.launched++;
      return target;
    },
    advance(time) {
      if (!Number.isFinite(time) || time < clock)
        throw new Error("Game time must move forward");
      clock = time;
      const escaped = [];
      for (const [value, target] of targets)
        if (clock - target.bornAt >= target.durationMs) {
          targets.delete(value);
          remember(value, "expired");
          stats.escaped++;
          escaped.push(target);
        }
      finish();
      return escaped;
    },
    attempt(id) {
      if (!Number.isInteger(id) || id < 1)
        throw new Error("Attempt requires its helper ID");
      if (spent.has(id)) return false;
      latestAttemptId = id;
      if (complete || (!practice && stats.attempts >= ammunition)) return false;
      spent.add(id);
      if (spent.size > 512) spent.delete(spent.values().next().value);
      pending.add(id);
      stats.attempts++;
      return true;
    },
    resolveAttempt,
    resolveScan(value) {
      // Game policy: a valid decode can use the latest funded start even if older
      // missed attempts make the SDK's exact association ambiguous.
      if (!pending.has(latestAttemptId))
        return { outcome: "unfunded", target: null };
      return {
        ...resolveAttempt(latestAttemptId, { outcome: "decoded", value }),
        attemptId: latestAttemptId,
        policy: "latest-start",
      };
    },
    getTargets: () => [...targets.values()],
    ownsCode: (value) => targets.has(value) || settled.has(value),
    getState: state,
    position(target, width, height, baseSize) {
      const t = Math.max(
        0,
        Math.min(1, (clock - target.bornAt) / target.durationMs),
      );
      const base = Math.min(baseSize, width - 32, height - 48);
      if (target.stationary)
        return {
          x: 16 + Math.max(0, width - base - 32) * target.lane,
          y: Math.max(16, (height - base) * 0.3),
          size: base,
          scale: 1,
          progress: t,
        };
      // Launch velocity uses real elapsed milliseconds, independent of the cutoff window.
      const elapsed = t * target.durationMs;
      const distance =
        0.82 * (1 - Math.exp(-elapsed / target.launchMs)) + 0.18 * t;
      // Keep the QR at a readable fixed size throughout flight.
      const size = base;
      const arc = Math.min(1, elapsed / (target.launchMs * 2.2));
      const startX = width * (0.48 + (target.lane - 0.5) * 0.08);
      const endX = width * (0.5 + target.direction * target.spread);
      const centerX = startX + (endX - startX) * distance;
      const centerY =
        (height + base * 0.25) * (1 - distance) +
        height * 0.4 * distance -
        Math.sin(Math.PI * arc) * height * target.lift;
      return {
        x: Math.max(16, Math.min(width - size - 16, centerX - size / 2)),
        y: Math.max(16, centerY - size / 2),
        size,
        scale: size / base,
        progress: t,
      };
    },
    cancelTargets() {
      stats.cancelled += targets.size;
      targets.clear();
      pending.clear();
      latestAttemptId = null;
    },
  };
}
