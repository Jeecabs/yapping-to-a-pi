// What the strings sound like, and a mouth made of two filters and a buzz.

import { clamp, noiseBuffer } from "./listen.js";

/** Notes that get along with each other, from the bottom of the page to the top. */
const SCALE = [98, 110, 130.8, 146.8, 164.8, 196, 220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3];

export function buildVoice({ context, out }) {
  const noise = noiseBuffer(context, 1);
  const now = () => context.currentTime;

  // A voice box: a low buzz, and the two resonances that make a vowel.
  const buzz = new OscillatorNode(context, { type: "sawtooth", frequency: 118 });
  const throat = new GainNode(context, { gain: 0 });
  buzz.connect(throat);
  const vowels = [[420, 0.5], [1100, 0.34]].map(([frequency, gain]) => {
    const filter = new BiquadFilterNode(context, { type: "bandpass", frequency, Q: 7 });
    throat.connect(filter).connect(new GainNode(context, { gain })).connect(out);
    return filter;
  });
  buzz.start();

  function pluck({ at = 0.5, force = 0.5 } = {}) {
    const frequency = SCALE[clamp(Math.floor((1 - at) * SCALE.length), 0, SCALE.length - 1)];
    const gain = new GainNode(context, { gain: 0 });
    const tone = new BiquadFilterNode(context, { type: "lowpass", frequency: 2600, Q: 0.6 });
    gain.gain.setValueAtTime(0, now());
    gain.gain.linearRampToValueAtTime(0.13 * force, now() + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0005, now() + 0.9);
    tone.frequency.setTargetAtTime(380, now(), 0.12);
    for (const [type, detune] of [["triangle", 0], ["sawtooth", 5]]) {
      const string = new OscillatorNode(context, { type, frequency, detune });
      string.connect(tone);
      string.start();
      string.stop(now() + 1);
    }
    tone.connect(gain).connect(out);
  }

  /** Air moving across the strings, up or down. */
  function brush({ from, to, seconds, loud }) {
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    const filter = new BiquadFilterNode(context, { type: "bandpass", frequency: from, Q: 1.6 });
    const gain = new GainNode(context, { gain: 0 });
    filter.frequency.exponentialRampToValueAtTime(to, now() + seconds);
    gain.gain.linearRampToValueAtTime(loud, now() + seconds * 0.25);
    gain.gain.linearRampToValueAtTime(0, now() + seconds);
    source.connect(filter).connect(gain).connect(out);
    source.start();
    source.stop(now() + seconds + 0.05);
  }

  return {
    pluck,
    mouth({ level, open, wide }) {
      const time = now();
      throat.gain.setTargetAtTime(level * 0.42, time, 0.018);
      buzz.frequency.setTargetAtTime(104 + level * 34, time, 0.05);
      vowels[0].frequency.setTargetAtTime(280 + open * 560, time, 0.02);
      vowels[1].frequency.setTargetAtTime(700 + (wide - 0.6) * 2300, time, 0.02);
    },
    snap() {
      brush({ from: 2400, to: 240, seconds: 0.13, loud: 0.3 });
      [0.86, 0.6, 0.34].forEach((at, i) => setTimeout(() => pluck({ at, force: 0.75 }), i * 26));
    },
    comb() { brush({ from: 500, to: 4200, seconds: 0.95, loud: 0.12 }); },
    tangle() { brush({ from: 3600, to: 420, seconds: 0.7, loud: 0.1 }); },
  };
}
