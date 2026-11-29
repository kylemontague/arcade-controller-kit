// SPDX-License-Identifier: Apache-2.0
import {
  createControllerSession,
  saveSessionConfiguration,
  validateSessionConfiguration,
  createControllerMemory,
  createScannerVerification,
} from "./sdk/index.js";
import { keyboardFallbackChoices } from "./keyboard-fallback.js";
import qrcode from "./vendor/qrcode.mjs";
/** Game-launchable setup. Resolves with the live session; cancellation destroys it. */
export function runControllerSetup({
  container,
  configuration,
  simulation = false,
  decoderFactories = {},
  filtering = {},
  telemetry = {},
  commandTimeoutMs,
  scannerInputMode = "decoded-only",
  signal,
  save = true,
  delivery = "frames",
  scannerDiscovery = "fff0",
  autoConnectFirstScanner = false,
  preferredDeviceIds = {},
  keyboardFallbacks = {},
  rememberControllers = true,
  controllerMemory,
  verificationStyle = "tutorial",
} = {}) {
  if (!container) throw new Error("Provide a setup container");
  if (signal?.aborted)
    return Promise.reject(new DOMException("Setup cancelled", "AbortError"));
  if (!["fff0", "18f0", "all", "profile"].includes(scannerDiscovery))
    throw new Error("Invalid onboarding discovery mode");
  if (!["decoded-only", "manual-attempts"].includes(scannerInputMode))
    throw new Error("Invalid scanner input mode");
  if (!["tutorial", "diagnostic"].includes(verificationStyle))
    throw new Error("Invalid verification style");
  const explicitProfiles = new Set(
    configuration.sources.filter((s) => s.profile).map((s) => s.id),
  );
  const memory = controllerMemory ?? createControllerMemory();
  let cacheEnabled = rememberControllers && save;
  const restoredInputs = new Set();
  const identities = new Map(),
    remembered = new Map(),
    firmware = new Map();
  let tutorialCheck = null,
    tutorialOff = [],
    checkedPedalId = null,
    pressedPedalId = null;
  configuration = validateSessionConfiguration(configuration);
  if (
    scannerInputMode === "manual-attempts" &&
    configuration.sources.some(
      (s) => s.type === "scanner" && s.profile.scanner.transport === "serial",
    )
  )
    throw new Error("Manual scan-attempt setup is verified for BLE only");
  if (scannerDiscovery !== "profile")
    for (const source of configuration.sources)
      if (source.type === "scanner")
        source.profile.scanner.discovery = scannerDiscovery;
  const session = createControllerSession({
    configuration,
    simulation,
    decoderFactories,
    filtering,
    telemetry,
    commandTimeoutMs,
    delivery,
  });
  const slots = session.getConfiguration().slots;
  if (slots.some((s) => !s.required.includes("scanner"))) {
    session.destroy();
    throw new Error(
      "This wizard supports scanner-based slots; use diagnostics for pedal-only assignment",
    );
  }
  // Rebind only after live evidence. Stored IDs/preferences alone never identify a live input.
  for (const slot of slots) session.unassign(slot.id);
  const scannerSources = session
    .getConfiguration()
    .sources.filter((s) => s.type === "scanner");
  if (
    scannerSources.length < slots.length ||
    session.getConfiguration().sources.filter((s) => s.type === "pedal")
      .length < slots.filter((s) => s.required.includes("pedal")).length
  ) {
    session.destroy();
    throw new Error("Provide enough distinct sources for the requested slots");
  }
  const originalFocus = document.activeElement;
  const root = document.createElement("section");
  root.className = "controller-onboarding";
  root.innerHTML =
    '<header class="controller-onboarding__header" style="position:sticky;top:0;z-index:100;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:8px 0;background:var(--controller-setup-surface,#192231)"><p data-progress></p><button data-cancel>Cancel setup</button></header><h2 data-title tabindex="-1"></h2><p data-instruction role="status"></p><div data-qr hidden style="background:white;padding:24px;display:inline-block"><img data-code alt="Scan this pairing QR" style="max-width:100%;height:auto"></div><div data-actions></div><p data-error role="alert"></p>';
  container.append(root);
  const el = (name) => root.querySelector(`[data-${name}]`);
  let eventSetupIndex = 0,
    eventSetupStep = "prepare",
    verifyTimer = null,
    quietEvents = 0,
    attemptEvents = 0,
    verifyStarted = 0;
  const scannerVerification = {};
  let connectionIndex = 0,
    index = 0,
    phase = "connect",
    ended = false,
    busy = false,
    joinToken = null,
    ignoreStatus = false;
  let resolve, reject;
  const completed = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const fallbackSources = new Map();
  for (const slot of slots) {
    const id = slot.assignments.pedal;
    if (
      session.getConfiguration().sources.find((s) => s.id === id)?.inputKind ===
      "keyboard"
    )
      fallbackSources.set(slot.id, id);
  }

  const current = () => slots[index];
  const fallbackSource = () => fallbackSources.get(current().id);
  const inputSource = () =>
    session.getConfiguration().sources.find((s) => s.id === fallbackSource());
  const keyName = (code) => code.replace(/^Key/, "");
  const available = (type) =>
    session
      .getConfiguration()
      .sources.filter(
        (s) =>
          s.type === type &&
          !Object.values(session.getState().slots).some((slot) =>
            Object.values(slot.assignments).includes(s.id),
          ),
      );
  const scanner = () => available("scanner")[0];
  function instruction(text) {
    el("instruction").textContent = text;
  }
  function button(label, handler) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = async () => {
      if (busy || ended) return;
      busy = true;
      el("error").textContent = "";
      try {
        await handler();
      } catch (error) {
        el("error").textContent = error.message;
      } finally {
        busy = false;
      }
    };
    el("actions").append(b);
    return b;
  }
  function savedDevice(source) {
    if (preferredDeviceIds[source.id]) return preferredDeviceIds[source.id];
    if (
      !cacheEnabled ||
      simulation ||
      source.profile.scanner.transport === "serial"
    )
      return undefined;
    const used = new Set([...identities.values()].map((info) => info?.id));
    const candidates = memory.list().filter((r) => !used.has(r.id));
    return (
      candidates.find((r) => r.slotId === slots[connectionIndex].id) ??
      candidates[0]
    )?.id;
  }
  async function connectNext(options = {}) {
    const source = scannerSources[connectionIndex];
    await session.connectScanner(source.id, options);
    if (ended) return;
    const identity = session.getScannerIdentity(source.id);
    identities.set(source.id, identity);
    if (cacheEnabled && identity) {
      let record = memory.get(identity.id);
      if (session.getCapabilities(source.id).commands.readFirmware) {
        try {
          const value = await session.readScannerFirmware(source.id);
          if (ended) return;
          firmware.set(source.id, value);
          if (record?.firmware && record.firmware !== value) {
            memory.forget(identity.id);
            record = null;
          }
        } catch (error) {
          await session.disconnectScanner(source.id);
          identities.delete(source.id);
          remembered.delete(source.id);
          firmware.delete(source.id);
          throw new Error(
            `Could not inspect scanner firmware. Reconnect, or choose Use without remembering. ${error.message}`,
          );
        }
      }
      const match = memory.match(identity, {
        firmware: firmware.get(source.id),
        inputMode: scannerInputMode,
      });
      if (match) remembered.set(source.id, match);
    }
    connectionIndex++;
    phase =
      connectionIndex < slots.length
        ? "connect"
        : verificationStyle === "tutorial" ||
            scannerInputMode === "manual-attempts"
          ? "scan-events"
          : "pedal";
    if (phase === "pedal") enterInputCheck();
    else if (phase === "scan-events" && verificationStyle === "tutorial")
      await beginTutorial();
    else render();
  }
  function stopTutorial() {
    tutorialOff.forEach((fn) => fn());
    tutorialOff = [];
    tutorialCheck?.destroy();
    tutorialCheck = null;
  }
  async function beginTutorial() {
    stopTutorial();
    const source = scannerSources[eventSetupIndex];
    eventSetupStep = "preparing";
    render();
    try {
      if (session.getState().paused) session.resume();
      if (scannerInputMode === "manual-attempts")
        await session.setScannerScanMode(source.id, "held");
      if (ended) return;
      // Returning controllers still prove live start + decode. First-use tutorial also checks hold-fire and an empty shot.
      tutorialCheck = createScannerVerification(session, {
        sourceId: source.id,
        token: `C${crypto.randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase()}`,
        quick: remembered.has(source.id),
        requireScanStart: scannerInputMode === "manual-attempts",
      });
      eventSetupStep = "tutorial";
      const code = qrcode(1, "M");
      code.addData(tutorialCheck.getState().token, "Alphanumeric");
      code.make();
      el("code").src = code.createDataURL(6, 24);
      tutorialOff.push(
        tutorialCheck.on("status", (state) => {
          if (
            state.phase === "failed" &&
            ["missing-start", "idle-events", "multiple-starts"].includes(
              state.reason,
            )
          ) {
            const identity = identities.get(source.id);
            if (cacheEnabled && identity) memory.forget(identity.id);
            remembered.delete(source.id);
          }
          render();
        }),
        tutorialCheck.on("complete", (evidence) => {
          scannerVerification[source.id] = evidence;
          stopTutorial();
          eventSetupIndex++;
          if (eventSetupIndex === slots.length) {
            phase = "pedal";
            enterInputCheck();
          } else void beginTutorial();
        }),
      );
      tutorialCheck.start();
      render();
    } catch (error) {
      if (!ended) {
        eventSetupStep = "repair";
        render();
        el("error").textContent = error.message;
      }
    }
  }
  function renderTutorial(source) {
    el("title").textContent = remembered.has(source.id)
      ? "Welcome back — one quick target"
      : "Learn your controller";
    if (eventSetupStep === "preparing") {
      instruction("Getting the controller ready. Keep the trigger released.");
      return;
    }
    if (eventSetupStep === "enable") {
      instruction(
        "Your scanner needs reading-start reporting enabled. Scan this setup barcode once, then return to the target exercise. This setting may persist.",
      );
      el("qr").hidden = false;
      el("code").src = new URL(
        "./assets/trigger-event/enable.png?programming=2",
        import.meta.url,
      ).href;
      el("code").alt = "Enable reading-start reporting";
      button("Try the target again", beginTutorial);
      return;
    }
    const state = tutorialCheck?.getState();
    if (eventSetupStep === "repair" || state?.phase === "failed") {
      const messages = {
        "missing-start": "The QR decoded, but no reading-start event arrived.",
        "idle-events":
          "The scanner reported a reading while you were holding fire.",
        "multiple-starts":
          "More than one reading start arrived. Use a single press and release.",
        "unexpected-scan": "A barcode was read outside the target exercise.",
        interrupted:
          "The controller check was interrupted. Return to this page and retry.",
        "target-timeout": "No complete target shot was observed yet.",
        "empty-timeout": "No empty shot was observed yet.",
        "repeated-scan": "The target was read more than once.",
      };
      instruction(
        messages[state?.reason] ?? "The controller needs another check.",
      );
      if (!session.getState().sources[source.id].scanner.connected)
        button("Reconnect this scanner", async () => {
          const identity = identities.get(source.id);
          await session.connectScanner(
            source.id,
            identity ? { deviceId: identity.id } : {},
          );
          identities.set(source.id, session.getScannerIdentity(source.id));
          remembered.delete(source.id); // A new connection repeats the tutorial, never silently reuses live evidence.
          await beginTutorial();
        });
      else button("Try again", beginTutorial);
      const help = document.createElement("a");
      help.href = new URL("./scanner-setup.html", import.meta.url).href;
      help.target = "_blank";
      help.rel = "noopener";
      help.textContent = "Scanner mode and setup guide";
      el("actions").append(help);
      if (scannerInputMode === "manual-attempts")
        button("Show reading-event setup code", () => {
          stopTutorial();
          eventSetupStep = "enable";
          render();
        });
      return;
    }
    if (state?.phase === "quiet")
      instruction("Get ready. Hold fire while the first target appears.");
    else if (state?.phase === "target") {
      instruction(
        scannerInputMode === "manual-attempts"
          ? "Aim at this target. Press and release the trigger once to scan it."
          : "Scan this target once.",
      );
      el("qr").hidden = false;
      el("code").alt = "Controller tutorial target";
      if (simulation)
        button("Simulate target shot", () => {
          if (scannerInputMode === "manual-attempts")
            session.simulateScanStart(source.id);
          session.simulateScan(source.id, state.token);
        });
    } else if (state?.phase === "clear") {
      instruction(
        state.emptyStarts
          ? "Shot observed. Checking that no barcode was decoded…"
          : "Nice shot. Now aim at the empty circle and press/release once. There is deliberately no QR to read.",
      );
      const blank = document.createElement("div");
      blank.textContent = "◯";
      blank.setAttribute("aria-label", "Empty target, no barcode");
      blank.style.cssText =
        "font-size:100px;text-align:center;padding:10px;color:inherit";
      el("actions").append(blank);
      if (simulation && !state.emptyStarts)
        button("Simulate empty shot", () =>
          session.simulateScanStart(source.id),
        );
    }
  }
  function beginEventVerification(sourceId) {
    clearInterval(verifyTimer);
    quietEvents = 0;
    attemptEvents = 0;
    session.resume();
    verifyStarted = performance.now();
    eventSetupStep = "verify";
    render();
    verifyTimer = setInterval(() => {
      const elapsed = performance.now() - verifyStarted;
      if (elapsed >= 23000) {
        clearInterval(verifyTimer);
        verifyTimer = null;
        if (
          quietEvents !== 0 ||
          attemptEvents !== 5 ||
          session.getState().paused ||
          !session.getState().sources[sourceId].scanner.connected
        ) {
          eventSetupStep = "enable";
          render();
          el("error").textContent =
            `Verification needs 0 idle events and 5 instructed pulls. Observed ${quietEvents} idle and ${attemptEvents} attempt events. Check held mode, scan the enable code again if needed, and retry.`;
        } else {
          scannerVerification[sourceId] = {
            scanModeRequested: "held",
            quietEvents,
            attemptEvents,
            verifiedAt: Date.now(),
            simulated: simulation,
          };
          eventSetupStep = "verified";
          render();
        }
      } else render();
    }, 500);
  }
  function render() {
    if (ended) return;
    el("progress").textContent =
      `Controller ${index + 1} of ${slots.length} · ${simulation ? "Simulation" : "Physical devices"}`;
    el("actions").replaceChildren();
    el("qr").hidden = true;
    el("code").alt = "Scan this pairing QR";
    if (phase === "connect") {
      const wired =
        scannerSources[connectionIndex].profile.scanner.transport === "serial";
      el("title").textContent =
        `Connect scanner ${connectionIndex + 1} of ${slots.length}`;
      instruction(
        wired
          ? "Plug in the scanner in USB virtual COM mode, then select its serial port."
          : "Keep only this player’s scanner in use. Select it in the browser chooser.",
      );
      const cachedId = savedDevice(scannerSources[connectionIndex]);
      const cached = cachedId && cacheEnabled ? memory.get(cachedId) : null;
      if (cached)
        instruction(
          `Reconnect ${cached.name || "your remembered scanner"} for ${slots[connectionIndex].id}. We will check one live target; you can also choose a different scanner.`,
        );
      button(
        simulation
          ? "Connect simulated scanner"
          : wired
            ? "Choose USB serial port"
            : savedDevice(scannerSources[connectionIndex])
              ? "Reconnect saved scanner"
              : "Choose Bluetooth scanner",
        () =>
          connectNext(
            savedDevice(scannerSources[connectionIndex])
              ? {
                  deviceId: savedDevice(scannerSources[connectionIndex]),
                }
              : {},
          ),
      );
      if (!simulation && !wired && savedDevice(scannerSources[connectionIndex]))
        button("Choose a different scanner", () => connectNext({}));
      if (!simulation && !wired)
        button("Show all BLE devices instead", () =>
          connectNext({ discovery: "all" }),
        );
      if (cacheEnabled && !simulation && !wired) {
        const id = savedDevice(scannerSources[connectionIndex]);
        if (id && memory.get(id))
          button("Forget remembered controller", () => {
            memory.forget(id);
            render();
          });
        button("Use without remembering", () => {
          cacheEnabled = false;
          return connectNext({});
        });
      }
      const help = document.createElement("a");
      help.href = new URL(
        wired
          ? "./scanner-setup.html?transport=serial"
          : "./scanner-setup.html",
        import.meta.url,
      ).href;
      help.target = "_blank";
      help.rel = "noopener";
      help.textContent = wired
        ? "Need USB virtual COM mode? Open setup code"
        : "Need to switch your scanner to BLE? Open setup codes";
      el("actions").append(help);
    } else if (phase === "scan-events") {
      const source = scannerSources[eventSetupIndex];
      if (verificationStyle === "tutorial") {
        renderTutorial(source);
        el("title").focus();
        return;
      }
      el("title").textContent = `Enable scan attempts · ${source.id}`;
      if (eventSetupStep === "prepare") {
        instruction(
          "This game requests manual attempts: select held trigger mode, scan the reading-event enable barcode, then verify five unsuccessful pulls. Settings may persist. No physical release/failure event is promised.",
        );
        button("Set held mode and show event-enable code", async () => {
          await session.setScannerScanMode(source.id, "held");
          eventSetupStep = "enable";
          render();
        });
      } else if (eventSetupStep === "enable") {
        instruction(
          "Scan this programming barcode with this scanner only to enable reading-start reporting. Then continue to verification. If other pages are connected, disconnect them.",
        );
        el("qr").hidden = false;
        el("code").src = new URL(
          "./assets/trigger-event/enable.png?programming=2",
          import.meta.url,
        ).href;
        el("code").alt = "Enable reading-start reporting (3030A31, ReaderInit)";
        button("I scanned it — verify input", () =>
          beginEventVerification(source.id),
        );
        const disable = document.createElement("a");
        disable.href = new URL(
          "./trigger-test.html?programming=3",
          import.meta.url,
        ).href;
        disable.target = "_blank";
        disable.rel = "noopener";
        disable.textContent = "Event settings and disable/verification test";
        el("actions").append(disable);
      } else if (eventSetupStep === "verify") {
        const elapsed = performance.now() - verifyStarted;
        instruction(
          elapsed < 3000
            ? `Keep the trigger untouched for three seconds. Reading events while idle: ${quietEvents}.`
            : `Aim away from every barcode. Pull and release exactly five times, about three seconds apart. Reading events: ${attemptEvents}/5. Keep this page focused; wait for verification to finish.`,
        );
        button("Restart verification", () => beginEventVerification(source.id));
        if (simulation)
          button("Simulate one scan-start", () =>
            session.simulateScanStart(source.id),
          );
      } else if (eventSetupStep === "verified") {
        instruction(
          "Verified: no reading events during the quiet check, then five scan-start events for five instructed manual pulls. This verifies reading starts, not physical release or hardware failure events.",
        );
        button("Continue", () => {
          eventSetupIndex++;
          eventSetupStep = "prepare";
          if (eventSetupIndex === slots.length) {
            phase = "pedal";
            enterInputCheck();
          } else render();
        });
      }
    } else if (phase === "sync") {
      const source = inputSource();
      el("title").textContent = source
        ? "Check keyboard control"
        : "Step on your pedal";
      instruction(
        source
          ? source.profile.pedal.mode === "held-key"
            ? `Hold ${keyName(source.profile.pedal.pressCode)}, then release it once. After setup, holding activates the control and releasing deactivates it.`
            : `Press ${keyName(source.profile.pedal.pressCode)}, then ${keyName(source.profile.pedal.releaseCode)} once to check the control.`
          : "Listening now. Step on and release this player’s pedal once.",
      );
      if (simulation && !source) {
        const pedal = available("pedal")[0];
        button("Simulate pedal check", () => {
          session.simulatePedal(pedal.id, true);
          session.simulatePedal(pedal.id, false);
          if (verificationStyle === "tutorial") checkedPedalId = pedal.id;
          advanceIfSynchronized();
        });
      }
      if (current().required.includes("pedal"))
        button(
          source
            ? "Change keyboard mapping"
            : "Skip pedal setup — use keyboard",
          chooseKeyboard,
        );
    } else if (phase === "keyboard") {
      el("title").textContent = "Choose keyboard control";
      instruction(
        "No pedal is required. Choose the keys for this controller. Game actions remain configurable.",
      );
      for (const choice of keyboardFallbackChoices(
        index,
        keyboardFallbacks[current().id],
      ))
        button(choice.label, () => {
          const source = available("pedal")[0];
          if (!source) throw new Error("No unassigned input source remains");
          session.configurePedalSource(source.id, {
            mode: choice.mode,
            pressCode: choice.pressCode,
            releaseCode: choice.releaseCode,
            inputKind: "keyboard",
          });
          fallbackSources.set(current().id, source.id);
          enterInputCheck();
        });
      button("Back to input check", enterInputCheck);
    } else if (phase === "join") {
      el("title").textContent = "Pair this controller";
      el("qr").hidden = !joinToken;
      if (simulation) {
        button("Simulate scan", () =>
          session.simulateScan(scanner().id, joinToken),
        );
        const pedal = available("pedal")[0];
        if (current().required.includes("pedal") && !fallbackSource()) {
          button("Simulate press", () => session.simulatePedal(pedal.id, true));
          button("Simulate release", () =>
            session.simulatePedal(pedal.id, false),
          );
        }
      }
      if (current().required.includes("pedal"))
        button(
          fallbackSource()
            ? "Change keyboard mapping"
            : "Skip pedal setup — use keyboard",
          chooseKeyboard,
        );
    } else if (phase === "interrupted") {
      el("title").textContent = "Setup paused";
      instruction(
        "Return to this page and continue. We will repeat the pedal check and pairing for this controller.",
      );
      button("Continue setup", () => {
        enterInputCheck();
      });
    } else if (phase === "next") {
      el("title").textContent = "Controller paired";
      instruction("Hand the next scanner and pedal to the next player.");
      button("Set up next controller", () => {
        index++;
        joinToken = null;
        enterInputCheck();
      });
    } else if (phase === "review") {
      const state = session.getState();
      el("title").textContent = "Final controller check";
      const waiting = Object.entries(state.slots)
        .filter(([, s]) => !s.ready)
        .map(([id]) => id);
      instruction(
        state.paused
          ? "Setup is paused. Resume, then press and release each pedal once."
          : waiting.length
            ? `Waiting for ${waiting.join(", ")}. Press and release each paired pedal once; reconnect any disconnected scanner.`
            : "All controllers are ready. Return to your game.",
      );
      if (state.paused)
        button("Resume checks", () => {
          ignoreStatus = true;
          try {
            session.resume();
          } finally {
            ignoreStatus = false;
          }
          render();
        });
      for (const source of scannerSources)
        if (!state.sources[source.id].scanner.connected)
          button(`Reconnect ${source.id}`, () =>
            session.connectScanner(source.id),
          );
      const finishButton = button("Finish setup", finish);
      finishButton.disabled = waiting.length > 0;
    }
    el("title").focus();
  }
  function chooseKeyboard() {
    session.join.cancel();
    el("error").textContent = "";
    joinToken = null;
    phase = "keyboard";
    render();
  }
  function enterInputCheck() {
    checkedPedalId = null;
    pressedPedalId = null;
    if (verificationStyle === "tutorial" && !restoredInputs.has(current().id)) {
      restoredInputs.add(current().id);
      const record = remembered.get(scannerSources[index]?.id),
        p = record?.pedal;
      if (
        p &&
        !explicitProfiles.has(p.sourceId) &&
        available("pedal").some((s) => s.id === p.sourceId)
      ) {
        try {
          session.configurePedalSource(p.sourceId, p);
          if (p.inputKind === "keyboard")
            fallbackSources.set(current().id, p.sourceId);
        } catch {}
      }
    }
    ignoreStatus = true;
    try {
      if (session.getState().paused) session.resume();
      phase = "sync";
    } catch (error) {
      phase = "interrupted";
      el("error").textContent = error.message;
    } finally {
      ignoreStatus = false;
    }
    render();
    advanceIfSynchronized();
  }
  function advanceIfSynchronized() {
    if (ended || phase !== "sync") return;
    const state = session.getState();
    if (state.paused) return;
    if (
      current().required.includes("pedal") &&
      !available("pedal").some(
        (p) =>
          (!fallbackSource() || p.id === fallbackSource()) &&
          state.sources[p.id].pedal.ready,
      )
    )
      return;
    if (verificationStyle === "tutorial") {
      if (
        current().required.includes("pedal") &&
        (!checkedPedalId || !state.sources[checkedPedalId]?.pedal.ready)
      )
        return;
      phase = "assigning";
      session.assign(current().id, {
        scanner: scannerSources[index].id,
        ...(checkedPedalId ? { pedal: checkedPedalId } : {}),
      });
      phase = index === slots.length - 1 ? "review" : "next";
      render();
      return;
    }
    phase = "join";
    const pending = session.join.start(current().id, {
      pedalSourceId: fallbackSource(),
    });
    joinToken = pending.token;
    const qr = qrcode(0, "M");
    qr.addData(joinToken);
    qr.make();
    el("code").src = qr.createDataURL(6, 24);
    render();
  }
  const prompts = {
    scan: "Scan the QR code with this player’s scanner.",
    "pedal-press": "Press this player’s pedal.",
    "pedal-release": "Release the pedal.",
    "verify-scan": "Scan the same QR once more to verify the scanner.",
    "verify-pedal-press": "Press the same pedal once more.",
    "verify-pedal-release": "Release to finish pairing.",
  };
  const off = [
    session.on("sourceinput", (event) => {
      if (verificationStyle !== "tutorial" || phase !== "sync" || event.repeat)
        return;
      const source = available("pedal").find((s) => s.id === event.sourceId);
      if (!source || (fallbackSource() && source.id !== fallbackSource()))
        return;
      const p = source.profile.pedal;
      const press = event.edge === "down" && event.code === p.pressCode;
      const release =
        p.mode === "double-trigger"
          ? event.edge === "down" && event.code === p.releaseCode
          : event.edge === "up" && event.code === p.pressCode;
      if (press) {
        if (pressedPedalId && pressedPedalId !== source.id) {
          pressedPedalId = null;
          checkedPedalId = null;
          el("error").textContent =
            "Use only this player’s pedal, then try again.";
          return;
        }
        pressedPedalId = source.id;
      }
      if (release && pressedPedalId === source.id) {
        checkedPedalId = source.id;
        advanceIfSynchronized();
      }
    }),
    session.on("sourcescanstart", (event) => {
      if (
        phase !== "scan-events" ||
        eventSetupStep !== "verify" ||
        scannerSources[eventSetupIndex].id !== event.sourceId
      )
        return;
      if (performance.now() - verifyStarted < 3000) quietEvents++;
      else attemptEvents++;
    }),
    session.on("status", (state) => {
      if (ended || ignoreStatus) return;
      if (state.paused && ["join", "sync"].includes(phase)) {
        phase = "interrupted";
        joinToken = null;
        render();
        return;
      }
      if (phase === "review") {
        render();
        return;
      }
      advanceIfSynchronized();
    }),
    session.on("join", (event) => {
      if (ended) return;
      if (event.phase === "complete") {
        joinToken = null;
        phase = index === slots.length - 1 ? "review" : "next";
        render();
      } else if (event.phase === "cancelled") {
        joinToken = null;
        phase = "interrupted";
        render();
        el("error").textContent = `Pairing stopped: ${event.reason}`;
      } else {
        const source = inputSource();
        const prompt =
          source && ["pedal-press", "verify-pedal-press"].includes(event.phase)
            ? `Press ${keyName(source.profile.pedal.pressCode)}${event.phase.startsWith("verify") ? " once more" : ""}.`
            : source &&
                ["pedal-release", "verify-pedal-release"].includes(event.phase)
              ? source.profile.pedal.mode === "held-key"
                ? `Release ${keyName(source.profile.pedal.pressCode)}.`
                : `Press ${keyName(source.profile.pedal.releaseCode)} to release.`
              : prompts[event.phase];
        instruction(prompt ?? "Follow the pairing instructions.");
      }
    }),
  ];
  const interruptTutorial = () => tutorialCheck?.interrupt();
  const checkVisibility = () => {
    if (document.hidden) interruptTutorial();
  };
  window.addEventListener("blur", interruptTutorial);
  document.addEventListener("visibilitychange", checkVisibility);
  function cleanup() {
    window.removeEventListener("blur", interruptTutorial);
    document.removeEventListener("visibilitychange", checkVisibility);
    stopTutorial();
    clearInterval(verifyTimer);
    off.forEach((fn) => fn());
    signal?.removeEventListener("abort", cancel);
    window.removeEventListener("pagehide", cancel);
    root.remove();
    originalFocus?.focus?.();
  }
  function cancel() {
    if (ended) return;
    ended = true;
    session.destroy();
    cleanup();
    reject(new DOMException("Setup cancelled", "AbortError"));
  }
  function finish() {
    const state = session.getState();
    if (!Object.values(state.slots).every((slot) => slot.ready)) {
      phase = "review";
      render();
      throw new Error(
        "A controller became unavailable. Complete the final check before finishing.",
      );
    }
    let persistence = "not-requested";
    const configuration = session.getConfiguration();
    if (save) {
      try {
        saveSessionConfiguration(configuration);
        persistence = "saved";
      } catch {
        persistence = "unavailable";
      }
    }
    let rememberedPersistence = "not-requested",
      rememberedCount = 0;
    if (cacheEnabled && !simulation)
      for (const slot of configuration.slots) {
        const id = slot.assignments.scanner,
          identity = identities.get(id);
        if (!identity) continue;
        const source = configuration.sources.find(
          (s) => s.id === slot.assignments.pedal,
        );
        const evidence = scannerVerification[id];
        const pedal = source
          ? {
              sourceId: source.id,
              inputKind: source.inputKind,
              ...source.profile.pedal,
            }
          : undefined;
        try {
          rememberedPersistence = memory.remember({
            version: 1,
            id: identity.id,
            name: identity.name,
            slotId: slot.id,
            inputMode: scannerInputMode,
            method:
              evidence?.method ??
              (scannerInputMode === "manual-attempts"
                ? "diagnostic"
                : "pairing"),
            firmware: firmware.get(id) ?? null,
            verifiedAt: Date.now(),
            simulated: false,
            ...(pedal ? { pedal } : {}),
          });
          rememberedCount++;
        } catch {
          rememberedPersistence = "unavailable";
        }
      }
    session.readFrame();
    ended = true;
    cleanup();
    resolve({
      session,
      configuration,
      persistence,
      rememberedControllers: {
        persistence: rememberedPersistence,
        count: rememberedCount,
      },
      scannerInput: {
        mode: scannerInputMode,
        sources: { ...scannerVerification },
      },
    });
  }
  window.addEventListener("pagehide", cancel, { once: true });
  el("cancel").onclick = cancel;
  signal?.addEventListener("abort", cancel, { once: true });
  render();
  if (autoConnectFirstScanner) {
    busy = true;
    // Invoke immediately: a new browser chooser must retain the caller's click gesture.
    const id = savedDevice(scannerSources[0]);
    connectNext(id ? { deviceId: id } : {})
      .catch((error) => {
        if (!ended) el("error").textContent = error.message;
      })
      .finally(() => {
        busy = false;
      });
  }
  return completed;
}
