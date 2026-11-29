// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_PROFILE, validateProfile } from "./profile.js";
const KEY = "arcade-controller-known-devices-v1";
function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
// Preferences and past evidence only. Every connection still needs a live check.
export function createControllerMemory({
  storage = browserStorage(),
  key = KEY,
  now = () => Date.now(),
  maxAgeMs = 30 * 86400000,
  maxEntries = 16,
} = {}) {
  if (
    !Number.isFinite(maxAgeMs) ||
    maxAgeMs < 1 ||
    !Number.isInteger(maxEntries) ||
    maxEntries < 1 ||
    maxEntries > 100
  )
    throw new Error("Invalid controller memory bounds");
  let records = [],
    available = Boolean(storage);
  function validate(r) {
    if (
      !r ||
      r.version !== 1 ||
      typeof r.id !== "string" ||
      !r.id.length ||
      r.id.length > 512 ||
      typeof r.name !== "string" ||
      r.name.length > 248 ||
      typeof r.slotId !== "string" ||
      !/^[a-zA-Z][\w-]{0,63}$/.test(r.slotId) ||
      !["decoded-only", "manual-attempts"].includes(r.inputMode) ||
      !["tutorial", "quick", "diagnostic", "pairing"].includes(r.method) ||
      r.simulated !== false ||
      !Number.isFinite(r.verifiedAt) ||
      r.verifiedAt > now() + 300000 ||
      now() - r.verifiedAt >= maxAgeMs ||
      (r.firmware !== null &&
        (typeof r.firmware !== "string" || r.firmware.length > 512))
    )
      throw new Error("Invalid or expired remembered controller");
    let pedal;
    if (r.pedal) {
      const p = r.pedal;
      if (
        !["pedal", "keyboard"].includes(p.inputKind) ||
        typeof p.sourceId !== "string" ||
        !/^[a-zA-Z][\w-]{0,63}$/.test(p.sourceId)
      )
        throw new Error("Invalid remembered input");
      const profile = validateProfile({
        ...DEFAULT_PROFILE,
        pedal: {
          enabled: true,
          mode: p.mode,
          pressCode: p.pressCode,
          releaseCode: p.releaseCode,
        },
      });
      pedal = {
        sourceId: p.sourceId,
        inputKind: p.inputKind,
        ...profile.pedal,
      };
    }
    return {
      version: 1,
      id: r.id,
      name: r.name,
      slotId: r.slotId,
      inputMode: r.inputMode,
      method: r.method,
      firmware: r.firmware,
      verifiedAt: r.verifiedAt,
      simulated: false,
      ...(pedal ? { pedal } : {}),
    };
  }
  try {
    const text = storage?.getItem(key);
    if (text && text.length <= 262144) {
      const parsed = JSON.parse(text);
      if (parsed.version === 1 && Array.isArray(parsed.devices))
        for (const r of parsed.devices.slice(0, 100)) {
          try {
            const valid = validate(r);
            if (!records.some((x) => x.id === valid.id)) records.push(valid);
          } catch {}
        }
    }
  } catch {
    available = false;
  }
  function list() {
    records = records.filter((r) => {
      try {
        validate(r);
        return true;
      } catch {
        return false;
      }
    });
    records.sort((a, b) => b.verifiedAt - a.verifiedAt);
    return structuredClone(records.slice(0, maxEntries));
  }
  function persist() {
    records = list();
    try {
      if (!storage) throw new Error("No browser storage");
      storage.setItem(key, JSON.stringify({ version: 1, devices: records }));
      available = true;
      return "saved";
    } catch {
      available = false;
      return "unavailable";
    }
  }
  return {
    list,
    get: (id) => list().find((r) => r.id === id) ?? null,
    match(identity, { firmware, inputMode } = {}) {
      if (identity?.transport !== "ble" || identity.scope !== "browser-origin")
        return null;
      const record = list().find((r) => r.id === identity.id);
      if (!record || record.inputMode !== inputMode) return null;
      if (record.firmware !== null && firmware === undefined) return null;
      if (record.firmware !== null && record.firmware !== firmware) {
        records = records.filter((r) => r.id !== identity.id);
        persist();
        return null;
      }
      return structuredClone(record);
    },
    remember(record) {
      const valid = validate(record);
      records = list().filter((r) => r.id !== valid.id);
      records.unshift(valid);
      return persist();
    },
    forget(id) {
      records = list().filter((r) => r.id !== id);
      return persist();
    },
    clear() {
      records = [];
      return persist();
    },
    getState: () => ({ persistent: available, count: list().length, maxAgeMs }),
  };
}
