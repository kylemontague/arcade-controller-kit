# Hardware test record

## NETUM NT-1228BL — 28 November 2026

User-reported firmware string: `jam01NT_RFSBTWDI32himgA_C212`.

- User reports that the full reset worked after scanning the manual's four codes in sequence. The tool's optional reset route includes all four, followed by the two Bluetooth setup codes.
- User currently uses a USB 2.4 GHz receiver on a MacBook and observes keyboard-style operation. This is not evidence of BLE notification framing or USB serial behavior.
- At the start of this test, BLE discovery/framing and command effects were pending. The later capture results below supersede that initial status; full GATT inventory, two-scanner concurrency and feedback effects remain unverified.

## Next capture

1. Use the scanner setup page to select Bluetooth transmission, then BLE mode.
2. Use the single-scanner diagnostics in a supported browser, with all-device discovery initially.
3. Connect via the browser chooser. Record accessible GATT inventory and errors.
4. Open scanner-test.html alongside diagnostics and scan Short A, Short B, Short A three times, then Long ASCII.
5. Export the diagnostic report. Compare exact bytes, suffixes, repeats and packet splits before selecting a decoder.

Do not equate a successful GATT write with an audible beep or confirmed power-off. Real command APIs remain disabled. The firmware string is recorded as reported; no model compatibility or protocol variant is inferred from its contents.

## BLE capture received

The supplied `controller-kit-report.json` contains eight FFF1 notification records: six `CKTEST:ONE` values, one `CKTEST:TWO`, and one long ASCII value. Each ends with a single CR byte (`0D`), not CRLF. Short values occupied 11 bytes each; the long value occupied 44 bytes and appeared in one notification record in this capture. This does not establish that future values will never fragment.

The user separately confirmed discovery using the FFF0 advertising filter. This supports FFF0 discovery and FFF1 reception on the tested unit/configuration; the full GATT inventory was not included in this report.

The pedal records show `reason: focus-lost`, `reset: true`, and pressed/armed/active false. There are no `PEDAL_INPUT` entries, so this capture provides no evidence that barcode characters B/V activated the pedal. BLE payload bytes do not go through keyboard input listeners.

The repeated A values are real separate received notifications in the report; it does not establish whether they resulted from deliberate repeated trigger actions or scanner repeat behavior. No deduplication is applied automatically.

An extracted fixture with packet bytes, expected values and provenance is in `tests/fixtures/netum-c212-cr.json`. Tests replay native notifications and simulated fragmentation/coalescing. The join page now offers the observed CR decoder explicitly; the generic delimiter helper still has its existing CRLF default and no decoder is installed automatically.

BLE command writes, trigger edges, missed shots, Unicode, pairing across reconnects and concurrent physical scanners remain unverified.


## BLE custom-beep capture received

The user supplied scanner-command-lab.json and confirmed the experiment worked. It records one custom-beep write followed by a user observation of beep-heard. The exact transmitted frame was `02 0c 0a 24 42 55 5a 5a 23 42 31 f5 fa 03`, representing ScannerUtil.CustomBeep(1). FFF1 returned the identical frame. This is an observed command echo, not evidence of a generic status/acknowledgement format for all commands.

The captured GATT inventory confirms FFF1 notify and FFF2 write plus writeWithoutResponse under FFF0 on this device. The exact beep experiment is now hardware-observed over BLE on the reported C212 firmware; other beep variants, power commands, USB serial command acceptance and light control remain unverified. Normal feedback flags have not been automatically changed by importing this report.

Before returning commands are enabled during gameplay, command echoes/replies must be separated from barcode framing. The observed echo contains binary header/checksum bytes and no CR barcode terminator; feeding it into a barcode text decoder could corrupt the next scan.

## 0.7 implementation, awaiting hardware captures

Added documented queries/settings to the command lab, original manual mode barcodes, checksum-validated frame routing and opt-in five-minute telemetry with injected verified readers. No new physical device commands were sent by the implementation tools. Battery/firmware response parsing, scan-mode effects, volume/idle settings, explicit power-off and USB acceptance remain to be verified by user tests. Ordinary disconnect is not evidence that `$POWER#OFF` worked.

## Second BLE command capture — volume, queries and modes

The user supplied `scanner-command-lab (1).json` with 21 requests. The extracted transactions and source SHA-256 are preserved in `tests/fixtures/netum-c212-command-settings.json`.

- Firmware query returned exact CR-terminated text `am01NT_RFSBTWDI32himgA_C212`. This differs from the earlier user-reported string beginning `jam01`; preserve the captured bytes rather than silently adding a character.
- Battery query returned `BAT_VOL=3.93V 55%` plus CR. This is a reported percentage and voltage, not a percentage inferred from voltage. One capture establishes this response shape on this unit; request matching, fragmented replies and avoiding barcode/response ambiguity still need a production reader before automatic polling.
- Custom beep was heard at SDK argument values 1, 20, 10 and 25. Each returned an exact frame echo. The user reports no noticeable effect from varying this argument. Its meaning remains unverified; do not expose it as volume.
- Low, Medium and High beeper settings changed the volume of subsequent custom beeps according to the user's direct observation. Setting the volume did not itself play a beep. The mute command was sent, but a subsequent beep while muted was not captured, so mute effect remains unconfirmed.
- Volume-setting responses were `0B 0B`. Mode setters (continuous, pulse, host and held) returned `0D 0B`, and the user recorded setting-effect-observed for each. These bytes are recorded without assigning generic acknowledgement semantics. Effective mode readback remains unavailable.
- Explicit `$POWER#OFF` was followed by disconnect and a user observation of device-powered-off. This is now an observed physical power-off test over BLE, unlike the earlier ordinary disconnects.
- Sleep setting/readback and idle-timeout changes were not tested in this report. USB serial remains untested.

Normal real-device feedback capabilities remain conservative; these results do not automatically enable settings or outgoing commands during gameplay. No physical device writes were made by the implementation tools.

## Explicit confirmation following documentation review

The user confirms that Low/Medium/High volume worked, that switching among held, continuous, pulse and host modes worked, and that explicit power-off worked immediately. Treat these as verified physical effects on the tested BLE unit, not proposed hardware features. The remaining command-facade work is software integration. The user has not tested the temporary scan-trigger command.

## Third BLE command capture and library integration

`scanner-command-lab (2).json` (SHA-256 `b660d3c0c74cd9f6aaf3c4eac7fcd7c4f228b98c0f745c7b0cffbb96dc166b65`) is archived as `tests/fixtures/netum-c212-command-more.json`. Sleep read returned `Sleeptime=3min` plus CR. Module queries returned `NT212X` plus CR twice. Software scan with seconds=3 returned `0E 0B` and user recorded setting-effect-observed. Other durations remain SDK-documented bounds rather than individually measured physical tests.

Version 0.8 adds game-facing commands, built-in bounded reply readers and response/barcode separation. Automated tests replay both query captures with fragmentation and mixed complete scan lines, exercise timeout/cancellation and mocked BLE telemetry. No new hardware commands were issued by implementation tools. Live periodic polling during gameplay, physical multiplayer and USB acceptance remain to be checked.

## Game-facing library integration capture — 0.8.0

The user supplied `controller-api-test.json` and reported that everything appeared to work. Source SHA-256 `ac24ce3b5f797ec4f43a72b8fb31dfb50fdf799b6b3afed6ac9fac2ba4c8b5cb`; extracted fixture: `tests/fixtures/netum-c212-api-v08.json`. This exercises the actual named library API, rather than the raw command lab.

- 27 successful command events and 25 explicit action results, with no `error` or `ERROR` records.
- One firmware read/update (`am01NT_RFSBTWDI32himgA_C212`), and four parsed battery reads/events at 54%, with raw replies reporting 3.92 V. The three manual refreshes reused the cached firmware instead of reading it again.
- Beep, low/medium/high volume, all four scan modes, a temporary scan trigger, sleep/module reads and power-off returned successfully. Sleep was 3 minutes; module was NT212X. Physical effects are supported by the user's observation; per-call write results still do not claim an effect sensor.
- All 26 raw packets were protocol responses/echoes; none became `scan` events. This report contains no ordinary gameplay barcode scans, so mixed real scanning/polling remains to be exercised.
- The report spans 70.969 seconds, less than five minutes. It confirms initial/manual telemetry and firmware caching, not a completed five-minute timer interval. The export ends at the power-off write result, before a disconnect status is logged.

This is a successful single-scanner integration run. Reconnect, physical multiplayer, USB and sustained periodic polling retain their separate verification status.

## Scan-and-poll test page

The 0.8 API page now includes locally generated ordinary QR values CKTEST:ONE, CKTEST:TWO and the long ASCII test value. It displays elapsed time, A/B/Long/Other scan counts, the last scan, and initial/manual/automatic battery update counts. The report includes this summary. Only actual battery events advance update counts; elapsed time alone is not a passing result. Avoid manual refresh during the five-minute wait because it restarts the scheduler. No configuration barcode is shown or setting applied automatically.

## Scan-and-poll run revealed focus-pause regression

User report `controller-api-test (1).json`, SHA-256 `3e0fe5ee8ad74af3ee11739ce4ba3d897c3117901067f1e9b1471403bf707b92`: 78 normalized scans (A=22, B=30, Long=26, Other=0), one initial and one successful manual battery update, no automatic update. At 21:08:36 UTC the kit entered paused state while BLE remained connected. Later refresh clicks returned unchanged cached telemetry without new commands. This identifies a software gating issue, not a failed scanner battery command.

0.8.1 restricts pedal focus-triggered auto-pause to kits that actually enable that role. It separates automatic polling permission from explicit connected reads, so manual refresh works while gameplay is paused. The UI now reports pause and offers Resume scanning. Regression tests advance a mocked five-minute timer after focus loss, check actual BLE command writes, and separately preserve enabled-pedal pause behavior. A new physical five-minute run is still required.

## Physical five-minute polling check passed — 0.8.1

The user supplied `controller-api-test (2).json`, SHA-256 `0dd78746856c7e2ef7874f6903be2072bb16ee7c8a615012b966188e538e9f9b`, and reports expected operation. The report records 227 complete scans (A=80, B=130, Long=17, Other=0), no error records, an initial battery update, one manual update and one automatic update. The automatic sample followed the manual sample by 300.029 seconds. Firmware was read once and cached. Initial/manual battery percentage was 52%, automatic was 42%. This verifies an actual five-minute refresh with ordinary barcode traffic on the tested BLE unit.

The report includes multiple requested mode changes, so it is not a controlled continuous-mode discharge calibration. Two time-separated battery levels cannot establish reliable runtime or energy cost per successful decode. Successful scan events do not count failed attempts or time spent scanning. Any future runtime estimator should use battery-versus-time history, distinguish operating modes/charging/reconnects, show confidence and remain unknown while learning.

## Fresh setup barcode renderings

All 12 setup images are now freshly generated Code 128 renderings, with the same ASCII bytes and ]C0 symbology identifier as the reference codes. Old manual image files are no longer bundled in outputs. Their metadata hashes are retained for provenance. Software decoding of every generated image passed. Prior physical configuration tests used reference images; fresh renderings still need a physical acceptance check. The four-reset-code order and separate BLE selection steps are unchanged.

## Trigger-button investigation lead

No isolated unsuccessful trigger-pull capture has been supplied, and no physical trigger-down/up event is verified in the SDK. NETUM's official Trigger Reading Event article for M-212 explicitly includes NT-1228BL and describes instruction/GPIO reports at engine reading start. Whether the wireless bridge forwards these as BLE notifications remains untested; read-cycle start does not establish physical button edges. See EXAMPLE_GAME_PLAN.md for the recorded game idea and research plan. Existing trigger/missed-shot capability flags remain false.

## First trigger-event capture: inconclusive due to generated-code defect

`trigger-event-test (1).json`, SHA-256 `bd017a5574b467c6b75a839ac8ac6cba66ab0ef969d2f06b3d89fcedf6510943`, archived in tests/fixtures/netum-c212-trigger-inconclusive.json. All nine timed phases completed. Quiet/tap/hold phases with reported events off/on and restored-off taps received zero packets. The successful-scan phases each received five ordinary TRIGTEST:SUCCESS values. Four setting scans returned the literal numeric values as ordinary CR-terminated text.

Inspection of the vendor reference symbols revealed `ReaderInit: true` (Code 128 FNC3) on event enable/disable, manual scan modes and the first three engine reset codes. The freshly generated versions preserved ASCII and ]C0 but omitted that programming flag. This means the run does not establish that event reporting was enabled and cannot prove lack of BLE event support. Earlier software-only validation of fresh images was incomplete; it validated data but not reader-programming metadata. Wireless/text settings without ReaderInit do not require the flag. Existing explicit BLE command tests are unaffected.

The generator now preserves each reference symbol's ReaderInit state, and its --check verifies bytes, symbology, decoded ReaderInit and image hashes. All 14 generated setup images were rechecked against their references. Trigger test report v2 and image URL cache keys identify the corrected renderings. Physical acceptance and a repeated off/on capture are still required. No trigger/missed-shot capability is enabled.

## Corrected trigger-event capture: BLE scan starts confirmed

The v2 capture contains five documented `05 F6 00 00 02 FF 03` events for five unsuccessful taps after enabling reporting, one during the hold, and five events each followed by successful barcode data. No release or explicit failure packet is present. The attempted final disable did not stop the events: five more arrived in the restored-taps phase. See TRIGGER_EVENT_FINDINGS.md for counts, scope, cleanup status and runtime-integration limits. Existing trigger/missed-shot flags are not changed by this analysis.

## QR Clay Range example

Browser simulation verified Space launch, simulated successful and empty attempts, score updates, pause/resume, round reset, end/restart and local report export. The model tests cover single scoring, stale/foreign codes, expiry on game time, trajectories, active limits and cancellation. The full suite passes 77 tests. No physical device connection or setting writes were performed for this example verification. Physical BLE/pedal onboarding, moving-code readability and play at each flight speed require user acceptance; begin with Stationary practice, then Slow.


## Clay Range round update 29 November 2026

The 0.9.1 example adds perspective flight, ammunition, round progression, synthesized audio, and a round cue policy using repeated verified beep calls plus low/mute volume settings. The named mute option reproduces the earlier captured $BUZZ#0 frame exactly; its acoustic effect remains unconfirmed. No physical device writes or sound observations were made by the agent during this update. Acceptance needs: three audible beeps before the first round, two before later rounds, quiet successful/unsuccessful reads during play, medium-volume restoration, and stationary/Gentle moving-code readability. Existing light, trigger-release, arbitrary-write and firmware limitations remain unchanged.


## Controller memory and tutorial 0.10.0

Unit tests exercise opaque-ID matching, firmware changes, corruption/expiry, mock getDevices reconnect and live tutorial observations. Browser simulation exercises the shared SDK UI for one/two players, manual-attempt target/empty checks and actual keyboard fallback signals. Physical cached reconnect after refresh, firmware inspection, reset recovery and multiple physical controllers remain user acceptance checks. Standard serial/MAC getters and effective-mode readback are not verified; the SDK does not claim them.


## Clay Range readability recovery

The user reported that moving targets had become difficult/impossible to scan after scaling changes. The example now keeps larger QR codes at a fixed size, restores orange discs and quantizes the image's module grid to device pixels. A separate reproducible game-policy issue rejected valid rapid-retry hits while older attempts remained ambiguous; regression tests cover that recovery without allowing unfunded extra hits. These are game changes; SDK identity, onboarding and association APIs are unchanged. Actual stationary and moving-code readability still needs confirmation on the handset. The HUD's QR decoded indicator helps distinguish decoding from game credit failures.
