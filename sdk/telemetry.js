// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
/** Polls only injected, verified readers. No wire format is inferred here. */
export function createTelemetry({
  readBattery,
  readFirmware,
  intervalMs = 300000,
  canRead = () => true,
  canPoll = canRead,
  now = () => Date.now(),
  schedule = setTimeout,
  unschedule = clearTimeout,
} = {}) {
  if (
    !Number.isFinite(intervalMs) ||
    intervalMs < 1000 ||
    intervalMs > 2147483647
  )
    throw new Error("Telemetry interval must be 1000–2147483647 ms");
  if (
    (readBattery !== undefined && typeof readBattery !== "function") ||
    (readFirmware !== undefined && typeof readFirmware !== "function")
  )
    throw new Error("Telemetry readers must be functions");
  if (!readBattery && !readFirmware)
    throw new Error("Provide at least one verified telemetry reader");
  const events = new Events();
  let active = false,
    destroyed = false,
    timer = null,
    inFlight = null,
    generation = 0;
  let battery = null,
    firmware = null;
  const state = () => ({
    active,
    battery: battery ? { ...battery } : null,
    firmware: firmware ? { ...firmware } : null,
  });
  function arm() {
    if (active && !destroyed && timer === null)
      timer = schedule(() => {
        timer = null;
        void refresh({ automatic: true });
      }, intervalMs);
  }
  function refresh({ automatic = false } = {}) {
    const available = automatic ? canPoll : canRead;
    if (destroyed) return Promise.reject(new Error("Telemetry destroyed"));
    if (inFlight) return inFlight;
    if (!available()) {
      if (active && timer === null) arm();
      return Promise.resolve(state());
    }
    if (timer !== null) {
      unschedule(timer);
      timer = null;
    }
    const current = generation;
    inFlight = Promise.resolve().then(async () => {
      try {
        if (readFirmware && !firmware) {
          const value = await readFirmware();
          if (typeof value !== "string" || !value.length)
            throw new Error("Firmware reader must return non-empty text");
          if (current !== generation || !available()) return state();
          firmware = { value, updatedAt: now() };
          events.emit("firmware", { ...firmware });
        }
        if (readBattery) {
          const percent = await readBattery();
          if (!Number.isFinite(percent) || percent < 0 || percent > 100)
            throw new Error("Battery reader must return 0–100 percent");
          if (current !== generation || !available()) return state();
          battery = { percent, updatedAt: now() };
          events.emit("battery", { ...battery });
        }
      } catch (error) {
        if (current === generation)
          events.emit("error", {
            code: "telemetry-read-failed",
            message: String(error),
          });
      } finally {
        inFlight = null;
        arm();
      }
      return state();
    });
    return inFlight;
  }
  function stop() {
    active = false;
    generation++;
    if (timer !== null) unschedule(timer);
    timer = null;
  }
  return {
    getCapabilities: () => ({
      battery: Boolean(readBattery),
      firmware: Boolean(readFirmware),
    }),
    reset() {
      generation++;
      battery = null;
      firmware = null;
    },
    on: (type, fn) => events.on(type, fn),
    getState: state,
    refresh,
    start() {
      if (destroyed) throw new Error("Telemetry destroyed");
      if (active) return;
      active = true;
      void refresh({ automatic: true });
    },
    stop,
    destroy() {
      stop();
      destroyed = true;
      events.clear();
    },
  };
}
