// The trip round the island: where the camera stands at each place, and what
// the light's doing there.

import { clamp, defined, mix, range, smooth } from "./listen.js";
import { shot } from "./rig.js";

/** All of the name, and all of the logo, both flat on their backs. */
const nameIn = ({ left, right, top, bottom }) =>
  ({ spot: [(left + right) / 2, (top + bottom) / 2, 0], wide: (right - left) * 0.53, tall: (top - bottom) * 0.54, lens: 50 });
const logo = { spot: [31, -10, 0], wide: 152, tall: 124, lens: 44 };

/**
 * The camera's stops. `t` counts places, so 3.5 is halfway through the fourth.
 * `rooms` are the parts of the screen with nothing in front of them.
 *
 * On wide screens there's a window in a corner and the place goes round it.
 */
export function wideShots({ places: { key, talk, type, clean, room, pi, get }, box, rooms }) {
  // Going round the back is shorter some ways than others, so the angles keep counting up.
  const from = (place, turn) => place.facing + turn;
  return [
    shot({ at: 0, ...nameIn(box), round: -90, lift: 85, ...rooms.name }),
    shot({ at: 0.62, ...logo, round: -90, lift: 78, ...rooms.logo }),
    shot({ at: 0.72, ...logo, round: -86, lift: 74, ...rooms.logo }),
    shot({ at: 1.02, spot: key.spot(0, 8.6, 0), round: from(key, -9), lift: 13, wide: 34.5, tall: 13, aside: -0.24, ...rooms.key }),
    shot({ at: 1.55, spot: key.spot(0, 8.6, 0), round: from(key, 3), lift: 16, wide: 33.5, tall: 12.7, aside: -0.24, ...rooms.key }),
    shot({ at: 2.02, spot: talk.spot(0, 7.5, 0), round: from(talk, -7), lift: 8, wide: 29, tall: 16, over: -0.06, hop: 0.4 }),
    shot({ at: 2.55, spot: talk.spot(0, 7.5, 0), round: from(talk, 5), lift: 11, wide: 28, tall: 16, over: -0.06 }),
    shot({ at: 3.02, spot: type.spot(0, 9.4, 0), round: from(type, -9), lift: 10, wide: 29, tall: 12.4, ...rooms.type, hop: 0.4 }),
    shot({ at: 3.55, spot: type.spot(1.5, 9.8, 0), round: from(type, 6), lift: 7, wide: 26, tall: 11.6, ...rooms.type }),
    shot({ at: 4.02, spot: clean.spot(0, 3.6, 0), round: from(clean, -5), lift: 38, wide: 30, tall: 11, ...rooms.clean, hop: 0.4 }),
    shot({ at: 4.6, spot: clean.spot(0, 3.6, 0), round: from(clean, 4), lift: 34, wide: 29, tall: 11, ...rooms.clean }),
    shot({ at: 5.02, spot: room.spot(-2, 8, 2), round: from(room, -11), lift: 14, wide: 29, tall: 17, hop: 0.4 }),
    shot({ at: 5.3, spot: room.spot(-2, 8, 2), round: from(room, -6), lift: 13, wide: 29, tall: 17 }),
    shot({ at: 5.5, spot: room.spot(-1, 8, 2), round: from(room, 2), lift: 12, wide: 38, tall: 21, aside: -0.36, over: -0.1 }),
    shot({ at: 5.62, spot: room.spot(-1, 8, 2), round: from(room, 4), lift: 12, wide: 38, tall: 21, aside: -0.36, over: -0.1 }),
    shot({ at: 6.02, spot: pi.spot(0, 14, 0), round: from(pi, -7), lift: 6, wide: 45, tall: 24, aside: -0.44, hop: 0.4 }),
    shot({ at: 6.55, spot: pi.spot(0, 14, 0), round: from(pi, 4), lift: 8, wide: 44, tall: 24, aside: -0.44 }),
    shot({ at: 7.02, spot: get.spot(0, 10, 0), round: from(get, -11), lift: 13, wide: 34, tall: 21.5, over: -0.11, ...rooms.get, hop: 0.85 }),
    shot({ at: 7.55, spot: get.spot(0, 10, 0), round: from(get, 0), lift: 15, wide: 33.5, tall: 21.5, over: -0.11, ...rooms.get }),
    shot({ at: 8.02, ...logo, round: 270, lift: 78, ...rooms.end }),
    shot({ at: 9, ...logo, round: 270, lift: 84, ...rooms.end }),
  ];
}

/** On tall ones the window's underneath, and the place fills whatever's left above it. */
export function tallShots({ places: { key, talk, type, clean, room, pi, get }, box, rooms }) {
  const from = (place, turn) => place.facing + turn;
  return [
    shot({ at: 0, ...nameIn(box), round: -90, lift: 83, ...rooms.name }),
    shot({ at: 0.62, ...logo, round: -90, lift: 76, ...rooms.logo }),
    shot({ at: 0.72, ...logo, round: -86, lift: 72, ...rooms.logo }),
    shot({ at: 1.02, spot: key.spot(0, 14, 0), round: from(key, -9), lift: 20, wide: 22, tall: 19, ...rooms.key }),
    shot({ at: 1.55, spot: key.spot(0, 14, 0), round: from(key, 3), lift: 25, wide: 21.6, tall: 19, ...rooms.key }),
    shot({ at: 2.02, spot: talk.spot(0, 12, 0), round: from(talk, -9), lift: 13, wide: 18.6, tall: 17, ...rooms.talk, hop: 0.4 }),
    shot({ at: 2.55, spot: talk.spot(0, 12, 0), round: from(talk, 7), lift: 21, wide: 18, tall: 17, ...rooms.talk }),
    shot({ at: 3.02, spot: type.spot(0, 12.6, 0), round: from(type, -10), lift: 12, wide: 18, tall: 17, ...rooms.type, hop: 0.4 }),
    shot({ at: 3.55, spot: type.spot(0, 12.6, 0), round: from(type, 5), lift: 17, wide: 17.6, tall: 17, ...rooms.type }),
    shot({ at: 4.02, spot: clean.spot(0, 8, 0), round: from(clean, -6), lift: 44, wide: 15.6, tall: 18, ...rooms.clean, hop: 0.4 }),
    shot({ at: 4.6, spot: clean.spot(0, 8, 0), round: from(clean, 5), lift: 41, wide: 15.2, tall: 18, ...rooms.clean }),
    shot({ at: 5.02, spot: room.spot(0, 12, 0), round: from(room, -14), lift: 13, wide: 16.4, tall: 23, ...rooms.logo, hop: 0.4 }),
    shot({ at: 5.3, spot: room.spot(0, 12, 0), round: from(room, -8), lift: 14, wide: 16.4, tall: 23, ...rooms.logo }),
    shot({ at: 5.6, spot: room.spot(0, 15, 0), round: from(room, 4), lift: 12, wide: 15.4, tall: 19, ...rooms.room }),
    shot({ at: 6.02, spot: pi.spot(0, 14, 0), round: from(pi, -7), lift: 7, wide: 25, tall: 17, ...rooms.pi, hop: 0.4 }),
    shot({ at: 6.55, spot: pi.spot(0, 14, 0), round: from(pi, 4), lift: 10, wide: 24.5, tall: 17, ...rooms.pi }),
    shot({ at: 7.02, spot: get.spot(0, 17, 0), round: from(get, -12), lift: 13, wide: 21, tall: 20.5, ...rooms.get, hop: 0.85 }),
    shot({ at: 7.55, spot: get.spot(0, 17, 0), round: from(get, 2), lift: 19, wide: 20.4, tall: 20.5, ...rooms.get }),
    shot({ at: 8.02, ...logo, round: 270, lift: 76, ...rooms.end }),
    shot({ at: 9, ...logo, round: 270, lift: 82, ...rooms.end }),
  ];
}

/** Where to stand in each place, for anyone who'd rather not be flown about. */
const STANDS = [0, 0.66, 1.4, 2.4, 3.5, 4.5, 5.58, 6.5, 7.5, 8.6];

/** Goes from place to place without the journeys: one picture fades out, and the next one fades in. */
export class Cuts {
  constructor() {
    this.at = 0;
    this.shown = 1;
  }

  step({ t, dt }) {
    const to = STANDS.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
    this.shown = clamp(this.shown + (to === this.at ? dt / 0.25 : -dt / 0.15));
    if (this.shown === 0) this.at = to;
    return this.at;
  }
}

/**
 * What the light does. The sun's angle is measured from wherever the camera is.
 * The lamp's spot and what it points at are inside the place.
 */
const mood = ({ at, place = null, sun = [-52, 38], sunny = 0.5, sky = 0.1, lamp = [0, 30, 10], aim = [0, 0, 0], angle = 70, reach = 70, strength = 1, haze = 0, isPointed = false }) =>
  ({ at, place, sun, sunny, sky, lamp, aim, angle, reach, strength, haze, isPointed });

export function moodsOf({ places, isTall }) {
  const { key, talk, type, clean, room, pi, get } = places;
  // This one's inside the room, by the back wall, looking out of the door.
  const inside = isTall ? { lamp: [0, 10.4, -16], aim: [0, 0, 14] } : { lamp: [13, 9.5, -9], aim: [3, 0, 17] };
  return [
    mood({ at: 0, isPointed: true, sun: [-40, 50], sunny: 0.8, sky: 0.16, strength: 1.4 }),
    mood({ at: 0.74, isPointed: true, sun: [-40, 44], sunny: 0.5, sky: 0.1, strength: 1.3 }),
    mood({ at: 1, place: key, sun: [-42, 20], sunny: 0.62, sky: 0.05, lamp: [-13, 42, 35], aim: [0, 5, 1], angle: 46, reach: 104, strength: 2 }),
    mood({ at: 2, place: talk, sun: [-34, 14], sunny: 0.62, sky: 0.04, lamp: [2, 44, 34], aim: [0, 4, -2], angle: 52, reach: 104, strength: 1.7 }),
    mood({ at: 3, place: type, sun: [-48, 18], sunny: 0.62, sky: 0.05, lamp: [-20, 40, 34], aim: [3, 5, 0], angle: 50, reach: 100, strength: 1.7 }),
    mood({ at: 4, place: clean, sun: [-36, 26], sunny: 0.55, sky: 0.05, lamp: [-6, 48, 26], aim: [0, 0, 0], angle: 54, reach: 104, strength: 2 }),
    mood({ at: 5, place: room, sun: [-40, 6], sunny: 0.72, sky: 0.03, ...inside, angle: 112, reach: 90, strength: 6, haze: 0.009 }),
    mood({ at: 6, place: pi, sun: [-22, 4], sunny: 0.78, sky: 0.015, lamp: [3, 15, -36], aim: [1, 11, 10], angle: 150, reach: 74, strength: 3.4, haze: 0.02 }),
    mood({ at: 7, place: get, sun: [-40, 20], sunny: 0.62, sky: 0.05, lamp: [-8, 46, 26], aim: [0, 4, -2], angle: 48, reach: 104, strength: 1.8 }),
    mood({ at: 8, isPointed: true, sun: [150, 48], sunny: 0.5, sky: 0.1, strength: 1.4 }),
  ];
}

const RADIANS = Math.PI / 180;
const NUMBERS = ["sunny", "sky", "angle", "reach", "strength", "haze"];

/** Sets the lights for `t`, somewhere between one place's and the next's. */
export function setLights({ light, moods, t, rig, lamp: at }) {
  const next = moods.findIndex(({ at }) => at > t);
  const to = defined(moods.at(next), "a mood to change to");
  const from = moods[Math.max(0, (next < 0 ? moods.length : next) - 1)];
  // It holds each place's light while it's there, and changes on the way.
  const s = smooth(range(t, mix(from.at, to.at, 0.5), to.at));
  const now = Object.fromEntries(NUMBERS.map((name) => [name, mix(from[name], to[name], s)]));
  const [sunRound, sunLift] = [0, 1].map((i) => mix(from.sun[i], to.sun[i], s));
  const turn = (rig.round + sunRound) * RADIANS;
  const lift = sunLift * RADIANS;
  light.sun.set(Math.cos(lift) * Math.cos(turn), Math.cos(lift) * Math.sin(turn), Math.sin(lift));

  // With nothing to light in particular, it hangs over wherever the pointer is.
  const { spot, back } = rig;
  const over = [spot.x + at.x * back * 0.52, spot.y - at.y * back * 0.3, back * 0.26];
  const lampOf = (mood) => (mood.isPointed
    ? { lamp: over, aim: [over[0], over[1], 0], angle: 130, reach: back * 0.95 }
    : { lamp: mood.place.spot(...mood.lamp), aim: mood.place.spot(...mood.aim), angle: mood.angle, reach: mood.reach });
  const [a, b] = [lampOf(from), lampOf(to)];
  const between = (name) => a[name].map((value, i) => mix(value, b[name][i], s));
  light.lamp.set(...between("lamp"));
  light.lampAim.set(...between("aim"));
  Object.assign(light, {
    focus: spot, sunny: now.sunny, sky: now.sky, haze: now.haze,
    lampAngle: mix(a.angle, b.angle, s), lampReach: mix(a.reach, b.reach, s), lampStrength: now.strength,
    // Down on the ground it only has to light what's around you, and the far side fades away.
    sunReach: mix(54, back * 0.75, range(back, 200, 290)), far: mix(back + 200, back * 2.2 + 100, range(back, 200, 290)),
  });
}
