# Controller slots, source assignment and joining

Version 0.3 adds `createControllerSession()` above the single-kit API. One source represents a scanner connection or a configured keyboard pedal. One controller slot groups sources. The host game maps a slot to a player and applies gameplay rules.

## Configuration

```js
const configuration = {
  version: 1,
  sources: [
    { id: 'scanner-a', type: 'scanner', profile: scannerProfile },
    { id: 'pedal-a', type: 'pedal', profile: firstPedalProfile },
    { id: 'scanner-b', type: 'scanner', profile: scannerProfile },
    { id: 'pedal-b', type: 'pedal', profile: secondPedalProfile },
  ],
  slots: [
    { id: 'controller-1', required: ['scanner', 'pedal'], assignments: {} },
    { id: 'controller-2', required: ['scanner', 'pedal'], assignments: {} },
  ],
}
```

IDs are unique, case-sensitive logical names. The optional source profile is the same version-1 profile used by the single-kit API. Scanner fields of a pedal source and pedal fields of a scanner source are unused. Required roles describe per-slot readiness; a scanner-only slot is valid. Assigned roles beyond the required list are optional.

All configured pedal key codes must be distinct across pedal sources, including press/release overlaps. A real keyboard can imitate any pedal code. This is input routing, not authentication or proof of physical presence.

Create a session with `configuration`, optional `simulation`, `delivery` (`frames` by default), `filtering` keyed by source ID, and `decoderFactories` keyed by scanner source ID. Each decoder factory must return a separate instance. Sharing a streaming decoder across scanners is rejected to avoid mixing fragments.

## Physical setup page

The page defaults to physical mode; simulation must be selected explicitly. The active-mode banner identifies which session is actually running, and a pending selection change requires Apply. For one player, use only scanner-a and pedal-a.

Enable the observed CR framing, create the session and connect scanner-a. After the chooser closes, click Resume & listen for pedal, then press/release the B/V pedal once to synchronize. Its source card should change from waiting for release to RELEASED, then show PRESSED/RELEASED on later actions. Keep this page focused. Join controller 1 only after this check.

Pedal source cards show diagnostic keys before assignment; slot cards show assignments separately. No key event means paused/unfocused input, wrong mode or a mismatched key configuration, not necessarily an absent USB device. Simulation reads only its on-screen controls. Quit disconnects real Bluetooth; simulated power-off never claims a physical effect.

## Connection and runtime APIs

- `connectScanner(sourceId)` / `disconnectScanner(sourceId)`: manage that source's BLE connection. Physical connection still requires the browser chooser.
- `resume()` / `pause(reason)`: control all source input. Real pedals resynchronize after resume. A source that loses focus pauses the physical session. Simulation callers should handle window focus; the example page does so.
- `getState()`: snapshots of `slots`, `sources`, `paused`, queue counters and `joining`. Check `state.slots[slotId].ready`, not a global readiness flag.
- `readFrame()`: the same snapshot plus queued `scans`. It consumes the session queue; `delivery: 'events'` retains none.
- `getCapabilities(sourceId)`: capabilities for one source, including feedback support.
- `getSourceAdapter(sourceId)`: advanced access to the owned low-level adapter.
- `assign(slotId, { scanner: sourceId, pedal: sourceId })`: atomically replace that slot's assignments. Omitted roles are cleared. Wrong source types or sources used by another slot are rejected.
- `unassign(slotId)`: remove its assignments. Manual assignment is refused during an active join; cancel first. Unassign cancels enrollment.
- `getConfiguration()`: a detached serializable configuration containing current assignments.
- `destroy()`: remove listeners and close owned connections. No power command is issued.

`scan` and `pedalchange` events include `slotId` and `sourceId`. Scanner `id` increments across the session; `sourceEventId` preserves the source's own sequence. The older `source` field remains a low-level label; use `sourceId` in multiplayer code. `rawdata`, `feedback` and `error` include the source identity. Assignment changes emit `assignment`. Queues are cleared on reassign/pause; scanner disconnect invalidates that scanner's queued input.

`sourceinput` is a diagnostic pedal-key event with a source ID. It is available before assignment and before pedal synchronization completes; it is separate from gameplay input. Status snapshots also update on unassigned pedal state changes.

Sources not assigned to a slot are silent in session gameplay events, but remain available to enrollment and explicit low-level diagnostics. Pedal position never gates session scans. Filtering is scoped to each source, so two players can scan the same target independently. A session queue has its own `maxQueuedScans` limit (default 256); overflow drops oldest and emits a cumulative counter.

## Enrollment

```js
const pending = session.join.start('controller-1', { timeoutMs: 60000 });
showJoinBarcode(pending.token);
const off = session.on('join', state => showJoinInstruction(state.phase));
// To cancel: session.join.cancel();
```

`join.getState()` returns the current pending state or null. The default token is `CKJOIN:` plus a fresh random UUID. Render it locally; the included page uses a vendored QR generator. Tokens are temporary enrollment markers, not game target IDs or secure credentials.

For an empty slot requiring scanner and pedal, the phases are:

1. `scan`: an unassigned scanner reads the token.
2. `pedal-press`: an unassigned, synchronized pedal reports press.
3. `pedal-release`: that pedal reports release.
4. `verify-scan`: the same scanner reads the token again.
5. `verify-pedal-press`: that pedal reports press again.
6. `verify-pedal-release`: release commits the grouping and emits `complete`.

A scanner-only slot uses the two scan phases. Pedal-only slots use explicit assignment instead of barcode enrollment. Real scanner enrollment needs a verified decoder; raw packets are not used as guessed scans.

One enrollment runs at a time. Conflicting scanner/pedal activity cancels ambiguity rather than guessing. Already assigned scanners emit a join error and are not stolen from another slot. Timeout, cancellation, candidate scanner disconnect, pedal inactivity or pause never commit a partial grouping. Gameplay ignores the reserved `CKJOIN:` namespace, including stale tokens. Join scan observation bypasses duplicate suppression; normalization/framing and pedal press debounce still apply.

The final verification release is consumed by enrollment. It does not become an extra gameplay pedal action. The first runtime state of the newly assigned pedal is released.

## Persistence and reconnecting

`saveSessionConfiguration()` / `loadSessionConfiguration()` use `arcade-controller-session-v1` in localStorage. Validation enforces unique IDs, role types, exclusive assignments and pedal key separation. Source filters and decoder functions are runtime options and are not serialized.

A saved mapping names logical sources. It does not automatically rediscover physical hardware or store a permission grant. On a new session, choose the correct physical scanner for each logical source and reverify the pairing. A keyboard pedal ID names its key configuration, not a USB serial number.

Two simultaneous physical BLE scanners and two pedals remain untested. The adapter prevents two live sources from claiming the same browser Bluetooth device ID; it does not promise portable identity across browsers or permission resets.

## Feedback and shutdown

`session.feedback.beep({slotId, pattern: 'identify'})` and `.powerOff({slotId})` resolve the slot's assigned scanner. They reject unassigned slots or unsupported adapters. `feedback` events carry `slotId` and `sourceId`.

Simulation supports these methods with clearly labeled results. BLE implementations now delegate to the tested command sender; USB serial remains unsupported for normal feedback. See API.md. Feedback is explicit, except the example page requests an identification beep after a successful simulated join. The SDK does not automatically beep merely because enrollment completes.

`await session.shutdown({powerOffScanners: true})` first pauses, attempts requested power-off for each scanner source, then destroys the session. Each result identifies its source and reports simulated/not-requested/failed command status. Failure does not prevent disconnecting the rest. The default is false; `destroy()` and tab closing never promise device power-off. Use a Quit action and await results before navigating away.

## Optional gameplay policy

```js
const input = createCoverShooterInput(session, { delivery: 'events' });
input.on('target', event => players[event.slotId].handleTarget(event.value));
```

The helper accepts targets only when that slot is ready and its pedal is ready/pressed at scan arrival. It leaves the underlying session `scan` stream unchanged. `input.isExposed(slotId)` supplies the current interpretation; the game still owns cover visuals, damage, reloading and score. Destroy helpers separately from their session.


## Reconfiguring an unassigned control

`configurePedalSource(sourceId, {inputKind: 'keyboard', mode, pressCode, releaseCode})` replaces an unassigned pedal-role adapter after validating key uniqueness. Scanner connections are retained. It is rejected for an assigned source or during active joining. The replacement starts unsynchronized when the session is running, so it needs a release signal before becoming ready.

The source's `inputKind` is saved in the configuration and exposed per assigned slot. A keyboard-kind source uses actual browser key input even in a session with simulated scanners. It cannot be driven by `simulatePedal()`; use keyboard events instead. The role remains named pedal for API compatibility, and gameplay semantics remain outside the session.

Enrollment accepts `pedalSourceId` to constrain verification to a particular unassigned control, used by the keyboard fallback path. Other unassigned pedal signals do not capture that enrollment.

## Telemetry and commands in 0.8.0

The session constructor and onboarding accept telemetry options keyed by scanner source, e.g. `{ 'scanner-a': { intervalMs: 300000 } }`. `startTelemetry(sourceId)` / `stopTelemetry(sourceId)` control polling with built-in BLE readers. Battery/firmware events include source and current slot; source/slot state includes cache. Telemetry is independent of gameplay gates.

`session.commands` supports all nine named kit operations. Pass `{ slotId }` plus `volume`, `mode` or `seconds` as appropriate. Results are `{ sourceId, slotId, result }`. The scanner is resolved when the call is accepted; later reassignment cannot redirect it. `getCapabilities(sourceId).commands` describes support. BLE feedback aliases now work; power-off is still an explicit shutdown option. Raw adapter access is retained for research, but must not be mixed with normal commands on the same connection. See [API.md](API.md).

## Scan-start events (0.9.0)

`scanstart` routes confirmed reading starts from assigned scanner sources with sourceId/slotId/sourceEventId. It is event-only in both delivery modes. `sourcescanstart` includes unassigned sources for setup diagnostics. Both are independent from decoded scans and gameplay gates. `simulateScanStart(sourceId)` is explicit; simulateScan does not fabricate a start. `setScannerScanMode(sourceId, mode)` supports connected pre-assignment configuration. See SCAN_EVENTS.md for the optional outcome helper and setup verification.
