// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
import { createControllerKit } from "./kit.js";
import { validateSessionConfiguration } from "./session-profile.js";
export function createControllerSession(options) {
  return new ControllerSession(options);
}
class ControllerSession extends Events {
  #config;
  #sources = new Map();
  #off = [];
  #sourceOff = new Map();
  #sourceSettings = new Map();
  #paused = true;
  #destroyed = false;
  #queue = [];
  #max;
  #dropped = 0;
  #join = null;
  #joinTimer;
  #delivery;
  #sequence = 0;
  constructor({
    configuration,
    simulation = false,
    decoderFactories = {},
    filtering = {},
    delivery = "frames",
    maxQueuedScans = 256,
    environment = {},
    now,
    telemetry = {},
    commandTimeoutMs,
  } = {}) {
    super();
    this.#config = validateSessionConfiguration(configuration);
    if (
      !["frames", "events"].includes(delivery) ||
      !Number.isInteger(maxQueuedScans) ||
      maxQueuedScans < 1 ||
      maxQueuedScans > 10000
    )
      throw new Error("Invalid session delivery or queue size");
    this.#max = maxQueuedScans;
    this.#delivery = delivery;
    const decoders = new Set();
    try {
      for (const source of this.#config.sources) {
        const decoder = decoderFactories[source.id]?.();
        if (decoder && decoders.has(decoder))
          throw new Error("Each scanner needs its own decoder instance");
        if (decoder) decoders.add(decoder);
        const settings = {
          profile: source.profile,
          required: [source.type],
          optional: [],
          simulation: simulation && source.inputKind !== "keyboard",
          scannerDecoder: decoder,
          filtering: filtering[source.id] ?? {},
          delivery: "events",
          environment,
          now,
          telemetry: telemetry[source.id],
          commandTimeoutMs,
        };
        this.#sourceSettings.set(source.id, settings);
        const kit = createControllerKit(settings);
        this.#attachSource(source, kit);
      }
    } catch (error) {
      this.destroy();
      throw error;
    }
    const scoped =
      (method, select = () => undefined) =>
      async ({ slotId, ...options }) => {
        this.#live();
        const sourceId = this.#slot(slotId).assignments.scanner;
        if (!sourceId)
          return Promise.reject(new Error("Slot has no assigned scanner"));
        const kit = this.#source(sourceId);
        return kit.commands[method](select(options)).then((result) => ({
          sourceId,
          slotId,
          result,
        }));
      };
    this.commands = Object.freeze({
      beep: scoped("beep"),
      powerOff: scoped("powerOff"),
      setVolume: scoped("setVolume", (o) => o.volume),
      setScanMode: scoped("setScanMode", (o) => o.mode),
      triggerScan: scoped("triggerScan", (o) => ({ seconds: o.seconds ?? 1 })),
      readBattery: scoped("readBattery"),
      readFirmware: scoped("readFirmware"),
      readSleepSetting: scoped("readSleepSetting"),
      readModule: scoped("readModule"),
    });
    this.feedback = Object.freeze({
      beep: ({ slotId, pattern = "identify" }) =>
        this.#feedback(slotId, "beep", { pattern }),
      powerOff: ({ slotId }) => this.#feedback(slotId, "powerOff"),
    });
    this.join = Object.freeze({
      start: (slotId, options) => this.startJoin(slotId, options),
      cancel: () => this.cancelJoin("cancelled"),
      getState: () => (this.#join ? { ...this.#join } : null),
    });
  }
  #attachSource(source, kit) {
    const off = [];
    this.#sources.set(source.id, kit);
    for (const type of ["battery", "firmware"])
      off.push(
        kit.on(type, (e) =>
          this.emit(type, {
            ...e,
            sourceId: source.id,
            slotId: this.#owner(source.id)?.id ?? null,
          }),
        ),
      );
    if (source.type === "pedal")
      off.push(
        kit.devices.pedal.on("input", (e) =>
          this.emit("sourceinput", {
            ...e,
            sourceId: source.id,
            kind: "pedal-key",
          }),
        ),
      );

    off.push(
      kit.on("scaninput", (e) => {
        if (source.type !== "scanner") return;
        this.emit("sourcescaninput", {
          ...e,
          sourceId: source.id,
          simulated: kit.getCapabilities().simulation,
        });
        this.#joinScan(source.id, e.value);
      }),
      kit.on("scan", (e) => this.#route(source.id, "scan", e)),
      kit.on("scanstart", (e) => {
        this.emit("sourcescanstart", { ...e, sourceId: source.id });
        this.#route(source.id, "scanstart", e);
      }),
      kit.on("pedalchange", (e) => {
        if (source.type !== "pedal") return;
        const joining = Boolean(this.#join);
        this.#joinPedal(source.id, e);
        if (!joining) this.#route(source.id, "pedalchange", e);
        this.emit("status", this.getState());
      }),
      kit.on("command", (e) =>
        this.emit("command", {
          ...e,
          sourceId: source.id,
          slotId: this.#owner(source.id)?.id ?? null,
        }),
      ),
      kit.on("commandresponse", (e) =>
        this.emit("commandresponse", {
          ...e,
          sourceId: source.id,
          slotId: this.#owner(source.id)?.id ?? null,
        }),
      ),
      kit.on("rawdata", (e) =>
        this.emit("rawdata", { ...e, sourceId: source.id }),
      ),
      kit.on("feedback", (e) =>
        this.emit("feedback", {
          ...e,
          sourceId: source.id,
          slotId: this.#owner(source.id)?.id ?? null,
        }),
      ),
      kit.on("error", (e) => this.emit("error", { ...e, sourceId: source.id })),
      kit.on("status", () => {
        if (this.#join) {
          const candidate = this.#join.scannerId;
          if (candidate === source.id && !kit.getState().scanner.connected)
            this.cancelJoin("scanner-disconnected");
          if (
            source.type === "pedal" &&
            this.#join?.pedalId === source.id &&
            !kit.getState().pedal.ready
          )
            this.cancelJoin("pedal-inactive");
        }
        if (kit.getState().paused && !this.#paused)
          this.pause("source-inactive");
        if (source.type === "scanner" && !kit.getState().scanner.receiving)
          this.#queue = this.#queue.filter((e) => e.sourceId !== source.id);
        this.emit("status", this.getState());
      }),
    );
    this.#sourceOff.set(source.id, off);
    this.#off.push(...off);
  }
  configurePedalSource(
    sourceId,
    { mode, pressCode, releaseCode, inputKind = "keyboard" },
  ) {
    this.#live();
    if (this.#join) throw new Error("Cancel joining before changing input");
    const source = this.#config.sources.find((s) => s.id === sourceId);
    if (source?.type !== "pedal" || this.#owner(sourceId))
      throw new Error("Only unassigned pedal-role sources can be changed");
    const candidate = this.getConfiguration(),
      changed = candidate.sources.find((s) => s.id === sourceId);
    changed.profile.pedal = { enabled: true, mode, pressCode, releaseCode };
    changed.inputKind = inputKind;
    const validated = validateSessionConfiguration(candidate),
      next = validated.sources.find((s) => s.id === sourceId);
    const settings = {
      ...this.#sourceSettings.get(sourceId),
      profile: next.profile,
      simulation: false,
    };
    const replacement = createControllerKit(settings);
    for (const off of this.#sourceOff.get(sourceId) ?? []) off();
    this.#sources.get(sourceId).destroy();
    this.#config = validated;
    this.#sourceSettings.set(sourceId, settings);
    this.#attachSource(next, replacement);
    if (!this.#paused) replacement.resume();
    this.emit("status", this.getState());
  }
  #live() {
    if (this.#destroyed) throw new Error("Session has been destroyed");
  }
  #slot(id) {
    const slot = this.#config.slots.find((s) => s.id === id);
    if (!slot) throw new Error(`Unknown slot ${id}`);
    return slot;
  }
  #source(id) {
    const source = this.#sources.get(id);
    if (!source) throw new Error(`Unknown source ${id}`);
    return source;
  }
  #owner(id) {
    return this.#config.slots.find((s) =>
      Object.values(s.assignments).includes(id),
    );
  }
  #route(id, type, event) {
    if (this.#paused && !(type === "pedalchange" && event.reset)) return;
    if (
      this.#config.sources.find((s) => s.id === id).type !==
      (["scan", "scanstart"].includes(type) ? "scanner" : "pedal")
    )
      return;
    if (type === "scan" && event.value.startsWith("CKJOIN:")) return;
    const slot = this.#owner(id);
    if (!slot) return;
    const data = Object.freeze({
      ...event,
      ...(["scan", "scanstart"].includes(type)
        ? { sourceEventId: event.id, id: ++this.#sequence }
        : {}),
      slotId: slot.id,
      sourceId: id,
    });
    if (type === "scan" && this.#delivery === "frames") {
      if (this.#queue.length >= this.#max) {
        this.#queue.shift();
        this.#dropped++;
        this.emit("overflow", {
          policy: "drop-oldest",
          droppedScans: this.#dropped,
        });
      }
      this.#queue.push(data);
    }
    this.emit(type, data);
  }
  getConfiguration() {
    return validateSessionConfiguration(this.#config);
  }
  getState() {
    const sources = Object.fromEntries(
      [...this.#sources].map(([id, kit]) => [id, kit.getState()]),
    );
    const slots = Object.fromEntries(
      this.#config.slots.map((slot) => {
        const scanner = sources[slot.assignments.scanner],
          pedal = sources[slot.assignments.pedal];
        const ready =
          !this.#paused &&
          slot.required.every((role) =>
            role === "scanner" ? scanner?.ready : pedal?.ready,
          );
        return [
          slot.id,
          {
            ready: Boolean(ready),
            assignments: { ...slot.assignments },
            inputKind:
              this.#config.sources.find((s) => s.id === slot.assignments.pedal)
                ?.inputKind ?? null,
            pedal: pedal?.pedal ?? { pressed: false, ready: false },
            telemetry: scanner?.telemetry ?? null,
            scanner: scanner?.scanner ?? {
              connected: false,
              receiving: false,
              decodedInput: false,
              scanStartObserved: false,
            },
          },
        ];
      }),
    );
    return {
      paused: this.#paused,
      destroyed: this.#destroyed,
      slots,
      sources,
      queuedScans: this.#queue.length,
      droppedScans: this.#dropped,
      joining: this.join?.getState() ?? null,
    };
  }
  getSourceAdapter(sourceId) {
    this.#live();
    const type = this.#config.sources.find((s) => s.id === sourceId)?.type;
    if (!type) throw new Error(`Unknown source ${sourceId}`);
    return this.#source(sourceId).devices[type];
  }
  getCapabilities(sourceId) {
    return this.#source(sourceId).getCapabilities();
  }
  readFrame() {
    this.#live();
    const state = this.getState(),
      scans = this.#queue;
    this.#queue = [];
    return { ...state, scans };
  }
  startTelemetry(sourceId) {
    this.#live();
    const telemetry = this.#source(sourceId).telemetry;
    if (!telemetry)
      throw new Error("Configure verified telemetry readers first");
    telemetry.start();
  }
  stopTelemetry(sourceId) {
    this.#live();
    this.#source(sourceId).telemetry?.stop();
  }
  getScannerIdentity(sourceId) {
    this.#live();
    if (this.#config.sources.find((s) => s.id === sourceId)?.type !== "scanner")
      throw new Error("Source is not a scanner");
    return this.#source(sourceId).getScannerIdentity();
  }
  readScannerFirmware(sourceId) {
    this.#live();
    if (this.#config.sources.find((s) => s.id === sourceId)?.type !== "scanner")
      return Promise.reject(new Error("Source is not a scanner"));
    return this.#source(sourceId).commands.readFirmware();
  }
  setScannerScanMode(sourceId, mode) {
    this.#live();
    if (this.#config.sources.find((s) => s.id === sourceId)?.type !== "scanner")
      return Promise.reject(new Error("Source is not a scanner"));
    return this.#source(sourceId).commands.setScanMode(mode);
  }
  listPermittedScanners(sourceId) {
    this.#live();
    return this.#source(sourceId).listPermittedScanners();
  }
  connectScanner(sourceId, options) {
    this.#live();
    return this.#source(sourceId).connectScanner(options);
  }
  disconnectScanner(sourceId) {
    this.#live();
    return this.#source(sourceId).disconnectScanner();
  }
  simulateScanStart(sourceId) {
    this.#live();
    const kit = this.#source(sourceId);
    if (!kit.simulation) throw new Error("Source is not simulated");
    kit.simulation.scanStart();
  }
  simulateScan(sourceId, value) {
    this.#live();
    const kit = this.#source(sourceId);
    if (!kit.simulation) throw new Error("Source is not simulated");
    if (this.#config.sources.find((s) => s.id === sourceId).type !== "scanner")
      throw new Error("Expected scanner source");
    kit.simulation.scan(value);
  }
  simulatePedal(sourceId, pressed) {
    this.#live();
    const kit = this.#source(sourceId);
    if (!kit.simulation) throw new Error("Source is not simulated");
    if (this.#config.sources.find((s) => s.id === sourceId).type !== "pedal")
      throw new Error("Expected pedal source");
    kit.simulation.setPedalPressed(pressed);
  }
  resume() {
    this.#live();
    this.#paused = false;
    this.#queue = [];
    try {
      for (const kit of this.#sources.values()) kit.resume();
    } catch (error) {
      this.pause("resume-failed");
      throw error;
    }
    this.emit("status", this.getState());
  }
  pause(reason = "paused") {
    if (this.#destroyed) return;
    this.#paused = true;
    this.#queue = [];
    this.cancelJoin(reason);
    for (const kit of this.#sources.values()) kit.pause(reason);
    this.emit("status", this.getState());
  }
  assign(slotId, { scanner, pedal }) {
    this.#live();
    if (this.#join)
      throw new Error("Finish or cancel joining before assigning");
    const slot = this.#slot(slotId),
      next = { scanner, pedal };
    const candidate = this.getConfiguration();
    candidate.slots.find((s) => s.id === slotId).assignments =
      Object.fromEntries(
        Object.entries(next).filter(([, id]) => id !== undefined),
      );
    this.#config = validateSessionConfiguration(candidate);
    this.#queue = [];
    this.emit("assignment", {
      slotId,
      assignments: { ...this.#slot(slotId).assignments },
    });
    this.emit("status", this.getState());
  }
  unassign(slotId) {
    this.#live();
    this.cancelJoin("assignment-changed");
    this.assign(slotId, {});
  }
  async #feedback(slotId, command, options) {
    this.#live();
    const id = this.#slot(slotId).assignments.scanner;
    if (!id) throw new Error("Slot has no assigned scanner");
    return this.#source(id).feedback[command](options);
  }
  startJoin(slotId, { timeoutMs = 60000, token, pedalSourceId } = {}) {
    this.#live();
    if (this.#paused) throw new Error("Resume session before joining");
    if (this.#join) throw new Error("Only one join may run at a time");
    const slot = this.#slot(slotId);
    if (
      !slot.required.includes("scanner") ||
      Object.keys(slot.assignments).length
    )
      throw new Error(
        "Join needs an empty scanner-based slot; use explicit assignment for pedal-only slots",
      );
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000)
      throw new Error("Join timeout must be 1–300000 ms");
    if (
      pedalSourceId &&
      (this.#config.sources.find((s) => s.id === pedalSourceId)?.type !==
        "pedal" ||
        this.#owner(pedalSourceId))
    )
      throw new Error("Expected an unassigned pedal-role source");
    const joinToken = token ?? `CKJOIN:${globalThis.crypto.randomUUID()}`;
    if (
      typeof joinToken !== "string" ||
      !joinToken.startsWith("CKJOIN:") ||
      joinToken.length > 512
    )
      throw new Error(
        "Join token must be text starting CKJOIN: with at most 512 characters",
      );
    this.#join = {
      slotId,
      phase: "scan",
      token: joinToken,
      scannerId: null,
      pedalId: null,
      expectedPedalId: pedalSourceId ?? null,
    };
    this.#joinTimer = setTimeout(() => this.cancelJoin("timeout"), timeoutMs);
    this.emit("join", this.join.getState());
    return this.join.getState();
  }
  #joinScan(id, value) {
    const join = this.#join;
    if (!join || value !== join.token) return;
    if (join.phase === "scan") {
      if (this.#owner(id)) {
        this.emit("joinerror", {
          reason: "scanner-already-assigned",
          sourceId: id,
        });
        return;
      }
      join.scannerId = id;
      join.phase = this.#slot(join.slotId).required.includes("pedal")
        ? "pedal-press"
        : "verify-scan";
    } else if (join.phase === "verify-scan") {
      if (id !== join.scannerId) {
        this.cancelJoin("scanner-verification-mismatch");
        return;
      }
      if (!this.#slot(join.slotId).required.includes("pedal")) {
        this.#completeJoin();
        return;
      }
      join.phase = "verify-pedal-press";
    } else if (id !== join.scannerId) {
      this.cancelJoin("ambiguous-scanner");
      return;
    }
    this.emit("join", this.join.getState());
  }
  #joinPedal(id, event) {
    const join = this.#join;
    if (!join || !join.scannerId || event.reset || !event.ready) return;
    if (this.#owner(id)) return;
    if (join.expectedPedalId && id !== join.expectedPedalId) return;
    if (join.phase === "pedal-press" && event.pressed) {
      join.pedalId = id;
      join.phase = "pedal-release";
    } else if (join.pedalId && id !== join.pedalId && event.pressed) {
      this.cancelJoin("ambiguous-pedal");
      return;
    } else if (
      join.phase === "pedal-release" &&
      id === join.pedalId &&
      !event.pressed
    )
      join.phase = "verify-scan";
    else if (
      join.phase === "verify-pedal-press" &&
      id === join.pedalId &&
      event.pressed
    )
      join.phase = "verify-pedal-release";
    else if (
      join.phase === "verify-pedal-release" &&
      id === join.pedalId &&
      !event.pressed
    ) {
      this.#completeJoin();
      return;
    }
    this.emit("join", this.join.getState());
  }
  #completeJoin() {
    const join = this.#join;
    clearTimeout(this.#joinTimer);
    this.#join = null;
    this.assign(join.slotId, {
      scanner: join.scannerId,
      ...(join.pedalId ? { pedal: join.pedalId } : {}),
    });
    this.emit("join", { ...join, phase: "complete" });
  }
  cancelJoin(reason = "cancelled") {
    if (!this.#join) return;
    const old = this.#join;
    clearTimeout(this.#joinTimer);
    this.#join = null;
    this.emit("join", { ...old, phase: "cancelled", reason });
  }
  async shutdown({ powerOffScanners = false } = {}) {
    this.#live();
    this.pause("shutdown");
    const results = await Promise.all(
      [...this.#sources].map(async ([id, kit]) => ({
        sourceId: id,
        ...(await kit.shutdown({
          powerOffScanner:
            powerOffScanners &&
            this.#config.sources.find((s) => s.id === id).type === "scanner",
        })),
      })),
    );
    await this.destroy();
    return results;
  }
  destroy() {
    if (this.#destroyed) return;
    this.pause("destroyed");
    this.#destroyed = true;
    for (const off of this.#off) off();
    const closing = [...this.#sources.values()].map((kit) => kit.destroy());
    this.clear();
    return Promise.allSettled(closing);
  }
}
