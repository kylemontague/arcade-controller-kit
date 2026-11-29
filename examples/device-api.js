import { createControllerKit, createDelimitedDecoder } from "../sdk/index.js";
import qrcode from "../vendor/qrcode.mjs";
const $ = (id) => document.getElementById(id);
let kit,
  records = [],
  busy = false,
  manualRefresh = false,
  run = null,
  droppedRecords = 0;
function log(type, data) {
  records.push({ time: new Date().toISOString(), type, data });
  if (records.length > 20000) {
    records.shift();
    droppedRecords++;
  }
  $("log").textContent = records
    .slice(-150)
    .map((r) => JSON.stringify(r))
    .join("\n");
}
const testValues = [
  "CKTEST:ONE",
  "CKTEST:TWO",
  "CKTEST:ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
];
function renderCode() {
  const value = $("test-choice").value;
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  $("test-code").src = qr.createDataURL(8, 32);
  $("test-value").textContent = value;
  $("test-code").alt = `Ordinary test QR code: ${value}`;
}
function progress() {
  if (!run) return;
  const elapsed = Math.max(0, (run.endedAt ?? Date.now()) - run.startedAt);
  const seconds = Math.floor(elapsed / 1000);
  $("test-timing").textContent =
    `Elapsed: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} · automatic battery updates: ${run.automaticUpdates} · manual updates: ${run.manualUpdates}`;
  const total = run.scans.slice(0, 3).reduce((sum, n) => sum + n, 0);
  $("test-scans").textContent =
    `Scans: A ${run.scans[0]} · B ${run.scans[1]} · Long ${run.scans[2]} · Other ${run.scans[3]}`;
  $("test-last").textContent = `Last scan: ${run.lastScan ?? "none"}`;
  if (run.endedAt)
    $("test-progress").textContent =
      "Scanner disconnected. Export this run, or reconnect to start a new run.";
  else if (kit?.getState().paused)
    $("test-progress").textContent =
      "Scanning and automatic polling are paused. Click Resume scanning. Manual battery refresh remains available.";
  else if (run.automaticUpdates > 0 && total > 0)
    $("test-progress").textContent =
      "Automatic battery update and barcode input observed. You can export the report now, or keep testing.";
  else if (run.automaticUpdates > 0)
    $("test-progress").textContent =
      "Automatic battery update observed. Scan the test codes, then export.";
  else if (!run.lastBatteryAt)
    $("test-progress").textContent =
      "Waiting for the initial battery reading. Scan the codes when ready.";
  else {
    const remaining = Math.max(
      0,
      Math.ceil((run.lastBatteryAt + 300000 - Date.now()) / 1000),
    );
    $("test-progress").textContent =
      remaining > 0
        ? `Scan the codes while waiting. Next automatic battery read in about ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}.`
        : "Waiting for the automatic battery result. Keep scanning; check the event log if it is delayed.";
  }
}
$("test-choice").onchange = renderCode;
renderCode();
const progressTimer = setInterval(progress, 1000);
function state() {
  const snapshot = kit?.getState();
  const connected = snapshot?.scanner.connected ?? false;
  $("resume").disabled = busy || !connected || !snapshot.paused;
  $("connect").disabled = busy || connected;
  document
    .querySelectorAll("[data-command]")
    .forEach((b) => (b.disabled = busy || !connected));
  $("status").textContent = connected
    ? snapshot.paused
      ? "Connected · paused (manual battery refresh available)"
      : "Connected · scanning and five-minute telemetry active"
    : "Disconnected";
  if (!connected) {
    $("battery").textContent = "Battery: unknown";
    $("firmware").textContent = "Firmware: unknown";
  }
}
async function action(fn) {
  if (busy) return;
  busy = true;
  state();
  try {
    await fn();
  } catch (e) {
    log("ERROR", { code: e.code, message: e.message });
  } finally {
    busy = false;
    state();
  }
}
$("connect").onclick = () =>
  action(async () => {
    await kit?.destroy();
    kit = createControllerKit({
      required: ["scanner"],
      optional: [],
      scannerDecoder: createDelimitedDecoder({ delimiter: "\r" }),
      telemetry: { intervalMs: 300000 },
      delivery: "events",
    });
    for (const type of [
      "scanstart",
      "scan",
      "command",
      "commandresponse",
      "error",
      "status",
      "rawdata",
    ])
      kit.on(type, (event) => {
        log(type, event);
        if (type === "scan" && run) {
          const index = testValues.indexOf(event.value);
          run.scans[index < 0 ? 3 : index]++;
          run.lastScan = event.value;
          progress();
        }
        if (type === "status") {
          if (run && run.connected && !event.scanner.connected)
            run.endedAt = Date.now();
          if (run && event.scanner.connected) run.connected = true;
          state();
          progress();
        }
      });
    kit.on("battery", (event) => {
      $("battery").textContent =
        `Battery: ${event.percent}% · ${new Date(event.updatedAt).toLocaleTimeString()}`;
      const origin = !run?.lastBatteryAt
        ? "initial"
        : manualRefresh
          ? "manual"
          : "automatic";
      if (run) {
        if (origin === "automatic") run.automaticUpdates++;
        if (origin === "manual") run.manualUpdates++;
        run.lastBatteryAt = event.updatedAt;
      }
      log("battery", { ...event, origin });
      progress();
    });
    kit.on("firmware", (event) => {
      $("firmware").textContent = `Firmware: ${event.value}`;
      log("firmware", event);
    });
    run = {
      startedAt: Date.now(),
      connected: false,
      endedAt: null,
      automaticUpdates: 0,
      manualUpdates: 0,
      lastBatteryAt: null,
      scans: [0, 0, 0, 0],
      lastScan: null,
    };
    log("TEST_RUN_STARTED", { startedAt: run.startedAt, intervalMs: 300000 });
    progress();
    await kit.connectScanner({ discovery: $("discovery").value });
    kit.resume();
    kit.telemetry.start();
  });
$("disconnect").onclick = () =>
  action(async () => {
    await kit?.destroy();
    kit = null;
  });
$("resume").onclick = () =>
  action(async () => {
    manualRefresh = true;
    try {
      kit.resume();
      const result = await kit.telemetry.refresh();
      log("RESULT", { action: "resume", result });
    } finally {
      manualRefresh = false;
      progress();
    }
  });
const commands = {
  refresh: async () => {
    manualRefresh = true;
    try {
      return await kit.telemetry.refresh();
    } finally {
      manualRefresh = false;
    }
  },
  beep: () => kit.commands.beep(),
  volume: () => kit.commands.setVolume($("volume").value),
  mode: () => kit.commands.setScanMode($("mode").value),
  trigger: () =>
    kit.commands.triggerScan({ seconds: Number($("seconds").value) }),
  sleep: () => kit.commands.readSleepSetting(),
  module: () => kit.commands.readModule(),
  power: () => kit.commands.powerOff(),
};
for (const button of document.querySelectorAll("[data-command]"))
  button.onclick = () =>
    action(async () =>
      log("RESULT", {
        action: button.dataset.command,
        result: await commands[button.dataset.command](),
      }),
    );
$("export").onclick = () => {
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          {
            version: "0.9.0",
            testPage: "scan-polling-2",
            summary: run ? { ...run, exportedAt: Date.now() } : null,
            droppedRecords,
            records,
          },
          null,
          2,
        ),
      ],
      {
        type: "application/json",
      },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "controller-api-test.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$("export-scan").onclick = $("export").onclick;
window.addEventListener("pagehide", () => {
  clearInterval(progressTimer);
  void kit?.destroy();
});
state();
