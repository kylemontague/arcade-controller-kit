// SPDX-License-Identifier: Apache-2.0
// Presentation only: a key stream cannot establish physical USB presence.
export function describePedal({ state, paused, simulated, lastInput } = {}) {
  if (!state) return { label: "Not started", hint: "Create a session first." };
  if (state.destroyed)
    return { label: "Stopped", hint: "Create a new session to listen again." };
  if (paused || state.paused)
    return {
      label: "Paused — not listening",
      hint: "Keep this page focused and click Resume & listen for pedal.",
    };
  if (!state.pedal.ready)
    return {
      label: "Listening — waiting for release",
      hint: "Press and release the pedal once to synchronize. Then test another press/release.",
    };
  return {
    label: state.pedal.pressed ? "PRESSED" : "RELEASED",
    hint: simulated
      ? "Simulated input only. Use physical mode for your USB pedal."
      : `Key input synchronized${lastInput ? ` · last: ${lastInput.code} ${lastInput.edge}` : ""}. This does not prove USB presence.`,
  };
}
export function normalizePedalKeyCode(value) {
  const code=value.trim();
  if(/^[a-z]$/i.test(code))return 'Key'+code.toUpperCase();
  if(/^[0-9]$/.test(code))return 'Digit'+code;
  return code;
}
