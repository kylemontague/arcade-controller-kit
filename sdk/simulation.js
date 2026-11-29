// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
export function createSimulatedAdapters() {
  const pedal = new Events(),
    scanner = new Events();
  let armed = false,
    connected = false;
  pedal.arm = () => {
    armed = true;
    pedal.emit("status", {
      armed: true,
      active: true,
      pressed: false,
      reason: "simulation-ready",
    });
  };
  pedal.disarm = (reason) => {
    armed = false;
    pedal.emit("change", {
      pressed: false,
      armed: false,
      active: false,
      reset: true,
      reason,
    });
    pedal.emit("status", { armed: false, active: false, reason });
  };
  scanner.connect = async () => {
    connected = true;
    scanner.emit("status", {
      connected: true,
      receiving: true,
      reason: "simulation-ready",
    });
  };
  scanner.disconnect = () => {
    connected = false;
    scanner.emit("status", {
      connected: false,
      receiving: false,
      reason: "disconnected",
    });
  };
  pedal.destroy = () => {
    pedal.disarm("destroyed");
    pedal.clear();
  };
  scanner.destroy = () => {
    scanner.disconnect();
    scanner.clear();
  };
  return {
    pedal,
    scanner,
    destroy() {
      pedal.destroy();
      scanner.destroy();
    },
    simulation: {
      setPedalPressed(pressed) {
        if (typeof pressed !== "boolean")
          throw new TypeError("pressed must be boolean");
        if (armed)
          pedal.emit("change", {
            pressed,
            armed: true,
            active: true,
            reset: false,
            reason: "simulated-signal",
          });
      },
      scan(value) {
        if (!connected) throw new Error("Connect simulated scanner first");
        if (typeof value !== "string" || !value.length)
          throw new TypeError("Scan value must be non-empty text");
        scanner.emit("scan", { value });
      },
    },
  };
}
