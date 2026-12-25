// One mouth made out of three photographs: shut, half open and wide open. The
// edges of the lips are traced in each, so anything in between can be worked
// out, and it can say whatever the page types.

import { damp } from "./listen.js";

/** How wide the photographs are. */
const WIDTH = 872;

// Where the edges are, across each photograph: the top of the top lip, where the
// mouth starts and stops, and the bottom of the bottom lip.
const SHUT = [
  [88, 248, 249, 249, 251], [120, 205, 246, 247, 285], [150, 180, 244, 245, 315], [200, 150, 238, 239, 345],
  [250, 125, 230, 232, 370], [300, 108, 226, 228, 384], [360, 97, 224, 227, 389], [400, 103, 225, 230, 391],
  [436, 116, 227, 232, 392], [474, 103, 225, 230, 391], [512, 97, 225, 227, 389], [560, 110, 226, 228, 385],
  [600, 127, 230, 232, 375], [650, 152, 238, 239, 352], [700, 185, 243, 244, 322], [740, 218, 245, 246, 290],
  [776, 246, 247, 247, 250],
];
const HALF = [
  [88, 268, 269, 270, 272], [120, 222, 264, 270, 315], [150, 190, 259, 275, 350], [200, 152, 240, 287, 392],
  [250, 122, 224, 293, 422], [300, 103, 213, 292, 438], [355, 92, 209, 294, 446], [400, 99, 208, 301, 449],
  [434, 112, 208, 304, 449], [470, 99, 208, 301, 448], [512, 92, 210, 296, 445], [560, 102, 214, 293, 438],
  [600, 118, 223, 293, 425], [650, 145, 241, 288, 400], [700, 180, 259, 277, 365], [740, 215, 263, 270, 325],
  [776, 264, 266, 268, 271],
];
const OPEN = [
  [84, 330, 332, 334, 336], [104, 262, 332, 334, 440], [140, 206, 330, 342, 512], [160, 184, 296, 374, 545],
  [180, 165, 266, 412, 570], [200, 150, 246, 440, 590], [250, 118, 206, 501, 630], [300, 98, 193, 533, 657],
  [355, 88, 188, 547, 673], [400, 96, 189, 552, 679], [434, 108, 192, 554, 681], [470, 96, 189, 551, 679],
  [512, 88, 187, 546, 674], [560, 98, 192, 531, 660], [610, 120, 206, 494, 631], [650, 148, 232, 444, 590],
  [680, 172, 272, 394, 552], [704, 194, 322, 350, 520], [730, 226, 331, 337, 468], [770, 330, 332, 334, 336],
];

const ACROSS = 128;

/** A smooth line through some points that never swings past them. */
function curve(points, column) {
  const slopes = points.slice(1).map((point, i) => (point[column] - points[i][column]) / (point[0] - points[i][0]));
  const tangents = points.map((_, i) => {
    const [before, after] = [slopes[i - 1], slopes[i]];
    if (before === undefined || after === undefined || before * after <= 0) return 0;
    return 2 * before * after / (before + after);
  });
  return (x) => {
    if (x <= points[0][0]) return points[0][column];
    const i = points.findIndex(([along]) => along > x) - 1;
    if (i < 0) return points[points.length - 1][column];
    const width = points[i + 1][0] - points[i][0];
    const t = (x - points[i][0]) / width;
    return (1 + 2 * t) * (1 - t) ** 2 * points[i][column] + t * (1 - t) ** 2 * width * tangents[i]
      + t * t * (3 - 2 * t) * points[i + 1][column] + t * t * (t - 1) * width * tangents[i + 1];
  };
}

/** The edges as a grid of numbers: a row for each photograph, four edges to a spot. */
export function edges() {
  const data = new Float32Array(ACROSS * 3 * 4);
  [SHUT, HALF, OPEN].forEach((points, row) => {
    const lines = [1, 2, 3, 4].map((column) => curve(points, column));
    for (let i = 0; i < ACROSS; i++) {
      const x = (i + 0.5) / ACROSS * WIDTH;
      data.set(lines.map((at) => at(x)), (row * ACROSS + i) * 4);
    }
  });
  return { data, width: ACROSS, height: 3 };
}

/** How open and how wide a mouth is on each letter. */
const SHAPES = {
  a: [0.92, 1], e: [0.55, 1.07], i: [0.44, 1.1], o: [0.74, 0.74], u: [0.42, 0.66], y: [0.34, 1.08],
  m: [0, 1], b: [0, 1], p: [0, 1], f: [0.1, 1.03], v: [0.1, 1.03], w: [0.2, 0.62], q: [0.2, 0.64],
  l: [0.42, 1], r: [0.26, 0.84], h: [0.4, 1], t: [0.2, 1.02], d: [0.22, 1.02], n: [0.22, 1.03],
  s: [0.15, 1.08], z: [0.15, 1.08], c: [0.2, 1.03], k: [0.32, 1], g: [0.3, 1],
};
const VOWELS = "aeiouy";

/** A mouth that says words as they're typed. */
export class Lips {
  constructor() {
    this.open = 0;
    this.wide = 1;
    this.line = [];
  }

  /** Works through a word's letters in about the time it takes to say it. */
  say(word) {
    const letters = [...word.toLowerCase()].filter((letter) => SHAPES[letter]);
    const beats = Math.max(1, Math.round(word.length / 3));
    const lengths = letters.map((letter) => (VOWELS.includes(letter) ? 1.7 : 1));
    const all = lengths.reduce((sum, length) => sum + length, 0);
    const seconds = 0.05 + beats * 0.115;
    this.line = letters.map((letter, i) => ({ shape: SHAPES[letter], seconds: seconds * lengths[i] / all }));
  }

  /** `level` keeps it moving when somebody's still talking after the words run out. */
  step({ dt, isTalking, level }) {
    let [open, wide] = isTalking ? [0.06 + level * 0.85, 1] : [0, 1];
    const now = this.line[0];
    if (now && isTalking) {
      [open, wide] = now.shape;
      open *= 0.7 + level * 0.45;
      now.seconds -= dt;
      if (now.seconds <= 0) this.line.shift();
    } else if (!isTalking) {
      this.line = [];
    }
    this.open = damp(this.open, open, 24, dt);
    this.wide = damp(this.wide, wide, 18, dt);
  }
}
