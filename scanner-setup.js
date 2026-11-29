import {
  MANUAL_URL,
  STEPS,
  BLE_SEQUENCE,
  RESET_SEQUENCE,
} from "./scanner-setup-data.js";
const $ = (id) => document.getElementById(id);
let sequence = [],
  index = 0;
function hideBarcode() {
  $("barcode-box").hidden = true;
  $("barcode").removeAttribute("src");
  $("reveal").hidden = false;
  $("next").disabled = true;
  $("image-error").hidden = true;
}
function render() {
  hideBarcode();
  const step = STEPS[sequence[index]];
  $("wizard").hidden = false;
  $("done").hidden = true;
  $("step-title").textContent = step.title;
  $("instruction").textContent = step.instruction;
  $("progress-label").textContent =
    `Step ${index + 1} of ${sequence.length} · Progress is manually recorded`;
  $("progress").max = sequence.length;
  $("progress").value = index;
  $("caption").textContent = step.title;
  $("barcode").alt = step.title + " — project-generated setup barcode";
  $("source").replaceChildren();
  const link = document.createElement("a");
  link.href = MANUAL_URL + `#page=${step.page}`;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = `Source: printed page ${step.printed} (PDF page ${step.page})`;
  $("source").append(link);
  $("previous").disabled = index === 0;
  $("next").textContent =
    index === sequence.length - 1 ? "Scanned — finish" : "Scanned — next";
  $("step-title").focus();
}
function start(keys) {
  sequence = [...keys];
  index = 0;
  render();
}
$("normal").onclick = () => start(BLE_SEQUENCE);
$("reset-ack").onchange = () => {
  $("reset").disabled = !$("reset-ack").checked;
};
$("reset").onclick = () => {
  if ($("reset-ack").checked) start(RESET_SEQUENCE);
};
$("mute").onclick = () => start(["mute"]);
$("sound").onclick = () => start(["sound"]);
$("barcode").onload = () => {
  if (!$("barcode-box").hidden) $("next").disabled = false;
};
$("barcode").onerror = () => {
  $("image-error").hidden = false;
  $("next").disabled = true;
};
$("reveal").onclick = () => {
  const step = STEPS[sequence[index]];
  if (!step) return;
  $("barcode-box").hidden = false;
  $("reveal").hidden = true;
  $("barcode").src =
    "./assets/netum-nt1228bl/" + step.file + "?rendering=programming-2";
};
$("previous").onclick = () => {
  if (index > 0) {
    index--;
    render();
  }
};
$("next").onclick = () => {
  if ($("next").disabled) return;
  if (index < sequence.length - 1) {
    index++;
    render();
    return;
  }
  hideBarcode();
  $("wizard").hidden = true;
  $("done").hidden = false;
  const wired = sequence[0] === "usb";
  $("ble-next").hidden = wired;
  $("ble-explanation").hidden = wired;
  $("serial-next").hidden = !wired;
  const soundOnly = sequence.length === 1 && !wired;
  $("done-title").textContent = soundOnly
    ? "Sound step complete"
    : "Setup steps complete";
  $("done-message").textContent =
    "You marked the displayed codes as scanned. The tool has not verified the resulting scanner settings.";
  $("done-title").focus();
};
$("cancel").onclick = () => {
  hideBarcode();
  $("wizard").hidden = true;
};
for (const id of ["back", "finish"])
  $(id).onclick = (e) => {
    // A setup tab opened from diagnostics returns to its existing session.
    try {
      if (
        window.opener &&
        !window.opener.closed &&
        window.opener.location.origin === location.origin
      ) {
        e.preventDefault();
        window.opener.focus();
        window.close();
      }
    } catch {}
  };
window.addEventListener("pagehide", hideBarcode);

document.getElementById("wired").onclick = () => start(["usb"]);

if (new URLSearchParams(location.search).get("transport") === "serial")
  start(["usb"]);

$("mode-trigger").onclick = () => start(["modeTrigger"]);
$("mode-auto").onclick = () => start(["modeAuto"]);
$("mode-continuous").onclick = () => start(["modeContinuous"]);
if (new URLSearchParams(location.search).has("modes")) {
  $("scan-modes").open = true;
  $("scan-modes").scrollIntoView();
}
