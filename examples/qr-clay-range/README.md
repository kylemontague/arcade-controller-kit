# QR Clay Range

An original browser game demonstrating Controller Kit 0.10.0. Game rules, perspective flight, synthesized audio and effects live in this example; device handling stays in the SDK. Original code/visuals are Apache-2.0; the bundled QR renderer retains its MIT notice.

## Run

Serve the controller-kit root with `python3 -m http.server 8000 --bind 127.0.0.1`, then open `http://localhost:8000/examples/qr-clay-range/`. No build step is needed. Physical BLE requires desktop Chrome/Edge over localhost or HTTPS. Disconnect the scanner from other diagnostic tabs first.

## Connect the right input mode

Physical BLE scanner + Space is the default. The page must connect its own scanner session; OS pairing alone is not enough. Choose BLE scanner + pedal when needed. Mouse demo is an explicit separate choice: it never receives physical scanner input. Its prominent mode badge and Set up real scanner button let a player return to hardware setup. Reports identify controllerMode and physicalScannerConnected, so simulated connection state cannot be mistaken for hardware evidence.

## Play

- Space, Pull or a synchronized pedal press launches a clay from the bottom launcher. It follows a receding arc towards the horizon while keeping its QR size fixed. QR symbols stay upright with quiet zones. At the cutoff the QR is removed, a tiny clay blip fades, and the opportunity is gone.
- Normal rounds contain **five clays**, with **15 / 10 / 5 shots** on Easy / Standard / Expert. Every accepted reading-start spends one shot, including unsuccessful attempts. Each hit earns 100 points. No mid-round reload or unlimited respawning.
- The round closes when all five launched clays settle and pending shots resolve, or ammunition is exhausted and pending shots resolve. The final funded shot can still hit when the ammo counter reaches zero. Unlaunched clays are not scored as hits. Active clays abandoned at ammunition exhaustion are counted separately as cancelled, rather than horizon escapes.
- Next round shows a fresh five-clay allowance and reloads ammunition. Previous round scores and a session total remain visible. The report retains up to 100 round summaries and 5000 events; the session total continues across history eviction.
- Practice has unlimited shots and launches, bounded to 12 simultaneous targets. Restart practice clears its targets. Choose stationary for a readability check; targets last 20 seconds. Moving flights have independent Gentle / Quick / Fast launch speeds and a separate 4 / 6 / 8 second cutoff (default 6). The initial launch/arc uses elapsed milliseconds; choosing a faster launch does not reduce that cutoff window.
- In demo mode click a clay to simulate a start + decoded scan through the real SDK. Click clear sky for an attempt without a decode. These are labelled simulation, not hardware evidence.

Target cards are responsive (up to 300px) and keep that size throughout a flight. Orange discs surround a square black-on-white QR with all four quiet-zone modules. QR dimensions and placement are snapped to whole device pixels per module, rather than continuously scaling a GIF. The top of the flight is kept within the range; only the brief launch entry may be clipped at the bottom. No visible labels are added. Stationary mode remains available as a hardware readability baseline.

## Compact target codes and motion

A target normally encodes only a 10-character uppercase alphanumeric token: an eight-character run ID plus a two-character target counter. The counter may grow during long practice; round, score and lifetime data stay in the registry. The prefix/separators and byte-mode encoding were unnecessary. The renderer now explicitly uses standard Version 1 QR (21×21 modules), alphanumeric mode and M error correction, with four-module quiet zones. The old default byte-mode payload produced a 25×25 grid. No error-correction downgrade or Micro QR compatibility assumption is used. This reduces density at the same physical size; minimum reliable reading distance still requires hardware testing. Reference: [DENSO WAVE version guide](https://www.qrcode.com/en/about/version.html).

Motion and expiry are separate. Launch speed sets a 1200 / 850 / 550ms near-flight time constant, with a brisk initial displacement, upward arc and falling approach to the horizon. A small continuing drift conveys distance. The path conveys recession; QR scale stays fixed for readability. The independent cutoff defaults to 6 seconds and still removes the code before the white disappearance blip. Stationary practice remains 20 seconds. Per-round run identity, active-token lookup and single-hit policy reject old/foreign codes; reports classify known game tokens through the registry rather than an obsolete CLAY prefix.

## Sounds and scanner policy

The webpage creates original shot, launcher, horizon-blip and clay-shatter effects with Web Audio. Audio unlocks from the Start gesture; Sound on/off controls webpage effects. No audio files or commercial assets are used. Shot sound is driven by scan-start, not only a successful decode. Shards break away from the actual QR location; expired clays blip out rather than shattering.

Quiet scanner mode is enabled by default and visible before setup. The first round sends three separate tested custom beep commands, later rounds two, spaced 260ms apart, at low volume. The game then calls `session.commands.setVolume({ slotId, volume: 'mute' })` before accepting play. It uses the existing serialized command channel and scoped slot. No guessed timed-beep encoding, `%ACKBEEP` commands, raw writes or firmware operations are used.

The SDK mute string `$BUZZ#0` is vendor-source documented and was transmitted in the user's earlier capture. A subsequent muted beep was not captured, so its **acoustic effect is not physically confirmed**. The new named mute option reproduces that exact frame and reports effectConfirmed=false. Silence during reads and audible cue patterns need the owner's hardware acceptance. Demo commands report simulated; they do not prove handset sound behaviour.

If sound setup fails, play does not silently assume success: retry or explicitly continue without quiet mode. A cancelled/failed cue attempts to remute the same connected source, stops future beeps, and logs its result. This is game-owned behaviour; merely importing/connecting the library still sends no setting commands.

Mute may persist after leaving. While connected, pause, open How to play and use Restore scanner sound to select medium. This is an explicit known setting, not restoration of an unread previous value. Turning off quiet mode at setup leaves handset settings unchanged. Leaving/teardown disconnects without power-off or an automatic volume write.

## Attempts and ammunition

`createScanAttempts(session, { timeoutMs: 3000 })` supplies starts and conservative association results. A funded start reserves one bullet. The game additionally consumes direct decoded scans against its latest pending, funded start when older missed attempts make SDK association ambiguous. That is an explicit game policy, not a claim to know the exact physical shot-to-scan association. The SDK helper itself is unchanged.

This prevents a miss followed by a quick valid scan from losing its hit. Each decoded value can spend the latest credit at most once; unknown/repeated codes do not award hits. A later unfunded trigger cannot borrow an earlier pending bullet. The final funded shot can still hit at zero remaining ammo, provided it has not been superseded by an unfunded pull. Expired, duplicate, timed-out and unfunded decodes cannot score. Old pending shots settle through the SDK helper; no bullets are refunded.

The HUD displays **QR decoded** on receipt of a normalized scan, independently of whether it earns a hit. This separates physical readability failures from scoring/credit issues. Exported reports include latest-start recovery events, while unrelated barcode values remain redacted. Pause freezes motion and cancels pending associations without restoring ammunition.

A reading start is not a universal physical trigger edge. Hardware onboarding opts into held/manual mode and validates starts for this connection. Automatic/host/continuous cycles must not be counted as physical shots. No release/end/failure packet, aim location or hardware-confirmed miss is invented. Escaped clays are lost opportunities. Hits/attempts describes the game's accepted funded observations.

## Files

- `range-model.js`: pure round quota, ammunition reservations, expiry, single-hit rules and perspective projection.
- `game.js`: normalized input/session setup, HUD, round progression, rendering, reports and lifecycle.
- `target-code.js`: fixed Version 1 / M alphanumeric renderer for short tokens.
- `sound.js`: original synthesized webpage effects.
- `scanner-audio.js`: cancellable round cue/mute policy through named SDK commands.
- `index.html` / `style.css`: fullscreen original range, launcher, discs and shard effects.

Use `npm test` from the project root. Unit/integration tests cover round limits, the final bullet, unassociated events, cutoff expiry, perspective floor, unlimited practice and cue cancellation/failure. Browser simulation verifies gameplay; physical moving-code/pedal play and audio need the user. Start with Stationary, then Gentle. Export session test report from How to play; non-game barcode values are redacted.
