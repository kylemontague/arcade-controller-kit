// SPDX-License-Identifier: Apache-2.0
import { Events } from "./events.js";
import { buildResearchCommand } from "./command-catalog.js";
const owners = new Map();
export class NetumSerialAdapter extends Events {
  transport = "serial";
  #serial;
  #config;
  #port;
  #reader;
  #readTask;
  #opening;
  #closing;
  #busy = false;
  #destroyed = false;
  #generation = 0;
  #writer;
  #writeTail = Promise.resolve();
  #disconnectHandler;
  constructor(config, { serial = globalThis.navigator?.serial } = {}) {
    super();
    if (
      !Number.isInteger(config.serialBaudRate) ||
      config.serialBaudRate < 1 ||
      config.serialBaudRate > 3000000
    )
      throw new Error("Configure an explicit serial baud rate");
    this.#config = config;
    this.#serial = serial;
    this.#disconnectHandler = (e) => {
      if (e.target === this.#port || e.port === this.#port)
        void this.disconnect();
    };
    serial?.addEventListener?.("disconnect", this.#disconnectHandler);
  }
  get deviceInfo() {
    return this.#port
      ? { ...this.#port.getInfo(), connected: true, transport: "serial" }
      : null;
  }
  async listPermittedDevices() {
    return [];
  }
  async connect() {
    if (this.#destroyed) throw new Error("Adapter has been destroyed");
    if (this.#busy || this.#port || this.#closing)
      throw new Error("Wait for disconnect before connecting again");
    if (!this.#serial)
      throw new Error(
        "Web Serial unavailable; use a supported desktop browser",
      );
    const generation = ++this.#generation;
    this.#busy = true;
    const current = () => {
      if (generation !== this.#generation)
        throw new Error("Connection cancelled");
    };
    try {
      this.emit("status", {
        connected: false,
        receiving: false,
        reason: "choosing-serial-port",
      });
      const port = await this.#serial.requestPort();
      current();
      if (owners.has(port))
        throw new Error(
          "This serial port is already connected to another source",
        );
      owners.set(port, this);
      this.#port = port;
      this.#opening = Promise.resolve(
        port.open({ baudRate: this.#config.serialBaudRate }),
      );
      await this.#opening;
      current();
      if (!port.readable) throw new Error("Serial port has no readable stream");
      const reader = port.readable.getReader();
      this.#reader = reader;
      this.#readTask = this.#read(reader, generation);
      this.emit("status", {
        connected: true,
        receiving: true,
        reason: "receiving",
        transport: "serial",
        info: port.getInfo(),
      });
    } catch (error) {
      if (generation === this.#generation) {
        await this.disconnect();
        this.emit("error", { message: String(error) });
      }
      throw error;
    } finally {
      this.#busy = false;
    }
  }
  async #read(reader, generation) {
    let failure;
    try {
      while (generation === this.#generation) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && generation === this.#generation) {
          const bytes = new Uint8Array(value).slice();
          this.emit("data", {
            bytes,
            text: new TextDecoder().decode(bytes),
            characteristic: "serial",
            transport: "serial",
            time: Date.now(),
          });
        }
      }
    } catch (error) {
      failure = error;
    } finally {
      reader.releaseLock();
      if (this.#reader === reader) this.#reader = null;
    }
    if (generation === this.#generation) {
      if (failure) this.emit("error", { message: String(failure) });
      void this.disconnect();
    }
  }
  testBeep({ level = 1, allowUnverified = false } = {}) {
    return this.testCommand({
      command: "beep",
      parameters: { level },
      allowUnverified,
    });
  }
  async testCommand({
    command,
    parameters = {},
    allowUnverified = false,
  } = {}) {
    if (!allowUnverified)
      throw new Error("Explicit experimental command opt-in is required");
    const request = buildResearchCommand(command, parameters);
    if (!this.#port?.writable)
      throw new Error("Connect a writable serial port first");
    const port = this.#port,
      generation = this.#generation,
      bytes = request.bytes;
    const operation = this.#writeTail
      .catch(() => {})
      .then(async () => {
        if (port !== this.#port || generation !== this.#generation)
          throw new Error("Connection changed before write");
        const writer = port.writable.getWriter();
        this.#writer = writer;
        this.emit("commandattempt", {
          command,
          bytes: bytes.slice(),
          transport: "serial",
          effectConfirmed: false,
        });
        try {
          await writer.write(bytes);
          this.emit("command", {
            command,
            bytes: bytes.slice(),
            status: "transport-written",
            effectConfirmed: false,
            transport: "serial",
          });
          return { status: "transport-written", effectConfirmed: false };
        } finally {
          writer.releaseLock();
          if (this.#writer === writer) this.#writer = null;
        }
      });
    this.#writeTail = operation;
    return operation;
  }
  disconnect() {
    ++this.#generation;
    if (this.#closing) return this.#closing;
    const port = this.#port;
    this.#port = null;
    this.emit("status", {
      connected: false,
      receiving: false,
      reason: "disconnected",
      transport: "serial",
    });
    if (!port) return Promise.resolve();
    this.#closing = (async () => {
      await this.#opening?.catch(() => {});
      try {
        await this.#reader?.cancel();
      } catch {}
      await this.#readTask?.catch(() => {});
      try {
        await this.#writer?.abort();
      } catch {}
      await this.#writeTail.catch(() => {});
      try {
        await port.close();
      } catch (error) {
        this.emit("error", { message: String(error) });
      } finally {
        if (owners.get(port) === this) owners.delete(port);
        this.#closing = null;
      }
    })();
    return this.#closing;
  }
  destroy() {
    this.#destroyed = true;
    this.#serial?.removeEventListener?.("disconnect", this.#disconnectHandler);
    const closed = this.disconnect();
    this.clear();
    return closed;
  }
}
