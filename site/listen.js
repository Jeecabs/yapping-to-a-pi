// The app, acted out in the browser.
//
// Hold a key, talk, let go. The gesture follows the real one: a hold starts
// after 220 ms, a shorter press is a tap, esc cancels, and every key can be
// changed. The words are samples. Nothing here opens a microphone or makes a
// network request.

function invariant(condition, message) {
  if (!condition) throw new Error(`Expected ${message}`);
}

export function defined(value, message) {
  invariant(value !== null && value !== undefined, message);
  return value;
}

export const $ = (selector, root = document) => defined(root.querySelector(selector), `${selector} to be on the page`);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isTouch = matchMedia("(hover: none)").matches;

/* numbers */

export const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const mix = (a, b, amount) => a + (b - a) * amount;
/** Where x sits between a and b, from 0 to 1. */
export const range = (x, a, b) => clamp((x - a) / (b - a));
export const smooth = (x) => x * x * (3 - 2 * x);
/** Frame-rate independent easing towards a target. Higher rates settle sooner. */
export const damp = (value, target, rate, dt) => mix(value, target, 1 - Math.exp(-rate * dt));

/** Something that springs towards its `target` each time it's stepped. */
export function spring({ stiffness, damping }) {
  const state = { value: 0, velocity: 0, target: 0 };
  state.step = (dt) => {
    // Two half steps keep stiff springs stable when a frame runs long.
    for (let i = 0; i < 2; i++) {
      const half = Math.min(dt, 0.05) / 2;
      state.velocity += ((state.target - state.value) * stiffness - state.velocity * damping) * half;
      state.value += state.velocity * half;
    }
    return state.value;
  };
  return state;
}

/** Repeatable noise, so a layout made with it looks the same on every visit. */
export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* one animation loop for the page */

const frameListeners = new Set();
let lastFrame = 0;

function runFrame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000 || 1 / 60);
  lastFrame = now;
  for (const listener of frameListeners) listener({ time: now / 1000, dt });
  requestAnimationFrame(runFrame);
}

export function onFrame(listener) {
  if (!frameListeners.size) requestAnimationFrame(runFrame);
  frameListeners.add(listener);
}

/* scroll, read once a frame and never hijacked */

/** How much of a tall section's share of the timeline goes on scrolling through it. The rest is it scrolling away. */
const INSIDE = 0.7;

/**
 * Turns the page's sections into one timeline: 0 at the first section's top,
 * 1 at the second's, and so on, whatever height each one is.
 */
export class Timeline {
  constructor(sections) {
    this.sections = sections;
    this.eased = 0;
    this.measure();
    new ResizeObserver(() => this.measure()).observe(document.body);
    addEventListener("resize", () => this.measure());
  }

  measure() {
    this.boxes = this.sections.map((section) => {
      const box = section.getBoundingClientRect();
      return { top: box.top + scrollY, height: box.height };
    });
    this.screen = innerHeight;
  }

  at(y) {
    const index = Math.max(0, this.boxes.findLastIndex(({ top }) => top <= y + 1));
    const { top, height } = this.boxes[index];
    const travelled = clamp(y - top, 0, height);
    const spare = height - this.screen;
    if (spare < this.screen * 0.2) return index + travelled / height;
    if (travelled <= spare) return index + INSIDE * travelled / spare;
    return index + INSIDE + (1 - INSIDE) * (travelled - spare) / this.screen;
  }

  read(dt) {
    const position = this.at(scrollY);
    // A jump link or a reload lands in place instead of flying past everything.
    if (reduceMotion || Math.abs(position - this.eased) > 2.5) this.eased = position;
    this.eased = damp(this.eased, position, 8, dt);
    return this.eased;
  }
}

/* the dictation */

/** Loudness that rises and falls like someone talking, for when nobody is. */
export class Babble {
  constructor() { this.level = 0; this.envelope = 0; this.wait = 0; }

  step(dt, isTalking) {
    this.wait -= dt;
    if (isTalking && this.wait <= 0) {
      this.envelope = 0.4 + Math.random() * 0.6;
      this.wait = Math.random() < 0.16 ? 0.42 + Math.random() * 0.3 : 0.1 + Math.random() * 0.12;
    }
    this.envelope *= Math.exp(-7.5 * dt);
    this.level = damp(this.level, isTalking ? this.envelope : 0, 26, dt);
    return this.level;
  }
}

// [brackets] mark what the cleanup takes out.
export const SAMPLES = [
  { raw: "[um] hey running ten minutes late [uh] start without me", clean: "Hey, running ten minutes late. Start without me." },
  { raw: "[ok so] can we move thursday to friday [like] the dentist happened", clean: "Can we move Thursday to Friday? The dentist happened." },
  { raw: "remind me to [um] actually reply to mum [you know] today", clean: "Remind me to actually reply to Mum today." },
  { raw: "[so] that meeting could have been [like] an email [uh] or nothing", clean: "That meeting could have been an email. Or nothing." },
  { raw: "note to self [um] the good idea was about the [uh] the kettle", clean: "Note to self: the good idea was about the kettle." },
];

function tokenize(raw) {
  const tokens = [];
  for (const [, filler, word] of raw.matchAll(/\[([^\]]+)\]|(\S+)/g)) {
    if (filler) for (const part of filler.split(" ")) tokens.push({ word: part, filler: true });
    else tokens.push({ word, filler: false });
  }
  return tokens;
}

/** How long the recogniser takes to catch up once the key's let go. */
const FINISH_AFTER = 420;

/**
 * One pretend recording at a time. Emits "state" (idle, listening, finishing),
 * "words" as they are heard, "final" with the clean text, and "cancelled".
 * `level` is a speech-like loudness from 0 to 1, for drawing with.
 */
export class Dictation extends EventTarget {
  constructor() {
    super();
    this.state = "idle";
    this.level = 0;
    this.heard = 0;
    this.tokens = [];
    this.clean = "";
    /** Whether the page started this one by itself. */
    this.auto = false;
    this.isWatched = () => true;
    this.touched = false;
    this.next = 0;
    this.envelope = 0;
    this.syllables = [];
    this.timers = new Set();
    onFrame(({ dt }) => this.hear(dt));
  }

  get isListening() { return this.state === "listening"; }

  later(callback, delay) {
    const timer = setTimeout(() => { this.timers.delete(timer); callback(); }, delay);
    this.timers.add(timer);
  }

  clearTimers() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  setState(state) {
    this.state = state;
    document.documentElement.dataset.dictation = state;
    this.dispatchEvent(new CustomEvent("state", { detail: { state } }));
  }

  start({ auto = false } = {}) {
    if (this.state !== "idle") return;
    if (!auto) { this.touched = true; this.auto = false; }
    this.clearTimers();
    const line = defined(SAMPLES.at(this.next % SAMPLES.length), "a sample line");
    this.next += 1;
    this.tokens = tokenize(line.raw);
    this.clean = line.clean;
    this.heard = 0;
    this.setState("listening");
    this.later(() => this.say(), 160);
  }

  say() {
    if (!this.isListening) return;
    if (this.auto && !this.isWatched()) { this.cancel(); return; }
    const token = this.tokens.at(this.heard);
    if (this.heard >= this.tokens.length || !token) return;
    this.heard += 1;
    const beats = Math.max(1, Math.round(token.word.length / 3));
    for (let i = 0; i < beats; i++) this.syllables.push({ in: i * 0.105, loud: 0.55 + Math.random() * 0.45 });
    this.dispatchEvent(new CustomEvent("words", { detail: { tokens: this.tokens.slice(0, this.heard) } }));
    if (this.heard < this.tokens.length) this.later(() => this.say(), 90 + beats * 105 + Math.random() * 90);
    else if (this.auto) this.later(() => this.finish(), 520);
  }

  finish() {
    if (!this.isListening) return;
    this.clearTimers();
    // The recogniser catches up with whatever was said before the key came up.
    this.heard = this.tokens.length;
    this.dispatchEvent(new CustomEvent("words", { detail: { tokens: this.tokens } }));
    this.setState("finishing");
    this.later(() => {
      this.dispatchEvent(new CustomEvent("final", { detail: { text: this.clean, tokens: this.tokens } }));
      this.setState("idle");
    }, FINISH_AFTER);
  }

  cancel() {
    if (!this.isListening) return;
    this.clearTimers();
    this.setState("idle");
    this.dispatchEvent(new CustomEvent("cancelled"));
  }

  hear(dt) {
    if (this.isListening) {
      for (const syllable of this.syllables) {
        syllable.in -= dt;
        if (syllable.in <= 0) this.envelope = Math.max(this.envelope, syllable.loud);
      }
      this.syllables = this.syllables.filter((syllable) => syllable.in > 0);
      // Someone still holding the key after the sample ends is still talking.
      if (this.heard >= this.tokens.length && !this.auto && Math.random() < dt * 5) this.envelope = 0.35 + Math.random() * 0.5;
    } else {
      this.syllables = [];
    }
    this.envelope *= Math.exp(-7 * dt);
    const target = this.isListening ? Math.max(0.06, this.envelope) : 0;
    this.level = damp(this.level, target, target > this.level ? 34 : 12, dt);
  }

  /** Plays samples by itself, while there's someone to see them, until they try it. */
  play({ while: isWatched, first, gap }) {
    if (reduceMotion) return;
    this.isWatched = () => isWatched() && !document.hidden;
    const run = () => {
      if (this.touched) return;
      if (!this.isWatched()) { this.later(run, 900); return; }
      this.auto = true;
      this.start({ auto: true });
    };
    const again = () => { if (!this.touched) this.later(run, gap); };
    this.addEventListener("final", again);
    this.addEventListener("cancelled", again);
    this.later(run, first);
  }

  /** Someone took over: stop the demo, and leave the stage to them. */
  takeOver() {
    this.touched = true;
    if (this.auto && this.isListening) this.cancel();
    this.auto = false;
    if (this.state === "idle") this.clearTimers();
  }
}

/* keys */

const MODIFIERS = {
  ControlLeft: "ctrl", ControlRight: "ctrl", AltLeft: "alt", AltRight: "alt",
  ShiftLeft: "shift", ShiftRight: "shift", MetaLeft: "meta", MetaRight: "meta",
};
const MODIFIER_LABELS = { ctrl: "control", alt: "option", shift: "shift", meta: "cmd" };
const KEY_LABELS = {
  Space: "space", Escape: "esc", Enter: "return", Backspace: "delete", Tab: "tab", CapsLock: "caps",
  ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
  ControlLeft: "control", ControlRight: "right control", AltLeft: "option", AltRight: "right option",
  ShiftLeft: "shift", ShiftRight: "right shift", MetaLeft: "cmd", MetaRight: "right cmd",
  Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
  Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
};

function keyLabel(code) {
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit\d$/.test(code)) return code.slice(5);
  return code.replace(/^Numpad/, "num ").toLowerCase();
}

const isModifier = (code) => code in MODIFIERS;
export const comboLabels = (binding) => [...binding.mods.map((mod) => MODIFIER_LABELS[mod]), keyLabel(binding.code)];

const heldModifiers = (event) =>
  ["ctrl", "alt", "shift", "meta"].filter((mod) => event[`${mod}Key`] && mod !== MODIFIERS[event.code]);
const matches = (binding, event) =>
  event.code === binding.code && binding.mods.every((mod) => event[`${mod}Key`]);

const TYPED_INTO = "input, textarea, select, [contenteditable='true'], [contenteditable='plaintext-only']";
const PRESSED = "a, button, summary";
// A click leaves its button focused. Space should only press that button again
// for somebody who got there with the keyboard. Anyone else is about to talk.
let isPointing = false;
addEventListener("pointerdown", () => { isPointing = true; }, true);
addEventListener("keydown", ({ code }) => { if (code === "Tab") isPointing = false; }, true);

/** Text fields need every key. Buttons and links only need space and return. */
const isSpokenFor = ({ target, code }) => target instanceof Element &&
  Boolean(target.closest(TYPED_INTO) || (!isPointing && (code === "Space" || code === "Enter") && target.closest(PRESSED)));

const HOLD_AFTER = 220;

/**
 * Listens for the hold key. A quick tap on space still scrolls the page, as it
 * would anywhere else, and space inside a button or a text field is left alone.
 */
export class HoldKey {
  constructor({ dictation }) {
    this.dictation = dictation;
    // Browsers can't see fn, so the page listens for space until it is changed.
    this.hold = { code: "Space", mods: [] };
    this.cancel = { code: "Escape", mods: [] };
    this.pressed = null;
    this.timer = 0;
    addEventListener("keydown", (event) => this.onDown(event));
    addEventListener("keyup", (event) => this.onUp(event));
    addEventListener("blur", () => this.release());
  }

  onDown(event) {
    if (this.dictation.isListening && matches(this.cancel, event)) {
      event.preventDefault();
      this.release({ finish: false });
      this.dictation.takeOver();
      this.dictation.cancel();
      return;
    }
    if (!matches(this.hold, event)) return;
    const typesText = !isModifier(event.code) && !/^F\d+$/.test(event.code);
    if (typesText && isSpokenFor(event)) return;
    event.preventDefault();
    if (event.repeat || this.pressed) return;
    this.pressed = { code: event.code, back: event.shiftKey };
    this.timer = setTimeout(() => {
      this.dictation.takeOver();
      this.dictation.start();
    }, HOLD_AFTER);
  }

  onUp(event) {
    if (!this.pressed || event.code !== this.pressed.code) return;
    event.preventDefault();
    const { code, back } = this.pressed;
    const wasTap = !this.dictation.isListening;
    this.release();
    if (wasTap && code === "Space") scrollBy({ top: innerHeight * 0.88 * (back ? -1 : 1), behavior: reduceMotion ? "auto" : "smooth" });
  }

  release({ finish = true } = {}) {
    clearTimeout(this.timer);
    if (!this.pressed) return;
    this.pressed = null;
    if (finish) this.dictation.finish();
  }

  /** Press and hold with a mouse, a pen or a finger. */
  attach(element) {
    let pointer = null;
    let timer = 0;
    const begin = () => { this.dictation.takeOver(); this.dictation.start(); };
    element.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      pointer = event.pointerId;
      element.setPointerCapture(event.pointerId);
      // A finger might be about to scroll, so touch waits a moment to find out.
      if (event.pointerType === "touch") timer = setTimeout(begin, 170);
      else begin();
    });
    const end = (event) => {
      if (event.pointerId !== pointer) return;
      pointer = null;
      clearTimeout(timer);
      this.dictation.finish();
    };
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
    element.addEventListener("contextmenu", (event) => event.preventDefault());
    // Enter and space on a focused button work like the key does: down starts, up stops.
    element.addEventListener("keydown", (event) => {
      if (event.code !== "Space" && event.code !== "Enter") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      this.dictation.takeOver();
      this.dictation.start();
    });
    element.addEventListener("keyup", (event) => {
      if (event.code !== "Space" && event.code !== "Enter") return;
      event.preventDefault();
      event.stopPropagation();
      this.dictation.finish();
    });
  }
}

/** Records the next key or combination pressed. Esc on its own backs out. */
export function recordKeys({ onChange, onDone }) {
  const held = new Set();

  const stop = (binding) => {
    removeEventListener("keydown", down, true);
    removeEventListener("keyup", up, true);
    removeEventListener("pointerdown", away, true);
    onDone(binding);
  };
  const down = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (isModifier(event.code)) {
      held.add(event.code);
      onChange([...held].map(keyLabel));
      return;
    }
    stop(event.code === "Escape" && !held.size ? null : { code: event.code, mods: heldModifiers(event) });
  };
  const up = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    // A modifier on its own, like right option, is a fine hold key.
    if (held.has(event.code)) stop({ code: event.code, mods: heldModifiers(event) });
  };
  const away = () => stop(null);

  addEventListener("keydown", down, true);
  addEventListener("keyup", up, true);
  addEventListener("pointerdown", away, true);
  return () => stop(null);
}

/* sound: off until asked for, and made on the spot rather than downloaded */

export class Sound {
  constructor({ build }) {
    this.build = build;
    this.isOn = false;
    this.voices = null;
  }

  attach(button) {
    const render = () => {
      button.setAttribute("aria-pressed", String(this.isOn));
      button.textContent = this.isOn ? "sound on" : "sound off";
    };
    button.addEventListener("click", () => { this.toggle(); render(); });
    render();
  }

  toggle() {
    this.isOn = !this.isOn;
    if (this.isOn && !this.voices) {
      this.context = new AudioContext();
      this.master = new GainNode(this.context, { gain: 0 });
      this.master.connect(this.context.destination);
      this.voices = this.build({ context: this.context, out: this.master });
    }
    if (this.isOn) this.context.resume();
    this.master.gain.setTargetAtTime(this.isOn ? 0.8 : 0, this.context.currentTime, 0.05);
  }

  play(name, options) {
    if (this.isOn && !document.hidden) this.voices[name]?.(options);
  }
}

export function noiseBuffer(context, seconds) {
  const buffer = new AudioBuffer({ length: context.sampleRate * seconds, sampleRate: context.sampleRate });
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/* buttons */

export function copyOnClick({ button, text }) {
  const label = button.textContent;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "copied";
    } catch {
      button.textContent = "couldn't copy";
    }
    setTimeout(() => { button.textContent = label; }, 1600);
  });
}

/** A phone can't use a disk image, so there the button shares the page instead. */
export function sendToMacOnPhones(downloads) {
  if (!isTouch || !navigator.share) return;
  for (const link of downloads) {
    link.textContent = "send it to your mac";
    link.addEventListener("click", (event) => {
      event.preventDefault();
      navigator.share({ title: "computer, listen", text: "you talk. your mac types.", url: location.origin }).catch(() => {});
    });
  }
}
