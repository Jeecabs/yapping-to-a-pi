// Turns the words on the page into a map the lines can follow. For every spot
// around them it holds how far away the nearest letter is, in CSS pixels. Less
// than nothing means you're standing in one.

import { defined, invariant } from "./listen.js";

const sheet = document.createElement("canvas");
const pen = defined(sheet.getContext("2d", { willReadFrequently: true }), "a canvas to draw on");

/**
 * How wide the page sets its big words, as percentages. Safari's canvas only
 * draws letters at their normal width, so each of these is loaded as a family
 * of its own that doesn't come any other way.
 */
const WIDTHS = [87.5, 100, 112.5, 125, 150];
const familyOf = (width) => `Anybody ${width}`;

export function loadLetters() {
  return Promise.all(WIDTHS.map(async (width) => {
    const face = new FontFace(familyOf(width), "url(fonts/anybody.woff2)", { weight: "100 900", stretch: `${width}%` });
    document.fonts.add(await face.load());
  }));
}

/** Every letter in an element, where the browser put it. */
function lettersIn(element) {
  const style = getComputedStyle(element);
  const width = parseFloat(style.fontStretch);
  invariant(WIDTHS.includes(width), `letters ${style.fontStretch} wide to be loaded`);
  const font = `${style.fontWeight} ${style.fontSize} "${familyOf(width)}"`;
  pen.font = font;
  const { fontBoundingBoxAscent: above, fontBoundingBoxDescent: below } = pen.measureText("x");
  const letters = [];
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    const node = texts.currentNode;
    [...(node.textContent ?? "")].forEach((letter, i) => {
      if (!letter.trim()) return;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const box = range.getBoundingClientRect();
      if (box.width) letters.push({ letter, x: box.left, y: box.top + box.height * above / (above + below), width: box.width });
    });
  }
  return { letters, font, size: parseFloat(style.fontSize) };
}

const FAR = 1e20;
let line = new Float64Array(0);
let from = new Float64Array(0);
let hull = new Uint16Array(0);

/** One row or column of the squared distance to the nearest zero, by Felzenszwalb and Huttenlocher's method. */
function sweep({ grid, start, stride, length }) {
  for (let q = 0; q < length; q++) line[q] = grid[start + q * stride];
  hull[0] = 0;
  from[0] = -FAR;
  from[1] = FAR;
  for (let q = 1, k = 0; q < length; q++) {
    let meets = 0;
    do {
      const r = hull[k];
      meets = (line[q] - line[r] + q * q - r * r) / (q - r) / 2;
    } while (meets <= from[k] && --k > -1);
    k += 1;
    hull[k] = q;
    from[k] = meets;
    from[k + 1] = FAR;
  }
  for (let q = 0, k = 0; q < length; q++) {
    while (from[k + 1] < q) k += 1;
    const r = hull[k];
    grid[start + q * stride] = line[r] + (q - r) ** 2;
  }
}

function spread({ grid, width, height }) {
  const longest = Math.max(width, height);
  if (line.length < longest) {
    line = new Float64Array(longest);
    from = new Float64Array(longest + 1);
    hull = new Uint16Array(longest);
  }
  for (let x = 0; x < width; x++) sweep({ grid, start: x, stride: width, length: height });
  for (let y = 0; y < height; y++) sweep({ grid, start: y * width, stride: 1, length: width });
}

/**
 * Maps an element's letters. The map covers them and a margin, or a bigger
 * element if one's given as `across`. `at` is where the map sits, measured from
 * the corner of whichever element it covers, so it can follow it around.
 */
export function mapOf({ element, across = null, margin = 36, most = 3.4e5 }) {
  const { letters, font, size } = lettersIn(element);
  const corner = (across ?? element).getBoundingClientRect();
  if (!letters.length || !corner.width) return null;
  const xs = letters.map(({ x }) => x);
  const ys = letters.map(({ y }) => y);
  const box = across
    ? { x: corner.left, y: corner.top, width: corner.width, height: corner.height }
    : {
      x: Math.min(...xs) - margin,
      y: Math.min(...ys) - size * 0.86 - margin,
      width: Math.max(...letters.map(({ x, width }) => x + width)) - Math.min(...xs) + margin * 2,
      height: Math.max(...ys) - Math.min(...ys) + size * 1.12 + margin * 2,
    };
  const scale = Math.min(1, Math.sqrt(most / (box.width * box.height)));
  const width = Math.max(2, Math.round(box.width * scale));
  const height = Math.max(2, Math.round(box.height * scale));
  if (sheet.width < width) sheet.width = width;
  if (sheet.height < height) sheet.height = height;
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, width, height);
  pen.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
  pen.font = font;
  pen.textBaseline = "alphabetic";
  pen.fillStyle = "#000";
  for (const { letter, x, y } of letters) pen.fillText(letter, x, y);
  const { data } = pen.getImageData(0, 0, width, height);
  const outside = new Float64Array(width * height);
  const inside = new Float64Array(width * height);
  for (let i = 0; i < outside.length; i++) {
    // An edge runs through any spot that's partly covered, and how much says where.
    const ink = data[i * 4 + 3] / 255;
    outside[i] = ink === 1 ? 0 : ink === 0 ? FAR : Math.max(0, 0.5 - ink) ** 2;
    inside[i] = ink === 0 ? 0 : ink === 1 ? FAR : Math.max(0, ink - 0.5) ** 2;
  }
  spread({ grid: outside, width, height });
  spread({ grid: inside, width, height });
  const map = new Float32Array(width * height);
  for (let i = 0; i < map.length; i++) map[i] = Math.max(-2000, Math.min(4000, (Math.sqrt(outside[i]) - Math.sqrt(inside[i])) / scale));
  return { data: map, width, height, at: { x: box.x - corner.left, y: box.y - corner.top, width: box.width, height: box.height } };
}
