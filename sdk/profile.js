// SPDX-License-Identifier: Apache-2.0
const uuid =
  /^(?:[0-9a-f]{4}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const DEFAULT_PROFILE = Object.freeze({
  version: 1,
  pedal: Object.freeze({
    enabled: true,
    mode: "double-trigger",
    pressCode: "KeyB",
    releaseCode: "KeyV",
  }),
  scanner: Object.freeze({
    discovery: "all",
    optionalServices: Object.freeze(["180a", "180f", "fff0", "18f0"]),
  }),
});
export function validateProfile(input) {
  if (!input || input.version !== 1)
    throw new Error("Unsupported controller profile version");
  const p = input.pedal,
    s = input.scanner;
  if (
    !p ||
    typeof p.enabled !== "boolean" ||
    !["double-trigger", "held-key"].includes(p.mode)
  )
    throw new Error("Invalid pedal configuration");
  for (const code of [p.pressCode, p.releaseCode]) {
    if (
      typeof code !== "string" ||
      !/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(code) ||
      [
        "Escape",
        "Unidentified",
        "ControlLeft",
        "ControlRight",
        "AltLeft",
        "AltRight",
        "MetaLeft",
        "MetaRight",
        "ShiftLeft",
        "ShiftRight",
      ].includes(code)
    )
      throw new Error("Choose ordinary, unmodified pedal key codes");
  }
  if (p.mode === "double-trigger" && p.pressCode === p.releaseCode)
    throw new Error("Press and release need different keys");
  if (
    !s ||
    !["all", "fff0", "18f0"].includes(s.discovery) ||
    !Array.isArray(s.optionalServices) ||
    s.optionalServices.length > 32 ||
    !s.optionalServices.every((x) => typeof x === "string" && uuid.test(x))
  )
    throw new Error("Invalid scanner service configuration");
  if (s.transport !== undefined && !["ble", "serial"].includes(s.transport))
    throw new Error("Invalid scanner transport");
  if (
    s.transport === "serial" &&
    (!Number.isInteger(s.serialBaudRate) ||
      s.serialBaudRate < 1 ||
      s.serialBaudRate > 3000000)
  )
    throw new Error("Configure an explicit serial baud rate");
  if (
    s.namePrefix !== undefined &&
    (typeof s.namePrefix !== "string" ||
      !s.namePrefix.length ||
      s.namePrefix.length > 248)
  )
    throw new Error("Invalid BLE name prefix");
  for (const key of ["excludeNames", "excludeNamePrefixes"])
    if (
      s[key] !== undefined &&
      (!Array.isArray(s[key]) ||
        s[key].length > 32 ||
        !s[key].every(
          (v) => typeof v === "string" && v.length > 0 && v.length <= 248,
        ))
    )
      throw new Error("Invalid BLE name exclusions");
  return {
    version: 1,
    pedal: { ...p },
    scanner: {
      discovery: s.discovery,
      ...(s.transport ? { transport: s.transport } : {}),
      ...(s.serialBaudRate ? { serialBaudRate: s.serialBaudRate } : {}),
      ...(s.namePrefix ? { namePrefix: s.namePrefix } : {}),
      ...(s.excludeNames ? { excludeNames: [...s.excludeNames] } : {}),
      ...(s.excludeNamePrefixes
        ? { excludeNamePrefixes: [...s.excludeNamePrefixes] }
        : {}),
      optionalServices: [
        ...new Set(s.optionalServices.map((x) => x.toLowerCase())),
      ],
    },
  };
}
export function bindingConflicts(profile, gameBindings = {}) {
  const p = validateProfile(profile).pedal;
  if (!p.enabled) return [];
  const codes =
    p.mode === "double-trigger" ? [p.pressCode, p.releaseCode] : [p.pressCode];
  return Object.entries(gameBindings)
    .filter(([, code]) => codes.includes(code))
    .map(([action, code]) => ({ action, code }));
}
export function saveProfile(profile, storage = globalThis.localStorage) {
  const valid = validateProfile(profile);
  storage.setItem("arcade-controller-profile-v1", JSON.stringify(valid));
  return valid;
}
export function loadProfile(storage = globalThis.localStorage) {
  const text = storage.getItem("arcade-controller-profile-v1");
  return validateProfile(text ? JSON.parse(text) : DEFAULT_PROFILE);
}
