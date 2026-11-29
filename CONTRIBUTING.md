# Contributing

Use Node.js 22 or newer. Run `npm test`, then serve the folder locally and check diagnostics and `examples/api-demo.html` in a browser.

Keep game rules out of `sdk/`. Device adapters report inputs, profiles describe mappings, and games interpret them. Setup UI must remain optional. Existing device profiles should continue to validate unless a version migration is deliberately introduced.

For a new adapter, document what was observed on hardware, its connection/lifecycle behavior, and the inputs that cannot be detected. Add deterministic tests for disconnects, focus changes, duplicate signals and cleanup. Never infer a trigger event from a successful scan without device evidence.

For a framing change, capture representative packets and test fragmented messages, several messages per packet, malformed data and reconnect/reset boundaries. Avoid committing personal barcodes or hardware identifiers. Label simulated fixtures as simulated.

Before adding hardware setting writes, supply model-specific protocol evidence and tests. Preserve all-device BLE discovery as a fallback. Configuration barcode assets must keep original provenance and documented order.

Original project contributions use Apache License 2.0. Retain third-party licence notices. Generate setup barcodes from documented command values rather than copying vendor artwork. Keep command provenance, decoded-payload checks and hardware-test status.
