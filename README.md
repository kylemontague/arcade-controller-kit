# Arcade Controller Kit

A JavaScript SDK for browser games played with barcode scanners, foot pedals and keyboards. Connect and configure controllers once, then subscribe to scans, reading starts and pedal changes from your game.

**0.10.0 · experimental API · Apache-2.0 · no runtime package dependencies**

The project includes a reusable SDK, optional guided setup, diagnostic tools and **QR Clay Range**, a playable example. It is ready to try in new games; hardware support is deliberately limited to the evidence described below. It has not been published to npm.

## Play online with GitHub Pages

The game and setup tools can run directly on GitHub Pages; players do not need a local server. This repository includes a tested-file staging script and a deployment workflow. After uploading, open **Settings → Pages → Build and deployment → Source → GitHub Actions**, then run **Deploy demos to GitHub Pages** from the Actions tab (or push to `main`).

GitHub shows the deployed site address in Pages settings. Append `examples/qr-clay-range/` to that address to open the game. For example, the URL pattern is:

```text
https://YOUR-ACCOUNT.github.io/YOUR-REPOSITORY/examples/qr-clay-range/
```

Replace both placeholders with your actual repository details; this is not a live demo link yet. Use **Mouse demo** without hardware, or connect the BLE scanner inside the hosted page. GitHub Pages serves the static files over HTTPS; physical BLE still requires a compatible desktop browser and a player-approved connection. Localhost permissions and saved profiles do not carry over to the hosted origin.

See [GitHub Pages setup](docs/GITHUB_SETUP.md#enable-the-hosted-demo) for deployment details. The localhost links below are specifically for local development.

## Try it locally

Download or clone this repository, open a terminal in its root, and run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [QR Clay Range](http://localhost:8000/examples/qr-clay-range/). Select **Mouse demo** to play without hardware, or use the default **BLE scanner + Space** to connect a physical scanner. OS pairing alone does not connect the game: complete setup inside the page. Close other scanner connections before switching between game and diagnostic pages.

Use desktop Chrome or Edge for the tested BLE workflow. Localhost is supported for development; deployed device pages need HTTPS. Open the served page, rather than double-clicking its HTML file. Keep the same hostname and port to retain local profiles and device permissions.

Other entry points:

| Page | Purpose |
| --- | --- |
| [Guided setup](http://localhost:8000/onboarding.html) | Connect scanners, verify input and assign player controls |
| [API demo](http://localhost:8000/examples/api-demo.html) | Try game-facing input with simulated devices |
| [Device API test](http://localhost:8000/examples/device-api.html) | Exercise commands, battery and firmware through the SDK |
| [Diagnostics](http://localhost:8000/) | Inspect raw device input and mappings |
| [Scanner setup codes](http://localhost:8000/scanner-setup.html) | Model-specific setup and ordered reset barcodes |
| [Trigger test](http://localhost:8000/trigger-test.html) | Capture reading-start evidence |

These links work while the local server is running. No build or dependency install is needed to serve the examples. For development checks, use Node.js 22 or newer and run `npm test`.

## Add it to your game

Choose either distribution method:

- **Copy the repository** into your project's static files, for example `controller-kit/`, keeping its directory structure. Import `./controller-kit/sdk/index.js`; optional setup is `./controller-kit/onboarding.js`.
- **Install the package archive** built from this repository. Run `npm pack` here, then `npm install /path/to/arcade-controller-kit-0.10.0.tgz` in your game. Import from `arcade-controller-kit` and `arcade-controller-kit/onboarding` using a browser bundler.

The package is intentionally marked `private: true` to prevent accidental npm publication. It can still be packed and installed locally. Do not run `npm install arcade-controller-kit` expecting this version to be on the public registry.

The optional setup UI needs its bundled `assets/`, `vendor/` and module-relative files. Keep them together when copying, or configure your bundler to preserve `import.meta.url` asset references. The core SDK can be used independently of the setup UI.

### Smallest example: simulated scans

```js
import { createControllerKit } from './controller-kit/sdk/index.js';

const controls = createControllerKit({
  simulation: true,
  delivery: 'events',
  required: ['scanner'],
  optional: [],
});

controls.on('scan', ({ value }) => console.log('Decoded target:', value));
await controls.connectScanner();
controls.resume();
controls.simulation.scan('TARGET1');

// On scene teardown:
controls.destroy();
```

For physical hardware, start with the complete [game integration guide](docs/GETTING_STARTED.md). It shows setup handoff, player routing, input events, commands, telemetry and cleanup. The [API reference](docs/API.md) describes the exported methods and TypeScript declarations.

## What the game receives

| API | Meaning |
| --- | --- |
| `on('scan', ...)` | A decoded barcode value accepted by the configured filters |
| `on('scanstart', ...)` | A scanner reading cycle began, including cycles without a decode |
| `on('pedalchange', ...)` | Normalized pedal/keyboard press state |
| `on('battery', ...)`, `on('firmware', ...)` | Parsed telemetry updates |
| `commands` | Named beep, volume, scan-mode, timed-scan, query and power-off operations |
| `readFrame()` | An alternative to scan listeners for game loops |

Use a single kit for one controller or a session for player slots. Session gameplay events include `sourceId` and `slotId`; only assigned sources reach them. Games own scoring, ammunition, target validity, cover rules and player identities. An optional cover-shooter helper provides gating without changing the underlying input stream.

`scanstart` is **a reading-cycle event**, not a universal physical trigger-down signal. No trigger-release or explicit decode-failure packet has been established. `createScanAttempts()` offers optional time-window associations and reports ambiguity; a timeout is not a hardware-confirmed miss. See [scan events](docs/SCAN_EVENTS.md).

## Hardware and verification status

| Device / feature | Evidence and limits |
| --- | --- |
| NETUM NT-1228BL over BLE | Tested on one C212 unit: FFF0 discovery, FFF1 notifications, FFF2 writes and CR-terminated ASCII scans |
| BLE commands and telemetry | User-tested battery/firmware reads, low/medium/high volume, mode changes, timed scanning and power-off; five-minute battery polling passed |
| Manual reading starts | Captured on successful and unsuccessful reads after enabling reporting; requires the appropriate setup mode |
| PCsensor FS2007U1SW pedal | Tested using ElfKey double-trigger: B on press, V on release; configurable in the SDK |
| Multiple players | Implemented and software-tested; two physical scanners together remain unverified |
| USB virtual COM | Web Serial adapter and setup choice implemented; physical serial command acceptance remains unverified |
| Simulation | Included for tests and demos; never evidence of physical hardware behavior |

Mute and patterned round cues still need explicit acoustic acceptance. Browser keyboard events cannot distinguish two physical pedals with identical mappings: configure distinct keys per player. Other scanner models and firmware variants need their own verification. See the [chronological hardware record](docs/HARDWARE_TESTING.md) and [command evidence](docs/NETUM_COMMANDS.md).

Guided setup can remember a browser-scoped BLE ID, firmware and mappings locally. Returning controllers still receive a live functional check. This is not a MAC address, hardware serial number or portable browser permission. See [reconnect and memory](docs/RECONNECT_AND_MEMORY.md).

## Documentation

- [Build your first game integration](docs/GETTING_STARTED.md)
- [Public API reference](docs/API.md)
- [Guided onboarding](docs/ONBOARDING.md)
- [Multiple controllers and player slots](docs/MULTIPLAYER.md)
- [Reading starts and attempt association](docs/SCAN_EVENTS.md)
- [Commands and transport details](docs/TRANSPORTS_AND_COMMAND_LAB.md)
- [QR Clay Range guide](examples/qr-clay-range/README.md)
- [Contributing](CONTRIBUTING.md) and [changelog](CHANGELOG.md)
- [Create your GitHub repository](docs/GITHUB_SETUP.md)

## Repository layout

```text
sdk/                         UI-independent controller library and declarations
onboarding.js                Optional guided setup and live-session handoff
setup.js                     Optional profile editor
examples/qr-clay-range/       Playable scanner/pedal game
examples/                    API and device integration examples
docs/                        API, setup, protocol evidence and hardware limits
assets/                      Project-generated scanner setup barcodes
vendor/                      MIT QR renderer and its license
tests/                       Automated tests and extracted protocol fixtures
.github/                     Test workflow and issue/PR templates
```

## License

Original code and documentation use [Apache License 2.0](LICENSE). The bundled QR renderer retains its MIT license. Setup barcodes are project-generated renderings of functional command values; no vendor manual artwork, Android SDK libraries or firmware is bundled. Keep [NOTICE](NOTICE) and [third-party notices](THIRD_PARTY_NOTICES.md) with distributions. Product names identify compatibility and do not imply endorsement.
