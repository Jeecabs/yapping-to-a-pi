// How each place is set up. Wide screens get things side by side. Tall ones get
// them one behind the other, with the words in front.
//
// Everything's measured from the middle of its own place: x goes right, y goes
// up and z comes towards you. `turn` is which way it looks, and `size` is how
// many times bigger it is. The cable's spots are x, z, and y if it's off the
// ground.

export const WIDE = {
  key: { at: [0, 0, -7] },
  monitors: { at: [18.5, 0, -4.5], turn: 0.42 },
  mic: { at: [14.6, 0, 8], turn: -0.5 },
  computer: { at: [10.5, 0, -1.5], turn: -0.16 },
  pedals: [-1.5, -0.5, 0.5, 1.5].map((i) => ({ at: [i * 11.4, 0, 4 + i * i * 0.5], turn: -i * 0.09 })),
  room: { at: [9.5, 0, -2.5], turn: -0.5 },
  gate: { at: [1, 0, -7] },
  floppy: { at: [14.5, 8, -6] },
  signs: {
    hold: { place: "key", lines: ["hold a key."], size: 9.4, at: [0, 0, 11] },
    talk: { place: "talk", lines: ["talk."], size: 13, at: [-0.8, 0, -1] },
    go: { place: "type", lines: ["let", "go."], size: 11.5, at: [-19.5, 0, 3], align: "left", lead: 0.74 },
    messy: { place: "clean", lines: ["say it messy."], size: 8.2, at: [0, 0, -7.5] },
    tidy: { place: "clean", lines: ["get it clean."], size: 8.2, at: [0, 0, -7.5] },
    room: { place: "room", lines: ["nothing", "leaves", "the room."], size: 6.9, at: [-22, 0, 4], align: "left", lead: 0.78 },
    pi: { place: "pi", lines: ["also lives in pi."], size: 7.6, at: [0, 0, 10] },
    get: { place: "get", lines: ["talk", "to your", "computer."], size: 7.6, at: [-26.5, 0, 6], align: "left", lead: 0.84 },
  },
  cable: {
    key: [[4, -14], [16, -12], [22, -2]],
    talk: [[-26, 5], [-16, 9.5], [-6, 7], [6, 10.5], [16, 9], [24, 2]],
    type: [[-22, -5], [-9, -8.5], [6, 9.5], [16, 10.5], [23, 4]],
    clean: [[-29, 9], [-23.6, 6, 1.5], [-11, 4.6, 1.5], [0, 4.1, 1.5], [11, 4.6, 1.5], [23.6, 6, 1.5], [29, 8]],
    room: [[-25, 8], [-12, 10.5], [0, 11], [16, 10.5], [24, 3]],
    pi: [[-22, 2], [-8, 4.5], [3, 1], [14, 5], [24, 0]],
    get: [[-44, -20, -2.6], [-27, -14], [-12, -5], [0, -11], [11, -8]],
  },
};

export const TALL = {
  key: { at: [0, 0, -9], size: 1.25 },
  monitors: { at: [9, 0, -12], turn: 0.2, size: 1.5 },
  mic: null,
  computer: { at: [0, 0, -8], turn: -0.07, size: 1.5 },
  pedals: [[-5.9, -4], [5.9, -4], [-5.9, 10], [5.9, 10]].map(([x, z]) => ({ at: [x, 0, z] })),
  room: { at: [0, 0, -8], size: 1.1 },
  gate: { at: [0, 0, -7] },
  floppy: { at: [0, 4, -9], size: 1.4 },
  signs: {
    hold: { place: "key", lines: ["hold a key."], size: 9.4, at: [0, 0, 11] },
    talk: { place: "talk", lines: ["talk."], size: 17, at: [0, 0, 3] },
    go: { place: "type", lines: ["let go."], size: 12.5, at: [0, 0, 9] },
    messy: { place: "clean", lines: ["say it", "messy."], size: 7.8, at: [0, 1.6, -15] },
    tidy: { place: "clean", lines: ["get it", "clean."], size: 7.8, at: [0, 1.6, -15] },
    // Up on the roof, out of the way of the light from the door.
    room: { place: "room", lines: ["nothing", "leaves", "the room."], size: 6.6, at: [0, 16.6, -1], lead: 0.78 },
    pi: { place: "pi", lines: ["also lives in pi."], size: 7.6, at: [0, 0, 10] },
    get: { place: "get", lines: ["talk to your", "computer."], size: 7.4, at: [0, 0, 6] },
  },
  cable: {
    key: [[4, -14], [18, -12], [24, -2]],
    talk: [[-26, 3], [-17, 8], [-6, 11], [5, 10], [16, 9], [24, 2]],
    type: [[-22, -3], [-16, 8], [-6, 14], [6, 14.5], [16, 11], [23, 3]],
    clean: [
      [-29, 5], [-14, -4, 1.5], [-5.9, -4, 1.5], [5.9, -4, 1.5], [13.6, -3.6, 1.5], [15.6, 0.6], [10, 3.1],
      [-10, 3.1], [-15.8, 5.6], [-13.6, 9.6, 1.5], [-5.9, 10, 1.5], [5.9, 10, 1.5], [14, 10, 1.5], [29, 7],
    ],
    room: [[-25, 6], [-13, 13.5], [0, 14.5], [14, 12], [24, 3]],
    pi: [[-22, 2], [-8, 4.5], [3, 1], [14, 5], [24, 0]],
    get: [[-44, -20, -2.6], [-27, -14], [-15, -3], [-7, 1], [0, -9]],
  },
};
