// Shapes to build with. Things that stand up have y going up and z coming
// towards you. Things that lie flat are drawn in x and y, with z going up.

import * as THREE from "./three/three.min.js";
import { defined } from "./listen.js";
import { NARROW, NORMAL } from "./letters.js";

const SETS = { narrow: NARROW, normal: NORMAL };

/** Reads an outline like "M0 0L10 0Q12 4 10 8" into shapes, holes and all. Measured in ems. */
function shapesOf(outline) {
  const path = new THREE.ShapePath();
  for (const [, kind, numbers] of outline.matchAll(/([MLQ])([^MLQ]+)/g)) {
    const [a, b, c, d] = numbers.trim().split(" ").map((number) => Number(number) / 1000);
    if (kind === "M") path.moveTo(a, b);
    if (kind === "L") path.lineTo(a, b);
    if (kind === "Q") path.quadraticCurveTo(a, b, c, d);
  }
  return path.toShapes();
}

/** A flat shape with some thickness. Its face is at 0 and the rest goes back from there. */
export function slab({ shapes, depth, bevel = 0, curves = 6 }) {
  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: depth - bevel * 2, curveSegments: curves,
    bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelSegments: 1,
  });
  geometry.translate(0, 0, bevel - depth);
  return geometry;
}

const cut = new Map();

/** One letter, an em tall and `depth` ems thick. Each one's only cut once. */
export function letterGeometry({ set, letter, depth }) {
  const key = `${set} ${letter} ${depth}`;
  const [, outline] = defined(SETS[set][letter], `the letter ${letter} in the ${set} set`);
  if (!cut.has(key)) cut.set(key, slab({ shapes: shapesOf(outline), depth, bevel: 0.012 }));
  return cut.get(key);
}

/** Where each letter of a line goes, in ems, and how wide the whole thing is. */
export function setLine({ set, text, tight = -0.03 }) {
  const { closer, ...letters } = SETS[set];
  let x = 0;
  const placed = [...text].flatMap((letter, i) => {
    const pair = text.slice(i, i + 2);
    const wide = letter === " " ? 0.2 : defined(letters[letter], `the letter ${letter} in the ${set} set`)[0] / 1000;
    const spot = { letter, x, wide };
    x += wide + tight + (closer[pair] ?? 0) / 1000;
    return letter === " " ? [] : [spot];
  });
  return { placed, wide: x - tight };
}

/** A box with its corners taken off. Stands on 0. */
export function box({ wide, tall, deep, round = 0.25, corner = round }) {
  const [w, h] = [wide / 2, tall];
  const shape = new THREE.Shape();
  const r = Math.min(corner, w, h / 2);
  shape.moveTo(-w + r, 0);
  shape.lineTo(w - r, 0).quadraticCurveTo(w, 0, w, r);
  shape.lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, r).quadraticCurveTo(-w, 0, -w + r, 0);
  const geometry = slab({ shapes: shape, depth: deep, bevel: Math.min(round, deep / 2.2), curves: 4 });
  return geometry.translate(0, 0, deep / 2);
}

/** Something round, standing on 0. */
export function drum({ wide, tall, top = wide, sides = 28 }) {
  return new THREE.CylinderGeometry(top / 2, wide / 2, tall, sides).translate(0, tall / 2, 0);
}

/** Something turned on a lathe, from its outline: how far out it is at each height. */
export function turned({ outline, sides = 32 }) {
  return new THREE.LatheGeometry(outline.map(([out, high]) => new THREE.Vector2(out, high)), sides);
}

/** A line with some thickness, through a list of spots. */
export function rope({ spots, thick, steps = 200, isClosed = false }) {
  const curve = new THREE.CatmullRomCurve3(spots, isClosed, "centripetal");
  return new THREE.TubeGeometry(curve, steps, thick / 2, 7, isClosed);
}

/* the logo, traced from the app's icon. The c is 2 tall and its middle is at 0. */

export function logoC() {
  const cut = 0.2;
  const [outer, inner] = [{ rx: 0.98, ry: 1 }, { rx: 0.4, ry: 0.53 }];
  const [a, b] = [Math.asin(cut / outer.ry), Math.asin(cut / inner.ry)];
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, outer.rx, outer.ry, a, Math.PI * 2 - a, false);
  shape.lineTo(inner.rx * Math.cos(b), -cut);
  shape.absellipse(0, 0, inner.rx, inner.ry, Math.PI * 2 - b, b, true);
  shape.closePath();
  return shape;
}

/** Its comma, with the top left corner of the block at 0 across. */
export function logoComma() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.84);
  shape.lineTo(1, 0.84);
  shape.lineTo(1, 0.3);
  shape.quadraticCurveTo(1, -0.5, 0.2, -0.96);
  shape.lineTo(-0.26, -0.96);
  shape.lineTo(0.45, 0);
  shape.lineTo(0, 0);
  shape.closePath();
  return shape;
}

/** How big the comma is next to the c, and where it goes. */
export const COMMA = { size: 0.535, x: 1.04, y: -0.66 };

export function enlarge(shape, by) {
  const points = shape.extractPoints(48);
  const scaled = (list) => list.map((point) => point.clone().multiplyScalar(by));
  const bigger = new THREE.Shape(scaled(points.shape));
  bigger.holes = points.holes.map((hole) => new THREE.Path(scaled(hole)));
  return bigger;
}

/* the keycap: walls that lean in, a soft edge, and a dish on top */

const CORNER_STEPS = 6;
const EDGE_STEPS = 5;

/** Points around a rounded square, always as many of them, so rings can be joined up. */
function ring({ half, round }) {
  const points = [];
  const r = Math.min(round, half);
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  corners.forEach(([sx, sz], quarter) => {
    const [cx, cz] = [sx * (half - r), sz * (half - r)];
    for (let i = 0; i <= CORNER_STEPS; i++) {
      const angle = (quarter + i / CORNER_STEPS) * Math.PI / 2;
      points.push([cx + Math.cos(angle) * r, cz + Math.sin(angle) * r]);
    }
    const [nx, nz] = corners[(quarter + 1) % 4];
    const from = defined(points.at(-1), "a corner");
    const start = (quarter + 1) * Math.PI / 2;
    const to = [nx * (half - r) + Math.cos(start) * r, nz * (half - r) + Math.sin(start) * r];
    for (let i = 1; i < EDGE_STEPS; i++) points.push([from[0] + (to[0] - from[0]) * i / EDGE_STEPS, from[1] + (to[1] - from[1]) * i / EDGE_STEPS]);
  });
  return points;
}

/** How big the flat of a keycap's top is, from the middle to the edge. */
const rimOf = ({ wide, tall }) => wide * 0.35 - tall * 0.1;

/** How high the top of a keycap is at a spot on it. It dips in the middle. */
export function dishAt({ wide, tall, x, z }) {
  const rim = rimOf({ wide, tall });
  const out = Math.min(1, Math.max(Math.abs(x), Math.abs(z)) / rim);
  const bowl = (x * x + z * z) / (rim * rim * 2);
  return tall - tall * 0.13 * (1 - bowl) * (1 - out ** 10);
}

/** A keycap `wide` across at the bottom and `tall` high. */
export function keycap({ wide, tall }) {
  const half = wide / 2;
  const [lean, soft] = [wide * 0.15, tall * 0.1];
  const rings = [];
  for (let i = 0; i <= 6; i++) {
    const s = i / 6;
    const inward = lean * (s + Math.sin(s * Math.PI) * 0.06);
    rings.push(ring({ half: half - inward, round: wide * (0.09 + 0.1 * s) }).map(([x, z]) => [x, (tall - soft) * s, z]));
  }
  for (let i = 1; i <= 4; i++) {
    const angle = (i / 4) * Math.PI / 2;
    const pull = soft * (1 - Math.cos(angle));
    rings.push(ring({ half: half - lean - pull, round: wide * 0.19 - pull }).map(([x, z]) => [x, tall - soft + soft * Math.sin(angle), z]));
  }
  const edge = ring({ half: rimOf({ wide, tall }), round: wide * 0.14 });
  for (let i = 1; i <= 8; i++) {
    const s = 1 - i / 8;
    rings.push(edge.map(([x, z]) => [x * s, dishAt({ wide, tall, x: x * s, z: z * s }), z * s]));
  }
  const count = defined(rings.at(0), "a bottom edge").length;
  const index = [];
  for (let level = 0; level < rings.length - 1; level++) {
    for (let i = 0; i < count; i++) {
      const [a, b] = [level * count + i, level * count + (i + 1) % count];
      index.push(a, a + count, b, b, a + count, b + count);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(rings.flat(2), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
