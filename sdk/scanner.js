// SPDX-License-Identifier: Apache-2.0
import { buildResearchCommand } from "./command-catalog.js";
import { Events } from "./events.js";
import { NETUM } from "./scanner-uuids.js";
export { NETUM } from "./scanner-uuids.js";
import { buildDiscoveryOptions } from "./discovery.js";
const claimedDevices = new Map();
export class NetumBleAdapter extends Events {
  transport = "ble";
  #writeCharacteristic;
  #writing = false;
  #claim;
  #config;
  #bluetooth;
  #device;
  #subscriptions = [];
  #disconnectHandler;
  #generation = 0;
  #busy = false;
  #destroyed = false;
  constructor(config, { bluetooth = globalThis.navigator?.bluetooth } = {}) {
    super();
    this.#config = config;
    this.#bluetooth = bluetooth;
  }
  async listPermittedDevices() {
    if (this.#destroyed) throw new Error("Adapter has been destroyed");
    if (typeof this.#bluetooth?.getDevices !== "function") return [];
    return (await this.#bluetooth.getDevices()).map((device) => ({
      id: device.id,
      name: device.name || "",
    }));
  }
  get deviceInfo() {
    return this.#device
      ? {
          id: this.#device.id,
          name: this.#device.name || "",
          connected: this.#device.gatt.connected,
        }
      : null;
  }
  async connect({ discovery = this.#config.discovery, deviceId } = {}) {
    if (this.#destroyed) throw new Error("Adapter has been destroyed");
    if (this.#busy || this.#device)
      throw new Error("Disconnect before connecting again");
    if (!this.#bluetooth)
      throw new Error(
        "Web Bluetooth unavailable; use a supported browser and secure context",
      );
    const options = buildDiscoveryOptions(this.#config, discovery);
    this.#busy = true;
    const generation = ++this.#generation;
    const current = () => {
      if (generation !== this.#generation)
        throw new Error("Connection cancelled");
    };
    this.emit("status", {
      connected: false,
      reason: deviceId ? "reconnecting-permitted-device" : "choosing-device",
      discovery,
    });
    let device,
      connectionAttempted = false;
    try {
      if (deviceId !== undefined) {
        if (typeof deviceId !== "string" || !deviceId)
          throw new Error("Expected a permitted device ID");
        if (typeof this.#bluetooth.getDevices !== "function")
          throw new Error(
            "Reconnecting permitted devices is unavailable in this browser",
          );
        device = (await this.#bluetooth.getDevices()).find(
          (candidate) => candidate.id === deviceId,
        );
        if (!device)
          throw new Error(
            "Saved device permission is unavailable; choose the scanner again",
          );
      } else device = await this.#bluetooth.requestDevice(options);
      current();
      const claim = device.id || device;
      if (claimedDevices.has(claim))
        throw new Error("This scanner is already connected to another source");
      claimedDevices.set(claim, this);
      this.#claim = claim;
      this.#device = device;
      this.#disconnectHandler = () => {
        this.disconnect();
      };
      device.addEventListener(
        "gattserverdisconnected",
        this.#disconnectHandler,
      );
      connectionAttempted = true;
      const server = await device.gatt.connect();
      current();
      const services = await server.getPrimaryServices();
      current();
      const inventory = [];
      let receiving = false;
      for (const service of services) {
        let characteristics;
        try {
          characteristics = await service.getCharacteristics();
          current();
        } catch (error) {
          current();
          this.emit("error", { message: String(error) });
          continue;
        }
        for (const characteristic of characteristics) {
          inventory.push({
            service: service.uuid,
            characteristic: characteristic.uuid,
            properties: [
              "read",
              "write",
              "writeWithoutResponse",
              "notify",
              "indicate",
            ].filter((k) => characteristic.properties[k]),
          });
          if (
            service.uuid.toLowerCase() === NETUM.service &&
            characteristic.uuid.toLowerCase() === NETUM.write &&
            (characteristic.properties.write ||
              characteristic.properties.writeWithoutResponse)
          )
            this.#writeCharacteristic = characteristic;
          if (
            service.uuid.toLowerCase() === NETUM.service &&
            characteristic.uuid.toLowerCase() === NETUM.notify &&
            (characteristic.properties.notify ||
              characteristic.properties.indicate)
          ) {
            const handler = (e) => {
              if (generation !== this.#generation) return;
              const v = e.target.value,
                bytes = new Uint8Array(
                  v.buffer,
                  v.byteOffset,
                  v.byteLength,
                ).slice();
              // Notification boundaries are not verified barcode/trigger boundaries.
              this.emit("data", {
                bytes,
                text: new TextDecoder().decode(bytes),
                characteristic: characteristic.uuid,
                time: Date.now(),
              });
            };
            characteristic.addEventListener(
              "characteristicvaluechanged",
              handler,
            );
            this.#subscriptions.push([characteristic, handler]);
            await characteristic.startNotifications();
            current();
            receiving = true;
          }
        }
      }
      this.emit("inventory", inventory);
      this.emit("status", {
        connected: true,
        receiving,
        name: device.name || "",
        reason: receiving ? "receiving" : "no-sdk-notify-characteristic",
      });
    } catch (error) {
      if (generation === this.#generation) {
        this.disconnect();
        this.emit("error", { message: String(error) });
      }
      // A connection may complete after cancellation. Close that stale connection too.
      else if (
        connectionAttempted &&
        device?.gatt?.connected &&
        !claimedDevices.has(device.id || device)
      )
        device.gatt.disconnect();
      throw error;
    } finally {
      this.#busy = false;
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
    const characteristic = this.#writeCharacteristic;
    if (!this.#device?.gatt?.connected || !characteristic)
      throw new Error("Connect a scanner with writable FFF2 first");
    if (this.#writing) throw new Error("Wait for the current command");
    const bytes = request.bytes;
    this.#writing = true;
    this.emit("commandattempt", {
      command,
      bytes: bytes.slice(),
      transport: "ble",
      effectConfirmed: false,
    });
    try {
      if (characteristic.properties.write)
        await characteristic.writeValueWithResponse(bytes);
      else await characteristic.writeValueWithoutResponse(bytes);
      const result = {
        command,
        status: "transport-written",
        effectConfirmed: false,
        transport: "ble",
      };
      this.emit("command", { ...result, bytes: bytes.slice() });
      return result;
    } finally {
      this.#writing = false;
    }
  }
  disconnect() {
    ++this.#generation;
    this.#writeCharacteristic = null;
    for (const [c, handler] of this.#subscriptions) {
      c.removeEventListener("characteristicvaluechanged", handler);
      // Do not await: cancellation must invalidate callbacks immediately.
      try {
        Promise.resolve(c.stopNotifications()).catch(() => {});
      } catch {}
    }
    this.#subscriptions = [];
    if (this.#claim !== undefined && claimedDevices.get(this.#claim) === this)
      claimedDevices.delete(this.#claim);
    this.#claim = undefined;
    const device = this.#device;
    this.#device = null;
    if (device) {
      device.removeEventListener(
        "gattserverdisconnected",
        this.#disconnectHandler,
      );
      if (device.gatt.connected) device.gatt.disconnect();
    }
    this.emit("status", {
      connected: false,
      receiving: false,
      reason: "disconnected",
    });
  }
  destroy() {
    this.#destroyed = true;
    this.disconnect();
    this.clear();
  }
}
