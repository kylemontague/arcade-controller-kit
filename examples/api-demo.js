import { createControllerKit, createCoverShooterInput } from "../sdk/index.js";
import { updateDuckHunt, updateCoverShooter } from "./game-bindings.js";
const $ = (id) => document.getElementById(id);
let coverInput = null;
let controls = null,
  frameId = 0,
  count = 0,
  current = "duck";
const game = {
  setInCover(cover) {
    $("posture").textContent = cover ? "IN COVER" : "EXPOSED";
  },
  handleScannedTarget(value) {
    count++;
    $("count").textContent = `Accepted targets: ${count} · last: ${value}`;
  },
};
function update() {
  if (!controls) return;
  if (current === "duck") {
    updateDuckHunt(controls, game);
    $("posture").textContent = controls.getState().ready ? "READY" : "PAUSED";
  } else updateCoverShooter(controls, game, coverInput);
  $("state").textContent = JSON.stringify(controls.getState(), null, 2);
  frameId = requestAnimationFrame(update);
}
$("start").onclick = async () => {
  cancelAnimationFrame(frameId);
  coverInput?.destroy();
  controls?.destroy();
  controls = null;
  try {
    current = $("game").value;
    count = 0;
    $("count").textContent = "Accepted targets: 0";
    controls = createControllerKit({
      simulation: true,
      required: current === "duck" ? ["scanner"] : ["scanner", "pedal"],
      optional: [],
      delivery: current === "duck" ? "frames" : "events",
      filtering: {
        pedalPressDebounceMs: Number($("debounce").value),
        scanDuplicateWindowMs: Number($("duplicates").value),
      },
    });
    coverInput = current === "cover" ? createCoverShooterInput(controls) : null;
    await controls.connectScanner();
    controls.resume();
    update();
  } catch (error) {
    $("state").textContent = String(error);
  }
};
$("pause").onclick = () => controls?.pause();
$("resume").onclick = () => controls?.resume();
$("press").onclick = () => controls?.simulation.setPedalPressed(true);
$("release").onclick = () => controls?.simulation.setPedalPressed(false);
$("scan").onclick = () => controls?.simulation.scan("target:duck-1");
$("rapid").onclick = () => {
  controls?.simulation.scan("target:duck-1");
  controls?.simulation.scan("target:duck-1");
};
window.addEventListener("blur", () => controls?.pause("focus-lost"));
window.addEventListener("pagehide", () => {
  cancelAnimationFrame(frameId);
  coverInput?.destroy();
  controls?.destroy();
});
