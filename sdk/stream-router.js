// SPDX-License-Identifier: Apache-2.0
const readingStart = [5, 246, 0, 0, 2, 255, 3];
/** Separates validated command frames and the captured SSI reading-start event. */
export function createNetumStreamRouter({
  onData,
  onFrame,
  onScanStart = () => {},
  onError = () => {},
}) {
  let buffer = [];
  const plain = (packet, count) => {
    const bytes = Uint8Array.from(buffer.splice(0, count));
    onData({ ...packet, bytes, text: new TextDecoder().decode(bytes) });
  };
  return {
    reset() {
      buffer = [];
    },
    push(packet) {
      buffer.push(...packet.bytes);
      while (buffer.length) {
        const start = buffer.findIndex((b) => b === 2 || b === 5);
        if (start < 0) {
          plain(packet, buffer.length);
          return;
        }
        if (start > 0) {
          plain(packet, start);
          continue;
        }
        if (buffer[0] === 5) {
          const matching = readingStart
            .slice(0, Math.min(buffer.length, 7))
            .every((b, i) => b === buffer[i]);
          if (!matching) {
            plain(packet, 1);
            continue;
          }
          if (buffer.length < 7) return;
          const bytes = Uint8Array.from(buffer.splice(0, 7));
          onScanStart({...packet, bytes, text: new TextDecoder().decode(bytes)});
          continue;
        }
        if (buffer.length < 3) return;
        if (buffer[2] !== 10) {
          plain(packet, 1);
          continue;
        }
        const length = buffer[1] + 2;
        if (length < 6) {
          buffer.shift();
          onError({
            code: "invalid-command-frame",
            message: "Invalid NETUM frame length",
          });
          continue;
        }
        if (buffer.length < length) return;
        const bytes = Uint8Array.from(buffer.splice(0, length));
        let sum = 0;
        for (let i = 1; i < length - 3; i++) sum += bytes[i] * (length - 3 - i);
        if (
          bytes[length - 1] === 3 &&
          ((sum + (bytes[length - 3] << 8) + bytes[length - 2]) & 65535) === 0
        )
          onFrame({ ...packet, bytes, text: new TextDecoder().decode(bytes), payload: bytes.slice(3, -3) });
        else
          onError({
            code: "invalid-command-frame",
            message:
              "NETUM frame checksum/end marker failed; candidate discarded",
          });
      }
    },
  };
}
