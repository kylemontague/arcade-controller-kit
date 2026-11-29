// SPDX-License-Identifier: Apache-2.0
import { NETUM } from "./scanner-uuids.js";
export function buildDiscoveryOptions(config, discovery = config.discovery) {
  if (!["all", "fff0", "18f0"].includes(discovery))
    throw new Error("Unknown BLE discovery mode");
  const optionalServices = [
    ...new Set([
      ...config.optionalServices.map((s) =>
        s.length === 4 ? parseInt(s, 16) : s,
      ),
      NETUM.service,
      NETUM.alternate,
    ]),
  ];
  // All-device fallback intentionally removes both inclusion and exclusion rules.
  if (discovery === "all") return { acceptAllDevices: true, optionalServices };
  const filter = {
    services: [discovery === "fff0" ? NETUM.service : NETUM.alternate],
  };
  if (config.namePrefix) filter.namePrefix = config.namePrefix;
  const exclusionFilters = [
    ...(config.excludeNames ?? []).map((name) => ({ name })),
    ...(config.excludeNamePrefixes ?? []).map((namePrefix) => ({ namePrefix })),
  ];
  return {
    filters: [filter],
    optionalServices,
    ...(exclusionFilters.length ? { exclusionFilters } : {}),
  };
}
