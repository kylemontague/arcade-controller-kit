// SPDX-License-Identifier: Apache-2.0
import { NetumBleAdapter, DEFAULT_PROFILE } from "./sdk/index.js";
import qrcode from "./vendor/qrcode.mjs";
import {
  createReadingEventCounter,
  cleanupEvidence,
} from "./trigger-evidence.js";
const readingCounter = createReadingEventCounter();
const $ = (id) => document.getElementById(id);
const steps = [
  {
    id: "manual-mode",
    title: "Select manual trigger mode",
    instruction:
      "Reveal this setting code and scan it once. This stops continuous scanning for the comparison.",
    setting: "2050200",
    image: "assets/netum-nt1228bl/scan-trigger.png",
  },
  {
    id: "baseline-off",
    title: "Disable event reporting for baseline",
    instruction:
      "Reveal and scan the documented Disable code. We will compare with Event enable later.",
    setting: "3030A30",
    image: "assets/trigger-event/disable.png",
    eventState: "disabled",
  },
  {
    id: "off-quiet",
    title: "Baseline: quiet",
    instruction:
      "Do not touch the trigger. Keep the scanner away from barcodes.",
    seconds: 10,
    task: "quiet",
  },
  {
    id: "off-taps",
    title: "Baseline: five unsuccessful trigger pulls",
    instruction:
      "Aim at a blank wall, away from this screen. Pull and release once at each numbered cue. No barcode should be visible.",
    seconds: 20,
    task: "taps",
  },
  {
    id: "off-hold",
    title: "Baseline: hold and release",
    instruction:
      "Aim at a blank wall. Hold the trigger for the first five seconds, then release it and wait.",
    seconds: 10,
    task: "hold",
  },
  {
    id: "off-success",
    title: "Baseline: successful scans",
    instruction:
      "Scan the ordinary QR below about five times, pulling and releasing between reads. Record the actual count if different.",
    seconds: 20,
    task: "success",
  },
  {
    id: "enable",
    title: "Enable reading-event reporting",
    instruction:
      "Reveal and scan Event enable. This is the event-only setting, not the GPIO setting. A scan acknowledgement does not prove BLE event forwarding.",
    setting: "3030A31",
    image: "assets/trigger-event/enable.png",
    eventState: "enabled",
  },
  {
    id: "on-quiet",
    title: "Events enabled: quiet",
    instruction:
      "Do not touch the trigger. Keep the scanner away from barcodes.",
    seconds: 10,
    task: "quiet",
  },
  {
    id: "on-taps",
    title: "Events enabled: five unsuccessful trigger pulls",
    instruction:
      "Aim at a blank wall, away from this screen. Pull and release once at each numbered cue. No barcode should be visible.",
    seconds: 20,
    task: "taps",
  },
  {
    id: "on-hold",
    title: "Events enabled: hold and release",
    instruction:
      "Aim at a blank wall. Hold for the first five seconds, then release and wait.",
    seconds: 10,
    task: "hold",
  },
  {
    id: "on-success",
    title: "Events enabled: successful scans",
    instruction:
      "Scan the ordinary QR about five times with distinct trigger pulls. Record your actual count.",
    seconds: 20,
    task: "success",
  },
  {
    id: "restore-off",
    title: "Disable event reporting after testing",
    instruction:
      "Reveal and scan Disable to return to the baseline event setting. The page cannot read back this configuration.",
    setting: "3030A30",
    image: "assets/trigger-event/disable.png",
    eventState: "disabled",
  },
  {
    id: "restored-taps",
    title: "After disabling: five unsuccessful pulls",
    instruction:
      "Aim away from all barcodes and pull/release at each cue. This checks whether any extra traffic disappeared.",
    seconds: 20,
    task: "taps",
  },
  {
    id: "done",
    title: "Finished — export the log",
    instruction:
      "Export the trigger test log and share it for analysis. The file includes raw bytes, timings, annotations and zero-packet phases. No trigger capability is enabled in the game SDK yet.",
  },
];
let adapter,
  connected = false,
  busy = false,
  index = 0,
  ticker = null,
  active = null,
  phases = [],
  records = [],
  sequence = 0,
  packets = 0,
  byteCount = 0,
  eventState = "unknown",
  dropped = 0;
const origin = performance.now();
function log(kind, data = {}) {
  records.push({
    sequence: ++sequence,
    time: new Date().toISOString(),
    elapsedMs: performance.now() - origin,
    kind,
    step: steps[index].id,
    phaseId:
      active?.id ??
      phases.findLast((p) => p.step === steps[index].id)?.id ??
      null,
    data,
  });
  if (records.length > 30000) {
    records.shift();
    dropped++;
  }
  $("log").textContent = records
    .slice(-70)
    .map((r) => JSON.stringify(r))
    .join("\n");
}
function hideCode() {
  $("codebox").hidden = true;
  $("code").removeAttribute("src");
}
function buttons() {
  const step = steps[index];
  $("connect").disabled = busy || connected;
  $("discovery").disabled = busy || connected;
  $("reveal").hidden = !step.setting;
  $("reveal").disabled = !connected || !!active;
  $("start").hidden = !step.seconds;
  $("start").disabled = !connected || !!active;
  $("next").disabled =
    !!active ||
    index === steps.length - 1 ||
    (!!step.seconds && !phases.some((p) => p.step === step.id && p.endedAt));
  $("next").hidden = !!step.setting;
  $("skip").disabled = !!active || index === steps.length - 1;
  $("scanned").disabled = !connected;
  $("stop").hidden = !active;
  const cleanup = cleanupEvidence(phases);
  const stillObserved = cleanup.status === "events-still-observed";
  $("cleanup").hidden = eventState !== "enabled" && !stillObserved;
  $("cleanup").textContent = stillObserved
    ? `Reading events still arrived after Disable (${cleanup.eventCount} observed). Reporting is not confirmed off. Repeat Disable and verification before using the normal game decoder.`
    : "Reading-event reporting may still be enabled. Finish Disable and verification before leaving. Disconnecting does not restore the setting.";
  $("retry-cleanup").hidden = !stillObserved;
  $("retry-cleanup").disabled = !!active || !connected;
}
function render() {
  hideCode();
  $("scanned").hidden = true;
  $("step-number").textContent = `Step ${index + 1} of ${steps.length}`;
  $("step-title").textContent = steps[index].title;
  $("instruction").textContent = steps[index].instruction;
  $("cue").textContent = "";
  $("timer").textContent = "";
  $("phase-summary").textContent = "";
  buttons();
}
function finish(reason = "elapsed") {
  if (!active) return;
  clearInterval(ticker);
  ticker = null;
  active.endedAt = Date.now();
  active.durationMs = performance.now() - active.startedMonotonic;
  active.endReason = reason;
  log("PHASE_END", { ...active });
  $("phase-summary").textContent =
    `Capture ended: ${active.rxPackets} packets, ${active.rxBytes} bytes. Add an observation if needed, then continue.`;
  active = null;
  hideCode();
  $("cue").textContent = "Capture complete";
  $("timer").textContent = "";
  buttons();
}
function update() {
  if (!active) return;
  const step = steps[index],
    elapsed = (performance.now() - active.startedMonotonic) / 1000,
    remaining = Math.max(0, step.seconds - elapsed);
  $("timer").textContent = `${Math.ceil(remaining)} seconds remaining`;
  $("cue").textContent =
    step.task === "taps"
      ? `Pull and release ${Math.min(5, Math.floor(elapsed / 4) + 1)} of 5`
      : step.task === "hold"
        ? elapsed < 5
          ? "Hold trigger now"
          : "Release trigger now — keep waiting"
        : step.task === "success"
          ? "Scan the ordinary test QR"
          : "Leave the trigger untouched";
  if (elapsed >= step.seconds) finish();
}
$("connect").onclick = async () => {
  if (busy) return;
  busy = true;
  buttons();
  try {
    await adapter?.destroy();
    readingCounter.reset();
    adapter = new NetumBleAdapter(structuredClone(DEFAULT_PROFILE.scanner));
    adapter.on("status", (s) => {
      connected = !!s.connected;
      $("status").textContent = connected
        ? "Connected · raw FFF1 capture"
        : `Disconnected · ${s.reason}`;
      log("STATUS", s);
      if (!connected) finish("disconnected");
      buttons();
    });
    adapter.on("inventory", (v) => {
      $("inventory").textContent = JSON.stringify(v, null, 2);
      log("INVENTORY", { services: v });
    });
    adapter.on("data", (p) => {
      const referenceReadingEvents = readingCounter.push(p.bytes);
      if (active) active.referenceEventPackets += referenceReadingEvents;
      const setting = steps[index].setting;
      if (setting && p.text.replace(/[\r\n]+$/, "") === setting) {
        log("SETTING_VALUE_RECEIVED_AS_DATA", {
          payload: setting,
          interpretation:
            "Literal setting output does not establish configuration acceptance",
        });
      }
      if (referenceReadingEvents) buttons();
      packets++;
      byteCount += p.bytes.length;
      if (active) {
        active.rxPackets++;
        active.rxBytes += p.bytes.length;
      }
      log("RX", {
        referenceReadingEvents,
        bytes: [...p.bytes],
        hex: [...p.bytes].map((b) => b.toString(16).padStart(2, "0")).join(" "),
        text: p.text,
        characteristic: p.characteristic,
        packetTime: p.time,
      });
      $("counts").textContent = `${packets} packets · ${byteCount} bytes`;
    });
    adapter.on("error", (e) => log("ERROR", e));
    await adapter.connect({ discovery: $("discovery").value });
  } catch (e) {
    log("ERROR", { message: e.message });
    $("status").textContent = e.message;
  } finally {
    busy = false;
    buttons();
  }
};
$("retry-cleanup").onclick = () => {
  log("CLEANUP_RETRY");
  index = steps.findIndex((s) => s.id === "restore-off");
  render();
};
$("disconnect").onclick = () => {
  finish("stopped-before-disconnect");
  void adapter?.disconnect();
};
$("reveal").onclick = () => {
  const s = steps[index];
  log("SETTING_REVEALED", {
    payload: s.setting,
    eventState: s.eventState ?? eventState,
  });
  $("code").src = `./${s.image}?trigger-test=programming-2`;
  $("code").alt = `Setting barcode: ${s.setting}`;
  $("value").textContent = s.setting;
  $("codebox").hidden = false;
  $("scanned").hidden = false;
};
$("scanned").onclick = () => {
  const s = steps[index];
  if (s.eventState) eventState = s.eventState;
  log("USER_SETTING_SCANNED", {
    payload: s.setting,
    reportedEventState: eventState,
    acceptedByDevice: "not-verified",
  });
  index++;
  render();
};
$("start").onclick = () => {
  hideCode();
  const s = steps[index];
  active = {
    id: phases.length + 1,
    step: s.id,
    reportedEventState: eventState,
    startedAt: Date.now(),
    startedMonotonic: performance.now(),
    plannedSeconds: s.seconds,
    referenceEventPackets: 0,
    rxPackets: 0,
    rxBytes: 0,
  };
  phases.push(active);
  log("PHASE_START", { ...active });
  if (s.task === "success") {
    const q = qrcode(0, "M");
    q.addData("TRIGTEST:SUCCESS");
    q.make();
    $("code").src = q.createDataURL(8, 32);
    $("code").alt = "Ordinary test QR: TRIGTEST:SUCCESS";
    $("value").textContent = "TRIGTEST:SUCCESS";
    $("codebox").hidden = false;
  }
  buttons();
  update();
  ticker = setInterval(update, 100);
};
$("stop").onclick = () => finish("stopped-manually");
$("next").onclick = () => {
  log("STEP_ADVANCED");
  index++;
  render();
};
$("skip").onclick = () => {
  log("STEP_SKIPPED");
  index++;
  render();
};
$("save-note").onclick = () => {
  log("USER_OBSERVATION", { text: $("note").value });
  $("note").value = "";
};
$("export").onclick = () => {
  const report = {
    test: "netum-trigger-event",
    version: 3,
    exportedAt: new Date().toISOString(),
    subscribedCharacteristic: "FFF1",
    telemetryEnabled: false,
    automaticWrites: false,
    reportedEventState: eventState,
    cleanupVerification: cleanupEvidence(phases),
    restoreRecommended:
      eventState !== "unknown" &&
      cleanupEvidence(phases).status !== "no-event-observed",
    droppedRecords: dropped,
    phases,
    records,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "trigger-event-test.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
window.addEventListener("pagehide", () => {
  clearInterval(ticker);
  void adapter?.destroy();
});
log("TEST_OPENED", {
  notes:
    "Raw-only capture. Setting barcodes are scanned physically by the user.",
});
render();
