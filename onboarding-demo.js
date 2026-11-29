import { runControllerSetup } from "./onboarding.js";
import { createDelimitedDecoder, createControllerMemory } from "./sdk/index.js";
import { twoPlayerConfiguration } from "./examples/session-config.js";
const $ = (id) => document.getElementById(id);
let controls;
const memory = createControllerMemory();
function showMemory() {
  $("memory-status").textContent =
    `${memory.list().length} remembered controller(s) on this browser. Simulation is never remembered.`;
}
showMemory();
$("forget").onclick = () => {
  memory.clear();
  showMemory();
};
$("start").onclick = async () => {
  const simulation = $("mode").value === "simulation";
  if (!simulation && !$("cr").checked) {
    $("result").textContent =
      "Enable the observed CR framing for your tested scanner, or use advanced diagnostics to verify another framing.";
    return;
  }
  const configuration = twoPlayerConfiguration();
  if ($("players").value === "1") {
    configuration.sources = configuration.sources.slice(0, 2);
    configuration.slots = configuration.slots.slice(0, 1);
  }
  if ($("mode").value === "serial")
    for (const source of configuration.sources.filter(
      (s) => s.type === "scanner",
    )) {
      source.profile ??= structuredClone(
        twoPlayerConfiguration().sources.find((s) => s.id === "pedal-b")
          .profile,
      );
      source.profile.scanner.transport = "serial";
      source.profile.scanner.serialBaudRate = Number($("baud").value);
    }
  const decoderFactories = {};
  if (!simulation)
    for (const s of configuration.sources.filter((s) => s.type === "scanner"))
      decoderFactories[s.id] = () =>
        createDelimitedDecoder({ delimiter: "\r" });
  $("launch").hidden = true;
  $("result").textContent = "";
  try {
    const result = await runControllerSetup({
      container: $("setup"),
      configuration,
      simulation,
      decoderFactories,
      autoConnectFirstScanner: true,
      scannerInputMode: $("scanner-input").value,
      verificationStyle: $("verification-style").value,
      rememberControllers: $("remember").checked,
      controllerMemory: memory,
    });
    controls = result.session;
    showMemory();
    $("result").textContent =
      `Setup complete — ${configuration.slots.length} controller(s) ready. A game can now subscribe to events or readFrame(). Profile: ${result.persistence}.`;
    $("quit").hidden = false;
  } catch (error) {
    $("result").textContent =
      error.name === "AbortError" ? "Setup cancelled." : error.message;
    $("launch").hidden = false;
  }
};
$("quit").onclick = () => {
  controls?.destroy();
  $("quit").hidden = true;
  $("launch").hidden = false;
  $("result").textContent = "Controllers disconnected.";
};
window.addEventListener("pagehide", () => controls?.destroy());
