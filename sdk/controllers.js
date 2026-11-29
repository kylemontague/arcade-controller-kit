// SPDX-License-Identifier: Apache-2.0
import { validateProfile, DEFAULT_PROFILE } from "./profile.js";
import { PedalAdapter } from "./pedal.js";
import { NetumBleAdapter } from "./scanner.js";
import { NetumSerialAdapter } from "./serial.js";
export function createControllers({
  profile = DEFAULT_PROFILE,
  environment = {},
} = {}) {
  const validated = validateProfile(profile);
  const pedal = new PedalAdapter(validated.pedal, environment);
  const scanner =
    validated.scanner.transport === "serial"
      ? new NetumSerialAdapter(validated.scanner, environment)
      : new NetumBleAdapter(validated.scanner, environment);
  return {
    profile: validated,
    pedal,
    scanner,
    destroy() {
      pedal.destroy();
      return scanner.destroy();
    },
  };
}
