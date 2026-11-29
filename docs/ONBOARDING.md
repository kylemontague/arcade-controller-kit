# Linear controller onboarding

`runControllerSetup()` is a UI component that a game can mount into its own page. Import it from `onboarding.js` (or the package's `./onboarding` export when installed locally). It creates and owns a session until setup finishes, then transfers ownership to the game.

## Flow in 0.10.0

1. Connect the requested scanners. Remembered browser-permitted devices can reconnect directly; another-device and unrestricted discovery options remain.
2. Inspect firmware for remembered physical BLE setup. Explicit manual-attempt setup requests held mode again.
3. Show a target tutorial. A returning matched controller needs one fresh scan/start observation; first use also includes a hold-fire cue and an empty shot. Offer the event-enable barcode only when reporting needs repair.
4. Observe a fresh pedal/keyboard press and release for slots requiring that role, then bind the verified scanner directly. No repeated enrollment QR is needed in the tutorial path.
5. Review live readiness; save verified device preferences and logical configuration when requested, then return the session.

See [Remembered controllers and reusable verification](RECONNECT_AND_MEMORY.md) for API details and limits. `verificationStyle: 'diagnostic'` preserves the original quiet/five-pull verification and two-pass enrollment for detailed testing.

Connecting all scanners before binding avoids a later chooser disrupting a player's input check. Scanner-only slots skip the pedal check; pedal-only slots use advanced assignment APIs. Device IDs are browser-local, not MAC addresses or portable hardware serials. Cache entries never replace live verification.

## Caller responsibilities

Supply a container, a version-1 session configuration, and independently verified scanner decoders. This component does not infer a framing protocol. For simulation, set `simulation: true` and omit decoders. Set `delivery: 'events'` for listener-only games; frames are the default.

Pause the game's own activity before launching setup. The component manages the newly created controller session, not an unrelated running game or previous session. Decide how to replace/destroy an old session before handing over to the new one.

Setup starts from unassigned slots, even if the supplied configuration contains saved mappings. Device permissions and physical identity are not established by a saved profile. Sources should already have the correct pedal key profiles; the UI does not program ElfKey hardware. Use the scanner manual page when BLE configuration is needed.

On success, take ownership of `result.session` and subscribe or read frames. Check per-slot readiness during gameplay; the session can pause again on focus loss after setup. Destroy or shut down the session when leaving the game. An immediate attempt to resolve setup with an unavailable slot is prevented by the final check.

On cancellation, the component destroys the session, removes its subscriptions and UI, restores prior focus where possible, and rejects with `AbortError`. Use `signal` to cancel on a game-menu transition. Page exit also cancels pending setup. A storage failure does not block completion: inspect the returned persistence status.

## Styling and deployment

The component owns one `.controller-onboarding` section inside the supplied container. It has semantic headings, buttons, status/error text, and a locally generated QR image. Style the section in the game's stylesheet. Bundle `vendor/qrcode.mjs` and its notice when deploying; the gameplay SDK does not depend on it.

The optional manual-help link is relative to the deployed page (`./scanner-setup.html`). Include that page alongside the game integration, or adapt the help destination when packaging setup into a different route.

The demo at onboarding.html lets you select one or two players and physical/simulated devices. The tutorial and two-player simulation paths, including keyboard fallback, were verified in-browser. Physical connection and pedal behavior are covered by the prior diagnostics evidence; the complete physical onboarding flow still needs a user hardware test.


## Crowded-venue discovery and direct launch

Onboarding defaults to `scannerDiscovery: 'fff0'`, which was observed working on the tested NT-1228BL. Use `'18f0'`, `'all'`, or `'profile'` to choose another policy; `'profile'` retains each source's own settings. The basic SDK and advanced diagnostics keep their broad default. A filtered source matches its advertised service AND its optional `namePrefix`. Exact names and name prefixes can also be explicitly excluded with profile fields `excludeNames` and `excludeNamePrefixes`. No unverified names or manufacturer IDs are hard-coded.

The separate Show all BLE devices button retries without any inclusion/exclusion restrictions. It never broadens discovery silently. Exclusions are a convenience, not a device-authentication boundary; browser support varies. This release has no RSSI/transmit-power threshold because the standard requestDevice chooser does not expose such a filter.

A game can skip the example page's configuration panel entirely:

```js
startButton.onclick = async () => {
  const result = await runControllerSetup({
    container: setupContainer,
    configuration: knownOnePlayerConfiguration,
    decoderFactories: verifiedDecoders,
    scannerDiscovery: 'fff0',
    autoConnectFirstScanner: true,
  });
  // Hand result.session to the game.
};
```

The first chooser is invoked immediately, while the original click gesture is active. Calling from a page-load timer or after unrelated awaits may be blocked by the browser; visible retry controls remain available. Cancelling the chooser leaves setup available for retry. Subsequent scanners still use explicit connect buttons.

## Previously permitted devices

`session.listPermittedScanners(sourceId)` (or the single kit's no-argument form) lists devices previously permitted to this origin where `getDevices()` is available. It is not the operating system's complete paired-device list, and does not establish that a device is nearby, reachable, or the right scanner.

Connect a specific permitted ID with `connectScanner(sourceId, {deviceId})`; the single-kit form takes only `{deviceId}`. This path never opens a chooser or silently selects another device. Unsupported APIs, missing grants, stale permissions or GATT failures are returned as errors. The raw adapter's `deviceInfo` getter provides the ID/name of its current connection for an application that deliberately remembers it. IDs are not portable across websites or browser permission resets.

Onboarding also accepts `preferredDeviceIds: {'scanner-a': rememberedId}`. It can try the exact saved scanner on launch and provides a filtered Choose a different scanner button plus broad fallback. It does not automatically persist device IDs, and still reenrolls the controller slot after connecting.

Browser references: [Chrome's filter and exclusion examples](https://developer.chrome.com/docs/capabilities/bluetooth), [Web Bluetooth API definitions](https://webbluetoothcg.github.io/web-bluetooth/).


## Automatic listening and keyboard fallback

After scanner connection, the wizard automatically resumes listening when the page has focus and prompts the player to step on/release the pedal. Returning from a genuine focus loss still requires Continue setup; it does not silently resume game input in an unfocused page.

Skip pedal setup — use keyboard opens keyboard mapping choices. The first slot offers held Space or separate W/S activate/release signals. The second offers held ArrowUp or ArrowUp/ArrowDown. A held key activates on key-down and deactivates on key-up; it is not a toggle. The separate-key option holds logical state between the two signals. Games remain responsible for interpreting active/inactive as standing, crouching, braking or another action.

Keyboard fallback replaces only an unassigned pedal-role input adapter, preserving scanner connections and other players' mappings. Saved source configuration records `inputKind: 'keyboard'`; slot state exposes the assigned input kind. The normalized `pedal` role/state is retained for compatibility and represents this controller's active/inactive input, not proof that physical foot hardware exists.

Games can override the offered fallback for each slot:

```js
keyboardFallbacks: {
  'controller-1': {
    mode: 'held-key', pressCode: 'Space', releaseCode: 'Space',
    label: 'Use Space on the keyboard',
  },
}
```

Key overlap with another source is rejected before changing an adapter. For more than two controllers, provide distinct fallback mappings. Check game-action conflicts as well: browser keyboard events cannot identify which physical keyboard sent a key. The configured fallback source is explicitly constrained during pairing so another unassigned pedal cannot claim that control.

The Cancel setup button lives in a persistent sticky header at the top of the component, outside the changing step content. It remains available during connection, input checks, pairing and final review. The host page/modal can override `.controller-onboarding__header` styles or the `--controller-setup-surface` color to match its theme.

Browser verification covered a real keyboard Space check and pairing with a simulated scanner, plus return of the live session. Physical pedal/scanner onboarding should be checked on hardware after these UI changes.


## Wired scanner sources

A scanner profile with `transport: 'serial'` and explicit `serialBaudRate` uses the Web Serial port chooser, not Bluetooth discovery. The demo includes physical USB serial selection. Onboarding displays the appropriate port-selection label and USB mode help link. A game can provide wired profiles directly and skip asking about transport. Mix wired and BLE sources in one configuration when needed. USB keyboard emulation is not a serial port; use the vendor virtual COM configuration code first. USB output framing remains to be captured and verified before assuming the BLE CR decoder applies.

## Commands and telemetry in 0.8.0

`runControllerSetup` accepts `telemetry` keyed by scanner source ID and `commandTimeoutMs`. After handoff, call `session.startTelemetry(sourceId)` and subscribe to `battery`/`firmware`. Setup does not enable polling or send settings itself. The live session supports slot-targeted `commands` and BLE feedback aliases; see API.md.

## Manual scan-attempt setup (0.9.0)

Pass `scannerInputMode: 'manual-attempts'` to select the explicit BLE held-mode/event-barcode/quiet-and-five-pull verification path before pairing. Default decoded-only setup is unchanged. Successful results include scannerInput verification evidence per source. Settings may persist; cancel does not undo physical barcode configuration, and the disable operation still needs verification. See [SCAN_EVENTS.md](SCAN_EVENTS.md).
