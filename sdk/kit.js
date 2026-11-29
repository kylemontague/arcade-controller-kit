// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
import { createControllers } from "./controllers.js";
import { createSimulatedAdapters } from "./simulation.js";
import { createCommandChannel } from "./commands.js";
import { createTelemetry } from "./telemetry.js";
const devices = ["scanner", "pedal"];
function nonnegative(value, name) {
  if (!Number.isFinite(value) || value < 0)
    throw new Error(`${name} must be a non-negative number`);
  return value;
}
export function createControllerKit(options = {}) {
  return new ControllerKit(options);
}
class ControllerKit extends Events {
  #adapters;
  #router;
  #off = [];
  #decoder;
  #required;
  #used;
  #config;
  #clock;
  #timer = null;
  #queue = [];
  #recent = new Map();
  #sequence = 0;
  #startSequence = 0;
  #scanStartObserved = false;
  #dropped = 0;
  #paused = true;
  #destroyed = false;
  #pedal = { pressed: false, ready: false };
  #scanner = { connected: false, receiving: false };
  #simulation;
  #delivery;
  constructor({
    profile,
    required = ["scanner"],
    optional = ["pedal"],
    filtering = {},
    scannerDecoder = null,
    simulation = false,
    delivery = "frames",
    environment = {},
    now = () => performance.now(),
    telemetry,
    commandTimeoutMs = 3000,
  } = {}) {
    super();
    if (!["frames", "events"].includes(delivery))
      throw new Error("delivery must be frames or events");
    this.#delivery = delivery;
    if (
      !Array.isArray(required) ||
      !Array.isArray(optional) ||
      [...required, ...optional].some((d) => !devices.includes(d)) ||
      new Set([...required, ...optional]).size !==
        required.length + optional.length
    )
      throw new Error("List scanner/pedal once across required and optional");
    if (
      scannerDecoder &&
      (typeof scannerDecoder.push !== "function" ||
        typeof scannerDecoder.reset !== "function")
    )
      throw new Error(
        "scannerDecoder needs synchronous push(packet) and reset() methods",
      );
    this.#required = [...required];
    this.#used = new Set([...required, ...optional]);
    this.#decoder = scannerDecoder;
    this.#clock = now;
    this.#simulation = Boolean(simulation);
    this.#config = {
      pedalPressDebounceMs: nonnegative(
        filtering.pedalPressDebounceMs ?? 0,
        "pedalPressDebounceMs",
      ),
      scanDuplicateWindowMs: nonnegative(
        filtering.scanDuplicateWindowMs ?? 0,
        "scanDuplicateWindowMs",
      ),
      maxQueuedScans: filtering.maxQueuedScans ?? 128,
    };
    if (
      !Number.isInteger(this.#config.maxQueuedScans) ||
      this.#config.maxQueuedScans < 1 ||
      this.#config.maxQueuedScans > 10000
    )
      throw new Error("maxQueuedScans must be 1–10000");
    this.#adapters = simulation
      ? createSimulatedAdapters()
      : createControllers({ profile, environment });
    const supported =
      this.#used.has("scanner") &&
      (simulation || this.#adapters.scanner.transport === "ble");
    try {
      this.#router = createCommandChannel({
        supported,
        simulated: Boolean(simulation),
        timeoutMs: commandTimeoutMs,
        isConnected: () => !this.#destroyed && this.#scanner.connected,
        disconnect: () => this.#adapters.scanner.disconnect(),
        send: (command, parameters) =>
          this.#adapters.scanner.testCommand({
            command,
            parameters,
            allowUnverified: true,
          }),
        onData: (packet) => this.#decodePlain(packet),
        onScanStart: () => this.#scanStart(false),
        onResponse: (response) => this.emit("commandresponse", response),
        onResult: (result) => this.emit("command", result),
        onError: (error) => this.emit("error", error),
      });
      this.commands = this.#router.commands;
      const customReaders = Boolean(
        telemetry?.readBattery || telemetry?.readFirmware,
      );
      if (telemetry && !customReaders && (!supported || simulation))
        throw new Error(
          "Built-in telemetry requires a physical BLE scanner; supply readers for other transports or simulation",
        );
      if (telemetry)
        this.telemetry = createTelemetry({
          ...telemetry,
          readBattery:
            telemetry.readBattery ??
            (!customReaders
              ? async () => (await this.commands.readBattery()).percent
              : undefined),
          readFirmware:
            telemetry.readFirmware ??
            (!customReaders ? () => this.commands.readFirmware() : undefined),
          canRead: () => !this.#destroyed && this.#scanner.connected,
          canPoll: () =>
            !this.#destroyed && !this.#paused && this.#scanner.connected,
        });
    } catch (error) {
      void this.#adapters.destroy();
      throw error;
    }
    this.#off.push(
      this.#adapters.pedal.on("change", (e) => this.#pedalChange(e)),
      this.#adapters.pedal.on("status", (e) => {
        this.#pedal.ready =
          this.#used.has("pedal") && e.active === true && !this.#paused;
        if (!this.#pedal.ready)
          this.#release(e.reason || "pedal-not-ready", true);
        if (
          this.#used.has("pedal") &&
          !this.#paused &&
          ["focus-lost", "page-hidden", "editing-field", "escape"].includes(
            e.reason,
          )
        )
          this.pause(e.reason);
        this.#status();
      }),
      this.#adapters.scanner.on("status", (e) => {
        this.#scanner = {
          connected: Boolean(e.connected),
          receiving: Boolean(e.receiving),
        };
        if (!e.connected) {
          this.#scanStartObserved = false;
          this.#router.reset();
          this.telemetry?.reset();
        }
        if (e.connected && this.telemetry?.getState().active)
          void this.telemetry.refresh({ automatic: true });
        if (!e.receiving) {
          this.#resetDecoder();
          this.#queue = [];
          this.#recent.clear();
        }
        this.#status();
      }),
      this.#adapters.scanner.on("data", (packet) => {
        this.emit("rawdata", { ...packet, bytes: packet.bytes.slice() });
        if (!this.#used.has("scanner")) return;
        this.#router.push(packet);
      }),
      this.#adapters.scanner.on("error", (e) =>
        this.emit("error", { code: "scanner-error", ...e }),
      ),
    );
    if (telemetry) {
      for (const type of ["battery", "firmware"])
        this.#off.push(
          this.telemetry.on(type, (data) => this.emit(type, data)),
        );
      this.#off.push(
        this.telemetry.on("error", (data) => this.emit("error", data)),
      );
    }
    this.feedback = Object.freeze({
      beep: async ({ pattern = "identify" } = {}) => {
        if (pattern !== "identify")
          throw new Error("Only identify pattern is defined");
        const result = await this.commands.beep();
        this.emit("feedback", result);
        return result;
      },
      powerOff: async () => {
        const result = await this.commands.powerOff();
        this.emit("feedback", result);
        return result;
      },
    });
    if (simulation) {
      this.#off.push(
        this.#adapters.scanner.on("scan", ({ value }) => this.#scan(value)),
      );
      this.simulation = Object.freeze({
        ...this.#adapters.simulation,
        scanStart: () => this.#scanStart(true),
      });
    }
  }
  get devices() {
    this.#assertLive();
    return Object.freeze({
      pedal: this.#adapters.pedal,
      scanner: this.#adapters.scanner,
    });
  }
  #scanStart(simulated) {
    if (!this.#used.has("scanner") || !this.#scanner.connected) return;
    if (!this.#scanStartObserved) {
      this.#scanStartObserved = true;
      this.#status();
    }
    if (this.#paused) return;
    this.emit(
      "scanstart",
      Object.freeze({
        id: ++this.#startSequence,
        time: this.#clock(),
        source: "scanner:1",
        simulated,
      }),
    );
  }
  #decodePlain(packet) {
    if (this.#paused || !this.#decoder) return;
    try {
      const values = this.#decoder.push(packet);
      if (
        !Array.isArray(values) ||
        values.some((v) => typeof v !== "string" || !v.length)
      )
        throw new Error("Decoder must return an array of non-empty strings");
      for (const value of values) this.#scan(value);
    } catch (error) {
      this.#resetDecoder();
      this.emit("error", { code: "decode-failed", message: String(error) });
    }
  }
  #assertLive() {
    if (this.#destroyed) throw new Error("Controller kit has been destroyed");
  }
  #resetDecoder() {
    this.#router?.resetInput();
    try {
      this.#decoder?.reset();
    } catch (error) {
      this.emit("error", {
        code: "decoder-reset-failed",
        message: String(error),
      });
    }
  }
  #status() {
    if (!this.#destroyed) this.emit("status", this.getState());
  }
  #release(reason, reset = false) {
    clearTimeout(this.#timer);
    this.#timer = null;
    if (this.#pedal.pressed || reset) {
      this.#pedal.pressed = false;
      this.emit(
        "pedalchange",
        Object.freeze({
          pressed: false,
          ready: this.#pedal.ready,
          reset,
          reason,
          time: this.#clock(),
          source: "pedal:1",
        }),
      );
    }
  }
  #pedalChange(e) {
    if (!this.#used.has("pedal")) return;
    if (!e.pressed || e.reset) {
      if (e.reset) this.#pedal.ready = false;
      this.#release(e.reason, Boolean(e.reset));
      return;
    }
    if (
      this.#paused ||
      !this.#pedal.ready ||
      this.#pedal.pressed ||
      this.#timer !== null
    )
      return;
    const press = () => {
      this.#timer = null;
      if (this.#paused || !this.#pedal.ready) return;
      this.#pedal.pressed = true;
      this.emit(
        "pedalchange",
        Object.freeze({
          pressed: true,
          ready: true,
          reset: false,
          reason: e.reason,
          time: this.#clock(),
          source: "pedal:1",
        }),
      );
    };
    if (this.#config.pedalPressDebounceMs)
      this.#timer = setTimeout(press, this.#config.pedalPressDebounceMs);
    else press();
  }
  #scan(value) {
    if (this.#paused || !this.#used.has("scanner") || !this.#scanner.receiving)
      return;
    this.emit("scaninput", { value, time: this.#clock() });
    const time = this.#clock(),
      windowMs = this.#config.scanDuplicateWindowMs;
    if (windowMs) {
      for (const [key, last] of this.#recent)
        if (time - last >= windowMs) this.#recent.delete(key);
      if (this.#recent.has(value)) return;
      if (this.#recent.size >= 256)
        this.#recent.delete(this.#recent.keys().next().value);
      this.#recent.set(value, time);
    }
    const scan = Object.freeze({
      id: ++this.#sequence,
      value,
      time,
      source: "scanner:1",
      simulated: this.#simulation,
    });
    if (
      this.#delivery === "frames" &&
      this.#queue.length >= this.#config.maxQueuedScans
    ) {
      this.#queue.shift();
      this.#dropped++;
      this.emit("overflow", {
        droppedScans: this.#dropped,
        policy: "drop-oldest",
      });
    }
    if (this.#delivery === "frames") this.#queue.push(scan);
    this.emit("scan", scan);
  }
  getState() {
    return {
      paused: this.#paused,
      destroyed: this.#destroyed,
      ready:
        !this.#paused &&
        this.#required.every((d) =>
          d === "pedal"
            ? this.#pedal.ready
            : this.#scanner.receiving &&
              (this.#simulation || Boolean(this.#decoder)),
        ),
      pedal: { ...this.#pedal },
      scanner: {
        ...this.#scanner,
        decodedInput: this.#simulation || Boolean(this.#decoder),
        scanStartObserved: this.#scanStartObserved,
      },
      queuedScans: this.#queue.length,
      droppedScans: this.#dropped,
      telemetry: this.telemetry?.getState() ?? null,
    };
  }
  getScannerIdentity() {
    const info = this.#adapters.scanner.deviceInfo;
    return !this.#simulation &&
      this.#adapters.scanner.transport === "ble" &&
      info?.connected &&
      info.id
      ? {
          transport: "ble",
          scope: "browser-origin",
          id: info.id,
          name: info.name || "",
        }
      : null;
  }
  getCapabilities() {
    return {
      pedal: {
        enabled: this.#used.has("pedal"),
        state: true,
        physicalDeviceIdentity: false,
      },
      scanner: {
        transport: this.#simulation
          ? "simulation"
          : (this.#adapters.scanner.transport ?? "ble"),
        enabled: this.#used.has("scanner"),
        rawPackets: !this.#simulation,
        decodedScans: this.#simulation || Boolean(this.#decoder),
        scanStart:
          this.#used.has("scanner") &&
          (this.#simulation || this.#adapters.scanner.transport === "ble"),
        triggerPress: false,
        triggerRelease: false,
        missedShots: false,
      },
      telemetry: this.telemetry?.getCapabilities() ?? {
        battery: false,
        firmware: false,
      },
      commands: this.#router.getCapabilities(),
      feedback: {
        beep: this.#router.getCapabilities().beep,
        powerOff: this.#router.getCapabilities().powerOff,
        sleep: false,
      },
      simulation: this.#simulation,
    };
  }
  readFrame() {
    this.#assertLive();
    const state = this.getState();
    const scans = this.#queue;
    this.#queue = [];
    return { ...state, scans };
  }
  listPermittedScanners() {
    this.#assertLive();
    if (!this.#used.has("scanner")) throw new Error("Scanner is not enabled");
    return (
      this.#adapters.scanner.listPermittedDevices?.() ?? Promise.resolve([])
    );
  }
  async connectScanner(options) {
    this.#assertLive();
    if (!this.#used.has("scanner")) throw new Error("Scanner is not enabled");
    return this.#adapters.scanner.connect(options);
  }
  disconnectScanner() {
    this.#assertLive();
    return this.#adapters.scanner.disconnect();
  }
  resume() {
    this.#assertLive();
    this.#paused = false;
    this.#queue = [];
    this.#recent.clear();
    this.#resetDecoder();
    try {
      if (this.#used.has("pedal")) this.#adapters.pedal.arm();
    } catch (error) {
      this.pause("resume-failed");
      throw error;
    }
    this.#status();
    if (this.telemetry?.getState().active)
      void this.telemetry.refresh({ automatic: true });
  }
  pause(reason = "paused") {
    if (this.#destroyed) return;
    this.#paused = true;
    this.#queue = [];
    this.#recent.clear();
    this.#resetDecoder();
    this.#pedal.ready = false;
    this.#release(reason, true);
    this.#adapters.pedal.disarm(reason);
    this.#status();
  }
  async shutdown({ powerOffScanner = false } = {}) {
    this.#assertLive();
    this.pause("shutdown");
    let result;
    try {
      result = powerOffScanner
        ? await this.feedback.powerOff()
        : { status: "not-requested" };
    } catch (error) {
      result = {
        status: "failed",
        message: String(error),
        code: error.code || "command-failed",
      };
    } finally {
      await this.destroy();
    }
    return { scanner: result };
  }
  destroy() {
    if (this.#destroyed) return;
    this.pause("destroyed");
    this.#destroyed = true;
    this.telemetry?.destroy();
    this.#router.destroy();
    for (const off of this.#off) off();
    const cleanup = this.#adapters.destroy();
    this.clear();
    return cleanup;
  }
}
