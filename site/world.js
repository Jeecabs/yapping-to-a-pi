// The world is the logo. A big "c" and its comma lie flat in the dark, and
// everything else stands on them. x goes right, y goes up the page and z comes
// off it, so from straight above it's the logo, and from the side it's an island.

import * as THREE from "./three/three.min.js";
import { Babble, clamp, damp, defined, mix, range, reduceMotion, smooth } from "./listen.js";
import { matter, NO_SHADOW } from "./darkroom.js";
import { COMMA, enlarge, letterGeometry, logoC, logoComma, rope, setLine, slab } from "./shapes.js";
import { Computer, Floppy, Key, Monitor, Pedal, Room, Sign, gate, microphone } from "./things.js";

/** Half as tall as the c. */
const SIZE = 104;
const THICK = 34;
/** How high up letters drop from. It's behind you. */
const FROM_ABOVE = 640;
const RADIANS = Math.PI / 180;

// Tops and sides. From above they're letters like any other. Down on them, they're the ground.
const ground = [matter({ tone: 1 }), matter({ tone: 0.3 })];
const lime = [matter({ ink: "lime", tone: 1 }), matter({ ink: "lime", tone: 0.34 })];
const letters = [matter({ tone: 1 }), matter({ tone: 0.55 })];

/** Somewhere to stand things, and which way its front looks. Inside it, x is right, y is up and z comes towards you. */
class Place {
  constructor({ x, y, facing }) {
    this.facing = facing;
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    const [sin, cos] = [Math.sin(facing * RADIANS), Math.cos(facing * RADIANS)];
    this.group.matrix.makeBasis(new THREE.Vector3(-sin, cos, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(cos, sin, 0)).setPosition(x, y, 0);
  }

  /** A spot in here, out in the world. */
  out(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(this.group.matrix); }
  spot(x, y, z) { return this.out(x, y, z).toArray(); }

  add(...things) {
    this.group.add(...things.map((thing) => thing.group ?? thing));
    return this;
  }
}

/** A place on the c, `turn` degrees round it from the right. Its front looks outwards, and it's a bit nearer that edge. */
function onTheC(turn) {
  const a = turn * RADIANS;
  const [across, down] = [SIZE * 0.69, SIZE * 0.765];
  const way = Math.atan2(Math.sin(a) / down, Math.cos(a) / across);
  const facing = way / RADIANS;
  return new Place({ x: across * Math.cos(a) + Math.cos(way) * 7, y: down * Math.sin(a) + Math.sin(way) * 7, facing: facing < 0 ? facing + 360 : facing });
}

const boundsOf = ({ set, letter }) => {
  const geometry = letterGeometry({ set, letter, depth: 0.11 });
  geometry.computeBoundingBox();
  return defined(geometry.boundingBox, "how big a letter is");
};

/* the name */

/** "computer, listen", lying flat. The c stays. The comma comes over and knocks the rest off. */
class Name {
  constructor() {
    this.group = new THREE.Group();
    const o = boundsOf({ set: "normal", letter: "o" });
    const em = SIZE * 2 / (o.max.y - o.min.y);
    const base = -SIZE - o.min.y * em;
    const start = -SIZE * 0.98 - boundsOf({ set: "normal", letter: "c" }).min.x * em;
    this.letters = [];
    const add = ({ text, y, isKept = () => true }) => {
      const { placed, wide } = setLine({ set: "normal", text, tight: -0.035 });
      for (const { letter, x, wide: own } of placed) {
        if (!isKept(letter)) continue;
        const mesh = new THREE.Mesh(letterGeometry({ set: "normal", letter, depth: 0.11 }), letters);
        mesh.scale.setScalar(em);
        this.group.add(mesh);
        this.letters.push({ mesh, home: new THREE.Vector3(start + x * em, y, 0), wide: own * em, spin: Math.random() - 0.5, isLow: y < base - 1, lift: 0 });
      }
      return { placed, wide: wide * em };
    };
    const { placed, wide } = add({ text: "computer,", y: base, isKept: (letter) => !"c,".includes(letter) });
    add({ text: "listen", y: base - em * 0.8 });
    const comma = defined(placed.at(-1), "a comma at the end of the name");
    /** Where the comma starts, and where it ends up. */
    this.commaFrom = start + (comma.x + boundsOf({ set: "normal", letter: "," }).min.x) * em + em * 0.02;
    this.commaTo = COMMA.x * SIZE;
    this.box = { left: -SIZE * 0.98, right: start + wide, top: base + em * 0.7, bottom: base - em * 0.8 };
    this.em = em;
    this.base = base;
  }

  /** Where the comma is, when it's `s` of the way over. */
  commaAt(s) { return mix(this.commaFrom, this.commaTo, s); }

  /** How far up or down a letter is. They drop in one after another, and sink the same way. */
  heightOf({ order, sunk, arrived }) {
    const up = 1 - clamp(arrived * 2 - order);
    const low = clamp(sunk * 1.6 - order * 0.6);
    return up ** 2 * FROM_ABOVE - low ** 2 * SIZE * 16;
  }

  /** Letters come up to meet the lamp when it's over them. */
  riseOf({ x, y, lamp }) {
    if (reduceMotion) return 0;
    const near = Math.hypot(x - lamp.x, y - lamp.y) / (this.em * 0.62);
    return Math.exp(-near * near) * 84;
  }

  /** `arrived` brings them in at the start, and `sunk` takes them all down, to make room for what you said. */
  step({ slid, sunk, arrived, level, lamp, time, dt }) {
    const edge = this.commaAt(slid);
    this.group.visible = slid < 1;
    if (!this.group.visible) return;
    this.letters.forEach((letter, i) => {
      const { mesh, home, wide, spin, isLow } = letter;
      // It gets hit when the comma reaches it, and it's well on its way by the time the comma's past.
      const hit = this.commaFrom - (home.x + wide);
      const gone = clamp((this.commaFrom - edge - hit + (isLow ? 40 : 0)) / (SIZE * 4));
      mesh.visible = gone < 0.98;
      const shake = level * 40 * (0.3 + 0.7 * Math.abs(Math.sin(i * 1.7 + time * 9)));
      letter.lift = damp(letter.lift, shake + this.riseOf({ x: home.x + wide / 2, y: home.y + this.em * 0.28, lamp }), 16, dt);
      const drop = gone ** 1.6;
      mesh.position.set(home.x - drop * 80 * (1 + spin), home.y - drop * 60 * spin, letter.lift - drop * 900 + this.heightOf({ order: (i + 1) / this.letters.length, sunk, arrived }));
      mesh.rotation.set(drop * 3 * (spin + 0.7), drop * -4.5, drop * 3 * spin);
    });
  }
}

/** What you said, as big as it goes, where the name was. */
class Said {
  constructor({ box }) {
    this.group = new THREE.Group();
    this.box = box;
    this.sets = new Map();
    this.now = null;
    /** How much of it's landed, how far the name's sunk out of its way, and where it's coming from or going to. */
    this.on = 0;
    this.sunk = 0;
    this.away = FROM_ABOVE;
  }

  /** It's as wide as the name, and `tall` times that high. */
  setUp({ tall }) {
    const { left, right, top, bottom } = this.box;
    const [middle, half] = [(top + bottom) / 2, (right - left) * tall / 2];
    this.space = { left, right, top: middle + half, bottom: middle - half };
    this.sets.clear();
  }

  /** Breaks it into as many lines as make the letters biggest. */
  fit(text) {
    const words = text.split(" ");
    const { left, right, top, bottom } = defined(this.space, "some space to fill");
    const options = words.map((_, i) => i + 1).map((count) => {
      const lines = [];
      const each = setLine({ set: "narrow", text }).wide / count;
      for (const word of words) {
        const line = lines.at(-1);
        const longer = line === undefined ? word : `${line} ${word}`;
        if (line !== undefined && (lines.length === count || setLine({ set: "narrow", text: longer }).wide < each * 1.12)) lines[lines.length - 1] = longer;
        else lines.push(word);
      }
      const widest = Math.max(...lines.map((line) => setLine({ set: "narrow", text: line }).wide));
      return { lines, size: Math.min((right - left) / widest, (top - bottom) / (lines.length * 0.86 + 0.06)) };
    });
    return options.reduce((a, b) => (b.size > a.size ? b : a));
  }

  show(text) {
    if (!this.sets.has(text)) {
      const { lines, size } = this.fit(text);
      const set = new THREE.Group();
      const { left, top, bottom } = this.space;
      const first = (top + bottom) / 2 + (lines.length * 0.86 / 2 - 0.72) * size;
      let i = 0;
      set.userData.letters = lines.flatMap((line, row) => setLine({ set: "narrow", text: line }).placed.map(({ letter, x }) => {
        const mesh = new THREE.Mesh(letterGeometry({ set: "narrow", letter, depth: 0.2 }), letters);
        mesh.scale.setScalar(size);
        mesh.position.set(left + x * size, first - row * 0.86 * size, 0);
        set.add(mesh);
        return { mesh, order: i++ };
      }));
      this.sets.set(text, set);
    }
    this.now = this.sets.get(text);
    this.group.clear();
    this.group.add(this.now);
  }

  /**
   * The name sinks, and this drops in where it was. Then this sinks, and the name
   * comes back up. `left` is how far off down the page you've got, from 0 to 1.
   * It hurries them along, because you're about to land on the name's first letter.
   */
  step({ on, left, dt }) {
    const sunk = reduceMotion ? on : damp(this.sunk, on || this.on > 0.25 ? 1 : 0, on ? 9 : 5, dt);
    this.sunk = Math.min(sunk, 1 - range(left, 0.4, 1));
    const landed = reduceMotion ? on : damp(this.on, on && this.sunk > 0.6 ? 1 : 0, on ? 3.6 : 8, dt);
    this.on = Math.min(landed, 1 - range(left, 0, 0.5));
    // If it's told to go before it's landed, it goes back the way it came.
    if (this.on < 0.02) this.away = FROM_ABOVE;
    if (this.on > 0.96) this.away = -SIZE * 14;
    this.group.visible = this.on > 0.01;
    const list = this.now?.userData.letters ?? [];
    for (const { mesh, order } of list) mesh.position.z = (1 - clamp(this.on * 1.8 - (order / list.length) * 0.8)) ** 2 * this.away;
  }
}

/* all of it */

export class World {
  constructor() {
    this.scene = new THREE.Scene();
    this.name = new Name();
    this.said = new Said({ box: this.name.box });
    this.babble = new Babble();
    this.dust = this.makeDust();

    this.island = new THREE.Group();
    this.island.add(new THREE.Mesh(slab({ shapes: enlarge(logoC(), SIZE), depth: THICK, bevel: 0.9, curves: 1 }), ground));
    this.comma = new THREE.Group();
    this.comma.add(new THREE.Mesh(slab({ shapes: enlarge(logoComma(), SIZE * COMMA.size), depth: THICK, bevel: 0.9, curves: 1 }), lime));
    this.comma.position.y = COMMA.y * SIZE;
    this.rise = { c: 0, comma: 0 };
    this.scene.add(this.name.group, this.said.group, this.island, this.comma, this.dust);

    /** In the order you get to them. */
    this.places = {
      key: onTheC(40), talk: onTheC(88), type: onTheC(136), clean: onTheC(183), room: onTheC(231), pi: onTheC(283),
      get: new Place({ x: SIZE * (COMMA.x + 0.6 * COMMA.size), y: SIZE * (COMMA.y + 0.42 * COMMA.size), facing: 350 }),
    };
    for (const place of Object.values(this.places)) this.scene.add(place.group);
    const { key, talk, type, clean, room, pi, get } = this.places;

    this.key = new Key();
    this.monitors = [new Monitor({ tall: 16 }), new Monitor({ tall: 16 })];
    this.mic = microphone();
    this.computer = new Computer();
    this.pedals = [["lime", "cleanup"], ["blue", "dictionary"], ["pink", "style"], ["paper", "voice edit"]].map(([ink, name]) => new Pedal({ ink, name }));
    this.room = new Room();
    this.gate = gate({ tall: 30 });
    this.floppy = new Floppy({ wide: 17 });
    key.add(this.key);
    talk.add(...this.monitors, this.mic);
    type.add(this.computer);
    clean.add(...this.pedals);
    room.add(this.room);
    pi.add(this.gate);
    get.add(this.floppy);

    /** The words that stand up in each place. */
    this.signs = {};
    /** From the key, past everything, to the comma. */
    this.cable = new THREE.Mesh(new THREE.BufferGeometry(), matter({ ink: "lime", tone: 0.9 }));
    this.cable.material.uniforms.pulse.value.set(26, 0.16, 0, 0);
    this.scene.add(this.cable);
    this.run = 0;
  }

  /** Puts everything where it goes on a screen this shape. `saidTall` is how much room there is for what you said. */
  setUp({ setup, saidTall }) {
    this.said.setUp({ tall: saidTall });
    if (setup === this.setup) return;
    this.setup = setup;
    // Anything there isn't room for stays away.
    const stand = (thing, spot) => {
      const group = thing.group ?? thing;
      group.visible = Boolean(spot);
      if (!spot) return;
      const { at, turn = 0, size = 1 } = spot;
      group.position.set(...at);
      group.rotation.y = turn;
      group.scale.setScalar(size);
    };
    for (const name of ["key", "mic", "computer", "room", "gate", "floppy"]) stand(this[name], setup[name]);
    this.pedals.forEach((pedal, i) => stand(pedal, defined(setup.pedals[i], "somewhere for every pedal")));
    // One's the other in a mirror.
    const { at: [x, y, z], turn, size } = setup.monitors;
    this.monitors.forEach((monitor, i) => stand(monitor, i ? { at: [x, y, z], turn: -turn, size } : { at: [-x, y, z], turn, size }));

    for (const sign of Object.values(this.signs)) sign.group.removeFromParent();
    this.signs = Object.fromEntries(Object.entries(setup.signs).map(([name, { place, ...words }]) => {
      const sign = new Sign(words);
      this.places[place].add(sign);
      return [name, sign];
    }));

    const spots = Object.entries(setup.cable).flatMap(([name, list]) => list.map(([x, z, y = 0.4]) => this.places[name].out(x, y, z)));
    this.cable.geometry.dispose();
    this.cable.geometry = rope({ steps: 420, thick: 0.8, spots });
  }

  /** A few dots in the dark, so you can tell you're moving. */
  makeDust() {
    const spots = Array.from({ length: 420 }, () => {
      const [turn, out] = [Math.random() * Math.PI * 2, 150 + Math.random() * 420];
      return [Math.cos(turn) * out, Math.sin(turn) * out, (Math.random() - 0.4) * 340];
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(spots.flat(), 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(spots.flatMap(() => [0, 0, 1]), 3));
    const dust = new THREE.Points(geometry, matter({ tone: 0, glow: 0.7, isDots: true }));
    dust.layers.set(NO_SHADOW);
    return dust;
  }

  /** Where the noise comes from, wherever you are. */
  mouthAt(t) {
    if (t < 0.8 || t > 7.8) return new THREE.Vector3((this.name.box.left + this.name.box.right) / 2 * (t < 0.5 ? 1 : 0), 0, 0);
    const { key, talk, type, clean, room, pi, get } = this.places;
    // What it comes out of, and how far that is from its front.
    const [place, thing, front] = defined([
      [key, this.key, 3], [talk, this.monitors[Math.random() < 0.5 ? 0 : 1], 6.5], [type, this.computer, 7.5], [clean, this.pedals[0], 1],
      [room, this.room, -6], [pi, this.gate, 0], [get, this.floppy, 0],
    ][clamp(Math.floor(t + 0.15), 1, 7) - 1], "somewhere for the noise to come from");
    const { x, z } = (thing.group ?? thing).position;
    return place.out(x, 0, z + front);
  }

  /** The cleanup pedal, which is where it all starts being tidy. */
  get cleanupSpot() {
    const { x, z } = defined(this.pedals.at(0), "a cleanup pedal").group.position;
    return this.places.clean.out(x, 2, z + 1);
  }

  /**
   * `t` is how far down the page it is, `level` is how loud and `lamp` is where
   * the light is. The rest says what's being held, shut, tidied up or taken.
   */
  step(now) {
    const { t, dt, time, level, slid, isHeld, saidOn, arrived, isTidy, door, isTaken, lamp } = now;
    const murmur = this.babble.step(dt, !reduceMotion);
    const heard = Math.max(level, 0);
    this.said.step({ on: saidOn, left: range(t, 0.1, 0.42), dt });
    const { sunk } = this.said;
    const { name, island, comma, rise } = this;
    name.step({ slid, sunk, arrived, level: heard, lamp, time, dt });
    comma.position.x = name.commaAt(slid);
    // The c and the comma go along with the other letters until it's just the two of them.
    const above = t < 0.8 ? 1 - slid : 0;
    rise.c = damp(rise.c, above * (heard * 26 + name.riseOf({ x: 0, y: 0, lamp })), 16, dt);
    rise.comma = damp(rise.comma, above * (heard * 30 + name.riseOf({ x: comma.position.x + SIZE * 0.3, y: comma.position.y, lamp })), 16, dt);
    island.position.z = name.heightOf({ order: 0, sunk, arrived }) + rise.c;
    comma.position.z = name.heightOf({ order: 1, sunk, arrived }) + rise.comma;
    const landed = range(t, 0.72, 0.95) * (1 - range(t, 7.5, 7.95));
    ground[0].uniforms.tone.value = mix(1, 0.4, landed);
    lime[0].uniforms.tone.value = mix(1, 0.62, landed);

    const isDown = t > 0.42;
    for (const place of Object.values(this.places)) place.group.visible = isDown;
    this.cable.visible = isDown;
    this.dust.visible = isDown;
    if (!isDown) return;
    // Signs come up on the way to them, and go back down once they'd only be seen from behind.
    const up = (beat) => range(t, beat - 0.4, beat - 0.02) * (1 - range(t, beat + 0.9, beat + 1.1));
    const nearby = (beat) => Math.abs(t - beat - 0.3) < 1.4;
    const all = { time, dt };
    const swap = smooth(clamp(isTidy));
    const { signs } = this;
    signs.hold.step({ up: up(1), level: heard, ...all });
    signs.talk.step({ up: up(2), level: Math.max(heard, murmur * 0.7), ...all });
    signs.go.step({ up: up(3), level: heard, ...all });
    // One's all the way down before the other comes up.
    signs.messy.step({ up: up(4) * clamp(1 - swap * 2), jumble: 1, level: heard, ...all });
    signs.tidy.step({ up: up(4) * clamp(swap * 2 - 1), level: heard, ...all });
    signs.room.step({ up: up(5), level: heard * 0.4, ...all });
    signs.pi.step({ up: up(6), level: heard, ...all });
    signs.get.step({ up: up(7), level: heard, ...all });
    if (nearby(1)) this.key.step({ isDown: isHeld, dt });
    if (nearby(2)) for (const monitor of this.monitors) monitor.step({ level: Math.max(heard, murmur * 0.8), ...all });
    if (nearby(4)) for (const pedal of this.pedals) pedal.step({ dt });
    if (nearby(5)) this.room.step({ open: door, level: heard, dt });
    if (nearby(7)) this.floppy.step({ isIn: isTaken, ...all });
    if (!reduceMotion) this.run += dt * (0.7 + heard * 3);
    this.cable.material.uniforms.pulse.value.z = this.run;
    this.cable.material.uniforms.pulse.value.w = 0.55 + heard * 0.45;
  }
}
