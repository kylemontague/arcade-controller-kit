import {
  createControllerSession,
  createCoverShooterInput,
  createDelimitedDecoder,
  validateSessionConfiguration,
  saveSessionConfiguration,
  loadSessionConfiguration,
} from "./sdk/index.js";
import { twoPlayerConfiguration } from "./examples/session-config.js";
import qrcode from "./vendor/qrcode.mjs";
import { describePedal,normalizePedalKeyCode } from "./source-status.js";
const $ = (id) => document.getElementById(id);
let session,
  helper,
  configuration = twoPlayerConfiguration(),
  records = [],
  generation = 0;
let activeMode = null;
const lastInputs = new Map(),
  sourceCards = new Map();
function log(type, data) {
  records.push({ time: new Date().toISOString(), type, ...data });
  $("log").textContent = records
    .slice(-150)
    .map((e) => JSON.stringify(e))
    .join("\n");
  $("log").scrollTop = $("log").scrollHeight;
}
function run(fn) {
  return async () => {
    try {
      await fn();
    } catch (error) {
      $("message").textContent = String(error);
      log("ERROR", { message: String(error) });
      render();
    }
  };
}
try {
  configuration = loadSessionConfiguration() ?? configuration;
} catch (error) {
  log("PROFILE_FALLBACK", { message: String(error) });
}
for (const [id, prefix] of [
  ["pedal-a", "a"],
  ["pedal-b", "b"],
]) {
  const profile = configuration.sources.find((s) => s.id === id)?.profile;
  if (profile) {
    $(prefix + "-press").value = profile.pedal.pressCode;
    $(prefix + "-release").value = profile.pedal.releaseCode;
  }
}
function render() {
  const selected = $("mode").value;
  const state = session?.getState();
  $("active-mode").textContent = !state
    ? "No session created — click Create / apply session."
    : `${activeMode === "simulation" ? "SIMULATION — real devices are not read" : "PHYSICAL DEVICES"} · ${state.destroyed ? "stopped" : state.paused ? "paused — resume to listen" : "listening"}${selected !== activeMode ? " · mode selection changed: Apply to switch" : ""}`;
  $("poweroff").disabled =
    activeMode !== "simulation" || !state || state.destroyed;
  if ($("poweroff").disabled) $("poweroff").checked = false;
  $("power-help").textContent =
    activeMode === "simulation"
      ? "Simulated power-off only: this does not sleep or turn off real hardware."
      : "Quit disconnects Bluetooth. No sleep or power-off command is sent to real hardware.";
  for (const button of document.querySelectorAll("[data-beep]")) {
    const id = state?.slots[button.dataset.beep]?.assignments.scanner;
    button.disabled =
      !id ||
      !state ||
      state.destroyed ||
      !session.getCapabilities(id).feedback.beep;
  }
  if (!state) return;
  $("state").textContent = JSON.stringify(state, null, 2);
  for (const source of configuration.sources) {
    const card = sourceCards.get(source.id);
    if (!card) continue;
    const current = state.sources[source.id];
    if (source.type === "pedal") {
      const display = describePedal({
        state: current,
        paused: state.paused,
        simulated: activeMode === "simulation",
        lastInput: lastInputs.get(source.id),
      });
      card.status.textContent = display.label;
      card.hint.textContent = display.hint;
      const last = lastInputs.get(source.id);
      card.last.textContent = last
        ? `Last key: ${last.code} ${last.edge}`
        : "No pedal key received in this session yet.";
    } else {
      card.status.textContent = state.destroyed
        ? "Stopped"
        : current.scanner.receiving
          ? "Connected — receiving notifications"
          : current.scanner.connected
            ? "Connected, not receiving"
            : "Disconnected";
      card.hint.textContent = current.scanner.decodedInput
        ? "Barcode decoder configured."
        : "No barcode decoder. Enable the observed CR framing and Apply before joining.";
    }
  }
  $("slot-cards").replaceChildren();
  for (const [id, slot] of Object.entries(state.slots)) {
    const card = document.createElement("p");
    card.textContent = `${id}: ${slot.ready ? "READY" : Object.keys(slot.assignments).length ? "assigned, waiting for input" : "UNASSIGNED"} · scanner: ${slot.assignments.scanner ?? "—"} · pedal: ${slot.assignments.pedal ?? "—"}${slot.assignments.pedal ? ` · ${slot.pedal.ready ? (slot.pedal.pressed ? "PRESSED" : "RELEASED") : "not synchronized"}` : ""}`;
    $("slot-cards").append(card);
  }
}
$("mode").onchange = render;
const phases = {
  scan: "Scan this join QR with your scanner.",
  "pedal-press": "Press your pedal.",
  "pedal-release": "Release your pedal.",
  "verify-scan": "Scan the same QR again to verify your scanner.",
  "verify-pedal-press": "Press the same pedal again.",
  "verify-pedal-release": "Release that pedal to complete joining.",
};
function observeJoin(e) {
  $("instructions").textContent =
    phases[e.phase] ??
    (e.phase === "complete"
      ? `${e.slotId} assigned.`
      : `Join cancelled: ${e.reason}`);
  log("JOIN", e);
  if (["complete", "cancelled"].includes(e.phase)) {
    $("qr").hidden = true;
    $("token").textContent = "";
  }
  if (
    e.phase === "complete" &&
    session.getCapabilities(e.scannerId).feedback.beep
  )
    session.feedback
      .beep({ slotId: e.slotId })
      .catch((error) => log("FEEDBACK_ERROR", { message: String(error) }));
  render();
}
function setupHelper() {
  helper?.destroy();
  helper = null;
  if (session && $("helper").checked) {
    helper = createCoverShooterInput(session, { delivery: "events" });
    helper.on("target", (e) => log("HELPER_TARGET", e));
  }
}
$("helper").onchange = setupHelper;
$("apply").onclick = run(async () => {
  helper?.destroy();
  session?.destroy();
  session = null;
  activeMode = null;
  sourceCards.clear();
  lastInputs.clear();
  $("devices").replaceChildren();
  generation++;
  $("qr").hidden = true;
  $("token").textContent = "";
  configuration = structuredClone(configuration);
  for (const [id, prefix] of [
    ["pedal-a", "a"],
    ["pedal-b", "b"],
  ]) {
    const source = configuration.sources.find((s) => s.id === id);
    if (!source) continue;
    source.profile ??= structuredClone(
      twoPlayerConfiguration().sources.find((s) => s.id === "pedal-b").profile,
    );
    source.profile.pedal.pressCode = normalizePedalKeyCode($(prefix + "-press").value);
    source.profile.pedal.releaseCode = normalizePedalKeyCode($(prefix + "-release").value);
  }
  configuration = validateSessionConfiguration(configuration);
  const simulated = $("mode").value === "simulation",
    decoderFactories = {};
  if (!simulated && $("delimiter").checked)
    for (const s of configuration.sources.filter((s) => s.type === "scanner"))
      decoderFactories[s.id] = () =>
        createDelimitedDecoder({ delimiter: "\r" });
  session = createControllerSession({
    configuration,
    simulation: simulated,
    decoderFactories,
    delivery: "events",
  });
  configuration = session.getConfiguration();
  activeMode = simulated ? "simulation" : "hardware";
  session.on("sourceinput", (e) => {
    lastInputs.set(e.sourceId, e);
    log("PEDAL_KEY", e);
    render();
  });
  for (const type of [
    "scan",
    "pedalchange",
    "feedback",
    "error",
    "assignment",
    "joinerror",
  ])
    session.on(type, (e) => {
      log(type.toUpperCase(), e);
      render();
    });
  session.on("join", observeJoin);
  session.on("status", render);
  setupHelper();
  $("devices").replaceChildren();
  for (const source of configuration.sources) {
    const section = document.createElement("section"),
      title = document.createElement("h2");
    title.textContent = source.id;
    section.append(title);
    const status = document.createElement("p"),
      hint = document.createElement("p"),
      last = document.createElement("p");
    status.setAttribute("role", "status");
    section.append(status, hint, last);
    sourceCards.set(source.id, { status, hint, last });
    if (source.type === "pedal") {
      const bindings = document.createElement("p");
      bindings.textContent = `Press: ${source.profile.pedal.pressCode} · Release: ${source.profile.pedal.mode === "held-key" ? "same key up" : source.profile.pedal.releaseCode}`;
      section.append(bindings);
    }

    const button = (text, fn) => {
      const b = document.createElement("button");
      b.textContent = text;
      b.onclick = run(fn);
      section.append(b);
    };
    if (source.type === "scanner") {
      button("Connect", () => session.connectScanner(source.id));
      button("Disconnect", () => session.disconnectScanner(source.id));
      if (simulated) {
        button("Scan join QR", () => {
          const join = session.join.getState();
          if (!join) throw new Error("Start joining first");
          session.simulateScan(source.id, join.token);
        });
        button("Scan target", () =>
          session.simulateScan(source.id, "target:duck-1"),
        );
      }
    } else if (simulated) {
      button("Pedal press", () => session.simulatePedal(source.id, true));
      button("Pedal release", () => session.simulatePedal(source.id, false));
    }
    $("devices").append(section);
  }
  session.resume();
  render();
  $("message").textContent = simulated
    ? "Simulated session active. Connect scanners and join slots."
    : "Physical session active. Connect each scanner separately. Press/release each pedal once to synchronize. Saved slot mappings are logical: verify that the chosen hardware matches them.";
});
for (const button of document.querySelectorAll("[data-join]"))
  button.onclick = run(() => {
    let join;
    try {
      if(!session)throw new Error('Create a session before joining.');
      join=session.join.start(button.dataset.join);
    } catch(error) {
      $('instructions').textContent=error.message==='Resume session before joining'?'Input is paused. Click Resume & listen for pedal, press/release once, then Join again.':error.message;
      $('instructions').scrollIntoView({block:'center'});throw error;
    }
    const qr = qrcode(0, "M");
    qr.addData(join.token);
    qr.make();
    $("qr-image").src = qr.createDataURL(6, 24);
    $("qr").hidden = false;
    $("token").textContent = join.token;
    $("instructions").focus();
    $("instructions").scrollIntoView({block:"center"});
  });
for (const button of document.querySelectorAll("[data-unassign]"))
  button.onclick = run(() => {
    session.unassign(button.dataset.unassign);
    render();
  });
for (const button of document.querySelectorAll("[data-beep]"))
  button.onclick = run(() =>
    session.feedback.beep({ slotId: button.dataset.beep }),
  );
$("cancel").onclick = run(() => session.join.cancel());
$("pause").onclick = run(() => session.pause());
$("resume").onclick = run(() => session.resume());
$("save").onclick = run(() => {
  configuration = saveSessionConfiguration(session.getConfiguration());
  $("message").textContent =
    "Logical source/slot assignments saved. Hardware permission and identity are not saved in this profile.";
});
$("clear-saved").onclick = run(() => {
  localStorage.removeItem("arcade-controller-session-v1");
  configuration = twoPlayerConfiguration();
  $("message").textContent =
    "Saved configuration cleared. Apply to rebuild the default session.";
});
$("shutdown").onclick = run(async () => {
  const current = generation;
  const results = await session.shutdown({
    powerOffScanners: $("poweroff").checked,
  });
  if (current === generation) {
    helper?.destroy();
    log("SHUTDOWN", { results });
    render();
    const failed = results.filter((r) => r.scanner.status === "failed");
    $("message").textContent =
      activeMode === "simulation"
        ? "Simulation stopped. No real device was powered off."
        : `Session disconnected. No real power-off command was sent.${failed.length ? " Unsupported power-off requests are recorded in the report." : ""}`;
  }
});
$("export").onclick = run(() => {
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          {
            version: "0.6",
            configuration: session?.getConfiguration(),
            records,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "controller-session-report.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
window.addEventListener("blur", () => {
  if (activeMode === "simulation") session?.pause("focus-lost");
});
window.addEventListener("pagehide", () => {
  helper?.destroy();
  session?.destroy();
});

render();
