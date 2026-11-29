# Integrate Controller Kit into a game

This guide uses the copied-folder distribution: serve the repository as `controller-kit/` next to your game's files. With a bundler and an installed tarball, replace imports with `arcade-controller-kit` and `arcade-controller-kit/onboarding`.

## Connect first, then hand the live session to the game

Provide a connect button, a setup container and a status area in your HTML:

```html
<button id="connect">Set up controller</button>
<button id="resume" disabled>Resume input</button>
<button id="disconnect" disabled>Disconnect</button>
<div id="setup"></div>
<pre id="status">No controller connected</pre>
<script type="module" src="./game.js"></script>
```

Put this in `game.js`. This scanner-only example logs input; replace the callbacks with your game's own target and player logic.

```js
import { createDelimitedDecoder } from './controller-kit/sdk/index.js';
import { runControllerSetup } from './controller-kit/onboarding.js';

const connect = document.getElementById('connect');
const resume = document.getElementById('resume');
const disconnect = document.getElementById('disconnect');
const status = document.getElementById('status');
let session = null;
let subscriptions = [];

connect.onclick = async () => {
  if (session) return;
  connect.disabled = true;
  try {
    const result = await runControllerSetup({
      container: document.getElementById('setup'),
      configuration: {
        version: 1,
        sources: [{ id: 'scanner-a', type: 'scanner' }],
        slots: [{ id: 'player-1', required: ['scanner'], assignments: {} }],
      },
      decoderFactories: {
        'scanner-a': () => createDelimitedDecoder({ delimiter: '\r' }),
      },
      delivery: 'events',
      scannerDiscovery: 'fff0',
      scannerInputMode: 'manual-attempts',
      autoConnectFirstScanner: true,
      telemetry: { 'scanner-a': { intervalMs: 300000 } },
    });
    session = result.session;
    subscriptions = [
      session.on('scan', ({ slotId, value }) => {
        // Check that value belongs to a currently active game target.
        status.textContent = `${slotId} decoded ${value}`;
      }),
      session.on('scanstart', ({ slotId }) => {
        console.log('Reading cycle:', slotId);
      }),
      session.on('battery', update => console.log('Battery:', update)),
      session.on('firmware', update => console.log('Firmware:', update)),
      session.on('error', error => { status.textContent = error.message; }),
      session.on('status', state => {
        if (state.paused) status.textContent = 'Input paused. Use Resume input.';
      }),
    ];
    session.resume();
    session.startTelemetry('scanner-a');
    resume.disabled = disconnect.disabled = false;
    status.textContent = 'Controller ready. Scan a target.';
  } catch (error) {
    status.textContent = error.name === 'AbortError' ? 'Setup cancelled.' : error.message;
  } finally {
    connect.disabled = session !== null;
  }
};

resume.onclick = () => {
  session?.resume();
  status.textContent = 'Input resumed. Check controller readiness before playing.';
};
disconnect.onclick = async () => {
  const owned = session;
  if (!owned) return;
  session = null;
  subscriptions.forEach(unsubscribe => unsubscribe());
  subscriptions = [];
  resume.disabled = disconnect.disabled = true;
  await owned.destroy(); // disconnects; does not power off or restore settings
  connect.disabled = false;
  status.textContent = 'Disconnected';
};
```

The delimiter is verified on the tested NETUM configuration. Verify framing for another scanner. The FFF0 filter keeps unrestricted discovery available in setup. Setup cancellation owns its cleanup; on success, your game owns the returned session and must eventually destroy it. A game that can leave the setup scene should also pass an `AbortSignal` and abort it on scene exit.

`manual-attempts` explicitly requests held mode and verifies reading starts. For games needing only decoded values, choose `scannerInputMode: 'decoded-only'`; do not infer physical trigger counts from that mode. The default tutorial remembers verified controllers locally and checks them again on reconnect. See [onboarding](ONBOARDING.md) for optional policies and repair steps.

Connect and resume from visible player actions. Focus loss or a hidden page may pause input; do not silently resume gameplay when a player changes tabs. Use `getState().slots[slotId].ready` to gate gameplay on controller readiness.

## Add a pedal or a second player

Add `{ id: 'pedal-a', type: 'pedal' }` to sources and set the slot's required roles to `['scanner', 'pedal']`. Setup automatically listens for a fresh gesture and offers keyboard fallback. Subscribe to `pedalchange` and use its `pressed` value for your own game action. The kit does not automatically make a pedal mean crouch, reload or launch.

For two players, start from [examples/session-config.js](../examples/session-config.js). Supply a separate decoder factory for each scanner source. Pedals need non-overlapping key mappings; the default example uses B/V and N/M. The game maps slot IDs to its player objects. See [multiplayer](MULTIPLAYER.md).

## Commands and telemetry

After setup, send commands to the assigned slot rather than opening a second connection:

```js
await session.commands.setVolume({ slotId: 'player-1', volume: 'low' });
await session.commands.beep({ slotId: 'player-1' });
await session.commands.setScanMode({ slotId: 'player-1', mode: 'held' });
await session.commands.triggerScan({ slotId: 'player-1', seconds: 3 });
```

These are explicit hardware actions. Transport delivery does not prove the physical effect occurred. `triggerScan` starts a timed reading cycle; it does not simulate a human trigger press. Use the API reference for battery/firmware query shapes, command capabilities and errors. `startTelemetry` polls on the configured interval when permitted by lifecycle state; pause and teardown stop gameplay polling appropriately.

For ordinary scene teardown, use `destroy()`. For an explicit player-selected power-off action, use `await session.shutdown({ powerOffScanners: true })` and inspect its per-source results. Do not promise unload-time asynchronous writes will complete. Volume/settings may persist on the scanner; importing the SDK is not an automatic settings-restoration policy.

## Keep gameplay separate

The SDK reports decoded values, reading cycles, pedal state and source/slot identity. Your game owns target generation, validity windows, scoring, ammunition and round state. A QR is an identifier, not proof of a hit; check its value against your active target registry.

Use event listeners or consume `readFrame()` once per update, without applying the same scan twice. `scanstart` remains event-only. The optional `createScanAttempts()` helper associates starts and scans by time window and can return ambiguous results. See [SCAN_EVENTS.md](SCAN_EVENTS.md) before using it for accuracy or ammunition.

[QR Clay Range](../examples/qr-clay-range/README.md) demonstrates those choices, including its own latest-funded-shot recovery policy. Its mouse simulation is deliberately separate from physical BLE. A paired scanner cannot supply input to a session created with `simulation: true`.

## Packaging into a separate game repository

Keep your game in its own repository and install the kit's versioned tarball, or vendor a clearly identified snapshot. Retain the license/notices. A GitHub source upload is not an npm registry release. Use a browser build or the complete copied directory structure for optional onboarding assets, and test the production output over HTTPS with real hardware before shipping.
