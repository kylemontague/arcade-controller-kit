# Scan-start events confirmed over BLE

Capture: trigger-event-test (2).json, report v2, 28 November 2026. SHA-256 `914883df9d9bb41c91eb93deca3d6ebd04f456e69e4b86debafa366b30f4c697`. Archived as tests/fixtures/netum-c212-trigger-events.json. No records were dropped, no phases were skipped and all nine timed phases completed.

| Phase | Reading-event packets | Successful barcode values |
| --- | ---: | ---: |
| Reporting-off quiet/taps/hold | 0 | 0 |
| Reporting-off successful scans | 0 | 5 |
| Reporting-on quiet | 0 | 0 |
| Reporting-on unsuccessful taps | 5 | 0 |
| Reporting-on hold | 1 | 0 |
| Reporting-on successful scans | 5 | 5 |
| After attempted disable: unsuccessful taps | 5 | 0 |

The new binary event is exactly `05 F6 00 00 02 FF 03`, matching the shared module-212 documented trigger-decode event. It arrived on FFF1 with no successful barcode during the unsuccessful taps. For each of the five enabled successful scans it preceded TRIGTEST:SUCCESS by approximately 119–210 ms. There was one event during the hold phase and no separate release/end/failure packet in this capture.

## Meaning and scope

This confirms engine reading-start events reach BLE on this unit after the corrected reader-programming barcode. It does not establish a raw physical trigger-release event, an end-of-scan event or an explicit no-decode result. It also does not establish behavior in continuous, auto-sense or software-trigger modes. Do not automatically interpret every event in those modes as a human trigger pull.

The game can potentially count attempt starts in a verified manual-trigger configuration. Accuracy still needs event-to-hit association, rules for target expiration/late reads and exclusion of configuration scans. Silence after a start is not a distinct hardware miss message.

The 0.9.0 runtime now demultiplexes these packets and exposes scanstart; scanner.scanStart is available on BLE/simulation. Physical triggerPress/triggerRelease and missedShots remain false. Games can safely receive ordinary decoded values while reading-start packets are present. See SCAN_EVENTS.md for optional association and setup verification.

## Cleanup was not confirmed

After the user marked Disable scanned, five further reading-event packets arrived during restored-taps. One more event also arrived when attempting to scan the disable barcode. The original report says reportedEventState=disabled and restoreRecommended=false because those fields followed the user's step acknowledgement; the raw evidence contradicts successful cleanup.

Do not conclude that the documented disable value is intrinsically wrong or unsupported from this alone. Its physical acceptance has not been confirmed. Repeat the disable barcode deliberately and verify empty trigger pulls stop producing the pattern before treating reporting as off. The test page now reports this failure and offers a direct repeat of cleanup/verification. It still does not read back or automatically change the setting.

## Next integration

Add a streaming SSI event demultiplexer with split/coalesced packet tests, retaining ordinary scans. Expose the verified event as scan-start rather than promising physical press/release. Update event/capability documentation and a raw event visualization, then test modes and hit association before enabling shooting-accuracy helpers. The example game plan remains in EXAMPLE_GAME_PLAN.md.
