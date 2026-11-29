import {
  createControllers,
  DEFAULT_PROFILE,
  loadProfile,
  validateProfile,
} from "./sdk/index.js";
import { mountSetup } from "./setup.js";
const $ = (id) => document.getElementById(id);
let profile,
  controllers,
  unmount,
  records = [],
  epoch = 0;
function log(type, data) {
  records.push({ time: new Date().toISOString(), type, ...data });
  $("log").textContent = records
    .slice(-250)
    .map((r) => JSON.stringify(r))
    .join("\n");
  $("log").scrollTop = $("log").scrollHeight;
}
try {
  profile = loadProfile();
} catch (error) {
  profile = validateProfile(DEFAULT_PROFILE);
  log("PROFILE_FALLBACK", { message: String(error) });
}
function install(next) {
  controllers?.destroy();
  profile = validateProfile(next);
  controllers = createControllers({ profile });
  ++epoch;
  $("pedal-state").textContent = "RELEASED / INACTIVE";
  $("pedal-help").textContent =
    "Start, then press and release once to establish the released state. Press again and hold to test.";
  $("scanner-state").textContent = "Disconnected";
  $("inventory").textContent = "";
  $("connect").disabled = false;
  controllers.pedal.on("change", (state) => {
    $("pedal-state").textContent = state.pressed ? "PRESSED" : "RELEASED";
    log("PEDAL_CHANGE", state);
  });
  controllers.pedal.on("status", (state) => {
    $("pedal-help").textContent =
      state.reason === "awaiting-release"
        ? "Press and release once to synchronize. This first cycle will not produce a press event."
        : state.active
          ? "Ready. Press and hold, then release."
          : "Inactive. Start again to test.";
    log("PEDAL_STATUS", state);
  });
  controllers.pedal.on("input", (data) => log("PEDAL_INPUT", data));
  controllers.scanner.on("status", (state) => {
    $("scanner-state").textContent = state.connected
      ? `${state.name}: ${state.receiving ? "receiving notifications" : "connected, SDK notify characteristic unavailable"}`
      : state.reason;
    log("SCANNER_STATUS", state);
  });
  controllers.scanner.on("inventory", (data) => {
    $("inventory").textContent = JSON.stringify(data, null, 2);
    log("GATT_INVENTORY", { entries: data });
  });
  controllers.scanner.on("error", (data) => log("SCANNER_ERROR", data));
  controllers.scanner.on("data", ({ bytes, ...data }) =>
    log("SCANNER_DATA", {
      ...data,
      hex: Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" "),
    }),
  );
  log("PROFILE_APPLIED", { profile });
}
install(profile);
unmount = mountSetup($("setup"), {
  profile,
  gameBindings: { throwBomb: "KeyB" },
  onApply: install,
});
$("start").onclick = () => {
  try {
    controllers.pedal.arm();
  } catch (error) {
    log("ERROR", { message: String(error) });
    $("pedal-help").textContent = error.message;
  }
};
$("stop").onclick = () => controllers.pedal.disarm();
$("connect").onclick = async () => {
  const current = epoch;
  $("connect").disabled = true;
  try {
    await controllers.scanner.connect();
  } catch (error) {
    if (current === epoch) log("ERROR", { message: String(error) });
  } finally {
    if (current === epoch) $("connect").disabled = false;
  }
};
$("disconnect").onclick = () => controllers.scanner.disconnect();
$("scanner-setup").onclick = () => {
  controllers.pedal.disarm("scanner-setup");
  controllers.scanner.disconnect();
};
$("clear").onclick = () => {
  records = [];
  $("log").textContent = "";
};
$("export").onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ kit: "0.6", profile, records }, null, 2)], {
      type: "application/json",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "controller-kit-report.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$("support").textContent =
  `Secure context: ${globalThis.isSecureContext ? "yes" : "no"} · Web Bluetooth: ${Boolean(navigator.bluetooth)}`;
window.addEventListener(
  "pagehide",
  () => {
    controllers.destroy();
    unmount();
  },
  { once: true },
);
