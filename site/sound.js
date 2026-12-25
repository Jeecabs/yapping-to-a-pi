// What a one-bit computer sounds like: square waves, clicks and a bit of hiss.

import { clamp, noiseBuffer } from "./listen.js";

/** Notes for each vowel, so words come out as little tunes. */
const NOTES = { a: 220, e: 330, i: 440, o: 196, u: 165, y: 392 };

export function buildMachine({ context, out }) {
  const noise = noiseBuffer(context, 1);
  const now = () => context.currentTime;

  function beep({ from, to = from, seconds, loud = 0.05, delay = 0, type = "square" }) {
    const at = now() + delay;
    const tone = new OscillatorNode(context, { type, frequency: from });
    const gain = new GainNode(context, { gain: 0 });
    tone.frequency.setValueAtTime(from, at);
    tone.frequency.exponentialRampToValueAtTime(to, at + seconds);
    gain.gain.setValueAtTime(loud, at);
    gain.gain.setValueAtTime(loud, at + seconds * 0.7);
    gain.gain.linearRampToValueAtTime(0, at + seconds);
    tone.connect(gain).connect(out);
    tone.start(at);
    tone.stop(at + seconds + 0.02);
  }

  function hiss({ seconds, loud = 0.2, delay = 0, tone = 2400, sharp = 0.8, type = "bandpass" }) {
    const at = now() + delay;
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    const filter = new BiquadFilterNode(context, { type, frequency: tone, Q: sharp });
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(loud, at);
    gain.gain.exponentialRampToValueAtTime(0.0004, at + seconds);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random() * 0.8);
    source.stop(at + seconds + 0.02);
  }

  // Always there, very quietly: the room the page is in, and a bit of hiss when it's a mess.
  const loop = ({ type, frequency, Q = 0.7 }) => {
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    const filter = new BiquadFilterNode(context, { type, frequency, Q });
    const gain = new GainNode(context, { gain: 0 });
    source.connect(filter).connect(gain).connect(out);
    source.start();
    return gain.gain;
  };
  const air = loop({ type: "lowpass", frequency: 220 });
  const still = loop({ type: "highpass", frequency: 3000 });
  const inside = loop({ type: "bandpass", frequency: 640, Q: 1.4 });

  return {
    hum({ t, door, mess }) {
      air.setTargetAtTime(0.05, now(), 0.4);
      still.setTargetAtTime(mess * 0.035, now(), 0.06);
      const near = clamp(1 - Math.abs(t - 5.2) * 2.2);
      inside.setTargetAtTime(near * (0.01 + door * 0.16), now(), 0.04);
    },
    babble({ word }) {
      const vowels = [...word.toLowerCase()].filter((letter) => NOTES[letter]).slice(0, 3);
      vowels.forEach((letter, i) => beep({ from: NOTES[letter] * 0.94, to: NOTES[letter] * 1.05, seconds: 0.07, delay: i * 0.085, loud: 0.045 }));
      hiss({ seconds: 0.03, loud: 0.06, tone: 4200 });
    },
    down() { hiss({ seconds: 0.05, loud: 0.5, tone: 900 }); beep({ from: 180, to: 90, seconds: 0.06, loud: 0.08 }); },
    up() { hiss({ seconds: 0.04, loud: 0.35, tone: 1700 }); beep({ from: 520, seconds: 0.05, loud: 0.04, delay: 0.03 }); beep({ from: 780, seconds: 0.08, loud: 0.04, delay: 0.09 }); },
    land() { for (let i = 0; i < 7; i++) beep({ from: 130 + i * 24, to: 60, seconds: 0.09, loud: 0.05, delay: 0.1 + i * 0.05, type: "triangle" }); },
    open() { [0, 1, 2, 3].forEach((i) => beep({ from: 300 * 1.25 ** i, seconds: 0.022, loud: 0.03, delay: i * 0.045 })); },
    print() { for (let i = 0; i < 18; i++) hiss({ seconds: 0.035, loud: 0.12, tone: 1500 + (i % 3) * 600, delay: i * 0.058, sharp: 3 }); },
    click() { hiss({ seconds: 0.03, loud: 0.5, tone: 2600 }); beep({ from: 660, seconds: 0.04, loud: 0.04 }); },
    stomp({ isOn }) {
      hiss({ seconds: 0.07, loud: 0.7, tone: 420 });
      beep({ from: isOn ? 330 : 440, to: isOn ? 660 : 165, seconds: 0.12, loud: 0.05, delay: 0.03 });
    },
    disk() {
      hiss({ seconds: 0.09, loud: 0.7, tone: 520, delay: 0.12 });
      for (let i = 0; i < 9; i++) beep({ from: 92 + (i % 2) * 22, seconds: 0.035, loud: 0.06, delay: 0.34 + i * 0.07 });
    },
  };
}
