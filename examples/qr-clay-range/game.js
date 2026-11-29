// SPDX-License-Identifier: Apache-2.0
import {
  createControllerSession,
  createDelimitedDecoder,
  createScanAttempts,
} from "../../sdk/index.js";
import { runControllerSetup } from "../../onboarding.js";
import { createTargetQr } from "./target-code.js";
import { createRangeModel } from "./range-model.js";
import { createRangeSound } from "./sound.js";
import { prepareScannerAudio } from "./scanner-audio.js";
const $ = (id) => document.getElementById(id),
  range = $("range"),
  sound = createRangeSound();
let session = null,
  attemptHelper = null,
  off = [],
  game = null,
  gameTime = 0,
  lastFrame = null;
let running = false,
  paused = false,
  demo = true,
  starting = false,
  epoch = 0,
  abortSetup = null,
  cueAbort = null;
let launchPressed = false,
  viewport = { width: 900, height: 500 },
  flight = "steady",
  cutoffMs = 6000,
  practice = false;
let phase = "idle",
  round = 0,
  ammunition = 15,
  quietScanner = true,
  audioEnabled = true;
let visuals = new Map(),
  records = [],
  droppedRecords = 0,
  history = [],
  completedScore = 0,
  toastTimer,
  summaryTimer;
const flights = {
  slow: { launchMs: 1200, label: "GENTLE LAUNCH" },
  steady: { launchMs: 850, label: "QUICK LAUNCH" },
  brisk: { launchMs: 550, label: "FAST LAUNCH" },
  stationary: {
    durationMs: 20000,
    stationary: true,
    label: "STATIONARY · 20 SECONDS",
  },
};
function log(type, data = {}) {
  records.push({ time: new Date().toISOString(), round, type, data });
  if (records.length > 5000) {
    records.shift();
    droppedRecords++;
  }
}
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("visible"), 2300);
}
function ready() {
  return (
    !!session && Object.values(session.getState().slots).every((s) => s.ready)
  );
}
function canPlay() {
  return running && phase === "play" && !paused && ready();
}
function display() {
  const s = game?.getState();
  $("setup-scanner").hidden = !running || !demo;
  $("device-label").classList.toggle("demo-mode", running && demo);
  $("round-label").textContent = practice
    ? "PRACTICE"
    : `ROUND ${String(round || 1).padStart(2, "0")}`;
  $("launched").textContent = s
    ? `${s.launched}${practice ? "" : " / 5"}`
    : "0 / 5";
  for (const key of ["hits", "escaped", "attempts"])
    $(key).textContent = s?.[key] ?? 0;
  $("target-rate").textContent =
    s?.targetRate == null ? "—" : `${Math.round(s.targetRate * 100)}%`;
  $("accuracy").textContent =
    s?.attemptAccuracy == null
      ? "—"
      : `${Math.round(s.attemptAccuracy * 100)}%`;
  $("ammo").textContent = practice
    ? "∞"
    : `${s?.ammoRemaining ?? ammunition} / ${ammunition}`;
  $("ammo-bars").replaceChildren(
    ...Array.from({ length: practice ? 8 : ammunition }, (_, i) => {
      const b = document.createElement("i");
      b.className =
        !practice && i >= (s?.ammoRemaining ?? ammunition) ? "spent" : "";
      return b;
    }),
  );
  $("session-score").textContent =
    `${completedScore + (s?.complete ? 0 : (s?.score ?? 0))} PTS`;
  $("active-label").textContent = `${s?.active ?? 0} clays in flight`;
  const canLaunch =
    canPlay() &&
    s &&
    !s.complete &&
    (s.practice || (s.claysRemaining > 0 && s.ammoRemaining > 0)) &&
    s.active < 12;
  $("launch").disabled = !canLaunch;
  $("pause").disabled = !running || phase !== "play";
  $("reset").hidden = !practice;
  $("reset").disabled = !canPlay();
  $("end").disabled = !running;
  $("empty-hint").hidden = !canPlay() || s?.active > 0 || s?.complete;
  $("empty-title").textContent =
    s && !practice && s.ammoRemaining === 0
      ? "Last shot resolving…"
      : "Call pull. Make it count.";
  $("empty-copy").textContent = practice
    ? "Unlimited clays. Unlimited ammunition."
    : s?.claysRemaining === 0
      ? "All five clays launched. Waiting for the last shot."
      : `${s?.claysRemaining ?? 5} clays left to launch. Space or pedal pulls.`;
}
function clearVisuals() {
  visuals.forEach((v) => v.element.remove());
  visuals.clear();
  $("effects").replaceChildren();
}
function targetSize() {
  return Math.max(
    200,
    Math.min(
      300,
      Math.floor(Math.min(viewport.width * 0.6, viewport.height * 0.65)),
    ),
  );
}
function showRoundPanel(title, copy, next = false) {
  $("round-title").textContent = title;
  $("round-copy").textContent = copy;
  $("next-round").hidden = !next;
  $("round-stats").hidden = !next;
  $("round-panel").hidden = false;
  if (next) $("next-round").focus();
}
async function beginRound() {
  if (!session || phase === "cue") return;
  const currentEpoch = epoch,
    controls = session;
  if (controls.getState().paused) controls.resume();
  paused = false;
  clearTimeout(summaryTimer);
  attemptHelper?.reset();
  clearVisuals();
  phase = "cue";
  round++;
  gameTime = 0;
  $("scan-status").textContent = demo
    ? "Mouse simulation only"
    : "Waiting for a barcode";
  lastFrame = null;
  launchPressed = false;
  game = createRangeModel({
    runId: crypto.randomUUID().slice(0, 8).toUpperCase(),
    practice,
    ammunition,
  });
  cueAbort?.abort();
  cueAbort = new AbortController();
  $("pause-panel").hidden = true;
  showRoundPanel(
    practice ? "Practice range" : `Round ${round}`,
    practice
      ? "Unlimited ammunition. Pull whenever you’re ready."
      : `Five clays. ${ammunition} shots. Listen for your cue.`,
  );
  $("scanner-sound").textContent = quietScanner
    ? "Preparing scanner cue…"
    : "Scanner sound unchanged";
  display();
  try {
    if (quietScanner) {
      await prepareScannerAudio(controls, {
        signal: cueAbort.signal,
        count: round === 1 ? 3 : 2,
        report: log,
      });
      if (currentEpoch !== epoch || controls !== session) return;
      $("scanner-sound").textContent = demo
        ? "Scanner quiet · simulated"
        : "Scanner mute sent · check handset";
      if (demo) sound.cue();
    } else sound.cue();
  } catch (error) {
    if (currentEpoch !== epoch || error.name === "AbortError") return;
    log("SCANNER_SOUND_ERROR", { code: error.code, message: error.message });
    $("scanner-sound").textContent = "Scanner quiet not confirmed";
    showRoundPanel(
      "Check scanner sound",
      "Sound setup failed. Retry the cue, or continue with the handset sound unchanged.",
    );
    $("retry-cue").hidden = false;
    $("continue-round").hidden = false;
    display();
    return;
  }
  startPlay(currentEpoch);
}
function startPlay(expectedEpoch = epoch) {
  if (expectedEpoch !== epoch || !running || !session) return;
  attemptHelper?.reset();
  phase = "play";
  lastFrame = null;
  $("round-panel").hidden = true;
  $("retry-cue").hidden = true;
  $("continue-round").hidden = true;
  if (paused) $("pause-panel").hidden = false;
  else if (!ready()) {
    $("pause-panel").hidden = false;
    $("pause-title").textContent = "Ready your launch control";
    $("pause-copy").textContent =
      "Press and release the pedal once to synchronize.";
    $("resume").disabled = false;
  } else range.focus();
  log("ROUND_STARTED", {
    flight,
    practice,
    ammunition: practice ? null : ammunition,
    simulated: demo,
  });
  toast(practice ? "Practice is open. Pull!" : `Round ${round}. Pull!`);
  display();
}
function finishIfComplete() {
  if (!game?.getState().complete || phase !== "play") return;
  const s = game.getState();
  phase = "summary";
  visuals.forEach((v) => v.element.remove());
  visuals.clear();
  completedScore += s.score;
  history.push({ round, ...s });
  if (history.length > 100) history.shift();
  log("ROUND_COMPLETE", s);
  $("round-stats").replaceChildren();
  for (const [label, value] of [
    ["Clays hit", `${s.hits} / 5`],
    ["Shots used", `${s.attempts} / ${ammunition}`],
    ["Round score", `${s.score} PTS`],
  ]) {
    const item = document.createElement("div"),
      strong = document.createElement("strong"),
      span = document.createElement("span");
    strong.textContent = value;
    span.textContent = label;
    item.append(strong, span);
    $("round-stats").append(item);
  }
  $("previous-rounds").textContent = history
    .slice(-5)
    .map((r) => `R${r.round}: ${r.hits}/5 · ${r.score} pts`)
    .join("   |   ");
  clearTimeout(summaryTimer);
  summaryTimer = setTimeout(() => {
    if (!running || phase !== "summary") return;
    showRoundPanel(
      `Round ${round} complete`,
      s.reason === "ammunition"
        ? "Ammunition spent. Start the next round to reload."
        : "Five clays settled. Ready for another round?",
      true,
    );
  }, 550);
  display();
}
function launchClay() {
  if (!canPlay()) return;
  const target = game.launch({
    ...flights[flight],
    durationMs: flight === "stationary" ? 20000 : cutoffMs,
  });
  if (!target) {
    toast("Finish this round before launching more clays.");
    return;
  }
  const qr = createTargetQr(target.value);
  const element = document.createElement("button");
  element.className = "clay";
  element.dataset.targetId = target.id;
  element.setAttribute("aria-label", `Simulate scan of clay ${target.id}`);
  element.disabled = !demo;
  const image = document.createElement("img");
  image.src = qr.createDataURL(8, 32);
  image.alt = `Clay ${target.id} QR target`;
  element.append(image);
  element.onclick = (e) => {
    e.stopPropagation();
    if (demo && canPlay()) {
      range.focus();
      session.simulateScanStart("scanner-a");
      session.simulateScan("scanner-a", target.value);
    }
  };
  const entry = {
    element,
    target,
    image: image.src,
    imageElement: image,
    qrModules: qr.getModuleCount() + 8,
    x: 0,
    y: 0,
    size: targetSize(),
  };
  drawTarget(entry);
  $("target-layer").append(element);
  visuals.set(target.id, entry);
  sound.launch();
  log("LAUNCH", { id: target.id, value: target.value });
  display();
}
function drawTarget(entry) {
  const p = game.position(
    entry.target,
    viewport.width,
    viewport.height,
    targetSize(),
  );
  const ratio = window.devicePixelRatio || 1;
  p.x = Math.round(p.x * ratio) / ratio;
  p.y = Math.round(p.y * ratio) / ratio;
  Object.assign(entry, p);
  // Render whole device pixels per QR module, preserving all four quiet-zone modules.
  entry.qrSize =
    (entry.qrModules *
      Math.max(
        1,
        Math.floor(((p.size - 8) * 0.74 * ratio) / entry.qrModules),
      )) /
    ratio;
  const inset = Math.round(((p.size - 8 - entry.qrSize) / 2) * ratio) / ratio;
  entry.qrOffset = inset + 4;
  entry.imageElement.style.width =
    entry.imageElement.style.height = `${entry.qrSize}px`;
  entry.imageElement.style.left = entry.imageElement.style.top = `${inset}px`;
  entry.element.style.width = `${p.size}px`;
  entry.element.style.height = `${p.size}px`;
  entry.element.style.transform = `translate3d(${p.x}px,${p.y}px,0)`;
  entry.element.style.zIndex = `${Math.round(p.size)}`;
}
function shatter(target) {
  const entry = visuals.get(target.id);
  if (!entry) return;
  const holder = document.createElement("div");
  holder.className = "shatter";
  holder.style.left = `${entry.x}px`;
  holder.style.top = `${entry.y}px`;
  holder.style.width = holder.style.height = `${entry.size}px`;
  const imageSize = entry.qrSize;
  for (let i = 0; i < 16; i++) {
    const shard = document.createElement("i"),
      x = i % 4,
      y = Math.floor(i / 4);
    shard.style.left = `${entry.qrOffset + (x * imageSize) / 4}px`;
    shard.style.top = `${entry.qrOffset + (y * imageSize) / 4}px`;
    shard.style.width = shard.style.height = `${imageSize / 4 + 1}px`;
    shard.style.backgroundImage = `url("${entry.image}")`;
    shard.style.backgroundSize = `${imageSize}px ${imageSize}px`;
    shard.style.backgroundPosition = `${(-x * imageSize) / 4}px ${(-y * imageSize) / 4}px`;
    shard.style.setProperty(
      "--dx",
      `${(x - 1.5) * 45 + (Math.random() - 0.5) * 35}px`,
    );
    shard.style.setProperty("--dy", `${(y - 2) * 40 + 80}px`);
    shard.style.setProperty("--spin", `${(Math.random() - 0.5) * 400}deg`);
    holder.append(shard);
  }
  for (let i = 0; i < 8; i++) {
    const shard = document.createElement("i");
    shard.className = "disc-shard";
    shard.style.left = `${entry.size / 2}px`;
    shard.style.top = `${entry.size / 2}px`;
    const angle = (i / 8) * Math.PI * 2;
    shard.style.setProperty("--dx", `${Math.cos(angle) * 130}px`);
    shard.style.setProperty("--dy", `${Math.sin(angle) * 90 + 70}px`);
    shard.style.setProperty("--spin", `${i * 70}deg`);
    holder.append(shard);
  }
  $("effects").append(holder);
  setTimeout(() => holder.remove(), 850);
  entry.element.remove();
  visuals.delete(target.id);
  sound.shatter();
}
function horizonBlip(target) {
  const entry = visuals.get(target.id);
  if (!entry) return;
  const dot = document.createElement("span");
  dot.className = "horizon-blip";
  dot.style.left = `${entry.x + entry.size / 2}px`;
  dot.style.top = `${entry.y + entry.size / 2}px`;
  $("effects").append(dot);
  setTimeout(() => dot.remove(), 450);
  entry.element.remove();
  visuals.delete(target.id);
  sound.escape();
}
function hit(target) {
  $("scan-status").textContent = demo ? "Simulated QR decoded" : "QR decoded";
  shatter(target);
  toast(`Clay ${target.id} shattered · +100`);
}
function resolve(result) {
  if (!running || !game || phase !== "play") return;
  const outcome = game.resolveAttempt(result.id, {
    outcome: result.outcome,
    value: result.scan?.value,
  });
  log("ATTEMPT_OUTCOME", {
    id: result.id,
    observed: result.outcome,
    outcome: outcome.outcome,
    inferred: result.inferred,
  });
  if (outcome.outcome === "hit") {
    hit(outcome.target);
  } else if (
    result.outcome === "no-scan-observed" &&
    outcome.outcome !== "unfunded" &&
    !paused
  )
    toast("No scan observed. One shot spent.");

  finishIfComplete();
  display();
}
function pauseGame(reason = "manual") {
  if (!running || phase === "summary") return;
  paused = true;
  launchPressed = false;
  session?.pause(reason);
  $("pause-title").textContent = "Range paused";
  $("pause-copy").textContent =
    reason === "disconnected"
      ? "Controller disconnected. Leave the range and set up again."
      : "Clays and ammunition are held. Shots already fired stay spent.";
  $("resume").disabled = reason === "disconnected";
  $("pause-panel").hidden = false;
  log("PAUSED", { reason });
  display();
}
function resumeGame() {
  if (!running || !session) return;
  try {
    paused = false;
    lastFrame = null;
    session.resume();
    if (ready()) {
      $("pause-panel").hidden = true;
      range.focus();
    } else {
      $("pause-title").textContent = "Ready your launch control";
      $("pause-copy").textContent =
        "Press and release the pedal or mapped key once to synchronize.";
    }
    if (phase === "summary") $("pause-panel").hidden = true;
    log("RESUMED");
    display();
  } catch (error) {
    paused = true;
    toast(error.message);
  }
}
async function detach() {
  cueAbort?.abort();
  attemptHelper?.destroy();
  attemptHelper = null;
  off.forEach((fn) => fn());
  off = [];
  const old = session;
  session = null;
  if (old) await old.destroy();
}
async function leaveRange() {
  ++epoch;
  abortSetup?.abort();
  cueAbort?.abort();
  clearTimeout(summaryTimer);
  running = false;
  phase = "idle";
  paused = false;
  game?.cancelTargets();
  clearVisuals();
  await detach();
  $("intro").hidden = false;
  $("setup-panel").hidden =
    $("pause-panel").hidden =
    $("round-panel").hidden =
      true;
  $("device-label").textContent = "No controller connected";
  $("battery-label").textContent = "Battery —";
  $("start").disabled = false;
  starting = false;
  display();
}
function configuration(withPedal) {
  return {
    version: 1,
    sources: [
      { id: "scanner-a", type: "scanner" },
      ...(withPedal ? [{ id: "pedal-a", type: "pedal" }] : []),
    ],
    slots: [
      {
        id: "range-player",
        required: withPedal ? ["scanner", "pedal"] : ["scanner"],
        assignments: {},
      },
    ],
  };
}
function attach() {
  attemptHelper = createScanAttempts(session, { timeoutMs: 3000 });
  attemptHelper.on("start", ({ id, start }) => {
    if (!canPlay()) return;
    if (!game.attempt(id)) {
      log("EMPTY_TRIGGER", { id });
      toast("No ammunition left.");
      return;
    }
    sound.shot();
    const flash = document.createElement("span");
    flash.className = "muzzle-flash";
    $("effects").append(flash);
    setTimeout(() => flash.remove(), 160);
    log("SHOT", { id, sourceId: start.sourceId, simulated: start.simulated });
    display();
  });
  attemptHelper.on("result", resolve);
  off.push(
    session.on("scan", (e) => {
      $("scan-status").textContent = demo
        ? "Simulated QR decoded"
        : "QR decoded";
      let result = null;
      if (canPlay()) {
        $("scan-status").textContent = demo
          ? "Simulated QR decoded"
          : "QR decoded";
        result = game.resolveScan(e.value);
        if (result.outcome === "hit") {
          hit(result.target);
          log("HIT_LATEST_START", {
            attemptId: result.attemptId,
            targetId: result.target.id,
            policy: result.policy,
          });
        }
        finishIfComplete();
        display();
      }
      log("SCAN", {
        id: e.id,
        value: game?.ownsCode(e.value) ? e.value : "[other barcode]",
        fallback: result?.outcome ?? "inactive",
      });
    }),
    session.on("pedalchange", (e) => {
      const press = e.ready && e.pressed && !e.reset;
      if (press && !launchPressed) launchClay();
      launchPressed = press;
    }),
    session.on("battery", (e) => {
      $("battery-label").textContent = `Battery ${e.percent}%`;
      log("BATTERY", e);
    }),
    session.on("firmware", (e) => {
      $("firmware-label").textContent = `Firmware: ${e.value}`;
    }),
    session.on("error", (e) => {
      log("CONTROLLER_ERROR", e);
      toast(e.message);
    }),
    session.on("status", (state) => {
      if (!running) return;
      if (!state.sources["scanner-a"].scanner.connected) {
        if (!paused) pauseGame("disconnected");
        return;
      }
      if (state.paused && !paused && phase !== "summary") {
        pauseGame("controller-paused");
        return;
      }
      if (!paused && ready()) $("pause-panel").hidden = true;
      display();
    }),
  );
}
$("start").onclick = async () => {
  if (starting) return;
  starting = true;
  const currentEpoch = ++epoch;
  $("start").disabled = true;
  $("start-error").textContent = "";
  demo = $("controller").value === "demo";
  practice = $("game-mode").value === "practice";
  flight = $("flight").value;
  cutoffMs = Number($("cutoff").value);
  ammunition = Number($("difficulty").value);
  quietScanner = $("quiet-scanner").checked;
  abortSetup = new AbortController();
  // Unlock from the actual start gesture before any asynchronous hardware setup.
  void sound.unlock().catch((e) => log("AUDIO_ERROR", { message: e.message }));
  try {
    await detach();
    if (demo) {
      const config = configuration(false);
      config.slots[0].assignments.scanner = "scanner-a";
      session = createControllerSession({
        configuration: config,
        simulation: true,
        delivery: "events",
      });
      await session.connectScanner("scanner-a");
      session.resume();
    } else {
      $("intro").hidden = true;
      $("setup-panel").hidden = false;
      const result = await runControllerSetup({
        container: $("setup"),
        configuration: configuration($("controller").value === "pedal"),
        decoderFactories: {
          "scanner-a": () => createDelimitedDecoder({ delimiter: "\r" }),
        },
        delivery: "events",
        telemetry: { "scanner-a": { intervalMs: 300000 } },
        scannerInputMode: "manual-attempts",
        autoConnectFirstScanner: true,
        signal: abortSetup.signal,
      });
      if (currentEpoch !== epoch) {
        await result.session.destroy();
        return;
      }
      session = result.session;
    }
    if (currentEpoch !== epoch) {
      await detach();
      return;
    }
    running = true;
    paused = false;
    round = 0;
    history = [];
    completedScore = 0;
    records = [];
    droppedRecords = 0;
    attach();
    $("intro").hidden =
      $("setup-panel").hidden =
      $("pause-panel").hidden =
        true;
    $("device-label").textContent = demo
      ? "MOUSE DEMO · scanner input off"
      : $("controller").value === "pedal"
        ? "BLE scanner + pedal"
        : "BLE scanner + Space";
    $("battery-label").textContent = demo
      ? "Battery · not simulated"
      : "Battery · reading…";
    $("mode-hint").textContent = demo
      ? "Mouse simulation only. Click clays to shoot."
      : "Reading starts spend ammunition. Decodes resolve the shot.";
    $("flight-label").textContent =
      flight === "stationary"
        ? flights[flight].label
        : `${flights[flight].label} · ${cutoffMs / 1000}s CUTOFF`;
    if (!demo) session.startTelemetry("scanner-a");
    await beginRound();
  } catch (error) {
    if (currentEpoch === epoch) {
      await detach();
      running = false;
      paused = false;
      phase = "idle";
      $("intro").hidden = false;
      $("setup-panel").hidden = true;
      $("start-error").textContent =
        error.name === "AbortError"
          ? "Setup cancelled. Try again when ready."
          : error.message;
      display();
    }
  } finally {
    if (currentEpoch === epoch) {
      starting = false;
      $("start").disabled = false;
    }
  }
};
function updateControllerChoice() {
  const mouse = $("controller").value === "demo";
  $("start").firstChild.textContent = mouse
    ? "Start mouse demo "
    : "Connect scanner and play ";
  $("start-note").textContent = mouse
    ? "Mouse demo does not connect to a physical scanner. Click clays to simulate hits."
    : "Connect the scanner in this page, even if it is paired with your Mac. Disconnect it in other diagnostic pages first.";
}
$("controller").onchange = updateControllerChoice;
$("setup-scanner").onclick = async () => {
  await leaveRange();
  $("controller").value = "scanner";
  updateControllerChoice();
  $("start").focus();
};
updateControllerChoice();
$("flight").onchange = () => {
  $("cutoff").disabled = $("flight").value === "stationary";
};
$("game-mode").onchange = () => {
  $("difficulty").disabled = $("game-mode").value === "practice";
};
$("launch").onclick = () => {
  void sound.unlock();
  launchClay();
  range.focus();
};
$("pause").onclick = () => pauseGame();
$("resume").onclick = resumeGame;
$("end").onclick =
  $("leave-paused").onclick =
  $("leave-summary").onclick =
    leaveRange;
$("next-round").onclick = () => {
  void sound.unlock();
  void beginRound();
};
$("reset").onclick = () => {
  void beginRound();
};
$("retry-cue").onclick = () => {
  phase = "retry";
  round--;
  $("retry-cue").hidden = $("continue-round").hidden = true;
  void beginRound();
};
$("continue-round").onclick = () => startPlay();
$("restore-sound").onclick = async () => {
  try {
    if (!session || phase === "cue" || (phase === "play" && !paused))
      throw new Error("Pause play before restoring handset sound.");
    await session.commands.setVolume({
      slotId: "range-player",
      volume: "medium",
    });
    quietScanner = false;
    $("scanner-sound").textContent = "Scanner sound restored to medium";
    toast("Scanner volume set to medium.");
  } catch (e) {
    toast(e.message);
  }
};
$("sound-toggle").onclick = () => {
  audioEnabled = !audioEnabled;
  sound.setEnabled(audioEnabled);
  $("sound-toggle").textContent = audioEnabled ? "Sound on" : "Sound off";
  $("sound-toggle").setAttribute("aria-pressed", String(audioEnabled));
  if (audioEnabled) void sound.unlock();
};
window.addEventListener("keydown", (e) => {
  if (
    e.code !== "Space" ||
    e.repeat ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.shiftKey ||
    !canPlay() ||
    $("help").open
  )
    return;
  if (
    e.target instanceof Element &&
    e.target.closest("button,a,input,textarea,select")
  )
    return;
  e.preventDefault();
  launchClay();
});
range.addEventListener("click", (e) => {
  if (!demo || !canPlay() || e.target.closest("button,.overlay")) return;
  range.focus();
  session.simulateScanStart("scanner-a");
});
window.addEventListener("blur", (e) => {
  if (e.target === window) pauseGame("focus-lost");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseGame("focus-lost");
});
$("help-open").onclick = () => {
  pauseGame("help");
  $("help").showModal();
};
$("help-close").onclick = () => $("help").close();
$("export").onclick = () => {
  const report = {
    example: "qr-clay-range",
    gameVersion: 6,
    sdkVersion: "0.10.0",
    simulated: demo,
    controllerMode: demo ? "mouse-demo" : $("controller").value,
    physicalScannerConnected: Boolean(
      !demo && session?.getState().sources["scanner-a"]?.scanner.connected,
    ),
    round,
    practice,
    flight,
    cutoffMs,
    quietScannerRequested: quietScanner,
    stats: game?.getState() ?? null,
    rounds: history,
    droppedRecords,
    records,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "qr-clay-range-report.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const resize = new ResizeObserver((entries) => {
  const { width, height } = entries[0].contentRect;
  viewport = { width, height };
});
resize.observe(range);
function frame(time) {
  const delta = lastFrame === null ? 0 : Math.min(100, time - lastFrame);
  lastFrame = time;
  if (canPlay()) {
    gameTime += delta;
    const expired = game.advance(gameTime);
    for (const target of expired) {
      horizonBlip(target);
      log("HORIZON_CUTOFF", { id: target.id });
    }
    for (const entry of visuals.values()) drawTarget(entry);
    finishIfComplete();
    // Only update HUD at actual expiry/round changes; input handlers cover all other changes.
    if (expired.length) display();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener("pagehide", () => {
  epoch++;
  abortSetup?.abort();
  cueAbort?.abort();
  attemptHelper?.destroy();
  void session?.destroy();
  void sound.destroy();
  resize.disconnect();
});
display();
