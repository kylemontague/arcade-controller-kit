import { DEFAULT_PROFILE } from "../sdk/index.js";
export function twoPlayerConfiguration() {
  const second = structuredClone(DEFAULT_PROFILE);
  second.pedal.pressCode = "KeyN";
  second.pedal.releaseCode = "KeyM";
  return {
    version: 1,
    sources: [
      { id: "scanner-a", type: "scanner" },
      { id: "pedal-a", type: "pedal" },
      { id: "scanner-b", type: "scanner" },
      { id: "pedal-b", type: "pedal", profile: second },
    ],
    slots: [
      { id: "controller-1", required: ["scanner", "pedal"], assignments: {} },
      { id: "controller-2", required: ["scanner", "pedal"], assignments: {} },
    ],
  };
}
