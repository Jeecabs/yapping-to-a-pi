// Everything on the page is one set of parallel lines in one ink. Pictures come
// from how thick each line is and which way it bends, the way an engraver would
// do it. Points are in CSS pixels, measured from the top left of the screen.

const HEAD = `#version 300 es
precision highp float;

in vec2 at;
out vec4 result;

uniform vec2 size;       // the screen
uniform float ratio;     // real pixels to a CSS pixel
uniform vec2 edge;       // where this section starts and stops on the screen
uniform vec3 ink;
uniform vec3 paper;
uniform float pitch;     // from one line to the next
uniform float thin;      // how much of that a line fills when there's nothing to draw
uniform float filling;   // how long the end of a section takes to fill with ink
uniform float shown;     // how much of the picture is showing
uniform float drawn;     // how far across the lines have got, the first time

uniform sampler2D waves;
uniform sampler2D words; // big words, as distances to the nearest letter
uniform vec4 wordsAt;
uniform float wordsOn;
uniform sampler2D said;
uniform vec4 saidAt;
uniform float saidOn;
uniform vec4 blocks[8];  // small words sit in solid blocks: the middle, and half the size
uniform float blocksOn;

const float TURN = 6.2831853;

/** x is how far the lines are pushed down here, z is how hard they're shaking. They never go so far that they fold over. */
vec3 wave(vec2 p) {
  vec3 stir = texture(waves, vec2(p.x / size.x, 1.0 - p.y / size.y)).xyz;
  float most = pitch * 3.0;
  stir.x = most * tanh(stir.x / most);
  return stir;
}

/** How thick the lines are where there's no picture. Shaking fattens them up. */
float ground(float shake) { return mix(thin, 0.52, smoothstep(0.04, 0.85, shake)); }

/** A map only covers the ground around its letters. Past that, a straight line to the map is close enough. */
float gapTo(sampler2D map, vec4 box, vec2 p) {
  vec2 inside = clamp(p, box.xy, box.xy + box.zw);
  return texture(map, (inside - box.xy) / box.zw).r + distance(p, inside);
}

/** Ink or no ink. Each whole step of phase is one line, soft is how much of a step fits in a pixel. */
float line(float phase, float fill, float soft) {
  float away = abs(fract(phase) - 0.5) * 2.0;
  float full = mix(-2.0 * soft, 1.0 + 2.0 * soft, clamp(fill, 0.0, 1.0));
  float covered = clamp((full - away) / (2.0 * soft) + 0.5, 0.0, 1.0);
  return mix(covered, fill, smoothstep(0.4, 0.8, soft));
}

/** Darker parts of a photograph get thicker lines, with a bit more bite than the photograph has. */
float bite(float tone) { return mix(0.03, 1.0, smoothstep(0.04, 0.94, tone)); }

/** Adds the words and the blocks to a picture and prints it. gap is how far the nearest big letter is. */
void press(vec2 p, float phase, float soft, float fill, float shake, float gap) {
  float written = gapTo(said, saidAt, p);
  // Lines stop just short of a letter, so it keeps its shape.
  fill *= mix(1.0, smoothstep(1.5, 7.0, gap), wordsOn);
  fill *= mix(1.0, smoothstep(1.5, 7.0, written), saidOn);

  // The first time, each line gets drawn from the left, some sooner than others.
  float late = fract(sin(floor(phase) * 12.9898) * 43758.5453);
  fill *= smoothstep(0.0, 0.06, drawn - at.x - late * 0.5);

  for (int i = 0; i < 8; i++) {
    // They get thicker on the way to a block, until they run into it.
    vec2 past = max(abs(p - blocks[i].xy) - blocks[i].zw, 0.0) / vec2(pitch * 15.0, pitch * 0.7);
    float near = 1.0 - min(length(past), 1.0);
    if (blocks[i].z > 0.0) fill = max(fill, near * near * (3.0 - 2.0 * near) * blocksOn);
  }

  // Lines come in thin at the top, and at the end they fill up and turn into the next section's paper.
  fill *= smoothstep(edge.x - 1.0, edge.x + filling * 0.55, p.y);
  float full = smoothstep(edge.y - filling, edge.y - filling * 0.12, p.y);
  fill = mix(fill, 1.0, full * full);

  // Letters are solid until something shakes them. Then you can see what they're made of.
  float solid = mix(1.0, 0.56, smoothstep(0.06, 0.7, shake));
  float covered = line(phase, fill, soft);
  covered = max(covered, line(phase, mix(fill, solid, wordsOn), soft) * clamp(0.5 - gap * ratio, 0.0, 1.0));
  covered = max(covered, line(phase, mix(fill, solid, saidOn), soft) * clamp(0.5 - written * ratio, 0.0, 1.0));
  result = vec4(mix(paper, ink, covered), 1.0);
}
`;

/** Straight lines that swell into a mouth, sometimes with a finger over it. */
export const MOUTH = `${HEAD}
uniform sampler2D mouth;     // three photographs: shut, half open, wide open
uniform sampler2D lips;      // where the lips' edges are in each
uniform vec2 mouthAt;
uniform float mouthSize;
uniform float open;
uniform float wide;
uniform sampler2D hush;      // the finger: tone, shape, height
uniform vec2 hushAt;
uniform float hushOn;

const vec2 PHOTO = vec2(872.0, 711.0);
const vec2 MIDDLE = vec2(434.0, 246.0);

vec4 lipsAt(float x, float which) { return texture(lips, vec2(x / PHOTO.x, (which + 0.5) / 3.0)); }

float photo(int which, vec2 q) { return textureLod(mouth, q / PHOTO, max(0.0, -log2(mouthSize * ratio)))[which]; }

/** One of the photographs, pulled so its lips line up with where the lips are now. */
float look(int which, vec2 q, vec4 now) {
  vec4 then = lipsAt(q.x, float(which));
  if (q.y < now.x) return photo(which, vec2(q.x, then.x + q.y - now.x));
  if (q.y < now.y) return photo(which, vec2(q.x, mix(then.x, then.y, (q.y - now.x) / max(now.y - now.x, 0.01))));
  if (q.y > now.w) return photo(which, vec2(q.x, then.w + q.y - now.w));
  if (q.y > now.z) return photo(which, vec2(q.x, mix(then.z, then.w, (q.y - now.z) / max(now.w - now.z, 0.01))));
  // Teeth hang off the top lip and the tongue sits on the bottom one, with the dark between them.
  float dark = mix(then.y, then.z, which == 2 ? 0.42 : 0.62);
  float hang = photo(which, vec2(q.x, min(then.y + q.y - now.y, dark)));
  float sit = photo(which, vec2(q.x, max(then.z + q.y - now.z, dark)));
  return mix(hang, sit, smoothstep(0.42, 0.58, (q.y - now.y) / max(now.z - now.y, 0.01)));
}

void main() {
  vec2 p = at * size;
  vec3 stir = wave(p);
  vec2 q = MIDDLE + (p - vec2(0.0, stir.x * 0.5) - mouthAt) / (mouthSize * vec2(wide, 1.0));

  float along = open < 0.4 ? open / 0.4 : 1.0 + (open - 0.4) / 0.6;
  int from = along < 1.0 ? 0 : 1;
  float part = clamp(along - float(from), 0.0, 1.0);
  vec4 now = mix(lipsAt(q.x, float(from)), lipsAt(q.x, float(from + 1)), part);
  float tone = mix(look(from, q, now), look(from + 1, q, now), part);

  // Lips are round, so the lines go over them.
  float upper = clamp((q.y - now.x) / max(now.y - now.x, 1.0), 0.0, 1.0);
  float lower = clamp((q.y - now.z) / max(now.w - now.z, 1.0), 0.0, 1.0);
  float lift = sin(upper * TURN * 0.5) * (now.y - now.x) * 0.2 + sin(lower * TURN * 0.5) * (now.w - now.z) * 0.24;

  vec2 beyond = max(vec2(max(88.0 - q.x, q.x - 774.0), max(now.x - q.y, q.y - now.w)), 0.0);
  float isMouth = 1.0 - smoothstep(0.0, 46.0, length(beyond));
  // Even the shiniest bits keep a hairline.
  float fill = mix(ground(stir.z), max(0.13, bite(1.0 - tone)), isMouth * shown);
  lift *= shown;
  // The waves start here and go outwards, so the mouth itself hardly moves with them.
  stir.x *= mix(1.0, 0.3, isMouth * shown);

  if (hushOn > 0.0) {
    vec2 f = (p - vec2(0.0, stir.x * 0.3) - hushAt) / mouthSize / vec2(280.0, 726.0);
    vec3 finger = texture(hush, vec2(f.x, min(f.y, 0.985))).rgb;
    float around = textureLod(hush, vec2(f.x, min(f.y, 0.985)), 3.6).g;
    fill = mix(fill, thin, smoothstep(0.02, 0.4, around) * hushOn * shown);
    fill = mix(fill, bite(1.0 - finger.r) * 0.9, finger.g * hushOn * shown);
    lift = mix(lift, finger.b * 60.0 * shown, finger.g * hushOn);
  }

  float phase = (p.y - stir.x + lift * mouthSize) / pitch;
  press(p, phase, fwidth(phase), fill, stir.z, gapTo(words, wordsAt, p));
}`;

/** A finger on a key, then an ear. Straight lines bend round until they're rings. */
export const HANDS = `${HEAD}
uniform sampler2D finger;    // tone, shape, height
uniform sampler2D key;
uniform sampler2D ear;
uniform vec2 keyAt;          // the middle of its top edge
uniform float keySize;
uniform float keyOn;
uniform float lifted;        // how far the finger is off the key
uniform float down;          // how far the key's gone down
uniform vec2 earAt;          // the hole in the middle of it
uniform float earSize;
uniform float earOn;
uniform float rounded;       // 0 for straight lines, 1 for rings
uniform float run;           // how far the rings have gone in

vec3 cut(sampler2D map, vec2 q, vec2 whole, float scale) {
  return textureLod(map, clamp(q / whole, 0.002, 0.998), max(0.0, -log2(scale * ratio))).rgb;
}

void main() {
  vec2 p = at * size;
  vec3 stir = wave(p);
  vec2 o = p - vec2(0.0, stir.x * 0.4);
  float fill = ground(stir.z);
  float lift = 0.0;

  if (keyOn > 0.0) {
    vec2 k = (o - keyAt - vec2(0.0, down)) / keySize + vec2(298.0, 23.0);
    vec3 cap = cut(key, k, vec2(600.0, 480.0), keySize);
    vec2 f = (o - keyAt - vec2(0.0, down - lifted)) / keySize + vec2(146.0, 720.0);
    vec3 tip = cut(finger, f, vec2(320.0, 850.0), keySize);
    float around = textureLod(finger, clamp(f / vec2(320.0, 850.0), 0.002, 0.998), 3.6).g;
    float on = keyOn * shown;
    fill = mix(fill, bite(cap.r) * 0.86, cap.g * on);
    lift = mix(lift, cap.b * 34.0 * keySize, cap.g * on);
    fill *= 1.0 - smoothstep(0.03, 0.45, around) * 0.9 * on;
    fill = mix(fill, bite(tip.r), tip.g * on);
    lift = mix(lift, tip.b * 62.0 * keySize, tip.g * on);
  }
  if (earOn > 0.0) {
    vec2 e = (o - earAt) / earSize + vec2(160.0, 540.0);
    vec3 lobe = cut(ear, e, vec2(600.0, 940.0), earSize);
    fill = mix(fill, bite(lobe.r), lobe.g * earOn * shown);
    lift = mix(lift, lobe.b * 30.0 * earSize, lobe.g * earOn * shown);
  }

  float straight = p.y - stir.x + lift;
  float ring = distance(p, earAt) + run - stir.x * 0.6 + lift;
  float phase = mix(straight, ring, rounded) / pitch;
  press(p, phase, fwidth(phase), fill, stir.z, gapTo(words, wordsAt, p));
}`;

/** Lines in a tangle, and a straight edge that goes across and combs them out. */
export const TANGLE = `${HEAD}
uniform sampler2D raw;       // the sentence before
uniform vec4 rawAt;
uniform float comb;          // how far across it's got
uniform float drift;

vec2 grid(vec2 i) {
  vec3 h = fract(vec3(i.xyx) * vec3(0.1031, 0.1030, 0.0973));
  h += dot(h, h.yzx + 33.33);
  return fract((h.xx + h.yz) * h.zy) * 2.0 - 1.0;
}
float bump(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(dot(grid(i), f), dot(grid(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
    mix(dot(grid(i + vec2(0, 1)), f - vec2(0, 1)), dot(grid(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
}

void main() {
  vec2 p = at * size;
  vec3 stir = wave(p);
  float messy = smoothstep(comb - pitch * 1.5, comb + pitch * 9.0, p.x) * shown;
  vec2 far = p / (pitch * 24.0) + vec2(drift, 7.0);
  float knot = bump(far) * 9.5 + bump(far * 2.7 + 11.0) * 2.4;
  // Letters go along with the tangle, but not so far you can't read them.
  vec2 pulled = p + vec2(bump(p / 88.0 + 3.0), bump(p / 70.0 + 19.0)) * 22.0 * messy;
  float gap = p.x < comb ? gapTo(words, wordsAt, p) : gapTo(raw, rawAt, pulled);
  float phase = (p.y - stir.x) / pitch + knot * messy;
  float fill = mix(ground(stir.z), 0.44, messy);
  press(p, phase, fwidth(phase), fill, max(stir.z, messy * 0.34), gap);
}`;

/** Lines that take the shape of a word, and keep taking it all the way out. */
export const ECHO = `${HEAD}
uniform sampler2D before;    // the word it's changing from
uniform float changed;
uniform float run;

void main() {
  vec2 p = at * size;
  vec3 stir = wave(p);
  float gap = mix(gapTo(before, wordsAt, p), gapTo(words, wordsAt, p), changed);
  float reach = smoothstep(0.0, pitch * 46.0, gap);
  float phase = mix(p.y - stir.x, gap - run - stir.x * 0.6 - pitch * 0.5, shown) / pitch;
  float fill = mix(ground(stir.z), mix(0.56, thin, reach), shown);
  press(p, phase, fwidth(phase), fill, stir.z * 0.7, gap);
}`;

/** Lines that all come out of one spot. */
export const RAYS = `${HEAD}
uniform vec2 middle;
uniform float rays;
uniform float turned;

void main() {
  vec2 p = at * size;
  vec3 stir = wave(p);
  vec2 o = p - middle;
  float far = length(o);
  float phase = atan(o.y, o.x) / TURN * rays + turned + stir.x * rays / (TURN * max(far, 60.0)) * 0.5;
  float soft = rays / (TURN * max(far, 1.0)) / ratio;
  // The middle's under a letter, and that part of it stays solid: there are too many lines there to see.
  float shake = stir.z * smoothstep(60.0, 220.0, far);
  press(p, phase, soft, mix(ground(stir.z), 0.5, shown), shake, gapTo(words, wordsAt, p));
}`;

/**
 * The lines are strings. This keeps how far each bit of them has been pushed,
 * and how fast it's going, on a coarse grid. Waves run along a string faster
 * than they get from one string to the next.
 */
export const STRINGS = `#version 300 es
precision highp float;

in vec2 at;
out vec4 next;

uniform sampler2D before;
uniform vec2 size;
uniform vec2 quick;      // along a string, and across to the next
uniform float keep;      // how much of its speed a string keeps
uniform vec4 voice;      // where, how wide, how hard
uniform vec4 stroke;     // where a hand went, from and to
uniform vec4 shove;      // how hard it pushed along, how hard it pushed apart, how wide
uniform vec4 weight;     // where something's pressing down, how wide, how hard

void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(before, 0) - 1;
  vec4 me = texelFetch(before, here, 0);
  float left = texelFetch(before, ivec2(max(here.x - 1, 0), here.y), 0).x;
  float right = texelFetch(before, ivec2(min(here.x + 1, last.x), here.y), 0).x;
  float under = texelFetch(before, ivec2(here.x, max(here.y - 1, 0)), 0).x;
  float over = texelFetch(before, ivec2(here.x, min(here.y + 1, last.y)), 0).x;

  vec2 p = at * size;
  float speed = me.y + quick.x * (left + right - 2.0 * me.x) + quick.y * (under + over - 2.0 * me.x) - 0.0009 * me.x;

  vec2 fromVoice = (p - voice.xy) / vec2(voice.z * 1.7, voice.z);
  speed += voice.w * exp(-dot(fromVoice, fromVoice));

  vec2 way = stroke.zw - stroke.xy;
  vec2 fromHand = p - stroke.xy - way * clamp(dot(p - stroke.xy, way) / max(dot(way, way), 0.001), 0.0, 1.0);
  float touch = exp(-dot(fromHand, fromHand) / (shove.z * shove.z));
  speed += touch * (shove.x + shove.y * clamp(fromHand.y / shove.z, -1.0, 1.0));

  vec2 fromWeight = (p - weight.xy) / vec2(weight.z, weight.z * 0.8);
  speed += weight.w * exp(-dot(fromWeight, fromWeight));

  // They're held at the edges of the screen, softly, so waves fade out there instead of coming back.
  vec2 side = min(p, size - p) / 90.0;
  speed *= keep * mix(0.9, 1.0, smoothstep(0.0, 1.0, min(side.x, side.y)));
  next = vec4(me.x + speed, speed, max(me.z * 0.972, min(1.0, abs(speed) * 0.62)), 1.0);
}`;
