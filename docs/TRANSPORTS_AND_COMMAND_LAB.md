# Scanner transports and the command lab

The tested FFF0/FFF1 connection is already BLE (Bluetooth Low Energy), using GATT services and notifications. Selecting a device through the browser is a permission/connection step, not evidence that it is Bluetooth Classic keyboard mode.

| Mode | Browser input path | Return commands |
| --- | --- | --- |
| Bluetooth HID keyboard | Keyboard events | Not provided by ordinary keyboard input |
| 2.4 GHz USB receiver in keyboard mode | Keyboard events | Not provided by ordinary keyboard input |
| Bluetooth BLE | Web Bluetooth GATT | Writable characteristics, if supported by firmware |
| Bluetooth Classic SPP | Serial/RFCOMM transport | Different protocol/transport; Android SDK evidence exists, but no Classic SPP adapter is implemented here |
| USB virtual COM | Web Serial | Serial writes, if the scanner's USB implementation accepts the command protocol |
| USB keyboard | Keyboard events | Does not automatically expose a serial port |

Transport does not guarantee identical device features. A scanner's firmware determines which commands it accepts in each mode. BLE scanning works on the recorded firmware; USB framing and command effects remain unverified. No wireless mode change is needed to test BLE commands on the existing BLE connection.

## Command lab

Open `device-lab.html`, disconnect the scanner in other pages, and choose BLE or USB serial. BLE discovery defaults to FFF0 and inventories FFF1/FFF2. The lab logs raw incoming data without guessing which packets are command acknowledgements.

The command menu offers source-documented firmware, battery, sleep-setting, hardware-module and interface queries; beep; beeper volume; idle timeouts and disable-sleep; SDK scan-mode setters; a temporary software trigger; and power-off. No command is sent on connect, selection, or checkbox changes. Each send is deliberate. Settings and power-off require the additional acknowledgement. Power-off should be tested last.

`testCommand({ command, parameters, allowUnverified: true })` exists on raw adapters for research, with an allowlist and parameter bounds. `testBeep()` remains a shorthand. Normal game feedback capability flags remain false for real hardware. A returned `status: 'transport-written', effectConfirmed: false` proves only transport delivery. It does not prove the effect or an acknowledgement. Record a physical observation, then export RX, TX and observations. No tool-run physical command tests were performed.

The user confirmed custom beep over BLE, including SDK argument values 1, 10, 20 and 25. Varying that argument had no noticeable effect; it is shown as an experimental parameter, not volume. Use the separate Low/Medium/High volume setting, then Custom beep to audition it. The volume setting itself need not make a sound. The capture contains an exact echo of the outgoing command. The lab labels exact echoes without treating them as acknowledgements; other incoming data stays unclassified. The game kit routes valid framed command traffic to `commandresponse` rather than the barcode decoder, including frames split across notifications. Raw bytes remain available. A later capture returned battery text `BAT_VOL=3.93V 55%` plus CR and firmware `am01NT_RFSBTWDI32himgA_C212` plus CR. Automatic hardware parsing and request matching remain to be integrated; these text replies must not become gameplay scans. Mode-setting responses were `0D 0B`, volume responses `0B 0B`; their generic acknowledgement semantics are not inferred.

Suggested order: read firmware, read battery, read idle/sleep setting, then export. Test volume and idle changes individually and record the effect. Test mode changes only when ready to restore trigger mode; test power-off last. Sleeping/powering off during play is a game policy, never an automatic cleanup side effect.

A software trigger opens an immediate 1–7 second scan attempt; it is not a persistent scan-mode selection. The manual offers trigger, auto-sense and continuous configuration barcodes, now available in `scanner-setup.html?modes=1`. The SDK separately defines key-held, continuous, key-pulse and host scan-mode setters. There is no verified scan-mode read command in the supplied source. `%MODULESN#` identifies hardware, not the current mode. The manual's engine barcodes must not be sent as guessed wireless command strings.

No direct light command was found. Reset, arbitrary writes and firmware flashing remain excluded. These settings are experimental until tested on this firmware and transport. They may persist, so record previous settings where possible and restore the intended configuration after testing.

## Game-facing library in 0.8.0

Use the named commands and built-in BLE telemetry described in [API.md](API.md). The [API test page](../examples/device-api.html) exercises those methods instead of raw lab sends. Firmware, battery, sleep and module text responses are parsed; recognized replies, framed echoes and short control bytes stay out of gameplay scans. Five-minute polling is opt-in. The lab remains available for research-only commands; do not mix its raw sender with library transactions on one connection. USB normal command capabilities remain false pending hardware testing.

## USB serial configuration

The manual's USB Cable as Virtual COM barcode is now available in scanner-setup.html under Set up USB virtual COM. It is the original embedded image from printed page 2 / PDF page 7; decoding returned `%#IFSNO$3`. Scan it, connect a USB data cable, and choose the resulting serial port. If only keyboard input is available, it is not yet a Web Serial port.

A source profile can select the wired adapter:

```js
profile.scanner.transport = 'serial';
profile.scanner.serialBaudRate = 19200; // example starting value; verify on hardware
```

An explicit positive baud rate is required for serial profiles. The reset documentation configures the scanner module to 19200, but that does not establish whether USB virtual COM uses or ignores the host baud setting. No exact rate is advertised as hardware-verified. Capture ordinary test QR values in the lab first, then choose a decoder based on the actual delimiter/format.

`createControllers()` and `createControllerKit()` choose `NetumSerialAdapter` from the profile. Sessions may mix BLE and serial scanner sources. Onboarding chooses a USB serial port button for wired sources; a game with a known configuration need not ask players which transport to use. The example page adds a physical USB serial option and an explicit baud field.

Game-facing `scan`, state, slot assignment and keyboard/pedal input remain unchanged. `getCapabilities().scanner.transport` identifies the selected path. The adapter copies received bytes, owns its stream locks and releases them on disconnect. Await serial `disconnectScanner()`, `destroy()` or `shutdown()` before reopening a port when deterministic cleanup is needed. Page teardown is best effort. USB port identity is not inferred from VID/PID; remembered BLE device IDs do not identify serial ports.

## References

- [NETUM manual directory](https://www.netum.net/pages/barcode-scanner-quick-start-guide)
- [NT-1228BL vendor-linked manual](https://cdn.shopify.com/s/files/1/2144/8019/files/NT-1228BL_Full_Manual_V2.27.pdf?v=1644137515)
- [Chrome Web Serial guide](https://developer.chrome.com/docs/capabilities/serial/)
- [Chrome Web Bluetooth guide](https://developer.chrome.com/docs/capabilities/bluetooth)
- `docs/NETUM_COMMANDS.md`: source paths and framing evidence.
