// Everything that stands on the logo. Each thing is built around the middle of
// where it stands: y goes up from the ground and z comes towards you.

import * as THREE from "./three/three.min.js";
import { clamp, damp, defined, mix, reduceMotion, seeded, spring } from "./listen.js";
import { matter } from "./darkroom.js";
import { box, dishAt, drum, keycap, letterGeometry, setLine, slab, turned } from "./shapes.js";

const stuff = {
  body: matter({ tone: 0.42 }),
  pale: matter({ tone: 0.86 }),
  bright: matter({ tone: 1.25 }),
  dark: matter({ tone: 0.08 }),
  words: matter({ tone: 0, lines: 0 }),
  steel: matter({ tone: 1 }),
  lime: matter({ ink: "lime", tone: 1.15 }),
  limeGlow: matter({ ink: "lime", tone: 0.6, glow: 0.45 }),
};

/** Big letters: faces you can read from anywhere, and sides that stay in the dark. */
const LETTERS = [matter({ tone: 1.35, glow: 0.2, lines: 0 }), matter({ tone: 0.3, lines: 0 })];

const build = ({ geometry, of, at = [0, 0, 0], turn = [0, 0, 0] }) => {
  const mesh = new THREE.Mesh(geometry, of);
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  return mesh;
};
const put = (group, ...parts) => { group.add(...parts.map((part) => (part instanceof THREE.Object3D ? part : build(part)))); return group; };
const LYING = [-Math.PI / 2, 0, 0];
const FACING = [Math.PI / 2, 0, 0];

/* words that stand up */

export class Sign {
  /** `lines` stack up like blocks, the last one on the ground. `size` is how big an em is. */
  constructor({ lines, size, at = [0, 0, 0], align = "middle", lead = 0.8, thick = 0.24, of = LETTERS, tight = -0.03 }) {
    this.group = new THREE.Group();
    // Letters with tails need the line lifted, or they'd be stuck in the ground.
    const tails = /[gjpqy,]/.test(defined(lines.at(-1), "a last line")) ? 0.2 : 0.012;
    this.group.position.set(at[0], at[1] + tails * size, at[2]);
    this.size = size;
    const random = seeded(lines.join("").length * 7 + 3);
    this.letters = lines.flatMap((text, i) => {
      const { placed, wide } = setLine({ set: "narrow", text, tight });
      const left = align === "middle" ? -wide / 2 : align === "right" ? -wide : 0;
      return placed.map(({ letter, x, wide: own }) => {
        const mesh = new THREE.Mesh(letterGeometry({ set: "narrow", letter, depth: thick }), of);
        mesh.scale.setScalar(size);
        // Letters turn round their own middles, so they're hung from there.
        const hook = new THREE.Group();
        mesh.position.set(-own * size / 2, 0, thick * size / 2);
        hook.add(mesh);
        this.group.add(hook);
        return {
          hook, x: (left + x + own / 2) * size, y: (lines.length - 1 - i) * lead * size,
          tilt: (random() - 0.5) * 0.9, nudge: (random() - 0.5) * 0.5, hop: random(), lift: 0,
        };
      });
    });
    this.up = 0;
  }

  /** `up` brings them out of the ground one after another. `jumble` knocks them about. */
  step({ up = 1, jumble = 0, level = 0, time, dt }) {
    const count = this.letters.length;
    this.group.visible = up > 0.001;
    if (!this.group.visible) return;
    this.letters.forEach((letter, i) => {
      const own = clamp(up * 1.7 - (i / count) * 0.7);
      const out = reduceMotion ? Number(own > 0.5) : own < 1 ? 1 - (1 - own) ** 3 * Math.cos(own * 7) : 1;
      letter.lift = damp(letter.lift, level * (0.3 + 0.7 * Math.abs(Math.sin(i * 2.1 + time * 11))), 18, dt);
      letter.hook.position.set(
        letter.x + jumble * letter.nudge * this.size * 0.25,
        letter.y + (out - 1) * this.size * (1.1 + letter.y / this.size) + letter.lift * this.size * 0.34 + jumble * letter.hop * this.size * 0.16,
        jumble * letter.nudge * this.size * 0.5,
      );
      letter.hook.rotation.set(0, jumble * letter.tilt * 0.7, jumble * letter.tilt * 0.55);
    });
  }
}

/** Small words lying on something, a bit proud of it. */
function label({ text, size, of = stuff.words, set = "normal" }) {
  const group = new THREE.Group();
  const { placed, wide } = setLine({ set, text });
  for (const { letter, x } of placed) {
    const mesh = new THREE.Mesh(letterGeometry({ set, letter, depth: 0.05 }), of);
    mesh.scale.setScalar(size);
    mesh.position.x = (x - wide / 2) * size;
    group.add(mesh);
  }
  return group;
}

/* the key */

export class Key {
  constructor({ wide = 21, tall = 11 } = {}) {
    this.group = new THREE.Group();
    this.tall = tall;
    this.wide = wide;
    this.idle = matter({ tone: 0.95 });
    this.held = matter({ ink: "lime", tone: 1, glow: 0.18 });
    this.cap = new THREE.Mesh(keycap({ wide, tall }), this.idle);
    // It leans back, so you can read it from where you're standing.
    const board = put(new THREE.Group(), { geometry: box({ wide: wide * 1.14, tall: 1.6, deep: wide * 1.14, round: 0.4, corner: 0.5 }), of: stuff.body }, this.cap);
    board.position.set(0, 6.6, 0);
    board.rotation.x = 0.56;
    const wedge = new THREE.Shape([[-13, 0], [11.5, 0], [11.5, 0.6], [-10.6, 13.4]].map(([x, y]) => new THREE.Vector2(x, y)));
    put(this.group, board, { geometry: slab({ shapes: wedge, depth: wide * 1.06, bevel: 0.3 }), of: stuff.dark, at: [-wide * 0.53, 0, 0], turn: [0, -Math.PI / 2, 0] });
    this.top = new THREE.Group();
    this.top.rotation.set(...LYING);
    this.cap.add(this.top);
    this.press = spring({ stiffness: 420, damping: 22 });
    this.show("fn");
  }

  /** Prints something on it. Long names get smaller letters, and two words get a line each. */
  show(text) {
    if (this.text === text) return;
    this.text = text;
    const { wide, tall } = this;
    // A bit further apart than usual, or "fn" looks like "fm" from far off.
    const lines = text.split(" ").map((word) => setLine({ set: "normal", text: word, tight: 0.05 }));
    const size = Math.min(wide * 0.42 / lines.length ** 0.5, ...lines.map((line) => wide * 0.54 / line.wide));
    this.top.clear();
    lines.forEach((line, i) => {
      const y = ((lines.length - 1) / 2 - i) * size * 0.86 - size * 0.24;
      for (const { letter, x, wide: own } of line.placed) {
        const mesh = new THREE.Mesh(letterGeometry({ set: "normal", letter, depth: 0.05 }), stuff.words);
        const left = (x - line.wide / 2) * size;
        // The top's a dish, so each letter lies on its own bit of it.
        const corners = [left, left + own * size].flatMap((x) => [y - size * 0.2, y + size * 0.72].map((z) => dishAt({ wide, tall, x, z })));
        mesh.scale.setScalar(size);
        mesh.position.set(left, y, Math.max(...corners));
        this.top.add(mesh);
      }
    });
  }

  step({ isDown, dt }) {
    this.press.target = isDown ? 1 : 0;
    this.press.step(dt);
    this.cap.position.y = 1.4 - this.press.value * this.tall * 0.3;
    this.cap.material = isDown ? this.held : this.idle;
  }
}

/* a studio monitor, off the old page */

export class Monitor {
  constructor({ tall = 15 } = {}) {
    this.group = new THREE.Group();
    const s = tall / 2.2;
    const [wide, deep] = [1.5 * s, 1.4 * s];
    const front = deep / 2;
    this.cone = build({ geometry: turned({ outline: [[0.13 * s, -0.24 * s], [0.3 * s, -0.14 * s], [0.5 * s, 0]] }), of: matter({ ink: "lime", tone: 1, isBothSides: true }), turn: FACING });
    this.dome = build({ geometry: new THREE.SphereGeometry(0.17 * s, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), of: stuff.lime, turn: FACING });
    this.high = build({ geometry: new THREE.SphereGeometry(0.14 * s, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), of: stuff.lime, turn: FACING });
    // It stands out from the box, so the cone has somewhere to go back to.
    const low = put(new THREE.Group(), { geometry: turned({ outline: [[0.6 * s, -0.27 * s], [0.6 * s, 0]] }), of: stuff.body, turn: FACING }, { geometry: new THREE.TorusGeometry(0.56 * s, 0.075 * s, 10, 40), of: stuff.steel }, this.cone, this.dome);
    low.position.set(0, 0.78 * s, front + 0.26 * s);
    const tweeter = put(new THREE.Group(), { geometry: new THREE.TorusGeometry(0.21 * s, 0.045 * s, 8, 32), of: stuff.steel }, this.high);
    tweeter.position.set(0, 1.72 * s, front + 0.03 * s);
    put(this.group, { geometry: box({ wide, tall, deep, round: 0.1 * s }), of: stuff.body }, low, tweeter, { geometry: new THREE.TorusGeometry(0.07 * s, 0.025 * s, 6, 20), of: stuff.steel, at: [0.48 * s, 0.2 * s, front + 0.02 * s] });
    this.size = s;
    this.push = 0;
  }

  step({ level, time, dt }) {
    this.push = damp(this.push, level, 30, dt);
    const out = reduceMotion ? 0 : this.push * (Math.sin(time * 57) * 0.5 + 0.7) * 0.16 * this.size;
    this.cone.position.z = out;
    this.dome.position.z = out - 0.2 * this.size;
    this.high.scale.y = 1 + this.push * 0.5;
  }
}

/* a microphone on a stand */

export function microphone() {
  const group = new THREE.Group();
  const head = put(new THREE.Group(),
    { geometry: new THREE.SphereGeometry(2, 26, 18), of: stuff.pale, at: [0, 2.6, 0] },
    ...[-1.2, -0.6, 0, 0.6, 1.2].map((y) => ({ geometry: new THREE.TorusGeometry(Math.sqrt(4 - y * y) + 0.02, 0.09, 6, 30), of: stuff.dark, at: [0, 2.6 + y, 0], turn: FACING })),
    { geometry: new THREE.TorusGeometry(2.02, 0.26, 8, 30), of: stuff.lime, at: [0, 2.2, 0], turn: FACING },
    { geometry: drum({ wide: 1.5, top: 2.5, tall: 4.4 }), of: stuff.body, at: [0, -3.4, 0] });
  head.position.y = 10.4;
  head.rotation.set(-0.5, 0, 0);
  return put(group, { geometry: drum({ wide: 6.4, top: 5.8, tall: 0.7 }), of: stuff.body }, { geometry: drum({ wide: 0.6, tall: 8 }), of: stuff.steel }, head);
}

/* the computer */

/** How many dots its screen has. A line of twelve letters fits, and five lines. */
const SCREEN = { columns: 94, rows: 67 };

export class Computer {
  constructor() {
    this.group = new THREE.Group();
    this.canvas = Object.assign(document.createElement("canvas"), { width: SCREEN.columns, height: SCREEN.rows });
    this.pen = defined(this.canvas.getContext("2d"), "a screen to write on");
    this.picture = new THREE.CanvasTexture(this.canvas);
    Object.assign(this.picture, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    const glass = matter({ tone: 0.02, glow: 0.03, print: this.picture, printing: { ink: "lime", tone: 0, glow: 1 } });
    put(this.group,
      { geometry: box({ wide: 13, tall: 1.4, deep: 12, round: 0.3 }), of: stuff.dark },
      { geometry: box({ wide: 16, tall: 15.5, deep: 14, round: 0.7, corner: 1 }), of: stuff.pale, at: [0, 1.2, 0] },
      { geometry: box({ wide: 13.2, tall: 9.9, deep: 0.8, round: 0.35, corner: 0.8 }), of: stuff.body, at: [0, 5.3, 7] },
      { geometry: new THREE.PlaneGeometry(11.4, 8.2), of: glass, at: [0, 10.25, 7.46] },
      { geometry: box({ wide: 5.4, tall: 0.42, deep: 0.3, round: 0.1 }), of: stuff.dark, at: [3.2, 3.2, 7] },
      { geometry: box({ wide: 1, tall: 0.5, deep: 0.4, round: 0.1 }), of: stuff.limeGlow, at: [-5.6, 3.2, 7] },
      ...[0, 1, 2, 3].map((i) => ({ geometry: box({ wide: 9, tall: 0.36, deep: 0.4, round: 0.1 }), of: stuff.dark, at: [0, 16.62, -4 + i * 1.5] })));
    this.show({ lines: [], hasCaret: true });
  }

  /** Writes on the screen, a line at a time. */
  show({ lines, hasCaret }) {
    const now = JSON.stringify([lines, hasCaret]);
    if (now === this.shown) return;
    this.shown = now;
    const { pen, canvas } = this;
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.font = '11px "Departure Mono"';
    pen.textBaseline = "alphabetic";
    pen.fillStyle = "#fff";
    lines.forEach((line, i) => pen.fillText(line, 4, 12 + i * 12));
    const last = Math.max(0, lines.length - 1);
    if (hasCaret) pen.fillRect(4 + (lines.at(-1)?.length ?? 0) * 7 + 1, 4 + last * 12, 6, 10);
    this.picture.needsUpdate = true;
  }
}

/* pedals */

export class Pedal {
  constructor({ ink, name }) {
    this.group = new THREE.Group();
    this.name = name;
    this.lamp = matter({ ink: "white", tone: 0.2, glow: 0 });
    this.stomp = build({ geometry: drum({ wide: 2.3, tall: 0.8, top: 2.1 }), of: stuff.steel, at: [0, 3.5, 2.7] });
    const face = new THREE.Group();
    face.position.set(0, 2.84, -0.4);
    face.rotation.set(...LYING);
    const size = Math.min(3.1, 8.1 / setLine({ set: "narrow", text: name }).wide);
    const words = label({ text: name, size, set: "narrow" });
    words.position.set(0, 0.2, 0.1);
    face.add(words);
    this.body = new THREE.Group();
    put(this.body,
      { geometry: box({ wide: 9, tall: 2.8, deep: 12, round: 0.35, corner: 0.6 }), of: matter({ ink, tone: 1.45 }) },
      { geometry: drum({ wide: 3.1, tall: 0.4 }), of: stuff.dark, at: [0, 2.8, 2.7] },
      { geometry: drum({ wide: 1.9, tall: 1.5, top: 1.7 }), of: stuff.dark, at: [-2.4, 2.8, -4] },
      { geometry: drum({ wide: 1.9, tall: 1.5, top: 1.7 }), of: stuff.dark, at: [2.4, 2.8, -4] },
      { geometry: box({ wide: 0.3, tall: 0.2, deep: 1, round: 0.05 }), of: stuff.bright, at: [-2.4, 4.3, -4.3], turn: [0, 0.6, 0] },
      { geometry: box({ wide: 0.3, tall: 0.2, deep: 1, round: 0.05 }), of: stuff.bright, at: [2.4, 4.3, -4.3], turn: [0, -0.4, 0] },
      { geometry: new THREE.SphereGeometry(0.62, 14, 8), of: this.lamp, at: [0, 3, -4] },
      { geometry: drum({ wide: 1.5, tall: 1.4 }), of: stuff.steel, at: [-5, 1.5, 0], turn: [0, 0, Math.PI / 2] },
      { geometry: drum({ wide: 1.5, tall: 1.4 }), of: stuff.steel, at: [6.2, 1.5, 0], turn: [0, 0, Math.PI / 2] },
      this.stomp, face);
    this.group.add(this.body);
    this.isOn = false;
    this.dip = spring({ stiffness: 500, damping: 16 });
  }

  press() { this.dip.velocity = 16; }

  step({ dt }) {
    this.dip.step(dt);
    this.stomp.position.y = 3.5 - clamp(this.dip.value, 0, 1) * 0.7;
    this.body.position.y = -clamp(this.dip.value, 0, 1) * 0.25;
    this.lamp.uniforms.ink.value = this.isOn ? 1 : 0;
    this.lamp.uniforms.glow.value = this.isOn ? 1 : 0;
  }
}

/* a room, with a door */

export class Room {
  constructor() {
    this.group = new THREE.Group();
    const wall = matter({ tone: 0.34, isBothSides: true });
    const [wide, tall, deep, thick] = [20, 14, 17, 1];
    const [doorWide, doorTall] = [6.4, 10.6];
    this.inside = { wide, tall, deep };
    const side = (wide - doorWide) / 2;
    const front = deep / 2;
    this.shell = new THREE.Group();
    this.group.add(this.shell);
    put(this.shell,
      { geometry: box({ wide, tall, deep: thick, round: 0.1 }), of: wall, at: [0, 0, -front] },
      { geometry: box({ wide: thick, tall, deep, round: 0.1 }), of: wall, at: [-wide / 2 + thick / 2, 0, 0] },
      { geometry: box({ wide: thick, tall, deep, round: 0.1 }), of: wall, at: [wide / 2 - thick / 2, 0, 0] },
      { geometry: box({ wide: side, tall, deep: thick, round: 0.1 }), of: wall, at: [-(wide - side) / 2, 0, front] },
      { geometry: box({ wide: side, tall, deep: thick, round: 0.1 }), of: wall, at: [(wide - side) / 2, 0, front] },
      { geometry: box({ wide: doorWide + 0.2, tall: tall - doorTall, deep: thick, round: 0.1 }), of: wall, at: [0, doorTall, front] },
      { geometry: box({ wide: wide + 1.6, tall: 1.1, deep: deep + 1.6, round: 0.2 }), of: stuff.body, at: [0, tall, 0] });
    this.door = new THREE.Group();
    this.door.position.set(doorWide / 2, 0, front);
    put(this.door, { geometry: box({ wide: doorWide, tall: doorTall - 0.15, deep: 0.55, round: 0.1 }), of: stuff.pale, at: [-doorWide / 2, 0, 0] }, { geometry: new THREE.SphereGeometry(0.45, 12, 8), of: stuff.lime, at: [0.9 - doorWide, 5, 0.6] });
    this.shell.add(this.door);
    this.puff = spring({ stiffness: 360, damping: 15 });
  }

  /** `open` goes from shut to wide open, and `level` is how loud it is. What can't get out pushes at the walls. */
  step({ open, level, dt }) {
    this.door.rotation.y = open * 1.9;
    this.puff.target = reduceMotion ? 0 : level * (1 - open);
    const puff = this.puff.step(dt);
    this.shell.scale.set(1 + puff * 0.08, 1 + puff * 0.03, 1 + puff * 0.08);
  }
}

/* pi, big enough to walk through */

export function gate({ tall = 27 } = {}) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.62, 0.72);
  shape.quadraticCurveTo(-0.54, 1, -0.3, 1);
  shape.lineTo(0.62, 1).lineTo(0.62, 0.79).lineTo(0.42, 0.79);
  shape.lineTo(0.42, 0.24).quadraticCurveTo(0.42, 0.16, 0.5, 0.16).lineTo(0.62, 0.18).lineTo(0.62, 0.01);
  shape.quadraticCurveTo(0.5, 0, 0.42, 0).quadraticCurveTo(0.2, 0, 0.2, 0.22);
  shape.lineTo(0.2, 0.79).lineTo(-0.1, 0.79);
  shape.quadraticCurveTo(-0.11, 0.3, -0.22, 0).lineTo(-0.46, 0);
  shape.quadraticCurveTo(-0.33, 0.35, -0.32, 0.79);
  shape.quadraticCurveTo(-0.42, 0.79, -0.47, 0.68);
  shape.closePath();
  const geometry = slab({ shapes: shape, depth: 0.2, bevel: 0.012, curves: 8 });
  // The light's behind it, so what you see of it is mostly its outline.
  const mesh = new THREE.Mesh(geometry, matter({ tone: 0.14 }));
  mesh.scale.setScalar(tall);
  mesh.position.z = tall * 0.1;
  return new THREE.Group().add(mesh);
}

/* a floppy disk. The app would nearly fit on one. */

export class Floppy {
  constructor({ wide = 13 } = {}) {
    this.group = new THREE.Group();
    this.disk = new THREE.Group();
    const s = wide / 90;
    const body = new THREE.Shape();
    body.moveTo(-45, 0);
    body.lineTo(45, 0).lineTo(45, 88).lineTo(39, 94).lineTo(-45, 94);
    body.closePath();
    const plate = (geometry, of, at) => ({ geometry, of, at });
    const flat = ({ wide: w, tall: h, deep }) => slab({ shapes: new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => new THREE.Vector2(x, y))), depth: deep, bevel: 0.5 });
    const inner = put(new THREE.Group(),
      plate(slab({ shapes: body, depth: 9, bevel: 1.2 }), stuff.lime, [0, 0, 4.5]),
      plate(flat({ wide: 50, tall: 31, deep: 1.4 }), stuff.steel, [-2, 63, 5.6]),
      plate(flat({ wide: 11, tall: 23, deep: 1.6 }), stuff.dark, [9, 67, 6]),
      plate(flat({ wide: 70, tall: 50, deep: 1.2 }), stuff.bright, [0, 4, 5.4]),
      plate(flat({ wide: 70, tall: 9, deep: 1.4 }), stuff.dark, [0, 45, 5.5]),
      plate(flat({ wide: 6, tall: 6, deep: 1 }), stuff.dark, [38, 4, 5]));
    const name = label({ text: "computer,", size: 13, set: "normal" });
    name.position.set(0, 27, 6.2);
    const last = label({ text: "listen", size: 13, set: "normal" });
    last.position.set(-9, 14, 6.2);
    inner.add(name, last);
    inner.scale.setScalar(s);
    this.disk.add(inner);
    this.group.add(this.disk);
    this.tall = 94 * s;
    this.sunk = spring({ stiffness: 150, damping: 15 });
  }

  /** It floats over its slot until somebody wants it. */
  step({ isIn, time, dt }) {
    this.sunk.target = isIn ? 1 : 0;
    this.sunk.step(dt);
    const floats = 1 - clamp(this.sunk.value);
    this.disk.position.y = mix(3.4, -this.tall * 0.8, this.sunk.value) + (reduceMotion ? 0 : Math.sin(time * 1.3) * 0.5 * floats);
    this.disk.rotation.y = reduceMotion ? 0.3 : Math.sin(time * 0.6) * 0.5 * floats;
  }
}
