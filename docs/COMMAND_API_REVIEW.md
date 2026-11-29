# Device commands: implemented in 0.8.0

The named game-facing methods previously proposed here are now implemented. Use [API.md](API.md) for the callable reference, results, capabilities, telemetry and protocol limits.

Implemented BLE commands: beep, Low/Medium/High volume, held/continuous/pulse/host modes, fixed-duration scan, power-off, and parsed battery/firmware/sleep/module reads. Both kit and slot-targeted session APIs are available. Feedback aliases now work on BLE. Onboarding passes telemetry settings through to its live session.

The input library remains directly embeddable as native browser modules. No publishing has been performed. Test the actual library methods on the [game-facing API test page](../examples/device-api.html), including ordinary barcode scans while telemetry runs. Earlier lab tests established device command behavior; this test validates the new integration.

## Integration run received

The user tested the 0.8.0 API page successfully. Its report contains 27 completed commands, four battery updates, one cached firmware read and no errors. Initial/manual telemetry, information reads and command wrappers worked on the physical BLE unit. See HARDWARE_TESTING.md for the precise coverage.

## Remaining checks before a wider release

- A full five-minute battery refresh with 227 ordinary barcode scans is now physically verified in 0.8.1, alongside initial/manual reads and firmware caching. Continue lifecycle/reconnect testing and longer sessions before a wider release. Software tests cover captured replies, packet splits/coalescing and cancellation; hardware integration still needs a run.
- Test two physical scanners/pedals together for correct source targeting. Simulated multiplayer tests are not physical verification.
- Test USB virtual COM separately. Its raw transport remains implemented, but normal command capabilities stay unsupported until hardware validation.
- Apache 2.0 is selected for original project code. Retain MIT notices, use project-generated setup barcodes rather than vendor manual images, and prepare the complete release metadata and consuming-project checks before publishing. The package still has `private: true`.

Version 0.9.1 exposes mute through setVolume using the earlier captured frame; acoustic effect remains pending hardware acceptance. Sleep setters, light control, physical trigger edges and automatic pedal programming remain research-only/unavailable according to their evidence. No reset/flashing feature is included.
