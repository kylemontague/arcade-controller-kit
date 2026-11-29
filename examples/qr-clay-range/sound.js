// SPDX-License-Identifier: Apache-2.0
// Original synthesized effects; no downloaded audio or game assets.
export function createRangeSound() {
  let context = null,
    enabled = true,
    noise = null;
  async function unlock() {
    if (!enabled) return;
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return;
    context ??= new Audio();
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
    }
    if (context.state === "suspended") await context.resume();
  }
  function hiss(delay, duration, volume, cutoff, filterType = "lowpass") {
    if (!enabled || context?.state !== "running") return;
    const source = context.createBufferSource(),
      filter = context.createBiquadFilter(),
      gain = context.createGain();
    source.buffer = noise;
    filter.type = filterType;
    filter.frequency.value = cutoff;
    const when = context.currentTime + delay;
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(volume, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    source.connect(filter).connect(gain).connect(context.destination);
    source.start(when);
    source.stop(when + duration + 0.02);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }
  function tone(frequency, delay = 0, duration = 0.09, volume = 0.08) {
    if (!enabled || context?.state !== "running") return;
    const oscillator = context.createOscillator(),
      gain = context.createGain(),
      when = context.currentTime + delay;
    oscillator.frequency.setValueAtTime(frequency, when);
    oscillator.frequency.exponentialRampToValueAtTime(
      frequency * 0.65,
      when + duration,
    );
    gain.gain.setValueAtTime(volume, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(when);
    oscillator.stop(when + duration);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }
  return {
    unlock,
    setEnabled(value) {
      enabled = Boolean(value);
    },
    shot() {
      hiss(0, 0.18, 0.45, 1600);
      tone(135, 0, 0.12, 0.15);
    },
    shatter() {
      hiss(0, 0.11, 0.26, 2200, "highpass");
      for (let i = 0; i < 5; i++) {
        hiss(0.035 + i * 0.034, 0.09, 0.12 / (i + 1), 2800, "highpass");
        tone(1800 + i * 370, i * 0.027, 0.065, 0.035);
      }
    },
    launch() {
      hiss(0, 0.12, 0.09, 700);
      tone(280, 0, 0.06, 0.045);
    },
    escape() {
      // A short falling blip, distinct from the shot and cracking hit.
      tone(950, 0, 0.12, 0.055);
      tone(460, 0.055, 0.13, 0.035);
      hiss(0, 0.14, 0.035, 2400, "highpass");
    },
    cue() {
      tone(800);
      tone(1000, 0.22);
    },
    async destroy() {
      if (context) await context.close();
      context = null;
      noise = null;
    },
  };
}
