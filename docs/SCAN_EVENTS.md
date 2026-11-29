# Scan starts, decoded scans and optional attempt outcomes — 0.9.0

The core exposes two independent facts:

- `scanstart`: the NETUM engine began a reading cycle. This is available even when no barcode is decoded.
- `scan`: a complete barcode was decoded and accepted by configured input filters.

Neither is a game hit by itself. A game checks whether the decoded value belongs to a live target. No physical release, end-of-scan or explicit failure packet has been established. Core triggerPress, triggerRelease and missedShots flags remain false; scanner.scanStart now reports the implemented BLE/simulation event path.

## Use the two streams directly

```js
controls.on('scanstart', start => {
  // { id, time, source, simulated }
  // In verified manual mode, increment the game's attempt counter.
  game.recordAttempt(start);
});
controls.on('scan', scan => {
  // Existing scan shape remains unchanged.
  if (game.hasActiveTarget(scan.value)) game.hitTarget(scan.value);
});
```

Both are local subscriptions over the same incoming BLE stream. Adding listeners or the outcome helper sends no extra Bluetooth requests and does not make the scanner transmit extra codes.

Both events are synchronous subscriptions. `scanstart` is event-only, including with `delivery: 'frames'`; it does not add a second frame queue. Frame-based games may keep consuming scans through readFrame while subscribing to starts. Do not process a scan twice through both paths.

Start IDs are kit-local and independent of scan IDs. Normalized times use the same monotonic kit clock. Session events add slotId, sourceId and sourceEventId; session IDs are assigned by the session across routed scanner events. Only assigned sources reach the session's gameplay stream. Unassigned setup diagnostics use `sourcescanstart`, never player gameplay events.

SSI packets are demultiplexed before UTF-8/barcode decoding, including split packets and notifications that contain both event and barcode bytes. The exact captured event is `05 F6 00 00 02 FF 03`; rawdata remains available, and diagnostic commandresponse has kind='scanstart'. Processing those bytes does not require a game-written parser.

## Optional combined outcome helper

```js
import { createScanAttempts } from './sdk/index.js';
const attempts = createScanAttempts(controls, { timeoutMs: 3000 });
attempts.on('result', result => {
  if (result.outcome === 'decoded') {
    const hit = game.hasActiveTarget(result.scan.value);
    game.recordResult({ attempt: result.id, hit });
  } else if (result.outcome === 'no-scan-observed') {
    // Optional game policy: treat no accepted scan within this window as a miss.
    game.recordTimedOutAttempt(result.id);
  }
  // ambiguous/cancelled outcomes must not silently become misses.
});
```

This helper is an explicit association policy, not a new device event or physical failure detector. It works with a kit or session, always using events, and leaves the underlying streams unchanged. You can subscribe only to its result stream if that is convenient. Do not also count direct scan callbacks as additional hits.

`start` contains `{ id, start }`, where id is helper-local and start is the original event. `result` contains `{ id, start, outcome, scan, inferred, association: 'time-window', timeoutMs }`. The scan is null unless a decoded scan was associated. Source/slot identity comes from start/scan.

| Outcome | Meaning |
| --- | --- |
| decoded | Exactly one non-ambiguous pending start for that source/slot could be associated within the configured window. This is inferred association, not a wire request ID. It may still be an invalid/expired game target. |
| no-scan-observed | The timer expired without an accepted scan observed by this helper. This is not hardware-confirmed decode failure. |
| ambiguous | A scan arrived when multiple attempts for that source/slot were pending, or a candidate had already become ambiguous. The helper refuses to guess. |
| cancelled | Pause, disconnect, assignment change, reset, destruction or bounded-capacity cancellation invalidated the attempt. |

`unassociatedscan` provides `{ scan, reason: 'ambiguous' | 'no-pending-start' }`. Pending attempts are bounded by maxPending (default 128, range 1–10000); overflow cancels the oldest and emits overflow with policy='cancel-oldest'. `getState()` reports pending/destroyed, `reset()` cancels pending attempts, and `destroy()` unsubscribes and clears timers. Destroy the helper before destroying its controls/session. A callback unsubscribe function is returned by every on call.

The timeout defaults to 3000 ms and supports 100–60000 ms. Choose it for the scanner's configured scan duration and game rules. It is not discovered automatically. Late scans, mode changes, packet latency and filtering can make association uncertain. The helper sees filtered scan events: duplicate suppression can suppress a real decoded value, so disable it for attempt metrics or account for that policy. It does not manufacture precise miss coordinates or aim information. A caller can use its own association logic instead.

## Setup for manual attempts

Version 0.10.0 defaults to a reusable target tutorial and remembered-device quick check. The longer procedure below describes verificationStyle='diagnostic', retained for lab use. See [RECONNECT_AND_MEMORY.md](RECONNECT_AND_MEMORY.md) for the current default, observed-evidence counts and recovery behaviour.

```js
const { session, scannerInput } = await runControllerSetup({
  container,
  configuration,
  decoderFactories,
  scannerInputMode: 'manual-attempts',
});
// Subscribe to session.on('scanstart', ...) and session.on('scan', ...)
// or createScanAttempts(session, ...), after the live-session handoff.
```

The default remains scannerInputMode='decoded-only'. The opt-in manual path is BLE-only (or explicit simulation). It connects scanners, requests the verified held mode, displays the corrected ReaderInit event-enable barcode and verifies each scanner before ordinary pedal pairing/joining. Verification requires a three-second quiet window with zero events, then a twenty-second window with five instructed unsuccessful trigger pulls and exactly five start events. Focus loss/disconnect or incorrect counts require a retry. Simulation provides clearly labeled simulated events, not a physical certificate.

Only the caller's explicit manual-attempts setup requests held mode; importing, connecting or normal decoded-only setup does not change settings. Event reporting is enabled by the user's physical scan of 3030A31, not a guessed BLE setting write. GPIO is not enabled. The setting may persist. Cancellation/disconnection does not undo it, and there is no remote event-mode readback. The observed disable path is not yet reliable; use the raw trigger test for disable plus verification rather than claiming cleanup succeeded.

`scannerInput` in the setup result contains mode and a sources map of scanModeRequested='held', quietEvents, attemptEvents, verifiedAt (epoch milliseconds) and simulated. This is runtime evidence for that setup, not a saved physical identity or portable permission. Repeat verification after reconnect/configuration changes. The SDK also exposes getState().scanner.scanStartObserved, reset on disconnect, to indicate a start packet has been seen this connection; that alone does not verify manual button mapping.

For custom setup, session.setScannerScanMode(sourceId, 'held') configures a connected scanner source before assigning a slot; normal slot-based command APIs remain unchanged. Present the programming barcode yourself and use sourcescanstart to verify the intended source. Use a CR decoder for the tested NETUM configuration. A single standalone kit can use commands.setScanMode('held') and the same setup code before gameplay.

## Scope of the hardware evidence

Five unsuccessful manual pulls produced five events; a held trigger produced one; five successful scans produced start plus barcode data. No idle events appeared in the reporting-on quiet phase. Continuous, auto-sense and host/software triggering may start cycles without a human press and have not been calibrated for shot counting. Thus the API is scanstart, not triggerpressed. No release event is fabricated.

The attempted final Disable did not stop events in the capture. That limits cleanup claims, not the positive evidence that starts reach BLE. The new runtime safely separates recognized packets even if reporting was already on. See TRIGGER_EVENT_FINDINGS.md and HARDWARE_TESTING.md for source captures and uncertainty.
