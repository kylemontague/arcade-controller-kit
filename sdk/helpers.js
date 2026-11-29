// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
/** Optional game-side policy. The underlying control stream stays ungated. */
export function createCoverShooterInput(
  controls,
  { delivery = "frames", maxQueuedTargets = 128 } = {},
) {
  if (
    !["frames", "events"].includes(delivery) ||
    !Number.isInteger(maxQueuedTargets) ||
    maxQueuedTargets < 1
  )
    throw new Error("Invalid helper delivery/queue options");
  const events = new Events();
  let targets = [],
    destroyed = false,
    dropped = 0;
  const slotState = (state, slotId) =>
    state.slots ? state.slots[slotId] : state;
  const exposed = (slot) =>
    Boolean(slot?.ready && slot.pedal.ready && slot.pedal.pressed);
  const off = [
    controls.on("scan", (scan) => {
      if (destroyed || !exposed(slotState(controls.getState(), scan.slotId)))
        return;
      if (delivery === "frames") {
        if (targets.length >= maxQueuedTargets) {
          targets.shift();
          events.emit("overflow", { droppedTargets: ++dropped });
        }
        targets.push(scan);
      }
      events.emit("target", scan);
    }),
    controls.on("status", (state) => {
      // Invalidate pending targets when their slot becomes unavailable.
      targets = targets.filter((target) => {
        const slot = slotState(state, target.slotId);
        return !state.paused && slot?.ready;
      });
    }),
  ];
  return {
    on: (type, fn) => events.on(type, fn),
    readFrame() {
      if (destroyed) throw new Error("Helper has been destroyed");
      const frame = { ...controls.getState(), targets };
      targets = [];
      return frame;
    },
    isExposed(slotId) {
      return exposed(slotState(controls.getState(), slotId));
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      targets = [];
      off.forEach((fn) => fn());
      events.clear();
    },
  };
}
