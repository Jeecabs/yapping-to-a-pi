// The camera. It always goes round something: which way round, how high up and
// how far back. Straight above is as good a place as any, so it can start by
// reading the name like a poster and end up standing on it.

import * as THREE from "./three/three.min.js";
import { clamp, damp, defined, isTouch, mix, range, reduceMotion, smooth } from "./listen.js";

const RADIANS = Math.PI / 180;

/**
 * One place to stand. `spot` is what it's looking at, `round` and `lift` are
 * angles, and `wide` and `tall` are how much has to fit, from the middle to the
 * edge. `aside` and `over` put the middle of it somewhere else on the screen,
 * and `high` is how much of the screen's height it can have. `hop` is how much
 * further off it gets on the way here, to see both ends of the journey.
 */
export const shot = ({ at, spot, round, lift, wide, tall = 0, lens = 32, aside = 0, over = 0, high = 1, hop = 0 }) =>
  ({ at, spot, round, lift, wide, tall, lens, aside, over, high, hop });

/** How much a hop tips it forwards, in degrees, for looking back down. */
const HOP_LIFT = 26;

const KEYS = ["round", "lift", "lens", "aside", "over"];

export class Rig {
  constructor({ camera, shots }) {
    this.camera = camera;
    this.shots = shots;
    this.lean = { x: 0, y: 0 };
    this.spot = new THREE.Vector3();
    /** How far off the thing it's looking at is. */
    this.back = 100;
  }

  /** How far back it has to be for everything to fit. */
  reach({ wide, tall, lens, high }) {
    const half = Math.tan(lens * RADIANS / 2);
    return Math.max(wide / (half * this.camera.aspect), tall / (half * high));
  }

  /** `jolt` is how hard something just hit the ground, from 1 down to 0. */
  move({ t, dt, time, jolt, pointer }) {
    const { camera, shots } = this;
    const next = shots.findIndex(({ at }) => at > t);
    const to = defined(shots.at(next), "somewhere to go");
    const from = shots[Math.max(0, (next < 0 ? shots.length : next) - 1)];
    const s = smooth(smooth(range(t, from.at, to.at || 1)) * 0.5 + range(t, from.at, to.at || 1) * 0.5);
    const now = Object.fromEntries(KEYS.map((key) => [key, mix(from[key], to[key], s)]));
    const hop = to.hop * 4 * s * (1 - s);
    // Going closer is a zoom, so it's as quick at the end as it was at the start.
    this.back = Math.exp(mix(Math.log(this.reach(from)), Math.log(this.reach(to)), s)) * (1 + hop);
    this.spot.set(mix(from.spot[0], to.spot[0], s), mix(from.spot[1], to.spot[1], s), mix(from.spot[2], to.spot[2], s));

    // It leans the way the pointer goes. Fingers are for scrolling.
    const isLeaning = pointer.isInside && !reduceMotion && !isTouch;
    this.lean.x = damp(this.lean.x, isLeaning ? pointer.x : 0, 2.6, dt);
    this.lean.y = damp(this.lean.y, isLeaning ? pointer.y : 0, 2.6, dt);
    this.round = now.round;
    const round = (now.round + this.lean.x * 7) * RADIANS;
    const lift = clamp(now.lift + hop * HOP_LIFT - this.lean.y * 5 + jolt * Math.sin(time * 61) * 0.6, 1, 90) * RADIANS;

    const [sinR, cosR, sinL, cosL] = [Math.sin(round), Math.cos(round), Math.sin(lift), Math.cos(lift)];
    const right = new THREE.Vector3(-sinR, cosR, 0);
    const up = new THREE.Vector3(-sinL * cosR, -sinL * sinR, cosL);
    const back = new THREE.Vector3(cosL * cosR, cosL * sinR, sinL);
    camera.matrixWorld.makeBasis(right, up, back).setPosition(this.spot.clone().addScaledVector(back, this.back));
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    camera.fov = now.lens;
    camera.near = Math.max(0.5, this.back * 0.04);
    camera.far = this.back * 6 + 600;
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] = -now.aside;
    camera.projectionMatrix.elements[9] = -now.over;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
}
