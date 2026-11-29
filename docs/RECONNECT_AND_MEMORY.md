# Remembered controllers and reusable verification in 0.10.0

Controller Kit now owns reconnect memory and the functional verification flow. Games can use its default tutorial UI, or render the same headless verifier in their own tutorial. Clay Range does not implement a separate cache or device protocol.

## What can identify this scanner

`session.getScannerIdentity(sourceId)` returns `{ transport: 'ble', scope: 'browser-origin', id, name }` for a connected physical BLE scanner, otherwise null. A standalone kit has `kit.getScannerIdentity()`. The ID is Web Bluetooth's opaque `BluetoothDevice.id`, not the MAC address, hardware serial number or human player identity. The name is display text and is not used for matching. Simulation and USB serial currently return null rather than inventing a unique hardware identity.

Browser-granted devices can be recovered with `getDevices()` where implemented; the existing `listPermittedScanners()` and `connectScanner(sourceId, { deviceId })` wrap this. Permission removal, another browser/profile, cleared site data, or a changed site address can require selection again. Origin includes protocol, hostname and port: localhost:8000 and 127.0.0.1:8001 have separate permissions/storage. A permitted device may be powered off or out of range, so remembering it does not guarantee connection. Keep Choose a different scanner and Show all BLE devices available.

The inspected NETUM Android SDK has verified firmware and module-type queries, but no verified unique serial/MAC getter or effective scan-mode/event-reporting getter for this browser path. `%MODULESN#` returned a module identity such as NT212X, not a demonstrated per-unit serial number. No guessed device writes or serial-number API has been added. Browser identity is sufficient for local reconnect preferences.

References: [Web Bluetooth device identifiers](https://bluetooth.spec.whatwg.org/#bluetooth-device-identifiers), [permitted-device retrieval](https://bluetooth.spec.whatwg.org/#dom-bluetooth-getdevices).

## Default setup flow

```js
import { runControllerSetup } from 'arcade-controller-kit/onboarding';
import { createDelimitedDecoder } from 'arcade-controller-kit';

const result = await runControllerSetup({
  container,
  configuration,
  delivery: 'events',
  decoderFactories: {
    'scanner-a': () => createDelimitedDecoder({ delimiter: '\r' })
  },
  scannerInputMode: 'manual-attempts',
  verificationStyle: 'tutorial', // default
  rememberControllers: true,  // default, with save=true
  autoConnectFirstScanner: true,
  signal
});
// Caller now owns result.session. Setup scans are not gameplay scans.
console.log(result.rememberedControllers.persistence);
```

Call from the player's setup/connect action. With remembering enabled, physical BLE setup reads firmware through the existing serialized command channel before verification. On firmware read failure it disconnects that source and offers reconnect or Use without remembering; it does not ignore a blocked query channel and proceed as if verification succeeded. `session.readScannerFirmware(sourceId)` also exposes that same supported read before assigning a slot; it returns a string and does not mutate telemetry caches.

For manual-attempt input, setup explicitly requests the supported held mode on each connection. There is no setting readback, so this is a requested setting followed by observed behaviour, not proof that a cached setting is still active. Normal SDK connect/import still sends no settings commands. Onboarding does not automatically mute, beep or power off; those remain caller-selected command policies.

### First use or changed device

A short hold-fire cue (one second), a real QR target, then one empty-target shot demonstrate both successful and unsuccessful reads. The empty target contains no barcode. An invalid game payload in a real QR would still decode, while a damaged QR may be recovered by error correction; neither is a dependable no-decode exercise.

A full tutorial requires zero starts during hold-fire, exactly one reading start with the matching target scan, and exactly one start with no decode in the empty exercise (800ms observation). Incorrect codes, repeated/unsolicited starts, focus loss, pause or disconnect require retry. If a QR decodes without a start, setup offers the existing ReaderInit event-enable programming barcode as repair; it is no longer mandatory on every launch. If event reporting already works, even a device without a cache entry can complete the tutorial without rescanning a settings barcode.

### Returning controller

A matching browser ID, input mode, unexpired evidence and live firmware allow the quick path: reconnect, reapply held mode when requested, and scan one tutorial target. The SDK requires a fresh matching decode and a fresh reading start in manual-attempt mode. It skips the programming barcode, five-pull diagnostic exercise, and duplicate enrollment scans. It never finishes solely because localStorage says the device was ready yesterday.

Firmware change invalidates the stored fast-path record. Missing reporting or unsolicited/multiple starts invalidate the remembered evidence and offer repair/full tutorial. Target timeouts and interruptions allow retry; they do not prove the hardware was reset. The quick path proves current reporting/decoding observations, not physical trigger-down/up edges, exclusive manual mode, or an authoritative configuration readback. A factory reset that preserves the firmware string is caught by live behaviour when it changes that behaviour.

After the scanner check, a slot requiring a pedal observes one fresh press/release cycle before binding it. Remembered key mappings may be restored when the caller has not explicitly provided a profile; explicit caller profiles win. Physical USB identity and held state cannot be inferred from keyboard signals. Slots retain logical identities; games still map slots to their own players. Setup's final readiness review remains.

`verificationStyle: 'diagnostic'` retains the older three-second quiet/five-pull test and two-pass joining for labs. `rememberControllers: false` or `save: false` disables remembering and remembered-device selection for that run. Callers can supply an isolated `controllerMemory` instance/key to keep independent configuration scopes on one origin. Configuration storage and known-device storage are separate.

## Memory API

```js
import { createControllerMemory } from 'arcade-controller-kit';
const memory = createControllerMemory();
memory.list();                      // copied records, newest evidence first
memory.get(browserDeviceId);         // record or null
memory.match(identity, { firmware, inputMode: 'manual-attempts' });
memory.forget(browserDeviceId);      // does not revoke browser permission
memory.clear();                      // only this SDK memory key
memory.getState();                   // { persistent, count, maxAgeMs }
```

Defaults: localStorage key `arcade-controller-known-devices-v1`, 30-day evidence age and 16 records. Options: storage, key, now, maxAgeMs and maxEntries (1–100). Parsing validates schema, timestamps, input mappings and bounds; malformed, unknown-version and expired records do not unlock quick setup. Firmware/name alone never match a device. Returned values are copies. This is editable local preference data, not authentication or portable hardware certification.

Records include version, browser id/name, slot hint, inputMode, method, firmware, verifiedAt, simulated=false and optional pedal source/key configuration. They do not include scan history, tutorial QR values or an assumed physical pedal state. Only completed setup is remembered. Simulation is never persisted as a physical controller. `remember`, `forget` and `clear` return saved/unavailable; storage failure allows setup to finish and is reported separately. The in-memory instance can still serve preferences for that page when persistence fails.

Successful setup returns its existing `{ session, configuration, persistence, scannerInput }` plus `rememberedControllers: { persistence, count }`. Scanner input evidence now identifies the method (`tutorial`, `quick`, or legacy diagnostic) and counts actually observed, rather than assuming every check used five pulls. Diagnostic evidence remains backward-compatible; decoded-only evidence has scanModeRequested=null and no invented starts.

## Headless verification for game tutorials

```js
import { createScannerVerification } from 'arcade-controller-kit';
// Connection, decoder, optional held-mode request, and session.resume happen first.
const check = createScannerVerification(session, {
  sourceId: 'scanner-a',
  token: 'C1234567890ABCDEF', // fresh target for this check; render as QR
  quick: false,
  requireScanStart: true
});
const offStatus = check.on('status', state => {
  // quiet: hold-fire cue; target: show state.token; clear: hide ALL codes.
  // complete/failed: show success or retry using state.reason.
  renderTutorial(state);
});
const offDone = check.on('complete', evidence => {
  recordObservedSetupEvidence(evidence);
});
check.start();
// On focus loss/menu interruption:
check.interrupt();
// Before destroying the caller-owned session:
offStatus(); offDone(); check.destroy();
```

The verifier owns its timers/subscriptions, not the session. It sends no commands, connects nothing and stores nothing. Its start checks that the source is connected and the session resumed. `quick` skips quiet/empty phases but still demands the target. `requireScanStart: false` supports decoded-only sources without claiming manual trigger evidence. Timer options are quietMs=1000, emptySettleMs=800 and timeoutMs=15000, each bounded 100–60000. A start arriving within 350ms after an otherwise matching decode can complete the target observation; a missing start then fails. This is temporal functional evidence, not a wire-level attempt ID.

States: idle, quiet, target, clear, complete, failed, destroyed. `getState()` returns source, phase/reason, token, quick/requireScanStart flags, counts and simulation label. `on` returns unsubscribe. `start` is single-use; create a new verifier to retry. `interrupt` fails an active check; `destroy` is idempotent and clears timers/listeners. Pause/disconnect interrupt automatically; custom game renderers should also call interrupt on their own focus/navigation events. Default onboarding already handles blur, hidden documents, cancellation and page exit.

The session adds `sourcescaninput: { sourceId, value, time, simulated }`, a setup diagnostic event before assignment/duplicate filtering. It is not player gameplay input and must not be scored. The verifier also uses sourcescanstart; regular game subscriptions remain scan/scanstart after slot binding. Do not render tutorial targets into a concurrently running game's scoring path.

## Acceptance status

SDK unit tests cover persistence, corruption/expiry/bounds, firmware changes, device-ID matching, mock permitted-device reconnect, source identity, unassigned firmware reads, tutorial/quick flows, no-decode failures and lifecycle cleanup. Browser simulation covers one/two-player setup and real keyboard fallback. These checks do not certify a physical browser permission surviving refresh, the new firmware inspection flow on this handset, scanner reset recovery, or two simultaneous physical controllers. Test once on the user's scanner, refresh the same origin, and confirm the one-target returning path without rescanning programming barcodes. No physical writes were issued by the agent for these checks.
