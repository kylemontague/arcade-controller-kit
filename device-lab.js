import {
  DEFAULT_PROFILE,
  validateProfile,
  NetumBleAdapter,
  NetumSerialAdapter,
  RESEARCH_COMMANDS,
} from "./sdk/index.js";
const $ = (id) => document.getElementById(id);
let adapter,
  connected = false,
  busy = false,
  records = [],
  transport,
  transaction = 0,
  lastAttempt,
  lastRequest;
const hex = (bytes) =>
  [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(" ");
function log(type, data = {}) {
  records.push({ time: new Date().toISOString(), type, ...data });
  $("log").textContent = records
    .slice(-300)
    .map((r) => JSON.stringify(r))
    .join("\n");
}
function buttons() {
  $("connect").disabled = busy || connected;
  const effect = RESEARCH_COMMANDS[$("command").value]?.effect;
  $("beep").disabled =
    busy ||
    !connected ||
    !$("allow").checked ||
    (["setting", "power"].includes(effect) && !$("setting-ack").checked);
  $("command").disabled = busy;
  $("transport").disabled = busy || connected;
  $("baud").disabled = busy || connected;
}
function action(fn) {
  return async () => {
    if (busy) return;
    busy = true;
    buttons();
    try {
      await fn();
    } catch (error) {
      log("ERROR", { message: String(error) });
      $("status").textContent = error.message;
    } finally {
      busy = false;
      buttons();
    }
  };
}
$("connect").onclick = action(async () => {
  if (adapter) {
    void adapter.destroy();
    adapter = null;
  }
  transport = $("transport").value;
  const profile = structuredClone(DEFAULT_PROFILE);
  profile.scanner.discovery = "fff0";
  profile.scanner.transport = transport;
  profile.scanner.serialBaudRate = Number($("baud").value);
  const valid = validateProfile(profile);
  adapter =
    transport === "serial"
      ? new NetumSerialAdapter(valid.scanner)
      : new NetumBleAdapter(valid.scanner);
  adapter.on("status", (state) => {
    connected = state.connected;
    $("status").textContent = `${transport}: ${state.reason}`;
    log("STATUS", state);
    buttons();
  });
  adapter.on("inventory", (inventory) => {
    $("inventory").textContent = JSON.stringify(inventory, null, 2);
    log("INVENTORY", { inventory });
  });
  adapter.on("commandattempt", ({ bytes, ...data }) => {
    lastAttempt = hex(bytes);
    log("TX_ATTEMPT", { ...data, transaction, hex: lastAttempt });
  });
  adapter.on("data", ({ bytes, ...data }) =>
    log("RX", {
      ...data,
      transaction,
      classification:
        hex(bytes) === lastAttempt
          ? "exact-command-echo"
          : "unclassified-response-or-scan",
      hex: hex(bytes),
    }),
  );
  adapter.on("error", (e) => log("ERROR", e));
  adapter.on("command", ({ bytes, ...data }) =>
    log("TX_RESULT", { ...data, transaction, hex: hex(bytes) }),
  );
  await adapter.connect();
});
$("disconnect").onclick = action(async () => {
  await adapter?.disconnect();
  connected = false;
});
$("allow").onchange = buttons;
$("beep").onclick = action(async () => {
  const command = $("command").value,
    spec = RESEARCH_COMMANDS[command];
  if (!$("allow").checked) throw new Error("Enable the experiment first");
  if (["setting", "power"].includes(spec.effect) && !$("setting-ack").checked)
    throw new Error("Acknowledge the setting/power change");
  const parameters = {
    level: Number($("level").value),
    seconds: Number($("seconds").value),
  };
  transaction++;
  lastRequest = { command, transaction };
  log("TEST_REQUEST", { command, parameters, transport, transaction });
  try {
    await adapter.testCommand({ command, parameters, allowUnverified: true });
  } finally {
    $("allow").checked = false;
    $("setting-ack").checked = false;
  }
});
function commandChanged() {
  const selected = RESEARCH_COMMANDS[$("command").value];
  $("command-note").textContent =
    `${selected.effect}: ${selected.text} · ${selected.note || "Source-documented; response/effect still requires hardware verification."}`;
  $("allow").checked = false;
  $("setting-ack").checked = false;
  $("level").disabled = $("command").value !== "beep";
  $("seconds").disabled = $("command").value !== "triggerScan";
  buttons();
}
for (const [value, spec] of Object.entries(RESEARCH_COMMANDS))
  $("command").add(new Option(spec.label, value));
$("command").value = "firmware";
$("command").onchange = commandChanged;
$("setting-ack").onchange = buttons;
commandChanged();
$("record").onclick = () =>
  log("USER_OBSERVATION", {
    result: $("observation").value,
    transaction: lastRequest?.transaction ?? null,
    command: lastRequest?.command ?? null,
  });
$("export").onclick = () => {
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          {
            lab: "0.7",
            firmwareReported: "jam01NT_RFSBTWDI32himgA_C212",
            transport,
            serialBaudRate: Number($("baud").value),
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
  a.download = "scanner-command-lab.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
window.addEventListener("pagehide", () => {
  void adapter?.destroy();
});
buttons();
