# SPDX-License-Identifier: Apache-2.0
"""Render/verify setup codes, preserving Code 128 reader-programming (FNC3).
Build dependencies: Pillow and zxing-cpp. Use --check to verify existing files.
"""
from pathlib import Path
import argparse
import hashlib
import json
import zxingcpp
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('--check', action='store_true')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
count = 0
for folder in ['netum-nt1228bl', 'trigger-event']:
    base = root / 'assets' / folder
    manifest = json.loads((base / 'sources.json').read_text())
    for asset in manifest['assets']:
        payload = asset.get('payload') or asset['decodedPayloads'][0]
        reader_init = asset['readerInit']  # Required; never assume plain Code 128.
        if not args.check:
            barcode = zxingcpp.create_barcode(payload.encode('ascii'), zxingcpp.BarcodeFormat.Code128, reader_init=reader_init)
            image = Image.fromarray(zxingcpp.write_barcode_to_image(barcode, scale=5, add_quiet_zones=True))
            image.save(base / asset['file'])
        image = Image.open(base / asset['file']).convert('RGB')
        result = zxingcpp.read_barcode(image)
        assert result and result.bytes == payload.encode('ascii'), asset
        assert result.symbology_identifier == ']C0', asset
        assert bool((result.extra or {}).get('ReaderInit', False)) == reader_init, asset
        digest = hashlib.sha256((base / asset['file']).read_bytes()).hexdigest()
        if args.check:
            assert digest == asset['sha256'], asset
        else:
            asset['method'] = 'Fresh Code 128 rendering; command bytes and source ReaderInit/FNC3 preserved'
            asset['sha256'] = digest
            asset['verifiedReaderInit'] = reader_init
        count += 1
    if not args.check:
        manifest['rendering'] = 'Generated from functional values and reference reader-programming flags; no vendor image copies'
        (base / 'sources.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(f"{'Verified' if args.check else 'Generated and verified'} {count} barcodes: bytes, Code 128 and ReaderInit/FNC3.")
