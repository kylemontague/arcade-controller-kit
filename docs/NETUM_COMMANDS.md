# NETUM feedback and power command evidence

Status in 0.8.0: the tested BLE commands are integrated into the game-facing library. Named commands, parsed query readers, feedback aliases and opt-in polling are implemented. See API.md for current calls and HARDWARE_TESTING.md for per-command evidence. Untested USB and remaining research commands are separate capabilities.

## Evidence inspected

The user supplied the `netum-developBLE/` SDK directory. Relevant files are relative to its `device/src/main/java/com/netum/device/` directory:

| Evidence | Finding |
| --- | --- |
| `instruction/Scanner.java:67` | `$POWER#OFF`, labeled immediate power-off |
| `instruction/Scanner.java:63,71–99` | `$RF#ST` reads the sleep setting; `$RF#ST02` configures one minute; `$RF#ST00` disables sleep |
| `instruction/ScannerUtil.java:77–85` | Custom beep uses `$BUZZ#B`, then one byte equal to level + 0x30; documented levels 0–26 |
| `instruction/ScannerUtil.java:98–122` | Timed beep/vibration builder; time/type/frequency encoded into a textual command |
| `instruction/ScannerUtil.java:125–162` | Command framing and weighted checksum |
| `BLEManager.ScannerCommand()` | Sends scanner command bytes to FFF2 under FFF0 |
| `SPPManager.ScannerCommand()` and `bluetooth/SppBluetooth.write()` | Forward supplied bytes through Android Bluetooth Classic RFCOMM output stream |

The vendor-linked [NT-1228BL manual](https://cdn.shopify.com/s/files/1/2144/8019/files/NT-1228BL_Full_Manual_V2.27.pdf?v=1644137515), printed page 8 / PDF page 13, also contains power-off and idle-timeout barcodes. Decoding the original embedded power-off barcode returned `$POWER#OFF`, agreeing with the SDK. This confirms the command text, not remote transport behavior or an acknowledgement protocol.

An idle-timeout setting changes subsequent inactivity behavior; it is not an immediate sleep request. No separate immediate sleep command or remote wake command was established. Do not alias all power operations to `sleep()`.

## Framing reference

`frameNetumAscii(text)` is a pure offline helper. It does not connect to hardware or send bytes. It follows the SDK's printable-ASCII case:

`02 | payload length + 4 | 0A | ASCII payload | checksum high | checksum low | 03`

The checksum is the 16-bit negative weighted sum of the length, 0A and payload bytes, with descending weights. `NETUM_COMMAND_EVIDENCE` records researched command strings and explicitly marks hardware verification false.

The timed-beep builder has encoding details requiring validation; the library does not guess an identification tone pattern for the real scanner. A browser GATT write completing would only confirm transport completion, not prove that the scanner beeped, slept or powered off.

## Public API behavior in 0.8.0

`controls.commands` provides beep, volume, scan-mode, temporary scan and power-off methods, plus parsed battery/firmware/sleep/module reads. Sessions add slot targeting. `feedback.beep()` / `powerOff()` now delegate to those commands on BLE. Simulation reports simulated results; USB normal command support remains false. `sleep` is not an immediate power operation and remains unavailable.

No automatic writes occur on import, connection, enrollment or ordinary destroy. Telemetry is opt-in; settings and power-off are explicit. The built-in channel serializes requests, rejects stale queued operations across reconnect and separates recognized replies from barcode input. After a timeout or bad query reply, reconnect before another command. No generic acknowledgement meaning is assigned to the short replies; mutations report transport-written, not physically confirmed. See API.md for reserved prefixes and protocol ambiguity.

USB serial support is not established by the Android SPP code. SPP here is Bluetooth Classic RFCOMM, not USB serial. The old standalone Studio offers manual serial writes; version 0.6 adds a Web Serial adapter; command acceptance and framing on USB still need testing. Baud, command framing and response behavior need device-specific validation.

Shutdown belongs in an explicit awaited Quit flow. Browser page teardown is not a reliable place to finish asynchronous hardware commands. Battery pedals cannot be powered off through their ordinary keyboard input channel.

The raw-adapter `testBeep({allowUnverified:true})` experiment sends the source-documented beep frame only when explicitly invoked. It is not called by connection, pairing, normal feedback or destruction. See TRANSPORTS_AND_COMMAND_LAB.md.


## Hardware update — 28 November 2026

The custom-beep level-1 experiment produced an audible beep according to the user and returned an exact echo of the transmitted frame on FFF1. See HARDWARE_TESTING.md and tests/fixtures/netum-c212-beep.json. This verifies the exact experiment on this unit over BLE; it does not establish support for every SDK command or USB transport. The kit now separates checksum-validated command frames from barcode data. Production feedback still needs response/timeout semantics and broader hardware tests.

## Scan mode and telemetry limits

Scanner.java defines firmware `$SW#VER`, battery `%BAT_VOL#`, module identity `%MODULESN#`, and interface `%#IFSNO$` queries. It defines `%SCMD#00#` / `01` / `02` / `03` setters (key-held, continuous, pulse, host) and `%SCANTM#1#` through `%SCANTM#7#` temporary scan windows. No supported scan-mode getter was located. The manual’s auto-sense code is an engine setting, not a verified remote command. The library now parses the captured responses and supports opt-in five-minute polling. Live polling while scanning remains an integration check.

The second command capture records CR-terminated firmware/battery text, repeated beep echoes, volume-setting responses `0B 0B`, mode-setting responses `0D 0B`, and explicit power-off with a physical observation. The SDK custom-beep 0–26 argument is retained for research but is not a volume control: use the distinct `$BUZZ#1`, `$BUZZ#2`, `$BUZZ#3` High/Medium/Low settings. No universal acknowledgement interpretation is inferred from these short responses.
