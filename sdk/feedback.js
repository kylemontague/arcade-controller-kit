// SPDX-License-Identifier: Apache-2.0
export class UnsupportedCommandError extends Error {
  constructor(command) {
    super(`${command} is not hardware-verified for this adapter`);
    this.name = "UnsupportedCommandError";
    this.code = "unsupported-command";
  }
}
/** Deliberately no transport writes. Real commands remain unavailable until verified. */
export function createFeedback({ simulated, isConnected, onResult, powerOff }) {
  async function run(command, options = {}) {
    if (!simulated) throw new UnsupportedCommandError(command);
    if (!isConnected())
      throw new Error("Connect scanner before requesting feedback");
    if (command === "beep" && (options.pattern ?? "identify") !== "identify")
      throw new Error("Only identify pattern is defined");
    const result = Object.freeze({
      command,
      status: "simulated",
      effectConfirmed: false,
    });
    if (command === "powerOff") powerOff();
    onResult(result);
    return result;
  }
  return Object.freeze({
    beep: (options) => run("beep", options),
    powerOff: () => run("powerOff"),
  });
}
