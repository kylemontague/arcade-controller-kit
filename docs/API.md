# Controller Kit API reference — 0.10.0

This reference describes implemented 0.10.0 methods. Import the browser modules from `sdk/index.js`; setup is a separate optional component. See [release status](COMMAND_API_REVIEW.md) for the remaining integration tests.

## What works now

| Area | Implemented API | Physical evidence |
| --- | --- | --- |
| Input | Scan/pedal events, frame reads, readiness, profiles and filters | One BLE scanner and B/V pedal tested. |
| Setup | Slots, joining, onboarding, keyboard fallback | Single physical setup tested; simultaneous two-player hardware test remains. |
| Commands | `controls.commands` and slot-targeted `session.commands` | Beep, Low/Medium/High volume, four scan modes, power-off and a three-second scan window tested on BLE. |
| Information | Parsed battery, firmware, sleep-setting and module reads | Actual replies captured; software readers replayed with splits/coalescing and mocked BLE. |
| Telemetry | Built-in BLE readers, five-minute scheduler, cache and events | Scheduler tested in software; repeated live polling during gameplay is the next hardware check. |
| USB serial | Raw adapter and lab | Physical transport remains untested; game command capabilities remain false. |

No device writes happen just by importing the SDK or connecting. Commands are explicit; telemetry starts when the game calls `start()` or `refresh()`. A successful command write reports transport delivery, not automatic physical verification of that particular call.

## Scan-attempt events

Version 0.9.0 adds `scanstart` alongside existing `scan`. The library demultiplexes the confirmed BLE reading-start packet, so games do not parse binary data. The optional `createScanAttempts()` helper associates starts and scans with explicit timeout/ambiguity outcomes. Hit/miss interpretation stays in game code. See [SCAN_EVENTS.md](SCAN_EVENTS.md) for the API, examples, setup and evidence.

## Embed the library

Copy the `sdk/` directory into your project, preserving its modules. It works without a build step in a browser served from localhost or HTTPS. The package is not published to npm. Importing the SDK does not automatically launch diagnostics or connect hardware.

```js
import { createControllerKit, createDelimitedDecoder } from './sdk/index.js';

const controls = createControllerKit({
  required: ['scanner'],
  optional: ['pedal'],
  delivery: 'events',
  scannerDecoder: createDelimitedDecoder({ delimiter: '\r' }),
});
const offScan = controls.on('scan', ({ value }) => game.handleTarget(value));
const offPedal = controls.on('pedalchange', ({ pressed, ready }) => {
  game.setStanding(ready && pressed);
});

// Call directly from a player's Connect button.
async function connect() {
  await controls.connectScanner({ discovery: 'fff0' });
  controls.resume();
}
async function quit() {
  offScan();
  offPedal();
  await controls.destroy();
}
```

The CR delimiter is verified for the tested scanner configuration, not every scanner. `DEFAULT_PROFILE` maps the pedal to B/V signals; configure other bindings through a profile. Barcode input is ungated: game rules such as cover, bomb throwing and target scoring belong to the game or an optional gameplay helper.

For frame-based games, set `delivery: 'frames'` (the default) and consume `controls.readFrame().scans` once per update. Do not also process `scan` events as gameplay actions unless duplicate processing is intentional.

## `createControllerKit(options)`

| Option | Default | Meaning |
| --- | --- | --- |
| `profile` | `DEFAULT_PROFILE` | Validated version-1 scanner/pedal configuration. |
| `required` | `['scanner']` | Enabled device roles that must be ready. |
| `optional` | `['pedal']` | Enabled roles that do not block overall readiness. |
| `delivery` | `'frames'` | `'frames'` queues scans and emits events; `'events'` emits without queuing. |
| `filtering` | Timing filters off; queue 128 | `pedalPressDebounceMs`, `scanDuplicateWindowMs`, `maxQueuedScans`. |
| `scannerDecoder` | None | Synchronous streaming decoder with `push(packet)` and `reset()`. Needed for physical normalized scans. |
| `telemetry` | None | `{ intervalMs: 300000 }` selects built-in NETUM BLE readers; optional custom readers remain supported. Does not start automatically. |
| `commandTimeoutMs` | 3000 | Deadline per queued operation, 100–60000 ms. |
| `simulation` | `false` | Simulated device adapters. |
| `environment` | Browser globals | Test injection for `target`, `document`, `bluetooth`, `serial`. |
| `now` | `performance.now` wrapper | Monotonic millisecond clock for normalized input/filtering. |

Roles are `scanner` and `pedal`, without duplicates across required/optional. A physical scanner without a decoder cannot satisfy scanner readiness. A disabled pedal cannot act as an enabled input. Pedal debounce delays press only; release and lifecycle resets are immediate. Duplicate filtering is optional and never infers trigger pulls or missed shots.

## Connection and lifecycle

| Method | Behavior |
| --- | --- |
| `connectScanner({ discovery?, deviceId? } = {})` | Promise. Connect a simulated/physical scanner; does not resume input. |
| `listPermittedScanners()` | Promise of `{ id, name }[]` from browser-granted devices where supported. No new chooser. |
| `disconnectScanner()` | Disconnect and clear decoder/scan backlog. Await it for serial cleanup. |
| `resume()` | Clear old input, arm enabled pedal, resume delivery. Real pedal needs a synchronization release. |
| `pause(reason = 'paused')` | Discard queues/fragments/filter history and release pedal state. Keep scanner connection and raw diagnostics. |
| `destroy()` | Idempotent owned-device cleanup. Await for deterministic serial resource release. Does not send power-off. |
| `shutdown({ powerOffScanner = false } = {})` | Promise. Pause, optionally attempt feedback power-off, always destroy, return `{ scanner: result }`. |

New Bluetooth selection needs a user gesture and browser permission. Catch chooser cancellation/failure in the game UI. `discovery` accepts `'fff0'`, `'18f0'`, or `'all'`; `'all'` is the unrestricted fallback. Profiles also support name restrictions. The chooser has no supported proximity/RSSI threshold. `deviceId` targets a previously permitted BLE device, not a portable serial number. Serial profiles use port selection rather than a BLE device ID.

A keyboard pedal is identified by its configured key signals, not its USB hardware identity. When the pedal role is enabled, focus loss, hidden pages, Escape and editing fields can disarm its keyboard input and pause the kit. Scanner-only kits do not inherit these pedal focus restrictions. Handle game pause explicitly; simulation does not install physical keyboard focus listeners.

`getState()` and `getCapabilities()` remain inspectable after destruction. Operational calls such as connect/resume/readFrame reject or throw after destruction. Browser page teardown cannot guarantee asynchronous power commands finish.

## State and frame reads

```js
const state = controls.getState(); // Detached snapshot; consumes no scans.
// {
//   paused, destroyed, ready,
//   pedal: { pressed, ready },
//   scanner: { connected, receiving, decodedInput },
//   queuedScans, droppedScans,
//   telemetry: null | {
//     active,
//     battery: null | { percent, updatedAt },
//     firmware: null | { value, updatedAt },
//   },
// }
const frame = controls.readFrame(); // Same state plus scans; drains queue.
```

Overall `ready` covers required roles only and is false while paused/destroyed. Inspect an optional pedal's own readiness before using its state. Released after reset does not prove the physical pedal is released. `queuedScans` describes the snapshot before draining; `droppedScans` is a lifetime count. Event-only frames always contain `scans: []`.

Frames preserve current pedal state, not a history of every edge. Subscribe to `pedalchange` if short taps between game updates matter.

## Events

`controls.on(name, handler)` returns an unsubscribe function. Callbacks run synchronously; returned promises are not awaited. Synchronous listener errors are isolated and reported through `globalThis.reportError` when available. Handle async failures within handlers.

| Event | Payload | Meaning |
| --- | --- | --- |
| `scanstart` | `{ id, time, source, simulated }` | Confirmed engine reading start, independent of decode. Event-only; not a physical press/release promise. |
| `scan` | `{ id, value, time, source, simulated }` | Complete scan after optional filters. |
| `pedalchange` | `{ pressed, ready, reset, reason, time, source }` | Input edge or lifecycle reset. |
| `status` | State snapshot | Connection/readiness/lifecycle change, not a telemetry-update subscription. |
| `battery` | `{ percent, updatedAt }` | Successful injected reader result; emitted each successful read, even if percent is unchanged. |
| `firmware` | `{ value, updatedAt }` | Successful injected firmware read; cached until connection reset. |
| `error` | `{ code, message }` | Adapter, decoder or telemetry failure. |
| `overflow` | `{ droppedScans, policy: 'drop-oldest' }` | Oldest queued scan discarded. New scan still reaches listeners. |
| `feedback` | Command result | Explicit beep/power-off feedback result; supported on BLE and in simulation. |
| `rawdata` | `{ bytes, text, characteristic, time }` | Raw scanner packet for diagnostics. |
| `commandresponse` | Discriminated by `kind` | `frame` has `bytes`/`payload`; `control` has raw control bytes; parsed `battery`, `firmware`, `sleepSetting`, `module` have `value`, `bytes`, `time`. Diagnostic, not gameplay input. |
| `command` | `{ requestId, command, status, effectConfirmed: false }` | Successful operation: `transport-written`, `device-replied` or `simulated`. |
| `scaninput` | `{ value, time }` | Decoded value before duplicate suppression; used internally for enrollment. Prefer `scan` in games. |

Normalized input `time` uses the configured monotonic clock. Raw packet `time` and telemetry `updatedAt` use wall-clock epoch milliseconds; do not subtract these from game event times. `scan`/`pedalchange` payloads are frozen. State and raw byte snapshots are copies. Resets may repeat; avoid counting them as physical presses.

## Game-facing scanner commands

The following methods are implemented. BLE uses the tested NETUM sender; serial rejects with `unsupported-command`. Check `controls.getCapabilities().commands` for each named operation. This identifies implemented transport support, not hardware certification for every scanner a user might select. The supported capture is the NT-1228BL / NT212 family documented in the hardware record.

```js
await controls.commands.setVolume('low');
await controls.commands.beep();
await controls.commands.setScanMode('held');
await controls.commands.triggerScan({ seconds: 3 });
const battery = await controls.commands.readBattery(); // { percent: 55, voltage: 3.93 }
const firmware = await controls.commands.readFirmware(); // exact device string
const sleep = await controls.commands.readSleepSetting(); // { minutes: 3 }
const moduleId = await controls.commands.readModule(); // 'NT212X'
// Explicit quit flow, when requested by the game:
await controls.commands.powerOff();
```

| Method | Parameters / result |
| --- | --- |
| `beep()` | Uses the tested custom-beep argument 1. Returns command result. |
| `setVolume(volume)` | `'mute'`, `'low'`, `'medium'`, `'high'`. Sets subsequent beep volume; does not itself audition it. Returns command result. |
| `setScanMode(mode)` | `'held'`, `'continuous'`, `'pulse'`, `'host'`. Returns command result; no effective-mode readback. |
| `triggerScan({ seconds = 1 } = {})` | Integer 1–7. One temporary scan window, not a persistent mode. Three seconds tested physically; remaining bounds come from the SDK. Returns command result. |
| `powerOff()` | Explicit power-off. Returns command result when write completes; a subsequent disconnect is expected. |
| `readBattery()` | Parsed `{ percent, voltage }`, using reported percent, not a voltage estimate. |
| `readFirmware()` | Exact captured-family firmware string. |
| `readSleepSetting()` | Parsed `{ minutes }`; does not change the timeout. |
| `readModule()` | Hardware module identity string, not scan mode. |

Mutation results are `{ requestId, command, status: 'transport-written', effectConfirmed: false }`. `command` contains the underlying allowlist ID, e.g. `volumeLow` or `sdkHeld`. `requestId` is a numeric sequence local to the kit; it is not a wire-level device ID. Query methods return the values listed above and emit a separate `command` event with `status: 'device-replied'`. A runtime `effectConfirmed: false` does not negate the successful hardware tests; it means this call has no physical-effect sensor.

Commands can be used while gameplay is paused, provided the scanner remains connected. Operations are serialized per kit. A queued request is bound to the connection generation when accepted; disconnect cancels it instead of replaying on a different connection. No automatic command retries or implicit settings changes occur.

`commandTimeoutMs` starts when an operation reaches the front of the queue, including the write and expected reply for queries. Errors expose `code`, including `unsupported-command`, `invalid-parameter`, `disconnected`, `cancelled`, `destroyed`, `input-in-progress`, `command-timeout`, `connection-reset-required`, and `invalid-device-reply`. Adapter transport errors may also propagate. After a timeout or failed reply, reconnect before issuing more commands; this prevents a late old reply being accepted for a fresh request. An already-issued transport write cannot be undone. If disconnect races write completion, the call can reject even when the device acted; do not automatically retry.

Queries reject with `input-in-progress` if a barcode fragment is already being received. They never pause or suppress complete unrelated ordinary scan values. Raw adapter access bypasses the queue: do not mix `testCommand()` with normal library commands on the same connection.

### Response routing and reserved values

The BLE path separates command echoes, short control bytes and recognized CR-terminated replies from barcode decoding. Packet splits/coalescing are supported. Battery/firmware replies arriving after a query finishes are still withheld from `scan`. Malformed reserved replies error instead of becoming gameplay input. Frames and reserved text candidates have bounded buffers. Raw packets remain observable through `rawdata`.

The prefixes `BAT_VOL=`, `am01NT_`, `jam01NT_`, `Sleeptime=` and `NT212` are reserved at the start of a scanner line. Do not use game barcode values beginning with these prefixes. The device sends plain text with no request ID: a deliberately scanned barcode identical to a device reply cannot be distinguished from that reply. Firmware parsing is restricted to the captured family; unknown firmware text is not accepted as a verified reply. These are protocol limits, not authentication.

The routing assumes device replies occupy their own CR-terminated lines as observed. Live mixed scanning/polling still needs validation on hardware. The bare short responses (`0B 0B`, `0D 0B`, `0E 0B`) are exposed diagnostically without claiming a universal acknowledgement meaning.

### Feedback aliases and shutdown

`controls.feedback.beep({ pattern: 'identify' })` delegates to `commands.beep()`; `.powerOff()` delegates to `commands.powerOff()`. Both now work on BLE. The `feedback` capability flags reflect this; `sleep` remains false. Simulation returns `status: 'simulated'` and `effectConfirmed: false`, and simulated power-off disconnects that source.

`await controls.shutdown({ powerOffScanner: true })` pauses, attempts explicit power-off, always destroys adapters, then returns `{ scanner: result }`. An unsupported/error result is `{ status: 'failed', message, code }`; default shutdown requests no power command. `destroy()` remains cleanup without outgoing commands. Await shutdown from Quit before navigation.

## Telemetry

Enable built-in NETUM BLE readers by supplying a telemetry object. Scheduling stays opt-in:

```js
const controls = createControllerKit({
  required: ['scanner'], optional: [],
  scannerDecoder: createDelimitedDecoder({ delimiter: '\r' }),
  telemetry: { intervalMs: 300000 },
});
controls.on('battery', ({ percent, updatedAt }) => showBattery(percent, updatedAt));
controls.on('firmware', ({ value }) => showFirmware(value));
controls.on('error', error => showControllerError(error));
// After connecting and resuming:
controls.telemetry.start();
// Optional manual refresh; concurrent refreshes share one operation:
await controls.telemetry.refresh();
```

`start()` reads initially and schedules refresh five minutes after the preceding operation finishes. Firmware is read first and cached until disconnect; battery is sampled each refresh. Every successful battery sample emits `battery`, even when the percentage is unchanged. `updatedAt` is epoch milliseconds. `getState()` contains `{ active, battery, firmware }`; values begin null and clear on disconnect. Cache lives in memory, not across browser sessions.

`stop()` clears the timer and ignores late results. `reset()` clears cache/invalidates old results without disabling polling. `destroy()` stops and clears listeners, and kit cleanup invokes it. `refresh()` also works as a one-off when periodic polling is stopped or gameplay is paused, as long as the scanner is connected. Invalid reader results emit `telemetry-read-failed`. A firmware failure ends that refresh; it does not fabricate battery data.

The interval supports 1000–2147483647 ms. Automatic kit polls skip paused/disconnected states; connect/resume requests a refresh when polling is active. Background browsers may delay timers. Cached values can become stale after an error or pause; display freshness using the timestamp. Direct `commands.readBattery()` includes voltage, but the current `battery` subscription/cache exposes percentage only. Direct command reads do not update the telemetry cache; use `telemetry.refresh()` when a cached sample/event is wanted.

Custom readers are retained: `telemetry: { readBattery, readFirmware, intervalMs }`. When either function is supplied, only supplied readers run; missing ones are not silently added. A custom battery reader returns 0–100, and firmware reader nonempty text; both must time out and keep their replies out of game scans. Simulation/serial require custom readers rather than fabricated built-in information. Without a telemetry object, the helper is absent and telemetry capability flags are false.

## Research APIs retained

The raw BLE/serial adapters retain `testCommand({ command, parameters, allowUnverified: true })` and `testBeep(...)` for the separate lab. `RESEARCH_COMMANDS`, `buildResearchCommand()` and `frameNetumAscii()` remain available for research/offline framing. They do not provide a second independent device connection. Prefer `controls.commands` for games.

Version 0.9.1 adds setVolume('mute') / session.commands.setVolume({ slotId, volume: 'mute' }) using the vendor $BUZZ#0 frame already transmitted in the earlier capture. Its acoustic effect is not confirmed. The Clay Range game explicitly uses it after round cue beeps; importing or connecting does not mute anything. Idle-timeout setters/disable-sleep and interface queries remain research-only. Reading starts are now exposed as scanstart. No light command, automatic reset, flashing, physical trigger-edge input, immediate sleep/wake or scan-mode getter has been invented. Manual auto-sense configuration remains a setup barcode. The unexplained 0–26 beep argument stays out of the normal game API.

## Multiplayer and onboarding

`createControllerSession()` groups independent sources into exclusive controller slots. The game maps slots to players. `scan` and `pedalchange` carry `sourceId` and `slotId`; telemetry events also carry these fields (`slotId: null` when unassigned). See [MULTIPLAYER.md](MULTIPLAYER.md) for configuration, joining and frame semantics.

Pass `telemetry: { 'scanner-a': { intervalMs: 300000 } }` to the session constructor. Use `session.startTelemetry('scanner-a')` / `stopTelemetry('scanner-a')`. Battery/firmware events include `sourceId` and current `slotId` (null when unassigned); slot/source snapshots expose cache.

```js
await session.commands.setVolume({ slotId: 'controller-1', volume: 'low' });
await session.commands.setScanMode({ slotId: 'controller-1', mode: 'held' });
await session.commands.triggerScan({ slotId: 'controller-1', seconds: 3 });
const scoped = await session.commands.readBattery({ slotId: 'controller-1' });
// { sourceId, slotId, result: { percent, voltage } }
```

All nine kit command methods are available on `session.commands`; each takes an options object with `slotId`. Volume uses `volume`, mode uses `mode`, trigger uses `seconds`; other calls need only slotId. Every result is `{ sourceId, slotId, result }`. Assignment is resolved before queuing, so reassignment cannot redirect a pending command. The returned slot is the requested slot; events use the source's current slot at event time. IDs remain logical routing names. Session feedback aliases retain their existing unwrapped result shape and shutdown retains per-source cleanup results.

`runControllerSetup()` from `onboarding.js` now accepts `telemetry` keyed by scanner source and `commandTimeoutMs`, passes them to its live session, and returns `{ session, configuration, persistence }`. It does not start telemetry or send settings automatically; the game calls `session.startTelemetry()` after setup. Cancellation rejects with `AbortError` and destroys its owned session. Setup remains optional. See [ONBOARDING.md](ONBOARDING.md).

## Decoder, simulation and lower-level exports

`createDelimitedDecoder({ delimiter: '\r\n', maxBufferLength: 4096 })` defaults to CRLF; use CR explicitly for the captured scanner. It supports split UTF-8/delimiters, multiple complete values and reset. Empty frames are ignored. Malformed UTF-8/oversized buffers clear the decoder and error. Limits use UTF-16 code units. Unterminated text is never assumed complete. Custom `push(packet): string[]` must be synchronous and return nonempty complete values; `reset()` clears fragments.

With `simulation: true`, use `controls.simulation.scan(value)` and `.setPedalPressed(boolean)` after connection/resume. Simulation does not validate BLE effects or install keyboard focus listeners.

`createControllers()` selects BLE/serial from the profile. `PedalAdapter`, `NetumBleAdapter`, `NetumSerialAdapter`, `DEFAULT_PROFILE`, profile validation/storage helpers, `bindingConflicts`, and `NETUM` remain exported. For serial set `profile.scanner.transport = 'serial'` and an explicit positive `serialBaudRate`. Host baud must be verified on hardware. USB keyboard mode is not Web Serial.

The setup editor `mountSetup()` is a separate import from `setup.js`. Manual scanner configuration barcodes live in `scanner-setup.html`; they are not sent automatically. `createCoverShooterInput()` is an optional gameplay-policy helper; the underlying input remains ungated.


## QR Clay Range round sound policy in 0.9.1

The example opts into low-volume round cues followed by mute. It repeats the existing beep call (three initially, two for subsequent rounds), rather than inventing a timed-beep packet. Failed/cancelled cues remute when possible and stop later beeps. Scanner settings can persist; the example offers an explicit medium-volume restoration. This is example policy, not automatic library lifecycle behaviour. Verify handset silence and cue sound on hardware.


## Remembered controllers and tutorial verification in 0.10.0

`createControllerMemory()` stores browser-local controller preferences/evidence. `getScannerIdentity()` on a kit, or `session.getScannerIdentity(sourceId)`, exposes a connected BLE permission ID, not a MAC. `session.readScannerFirmware(sourceId)` reads firmware before assignment. `createScannerVerification(session, options)` is a headless, no-write tutorial verifier. The optional onboarding UI defaults to this tutorial, reconnects known permitted scanners, compares firmware and always checks fresh input. `sourcescaninput` is a setup-only diagnostic stream, never a game action. See [the complete API and reconnect guide](RECONNECT_AND_MEMORY.md).
