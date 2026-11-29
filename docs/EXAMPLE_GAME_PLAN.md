# Example game plan — QR Clay Range

Implemented at examples/qr-clay-range/index.html. See the example README for current controls, architecture and limits. The original proposal and research history below are retained as context, not current release blockers.

## Gameplay

An original, very basic browser clay-target shooting example accompanies the library. Each launch creates a moving QR target with a varied trajectory. Players scan a target while it is active to hit it. Each discrete launch input creates another target, allowing multiple targets and a player-controlled pace.

- Scanner plus pedal: each synchronized pedal press edge launches one target. Release rearms; holding does not continuously launch.
- Scanner only: each Space press launches one target; keyboard auto-repeat does not create extra launches.
- Use one normalized launch path so keyboard fallback and a direct key handler cannot count the same input twice.
- Give each target a unique run/target value, award a hit once, ignore repeat scans of a hit target, and distinguish expired targets from active ones. Avoid reserved protocol/enrollment prefixes.
- Keep QR codes large, high-contrast and readable, with quiet zones. Configurable movement speed/lifetime can make physical scanning practical.
- Keep game logic, trajectories, scoring and rendering outside sdk/. Use library input, optional setup, profiles and connection cleanup rather than duplicating the device protocol.
- Include runnable web instructions and a small integration example suitable for the public project. Use original visuals and code; commercial game assets are not part of the plan.

## Current implementation

The implemented example counts scan-start events as attempts after verified manual-mode setup. It also supports no-hardware simulation, battery updates, stationary practice, three flight speeds, pause/resume and local report export. Game target rules remain outside the SDK. See [the example guide](../examples/qr-clay-range/README.md) and [current event documentation](SCAN_EVENTS.md). The 0.9.1 update adds perspective flights, five-clay limited-ammunition rounds, unlimited practice, original shooting/shatter audio and explicit cue/mute policy. Browser simulation and all 86 automated tests pass; physical moving-QR play and handset audio remain acceptance checks.

## Historical metrics proposal (before scan-start verification)

Record launches, targets hit, targets escaped, active targets and time from launch to successful scan. Target success rate is hits / launched targets. This is not shooting accuracy (hits / physical trigger pulls). The SDK currently cannot count unsuccessful physical trigger pulls.

## Historical physical trigger research

Current captures demonstrate successful decodes and device command responses, not isolated physical trigger-down/up events. The game must not infer missed shots from silence, target expiry, a software scan command or a successful decode. Existing triggerPress, triggerRelease and missedShots capabilities stay false.

New vendor lead: [How to set trigger reading event — M-212 Type](https://support.netum.net/hc/en-us/articles/51810189406363-How-to-set-trigger-reading-event-M-212-Type), updated 18 June 2026, explicitly lists NT-1228BL. It describes scan-engine reading events through instructions or GPIO, and separate disable/event/pin/both configuration barcodes. This is not proof that the NT212 module's event output is forwarded by the scanner's BLE bridge. GPIO reporting alone is not accessible through the current browser BLE connection.

Next investigation: establish the exact event-enable and disable values from vendor configuration references, then make an explicit, reversible lab test. Record raw BLE bytes for five deliberate unsuccessful trigger cycles with no barcode visible, compare successful scans and press/hold/release timing, then compare manual/continuous/software-trigger behavior. Keep normal telemetry off during the capture to avoid confusing query replies with events. Restore the documented previous/default event setting afterward. No guessed remote writes, GPIO changes, firmware flashing or automatic setup changes are authorized by this note.

If events appear, first identify whether they mean physical button edges, reading-cycle start/end or decode success/failure. Expose only the verified meaning; a reading-cycle event is not automatically triggerPress. If no BLE event appears, the unresolved possibilities include module event forwarding/transport limitations; do not conclude the device has no event feature solely from an empty capture.

## Test page now available

Open trigger-test.html for the guided comparison. It uses the raw BLE adapter, with no telemetry or outgoing Bluetooth commands, and retains all notification bytes. The only setting changes are barcode scans performed by the user. Event-only enable 3030A31 and disable 3030A30 were decoded from shared module-212 references and freshly rendered; GPIO/both settings are excluded. The configuration source is the M5 module-212 manual, paired with NETUM's M-212 applicability article explicitly listing NT-1228BL. This is family-level documentation, not proof of BLE forwarding on this unit.

Compare timed quiet/tap/hold/success phases with events off and on, then disable again and compare empty pulls. Exports include raw byte arrays/hex/text, notification timestamps, phase boundaries and zero-packet phase summaries, skipped steps, user notes and user-reported setting changes. Marker clicks are not physical trigger telemetry. Empty-pull phases hide all codes. Ordinary success phases show only TRIGTEST:SUCCESS. Unknown packets remain uninterpreted and do not change runtime trigger capability flags.

### First event test result and required repeat

The first off/on capture produced zero packets on empty pulls, but the generated parameter barcodes lacked the reference Code 128 FNC3/ReaderInit flag and were returned as ordinary text. It is therefore inconclusive, not proof the event setting or BLE forwarding is unsupported. Corrected renderings preserve the flag and require a repeat using trigger-test report v2.

### Corrected event test: positive BLE result

The second test confirms scan-start packets for unsuccessful manual pulls. See TRIGGER_EVENT_FINDINGS.md. This makes attempt counting feasible in a verified manual mode, but physical release/end-of-scan and explicit failure remain unobserved. Runtime binary demultiplexing and event/hit correlation must be implemented before the game advertises shooting accuracy. Cleanup also needs verification because the attempted disable did not stop packets.
