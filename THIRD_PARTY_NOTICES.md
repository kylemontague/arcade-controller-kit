# Licence scope and third-party material

Original project code and documentation are licensed under **Apache License 2.0**. See LICENSE and NOTICE. Third-party components retain their own terms.

## QR renderer — MIT

The optional onboarding/join/test pages use qrcode-generator 2.0.4 by Kazuhiko Arase, included as vendor/qrcode.mjs. Its source copyright header and complete MIT notice are retained in vendor/qrcode-generator-LICENSE.txt. This component stays MIT-licensed; it is not relicensed as Apache-2.0. MIT/X11 is on the Apache Software Foundation's compatible Category A list: https://www.apache.org/legal/resolved.html#category-a.

The core SDK has no runtime package dependencies and does not import the QR renderer. The earlier 0.8.1 core-library tarball excludes this optional renderer and UI. The 0.9.0 package includes the optional UI, renderer and MIT notice; the runtime SDK still does not import them.

## Project-generated scanner setup barcodes

The images in assets/netum-nt1228bl/ are newly generated Code 128 renderings of functional command values, not copies or edits of NETUM's manual images. Their decoded bytes and standard symbology match the reference barcodes. Source pages, reference-image hashes (metadata only), generated-image hashes and payloads are recorded in sources.json. Rebuild using scripts/generate-setup-barcodes.py with Pillow and zxing-cpp as build tools; neither tool is bundled or required at runtime.

The [vendor-linked manual](https://cdn.shopify.com/s/files/1/2144/8019/files/NT-1228BL_Full_Manual_V2.27.pdf?v=1644137515) and [official manual directory](https://www.netum.net/pages/barcode-scanner-quick-start-guide) are linked only as references. No PDF artwork, copied manual prose or vendor logos are bundled. Functional command values are retained for interoperability; this notice does not grant rights to vendor manuals, software, trademarks or patents.

Software decoding verifies the generated barcode payloads. The user confirmed that the generated setup barcodes rendered and scanned successfully. This is evidence for the tested unit, not every model or firmware variant.

## SDK protocol research and names

BLE constants and protocol findings were inspected in the user-supplied NETUM Android SDK and device captures. No Android source files, compiled libraries or vendor firmware are bundled.

PCsensor, NETUM, ElfKey, Duck Hunt and Time Crisis identify products of their respective owners. Integration examples contain no commercial game code or assets and do not imply vendor endorsement.

## Trigger-event research barcode references

assets/trigger-event/ contains freshly rendered Code 128 event-only enable/disable images, with decoded values and hashes in its sources.json. NETUM's M-212 applicability article includes NT-1228BL; exact settings were decoded from the shared module-212 image references linked by the M5 system-settings documentation. Only functional values and provenance metadata are retained; the reference artwork is not bundled. Later captures established reading-start BLE forwarding on the tested unit with reporting enabled; see docs/TRIGGER_EVENT_FINDINGS.md and docs/HARDWARE_TESTING.md. The disable path remains uncertain.

Generated setup codes preserve the reference Code 128 ReaderInit/FNC3 programming flag where present, as well as the decoded command bytes. This flag is functional barcode metadata; it is not copied vendor artwork. The first generated revision omitted it on engine settings; those images have been replaced and do not establish physical setup acceptance.
