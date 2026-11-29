// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_PROFILE, validateProfile } from "./profile.js";
export function validateSessionConfiguration(input) {
  if (
    !input ||
    input.version !== 1 ||
    !Array.isArray(input.sources) ||
    !input.sources.length ||
    !Array.isArray(input.slots) ||
    !input.slots.length
  )
    throw new Error("Expected version-1 sources and slots");
  const ids = new Set(),
    keys = new Set();
  const sources = input.sources.map((source) => {
    if (
      !source ||
      typeof source.id !== "string" ||
      !/^[a-zA-Z][\w-]{0,63}$/.test(source.id) ||
      ids.has(source.id) ||
      !["scanner", "pedal"].includes(source.type)
    )
      throw new Error("Sources need unique IDs and scanner/pedal types");
    ids.add(source.id);
    const profile = validateProfile(source.profile ?? DEFAULT_PROFILE);
    if (source.type === "pedal") {
      if (!profile.pedal.enabled)
        throw new Error("A pedal source must be enabled");
      for (const code of profile.pedal.mode === "double-trigger"
        ? [profile.pedal.pressCode, profile.pedal.releaseCode]
        : [profile.pedal.pressCode]) {
        if (keys.has(code))
          throw new Error(`Pedal key ${code} is shared by multiple sources`);
        keys.add(code);
      }
    }
    if (
      source.inputKind !== undefined &&
      (source.type !== "pedal" ||
        !["pedal", "keyboard"].includes(source.inputKind))
    )
      throw new Error("Invalid input kind");
    return {
      id: source.id,
      type: source.type,
      profile,
      ...(source.type === "pedal"
        ? { inputKind: source.inputKind ?? "pedal" }
        : {}),
    };
  });
  const sourceMap = new Map(sources.map((s) => [s.id, s])),
    slotsSeen = new Set(),
    assigned = new Set();
  const slots = input.slots.map((slot) => {
    if (
      !slot ||
      typeof slot.id !== "string" ||
      !/^[a-zA-Z][\w-]{0,63}$/.test(slot.id) ||
      slotsSeen.has(slot.id) ||
      !Array.isArray(slot.required) ||
      !slot.required.length ||
      slot.required.some((x) => !["scanner", "pedal"].includes(x)) ||
      new Set(slot.required).size !== slot.required.length
    )
      throw new Error("Slots need unique IDs and valid required roles");
    slotsSeen.add(slot.id);
    const assignments = {};
    for (const [role, id] of Object.entries(slot.assignments ?? {})) {
      if (
        !["scanner", "pedal"].includes(role) ||
        sourceMap.get(id)?.type !== role ||
        assigned.has(id)
      )
        throw new Error("Source assignment has wrong type or is already used");
      assigned.add(id);
      assignments[role] = id;
    }
    return { id: slot.id, required: [...slot.required], assignments };
  });
  return { version: 1, sources, slots };
}
export function saveSessionConfiguration(
  configuration,
  storage = globalThis.localStorage,
) {
  const valid = validateSessionConfiguration(configuration);
  storage.setItem("arcade-controller-session-v1", JSON.stringify(valid));
  return valid;
}
export function loadSessionConfiguration(storage = globalThis.localStorage) {
  const text = storage.getItem("arcade-controller-session-v1");
  return text ? validateSessionConfiguration(JSON.parse(text)) : null;
}
