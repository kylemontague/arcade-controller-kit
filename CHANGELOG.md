# Changelog

## 0.10.0

- Added GitHub Pages demo staging/deployment and hosted-versus-local README instructions.

- Prepared GitHub source distribution: refreshed README, first-game integration and repository setup guides, CI tests, issue/PR templates and repository metadata files.

- Corrected Clay Range input-mode confusion: physical BLE input is the default; mouse simulation is explicitly labelled, offers a real-scanner setup button, and reports hardware connection separately.

- Fixed Clay Range readability: orange discs, larger constant-size QR images, device-pixel-aligned modules and a decoded-scan indicator.
- Fixed game hit rejection after rapid retries by allowing decoded targets to consume the latest funded shot credit; ammunition/duplicate guards and conservative SDK associations remain intact.

- Added validated, bounded local controller memory and browser-permission identity APIs; no MAC or unverified serial query is invented.
- Added source-scoped firmware inspection before slot assignment and firmware-aware reconnect matching.
- Added a reusable headless scanner verifier and default target-based onboarding tutorial, with one-target returning-controller checks and repair-only programming barcodes.
- Added fresh pedal/keyboard gesture binding, remembered mapping restoration, opt-out/forget controls, and retained the legacy diagnostic flow.
- Added memory, verification, identity/reconnect tests, declarations and integration documentation.

## 0.9.1

- Corrected motion tuning: independent launch-speed curves and a separate default six-second cutoff, rather than equating speed with shorter visibility.
- Simplified target tokens and switched to Version 1/M alphanumeric QR encoding (21×21 versus the previous 25×25 grid); added identity, early-motion and encoding checks.

- Tuned Clay Range flights to 5.25/4/2.8 seconds, with a deeper shrink to 96px (84px on narrow displays), unlabelled white discs and a synthesized horizon escape blip.

- Reworked QR Clay Range into perspective flights from a near launcher, with shrinking readable QR cards, horizon cutoff and clay-shard effects.
- Added five-clay rounds, 15/10/5-shot allowances, funded attempt resolution, round scores and unlimited practice.
- Added original Web Audio effects and game-owned two/three-beep scanner cues.
- Added the named setVolume("mute") option using the already-captured vendor mute frame. Acoustic mute/cue behaviour remains pending physical acceptance; mutation results still report effectConfirmed=false.

## 0.9.0

- Added QR Clay Range: a standalone SDK example with simulated or BLE input, Space/pedal launches, moving QR targets, scoring, telemetry, pause and local reports.

- Added streaming scan-start packet demultiplexing, independent scanstart events, source/slot routing and connection observation state.
- Added optional bounded scan-attempt association with decoded/no-scan-observed/ambiguous/cancelled outcomes.
- Added opt-in BLE manual-attempt onboarding with held-mode request, event-enable barcode and quiet/five-pull verification.
- Updated TypeScript declarations, examples, API docs and hardware evidence status.

## 0.8.1

- Corrected generated engine configuration barcodes to preserve Code 128 FNC3/ReaderInit; expanded barcode verification and marked the first trigger-event capture inconclusive.

- Applied Apache-2.0 to original code, retained MIT renderer notices and generated fresh Code 128 setup images instead of bundling vendor manual artwork.

- Fixed scanner-only kits being paused by an unused keyboard pedal after focus changes.
- Kept automatic telemetry gated by gameplay pause while allowing explicit connected manual refreshes.
- Added visible paused status and Resume scanning to the API test page.

## 0.8.0

- Added named BLE command methods and source-bound, slot-targeted session commands.
- Enabled real BLE feedback aliases and explicit power-off shutdown.
- Added built-in battery/firmware/sleep/module readers, bounded reply routing and serialized operations with timeout/reconnect handling.
- Connected five-minute telemetry and onboarding option forwarding.
- Added a game-facing hardware test page and archived the third capture.

## 0.7.1

- Clarified that volume, all four scan modes and immediate power-off are hardware-verified; proposed status applies to JavaScript wrappers, not those device features.

- Rewrote the API reference against implemented 0.7.1 behavior and added a separately labeled command API/release proposal.

- Relabeled the experimental custom-beep argument and explained separate volume settings.
- Archived the second hardware command capture, including battery, firmware, volume, mode and power-off observations.

## 0.7.0

- Expanded opt-in command lab with documented queries, settings, temporary scan trigger and power-off.
- Added five-minute telemetry helper, firmware caching and source/slot-aware events; hardware response parsing awaits captures.
- Separated validated command frames from barcode input.
- Added original manual trigger, auto-sense and continuous-mode barcodes.

## 0.6.0

- Added USB virtual COM/Web Serial adapter selection and wired onboarding.
- Added the original USB virtual COM setup barcode.
- Added a separate, explicitly opted-in SDK beep experiment for BLE/serial, with transport-only result reporting.
- Kept real game feedback and unverified light/power commands unavailable.

## 0.5.0

- Started pedal listening automatically on entering the input check.
- Added keyboard fallback with held-key or separate activate/release mappings, persisted input kind and per-slot custom choices.
- Kept scanner connections intact when replacing an unassigned input adapter.
- Pinned Cancel setup to a persistent top header.

## 0.4.1

- Defaulted onboarding to the hardware-tested FFF0 service filter with explicit unrestricted fallback.
- Added opt-in immediate chooser launch, profile name restrictions/exclusions and exact permitted-device reconnect.
- Kept proximity filtering unavailable because the standard chooser exposes no RSSI threshold.

## 0.4.0

- Added a game-launchable linear onboarding component returning the live controller session.
- Added scanner-first connection, per-controller pairing, readiness review, cancellation and optional persistence.
- Added a one-/two-player onboarding example and integration documentation.
- Verified the two-player simulated completion and cancel flows in the browser; physical onboarding still needs hardware testing.

## 0.3.2

- Fixed element blur being treated as window focus loss, which paused input when clicking from Resume to Join.
- Placed join errors beside the join controls and brought the active QR prompt into view.
- Accepted ordinary letter entries in multiplayer pedal fields as browser key codes.

## 0.3.1

- Made physical mode the default and clearly distinguished selected mode from the running session.
- Added live pedal key/synchronization status before assignment and readable controller-slot cards.
- Disabled simulated power-off in physical mode and clarified that quit disconnects hardware.
- Recorded CR-terminated ASCII BLE capture evidence and added replay tests.

## 0.3.0

- Added controller sessions with source IDs, exclusive slot assignments and per-slot state.
- Added two-pass QR enrollment, timeout/cancel behavior and separate multiplayer profiles.
- Added an optional cover-shooter helper that gates targets at scan time without changing base input.
- Added simulated beep/power-off feedback, capabilities, explicit awaited shutdown and raw adapter access.
- Documented SDK/manual power-off evidence and the distinction between idle timeout, Bluetooth SPP and USB serial.
- Real scanner feedback remains unsupported; no hardware command writes were enabled.

## 0.2.0

- Added `createControllerKit()` with game-facing state, listeners and frame queues.
- Added required/optional device readiness and pause/resume/destroy lifecycle.
- Added optional pedal press debounce, same-value scan suppression and bounded queues.
- Added simulated devices and scanner-only / cover-shooter integration examples.
- Added an explicitly opt-in streaming delimiter decoder; no default scanner framing is assumed.
- Added API declarations, README, API reference, contribution and publication notes.
- Retained low-level diagnostics and model-specific scanner setup codes.
- Physical BLE scanner behavior remains unverified; no trigger/miss or setting-write API is exposed.
