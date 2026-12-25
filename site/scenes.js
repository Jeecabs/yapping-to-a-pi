// What the lines do in each section. A scene knows its own picture, where that
// goes on this screen, and who in it is making the noise.

import { $, $$, clamp, damp, defined, invariant, mix, range, reduceMotion, smooth, through } from "./listen.js";
import { ECHO, HANDS, MOUTH, RAYS, TANGLE } from "./glsl.js";
import { mapOf } from "./letters.js";

const isNarrow = (width) => width < 820;
/** Eases, or arrives at once for people who'd rather things didn't move. */
const ease = (value, target, rate, dt) => (reduceMotion ? target : damp(value, target, rate, dt));

function colour(style, name) {
  const hex = style.getPropertyValue(name).trim();
  invariant(/^#[0-9a-f]{6}$/i.test(hex), `${name} to be a colour like #171b17`);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

/** Big words for the lines to draw. They stay on their element, wherever it scrolls to. */
export class Words {
  constructor({ painter, name, element, across = null }) {
    this.painter = painter;
    this.name = name;
    this.element = element;
    this.across = across;
    this.at = null;
  }

  measure() {
    const map = mapOf({ element: this.element, across: this.across });
    this.at = map?.at ?? null;
    if (map) this.painter.numbers(this.name, map);
  }

  /** Where the map is on the screen: left, top, width, height. */
  place() {
    if (!this.at) return [0, 0, 1, 1];
    const { left, top } = (this.across ?? this.element).getBoundingClientRect();
    return [left + this.at.x, top + this.at.y, this.at.width, this.at.height];
  }
}

class Scene {
  isMeasured = false;
  thin = 0.17;

  constructor({ painter, section }) {
    this.painter = painter;
    this.section = section;
    this.shown = reduceMotion ? 1 : 0;
    this.wordsOn = reduceMotion ? 1 : 0;
    this.words = null;
    const style = getComputedStyle(section);
    this.ink = colour(style, "--ink");
    this.paper = colour(style, "--paper");
  }

  get blocks() { return $$("[data-block]", this.section); }

  /** Whether it moves by itself, with nobody touching anything. */
  get isRestless() { return false; }

  measure() { this.words?.measure(); }

  /** Moves the picture along. Gives back who's shaking the strings here, if anyone is. */
  step({ dt, isSeen, stage }) {
    this.shown = ease(this.shown, isSeen && stage !== "said" ? 1 : 0, stage === "said" ? 16 : 5, dt);
    this.wordsOn = ease(this.wordsOn, isSeen && stage === "section" ? 1 : 0, stage === "section" ? 7 : 14, dt);
    return {};
  }

  picture() { return { textures: {}, values: {} }; }
}

/** The mouth that says it. */
class Hero extends Scene {
  id = "mouth";
  fragment = MOUTH;
  talk = 0;

  constructor(parts) {
    super(parts);
    this.lips = parts.lips;
    this.title = $("[data-words]", this.section);
    this.words = new Words({ painter: this.painter, name: "title", element: this.title });
  }

  measure({ width, height, bars }) {
    super.measure();
    const top = this.section.getBoundingClientRect().top;
    const under = this.title.getBoundingClientRect().top - top;
    const isPhone = isNarrow(width);
    this.rest = {
      size: Math.min(width * (isPhone ? 1.18 : 0.93) / 686, (under - bars.top) * (isPhone ? 0.8 : 0.88) / 295),
      y: mix(bars.top, under, isPhone ? 0.46 : 0.48),
    };
    const room = height - bars.top - bars.bottom;
    const size = Math.min(width * (isPhone ? 1.12 : 0.9) / 686, room * 0.92 / 593);
    this.loud = { size, y: bars.top + room / 2 - 100 * size };
    this.width = width;
  }

  step(now) {
    super.step(now);
    this.talk = ease(this.talk, now.stage === "talking" ? 1 : 0, 7, now.dt);
    const size = mix(this.rest.size, this.loud.size, this.talk);
    this.mouth = { x: this.width / 2, y: now.top + mix(this.rest.y, this.loud.y, this.talk), size };
    return { voice: { x: this.mouth.x, y: this.mouth.y + this.lips.open * 90 * size, reach: 74 * size, force: 1.5 } };
  }

  picture() {
    const { x, y, size } = this.mouth;
    return {
      textures: { mouth: "mouth", lips: "lips" },
      values: { mouthAt: [x, y], mouthSize: size, open: this.lips.open, wide: this.lips.wide, hushOn: 0 },
    };
  }
}

/** A finger on a key, an ear, and the finger coming off again. */
class How extends Scene {
  id = "hands";
  fragment = HANDS;
  now = 0;
  keyOn = 0;
  earOn = 0;
  rounded = 0;
  off = 1;
  run = 0;

  constructor(parts) {
    super(parts);
    this.stageElement = $("[data-stage-box]", this.section);
    this.steps = $$("[data-step]", this.section);
    this.maps = this.steps.map((element, i) => new Words({ painter: this.painter, name: `step-${i}`, element: $("[data-words]", element) }));
    this.words = defined(this.maps.at(0), "a first step");
  }

  get blocks() { return $$("[data-block]", this.steps[this.now]); }

  get isRestless() { return this.now === 1 && !reduceMotion; }

  measure({ width, height, bars }) {
    for (const map of this.maps) map.measure();
    const isPhone = isNarrow(width);
    const keySize = (isPhone ? Math.min(width * 0.66, height * 0.34) : Math.min(width * 0.35, height * 0.56)) / 542;
    const earSize = (isPhone ? Math.min(height * 0.44, width * 1.2) : (height - bars.top - bars.bottom) * 0.86) / 880;
    this.key = { x: width * (isPhone ? 0.5 : 0.72), y: isPhone ? height * 0.27 : height - bars.bottom - 26 - 430 * keySize, size: keySize };
    this.ear = {
      x: width * (isPhone ? 0.5 : 0.79) - 137 * earSize,
      y: (isPhone ? bars.top + height * 0.25 : mix(bars.top, height - bars.bottom, 0.5)) + 73 * earSize,
      size: earSize,
    };
    // Off the key, the end of the finger waits just under the top bar.
    this.away = this.key.y - bars.top - (isPhone ? 10 : 60) * keySize;
  }

  step(now) {
    super.step(now);
    const { dt, isSeen, stage, level } = now;
    const isTalking = stage === "talking";
    const next = Math.min(2, Math.floor(through(this.section) * 3));
    if (next !== this.now) {
      this.now = next;
      this.wordsOn = reduceMotion ? 1 : 0;
      this.words = defined(this.maps[next], "a map for every step");
      this.steps.forEach((step, i) => step.toggleAttribute("data-on", i === next));
    }
    const isEar = this.now === 1;
    this.keyOn = ease(this.keyOn, isEar ? 0 : 1, 6, dt);
    this.earOn = ease(this.earOn, isEar ? 1 : 0, 6, dt);
    this.rounded = ease(this.rounded, isEar ? 1 : 0, 4.4, dt);
    const isDown = isSeen && !isEar && (isTalking || (this.now === 0 && stage === "section" && this.shown > 0.5));
    this.off = ease(this.off, isDown ? 0 : 1, isDown ? 9 : 6, dt);
    this.run += dt * (isEar ? 26 + level * 260 : 0);
    this.top = this.stageElement.getBoundingClientRect().top;
    const isPressed = isDown && this.off < 0.12;
    const { x, y, size } = this.key;
    return {
      voice: isEar ? null : { x, y: this.top + y, reach: 120 * size, force: 0.7 },
      weight: { x, y: this.top + y + 60 * size, reach: 190 * size, force: isPressed ? 0.2 : 0 },
    };
  }

  picture() {
    const { key, ear } = this;
    return {
      textures: { finger: "finger", key: "key", ear: "ear" },
      values: {
        keyAt: [key.x, this.top + key.y], keySize: key.size, keyOn: this.keyOn,
        lifted: this.off * this.away, down: range(this.off, 0.16, 0) * 16 * key.size,
        earAt: [ear.x, this.top + ear.y], earSize: ear.size, earOn: this.earOn, rounded: this.rounded, run: this.run,
      },
    };
  }
}

/** The sentence in a tangle, and combed out. */
class Clean extends Scene {
  id = "tangle";
  fragment = TANGLE;
  isTidy = false;
  across = 0;
  drift = 0;

  constructor(parts) {
    super(parts);
    this.words = new Words({ painter: this.painter, name: "tidy", element: $("[data-tidy]", this.section) });
    this.raw = new Words({ painter: this.painter, name: "messy", element: $("[data-messy]", this.section) });
  }

  measure({ width }) {
    super.measure();
    this.raw.measure();
    this.width = width;
  }

  step(now) {
    super.step(now);
    const goal = this.isTidy ? 1 : 0;
    // The comb goes across at one speed, like it's being pulled.
    this.across = reduceMotion ? goal : this.across + clamp(goal - this.across, -now.dt / 0.95, now.dt / 0.95);
    this.drift += now.dt * now.level * 0.5;
    return { voice: { x: this.width / 2, y: mix(now.top, now.bottom, 0.5), reach: 120, force: 0.8 } };
  }

  picture() {
    return {
      textures: { raw: "messy" },
      values: { rawAt: this.raw.place(), comb: mix(-140, this.width + 40, smooth(this.across)), drift: this.drift },
    };
  }
}

/** Whichever key you pressed, as loud as it goes. */
class Keys extends Scene {
  id = "echo";
  fragment = ECHO;
  turn = 0;
  changed = 1;
  run = 0;
  rush = 0;

  constructor(parts) {
    super(parts);
    this.glyph = $("[data-glyph]", this.section);
    this.maps = [0, 1].map((i) => new Words({ painter: this.painter, name: `glyph-${i}`, element: this.glyph, across: this.section }));
    this.words = defined(this.maps.at(0), "a map for the key");
  }

  measure() {
    for (const map of this.maps) map.measure();
  }

  /** Swaps the big letter for another one. The old one bends into it. */
  show(label) {
    if (this.glyph.textContent === label) { this.rush = 1; return; }
    this.glyph.textContent = label;
    this.fit();
    this.turn = 1 - this.turn;
    this.words = this.maps[this.turn];
    this.words.measure();
    this.changed = reduceMotion ? 1 : 0;
    this.rush = 1;
  }

  /** Long names get smaller letters, and so do two keys at once. */
  fit() {
    this.glyph.style.fontSize = "";
    const { clientWidth } = defined(this.glyph.parentElement, "somewhere to put the key");
    const { width, height } = this.glyph.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(this.glyph).fontSize);
    const least = Math.min(1, clientWidth / width, innerHeight * 0.66 / height);
    if (least < 1) this.glyph.style.fontSize = `${size * least}px`;
  }

  step(now) {
    super.step(now);
    this.changed = ease(this.changed, 1, 11, now.dt);
    this.rush = reduceMotion ? 0 : damp(this.rush, 0, 2.6, now.dt);
    this.run += now.dt * (this.rush * 330 + now.level * 300);
    const box = this.glyph.getBoundingClientRect();
    return { voice: { x: box.left + box.width / 2, y: box.top + box.height / 2, reach: 90, force: 0.8 } };
  }

  picture() {
    return { textures: { before: this.maps[1 - this.turn].name }, values: { changed: this.changed, run: this.run } };
  }
}

/** A finger on somebody's lips. */
class Hush extends Scene {
  id = "mouth";
  fragment = MOUTH;
  thin = 0.085;
  risen = reduceMotion ? 1 : 0;

  constructor(parts) {
    super(parts);
    this.lips = parts.lips;
  }

  measure({ width, height, bars }) {
    const isPhone = isNarrow(width);
    const size = isPhone ? width * 1.02 / 686 : Math.min(width * 0.56 / 686, (height - bars.top - bars.bottom) * 0.62 / 480);
    this.mouth = { x: width * (isPhone ? 0.5 : 0.7), y: isPhone ? bars.top + 190 * size : height * 0.44, size };
  }

  step(now) {
    super.step(now);
    this.risen = ease(this.risen, now.isSeen ? 1 : 0, 3.6, now.dt);
    this.top = now.top;
    return { voice: { x: this.mouth.x, y: now.top + this.mouth.y, reach: 60 * this.mouth.size, force: 0.22 } };
  }

  picture() {
    const { x, y, size } = this.mouth;
    const drop = (1 - this.risen) * 620 * size;
    return {
      textures: { mouth: "mouth", lips: "lips", hush: "hush" },
      values: {
        mouthAt: [x, this.top + y], mouthSize: size, open: this.lips.open * 0.16, wide: mix(1, this.lips.wide, 0.4),
        hushAt: [x - 134 * size, this.top + y - 261 * size + drop], hushOn: 1,
      },
    };
  }
}

/** Lines coming out of a word in every direction. */
class Pi extends Scene {
  id = "rays";
  fragment = RAYS;
  turned = 0;

  constructor(parts) {
    super(parts);
    this.word = $("[data-words]", this.section);
    this.words = new Words({ painter: this.painter, name: "pi", element: this.word });
  }

  get isRestless() { return !reduceMotion; }

  measure({ width }) {
    super.measure();
    this.rays = isNarrow(width) ? 72 : 120;
  }

  step(now) {
    super.step(now);
    this.turned += reduceMotion ? 0 : now.dt * (0.22 + now.level * 3);
    const box = this.word.getBoundingClientRect();
    this.middle = [box.left + box.width * 0.5, box.top + box.height * 0.5];
    return { voice: { x: this.middle[0], y: this.middle[1], reach: 100, force: 0.9 } };
  }

  picture() { return { textures: {}, values: { middle: this.middle, rays: this.rays, turned: this.turned } }; }
}

/** The dark between the teeth and the tongue, in the photograph of it wide open. */
const INSIDE = { middle: 342, height: 124, width: 440 };

/** Scroll, and it opens up and lets you in. */
class Get extends Scene {
  id = "mouth";
  fragment = MOUTH;
  talk = 0;

  constructor(parts) {
    super(parts);
    this.lips = parts.lips;
    this.stageElement = $("[data-stage-box]", this.section);
  }

  measure({ width, height, bars }) {
    const isPhone = isNarrow(width);
    const room = height - bars.top - bars.bottom;
    this.far = Math.min(width * (isPhone ? 1.12 : 0.9) / 686, room * 0.94 / 593);
    // As close as it gets, the teeth hang at the top, the tongue's at the bottom and the lips are out of the way.
    this.near = Math.max(room * 0.66 / INSIDE.height, width / INSIDE.width);
    this.middle = { x: width / 2, y: bars.top + room / 2 };
  }

  step(now) {
    super.step(now);
    const along = reduceMotion ? 1 : through(this.section);
    const isIn = smooth(range(along, 0.36, 0.78));
    this.talk = ease(this.talk, now.stage === "talking" ? 1 : 0, 7, now.dt);
    this.open = mix(smooth(range(along, 0.03, 0.42)), mix(0.45 * isIn, 1, this.lips.open), this.talk);
    this.size = this.far * (this.near / this.far) ** isIn;
    // Shut, its middle is where the lips meet. Open, it's further down.
    const middle = mix(mix(246, 384, smooth(range(this.open, 0, 0.8))), INSIDE.middle, isIn);
    this.mouth = [this.middle.x, this.stageElement.getBoundingClientRect().top + this.middle.y - (middle - 246) * this.size];
    this.section.toggleAttribute("data-in", isIn > 0.9);
    return { voice: { x: this.middle.x, y: this.middle.y, reach: 90 * this.far, force: 1.2 * (1 - isIn) } };
  }

  picture() {
    return {
      textures: { mouth: "mouth", lips: "lips" },
      values: {
        mouthAt: this.mouth, mouthSize: this.size, open: this.open, wide: this.lips.wide, hushOn: 0,
        // With no zoom to scroll through, the lines have to be at full strength by the time they're past the top bar.
        ...(reduceMotion && { filling: 100 }),
      },
    };
  }
}

const KINDS = { top: Hero, how: How, clean: Clean, keys: Keys, private: Hush, pi: Pi, get: Get };

/** A scene for every section, by the section's id. */
export function makeScenes({ painter, lips, sections }) {
  return sections.map((section) => {
    const Kind = defined(KINDS[section.id], `a scene for ${section.id}`);
    return new Kind({ painter, lips, section });
  });
}
