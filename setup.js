// SPDX-License-Identifier: Apache-2.0
import {
  DEFAULT_PROFILE,
  validateProfile,
  bindingConflicts,
  saveProfile,
} from "./sdk/index.js";
// Optional UI consumer. The SDK never imports this component.
export function mountSetup(
  root,
  { profile = DEFAULT_PROFILE, gameBindings = {}, onApply } = {},
) {
  root.innerHTML = `<h2>Controller profile</h2>
    <label><input data-field="enabled" type="checkbox"> Enable pedal</label>
    <label>Pedal output <select data-field="mode"><option value="double-trigger">Double trigger</option><option value="held-key">One held key</option></select></label>
    <label>Press code <input data-field="pressCode" aria-label="Pedal press code"></label>
    <label>Release code <input data-field="releaseCode" aria-label="Pedal release code"></label>
    <p>Use browser key codes such as KeyB, KeyV, or F13. Double trigger uses two key taps; held-key mode uses key-down and key-up from one key. This profile does not program the pedal: match it to ElfKey.</p>
    <label>BLE discovery <select data-field="discovery"><option value="all">All nearby BLE devices (fallback)</option><option value="fff0">Advertises FFF0</option><option value="18f0">Advertises 18F0</option></select></label>
    <label>Optional GATT services <input data-field="services"></label>
    <p>SDK profile: FFF0 service / FFF1 notifications. These UUIDs are verified in vendor code; scanner hardware behavior remains untested.</p>
    <button data-save>Save and apply profile</button><p data-message role="status"></p>`;
  const field = (key) => root.querySelector(`[data-field="${key}"]`);
  field("enabled").checked = profile.pedal.enabled;
  for (const key of ["mode", "pressCode", "releaseCode"])
    field(key).value = profile.pedal[key];
  field("discovery").value = profile.scanner.discovery;
  field("services").value = profile.scanner.optionalServices.join(",");
  const message = root.querySelector("[data-message]");
  const read = () =>
    validateProfile({
      version: 1,
      pedal: {
        enabled: field("enabled").checked,
        mode: field("mode").value,
        pressCode: field("pressCode").value.trim(),
        releaseCode: field("releaseCode").value.trim(),
      },
      scanner: {
        ...profile.scanner,
        discovery: field("discovery").value,
        optionalServices: field("services")
          .value.split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      },
    });
  const warnings = (value) =>
    bindingConflicts(value, gameBindings)
      .map((c) => `${c.code} is also assigned to game action “${c.action}”.`)
      .join(" ");
  const update = () => {
    field("releaseCode").disabled = field("mode").value === "held-key";
    try {
      message.textContent =
        warnings(read()) || "No conflicts with the supplied game bindings.";
    } catch (error) {
      message.textContent = error.message;
    }
  };
  root.oninput = update;
  root.onchange = update;
  update();
  root.querySelector("[data-save]").onclick = () => {
    try {
      const valid = read();
      // Apply even when browser storage is unavailable; report persistence separately.
      onApply?.(valid);
      try {
        saveProfile(valid);
        message.textContent =
          "Profile applied and saved in this browser. " + warnings(valid);
      } catch {
        message.textContent =
          "Profile applied for this session; browser storage unavailable. " +
          warnings(valid);
      }
    } catch (error) {
      message.textContent = error.message;
    }
  };
  return () => {
    root.oninput = root.onchange = null;
    root.replaceChildren();
  };
}
