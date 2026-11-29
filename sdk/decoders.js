// SPDX-License-Identifier: Apache-2.0
/** Opt-in framing for scanners whose text delimiter has been independently verified. */
export function createDelimitedDecoder({
  delimiter = "\r\n",
  maxBufferLength = 4096,
} = {}) {
  if (
    typeof delimiter !== "string" ||
    !delimiter.length ||
    !Number.isInteger(maxBufferLength) ||
    maxBufferLength < delimiter.length
  )
    throw new Error("Invalid delimiter decoder options");
  let decoder = new TextDecoder("utf-8", { fatal: true }),
    buffer = "";
  const reset = () => {
    buffer = "";
    decoder = new TextDecoder("utf-8", { fatal: true });
  };
  return {
    reset,
    push({ bytes }) {
      try {
        buffer += decoder.decode(bytes, { stream: true });
        const frames = [];
        let end;
        while ((end = buffer.indexOf(delimiter)) !== -1) {
          if (end > maxBufferLength)
            throw new Error("Scanner frame exceeds configured limit");
          const value = buffer.slice(0, end);
          buffer = buffer.slice(end + delimiter.length);
          if (value) frames.push(value);
        }
        if (buffer.length > maxBufferLength)
          throw new Error("Scanner frame exceeds configured limit");
        return frames;
      } catch (error) {
        reset();
        throw error;
      }
    },
  };
}
