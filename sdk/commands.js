// SPDX-License-Identifier: Apache-2.0
import { createNetumStreamRouter } from "./stream-router.js";
import { UnsupportedCommandError } from "./feedback.js";
const prefixes = ["BAT_VOL=", "am01NT_", "jam01NT_", "Sleeptime=", "NT212"];
const modes = {
  held: "sdkHeld",
  continuous: "sdkContinuous",
  pulse: "sdkPulse",
  host: "sdkHost",
};
const volumes = {
  mute: "volumeMute",
  low: "volumeLow",
  medium: "volumeMedium",
  high: "volumeHigh",
};
const fail = (code, message) => Object.assign(new Error(message), { code });
export function parseNetumReply(text) {
  let m;
  if ((m = /^BAT_VOL=(\d+\.\d+)V (\d{1,3})%$/.exec(text))) {
    const voltage = Number(m[1]),
      percent = Number(m[2]);
    if (voltage > 0 && voltage < 10 && percent <= 100)
      return { kind: "battery", value: { percent, voltage } };
  }
  if (/^(?:j?am01NT_)[A-Za-z0-9_]{1,120}$/.test(text))
    return { kind: "firmware", value: text };
  if ((m = /^Sleeptime=(\d{1,4})min$/.exec(text)))
    return { kind: "sleepSetting", value: { minutes: Number(m[1]) } };
  if (/^NT212[A-Za-z0-9]{1,20}$/.test(text))
    return { kind: "module", value: text };
  return null;
}
/** Supported captured BLE protocol. Reserved response prefixes are never gameplay barcodes. */
export function createCommandChannel({
  send,
  isConnected,
  supported,
  simulated = false,
  disconnect,
  onData,
  onResponse = () => {},
  onScanStart = () => {},
  onResult = () => {},
  onError = () => {},
  timeoutMs = 3000,
}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60000)
    throw new Error("commandTimeoutMs must be 100–60000");
  let tail = Promise.resolve(),
    generation = 0,
    dead = false,
    blocked = false,
    pending = null,
    sequence = 0;
  let candidate = [],
    passing = false,
    discarding = false;
  function invalidate(code = "disconnected") {
    generation++;
    candidate = [];
    passing = false;
    discarding = false;
    blocked = false;
    pending?.reject(fail(code, "Scanner connection ended"));
    pending = null;
    router.reset();
  }
  function plain(packet) {
    if (!supported || simulated) {
      onData(packet);
      return;
    }
    let output = [];
    const flush = () => {
      if (output.length) {
        const bytes = Uint8Array.from(output);
        output = [];
        onData({ ...packet, bytes, text: new TextDecoder().decode(bytes) });
      }
    };
    for (const byte of packet.bytes) {
      if (discarding) {
        if (byte === 13) discarding = false;
        continue;
      }
      if (byte === 11 || byte === 14) {
        flush();
        onResponse({
          kind: "control",
          bytes: Uint8Array.of(byte),
          time: packet.time,
        });
        continue;
      }
      if (passing) {
        output.push(byte);
        if (byte === 13 || byte === 10) passing = false;
        continue;
      }
      candidate.push(byte);
      if (byte === 13) {
        const bytes = Uint8Array.from(candidate),
          text = new TextDecoder().decode(bytes.slice(0, -1)),
          reply = parseNetumReply(text);
        candidate = [];
        if (reply) {
          flush();
          onResponse({ ...reply, bytes, time: packet.time });
          if (pending?.kind === reply.kind) pending.resolve(reply.value);
        } else if (prefixes.some((p) => text.startsWith(p))) {
          flush();
          onError({
            code: "invalid-device-reply",
            message: "Malformed reserved device reply discarded",
          });
          if (pending)
            pending.reject(
              fail("invalid-device-reply", "Malformed device reply"),
            );
        } else output.push(...bytes);
      } else {
        const text = String.fromCharCode(...candidate);
        if (!prefixes.some((p) => p.startsWith(text) || text.startsWith(p))) {
          output.push(...candidate);
          candidate = [];
          passing = byte !== 10;
        } else if (candidate.length > 1024) {
          candidate = [];
          passing = false;
          discarding = true;
          flush();
          onError({
            code: "device-reply-overflow",
            message: "Device reply exceeded 1024 bytes",
          });
          if (pending)
            pending.reject(fail("device-reply-overflow", "Oversized reply"));
        }
      }
    }
    flush();
  }
  const router = createNetumStreamRouter({
    onData: plain,
    onScanStart: (packet) => {
      onResponse({ ...packet, kind: "scanstart" });
      if (supported && !simulated) onScanStart(packet);
    },
    onFrame: (frame) => onResponse({ ...frame, kind: "frame" }),
    onError,
  });
  function run(command, parameters = {}, kind) {
    if (dead)
      return Promise.reject(fail("destroyed", "Controller commands destroyed"));
    if (!supported) return Promise.reject(new UnsupportedCommandError(command));
    const accepted = generation,
      requestId = ++sequence;
    const operation = tail
      .catch(() => {})
      .then(async () => {
        if (dead || accepted !== generation)
          throw fail("cancelled", "Command cancelled by connection change");
        if (blocked)
          throw fail(
            "connection-reset-required",
            "Reconnect after a command timeout before sending more commands",
          );
        if (!isConnected())
          throw fail(
            "disconnected",
            "Connect scanner before requesting commands",
          );
        if (kind && (candidate.length || passing || discarding))
          throw fail(
            "input-in-progress",
            "Finish the current barcode before reading device information",
          );
        if (simulated) {
          if (command === "powerOff") disconnect();
          const result = {
            requestId,
            command,
            status: "simulated",
            effectConfirmed: false,
          };
          onResult(result);
          return result;
        }
        let timer;
        const deadline = new Promise((_, reject) => {
          timer = setTimeout(() => {
            blocked = true;
            reject(
              fail(
                "command-timeout",
                "Command timed out; reconnect before retrying",
              ),
            );
          }, timeoutMs);
        });
        let reply;
        if (kind) {
          reply = new Promise((resolve, reject) => {
            pending = { kind, resolve, reject };
          });
          reply.catch(() => {});
        }
        const cancelled = new Promise((_, reject) => {
          const previous = pending;
          pending = {
            kind,
            resolve: previous?.resolve,
            reject: (error) => {
              previous?.reject(error);
              reject(error);
            },
          };
        });
        try {
          const job = (async () => {
            await send(command, parameters);
            return kind
              ? await reply
              : {
                  requestId,
                  command,
                  status: "transport-written",
                  effectConfirmed: false,
                };
          })();
          const result = await Promise.race([job, deadline, cancelled]);
          onResult({
            requestId,
            command,
            status: kind ? "device-replied" : result.status,
            effectConfirmed: false,
          });
          return result;
        } catch (error) {
          if (kind && accepted === generation) blocked = true;
          throw error;
        } finally {
          clearTimeout(timer);
          pending = null;
        }
      });
    tail = operation;
    return operation;
  }
  const commands = Object.freeze({
    beep: () => run("beep", { level: 1 }),
    setVolume(volume) {
      if (!Object.hasOwn(volumes, volume))
        return Promise.reject(
          fail("invalid-parameter", "Volume must be mute, low, medium or high"),
        );
      return run(volumes[volume]);
    },
    setScanMode(mode) {
      if (!Object.hasOwn(modes, mode))
        return Promise.reject(
          fail(
            "invalid-parameter",
            "Scan mode must be held, continuous, pulse or host",
          ),
        );
      return run(modes[mode]);
    },
    triggerScan({ seconds = 1 } = {}) {
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 7)
        return Promise.reject(
          fail("invalid-parameter", "Scan duration must be 1–7 seconds"),
        );
      return run("triggerScan", { seconds });
    },
    powerOff: () => run("powerOff"),
    readBattery: () =>
      simulated
        ? Promise.reject(new UnsupportedCommandError("readBattery"))
        : run("battery", {}, "battery"),
    readFirmware: () =>
      simulated
        ? Promise.reject(new UnsupportedCommandError("readFirmware"))
        : run("firmware", {}, "firmware"),
    readSleepSetting: () =>
      simulated
        ? Promise.reject(new UnsupportedCommandError("readSleepSetting"))
        : run("sleepSetting", {}, "sleepSetting"),
    readModule: () =>
      simulated
        ? Promise.reject(new UnsupportedCommandError("readModule"))
        : run("module", {}, "module"),
  });
  return {
    commands,
    push: (packet) => router.push(packet),
    reset: invalidate,
    resetInput() {
      if (!pending) {
        candidate = [];
        passing = false;
        router.reset();
      }
    },
    destroy() {
      dead = true;
      invalidate("destroyed");
    },
    getCapabilities: () => ({
      beep: supported,
      setVolume: supported,
      setScanMode: supported,
      triggerScan: supported,
      powerOff: supported,
      readBattery: supported && !simulated,
      readFirmware: supported && !simulated,
      readSleepSetting: supported && !simulated,
      readModule: supported && !simulated,
    }),
  };
}
