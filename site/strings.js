// The lines on the page are strings. You can pluck them, lean on them and talk
// at them, and what happens next is worked out on the graphics card.

import { reduceMotion } from "./listen.js";
import { STRINGS } from "./glsl.js";

/** How finely they're worked out: CSS pixels to a bit of string, and steps a second. */
const BIT = 8;
const STEP = 1 / 240;
/** How fast a wave runs along a string, and how fast it gets to the next one, in CSS pixels a second. */
const SPEED = [1150, 720];

const STILL = { x: 0, y: 0, reach: 1, force: 0 };

export class Strings {
  constructor({ painter }) {
    this.painter = painter;
    this.size = [1, 1];
    this.turn = 0;
    this.owed = 0;
    this.time = 0;
    this.calm = 0;
  }

  /** The name the painter knows the latest state by. */
  get texture() { return `waves-${this.turn}`; }

  resize({ width, height }) {
    this.size = [width, height];
    this.buffers = [0, 1].map((turn) => this.painter.buffer(`waves-${turn}`, { width: Math.ceil(width / BIT), height: Math.ceil(height / BIT) }));
  }

  /** Puts a hand on them, so they go quiet. */
  hush(seconds) { this.calm = seconds; }

  /**
   * `voice` shakes them at a spot, `level` from 0 to 1. `hand` is where a
   * pointer went. `weight` leans on them for as long as it's there.
   */
  step({ dt, voice = null, hand = null, weight = STILL }) {
    if (reduceMotion || !this.painter.floats) return;
    this.owed = Math.min(this.owed + dt, STEP * 8);
    const steps = Math.floor(this.owed / STEP);
    this.calm = Math.max(0, this.calm - dt);
    for (let i = 0; i < steps; i++) {
      this.owed -= STEP;
      this.time += STEP;
      const before = this.texture;
      this.turn = 1 - this.turn;
      const push = voice ? voice.level * voice.force * (Math.sin(this.time * 27) + 0.45 * Math.sin(this.time * 44 + 1.3)) : 0;
      this.painter.paint({
        id: "strings",
        fragment: STRINGS,
        into: this.buffers[this.turn],
        textures: { before },
        values: {
          size: this.size,
          quick: SPEED.map((speed) => (speed * STEP / BIT) ** 2),
          keep: this.calm ? 0.9 : 0.9925,
          voice: voice ? [voice.x, voice.y, voice.reach, push] : [0, 0, 1, 0],
          stroke: hand ? [...hand.from, ...hand.to] : [0, 0, 0, 0],
          shove: hand ? [hand.along / steps, hand.apart / steps, hand.reach, 0] : [0, 0, 1, 0],
          weight: [weight.x, weight.y, weight.reach, weight.force],
        },
      });
    }
  }
}
