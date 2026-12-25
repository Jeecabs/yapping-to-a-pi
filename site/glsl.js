// How the world gets from shapes to dots.

/** Every surface, written down as facts: which way it faces, how far off it is and what it's made of. */
export const FACTS = {
  vertex: `
out vec3 facing;
out vec3 spot;
out vec2 across;
void main() {
  vec4 place = vec4(position, 1.0);
  vec3 way = normal;
  #ifdef USE_INSTANCING
  place = instanceMatrix * place;
  way = mat3(instanceMatrix) * way;
  #endif
  place = modelMatrix * place;
  facing = mat3(modelMatrix) * way;
  spot = place.xyz;
  across = uv;
  gl_Position = projectionMatrix * viewMatrix * place;
  #ifdef DOTS
  // It has to be said. Left to itself, an iPhone makes them as big as houses.
  gl_PointSize = 1.0;
  #endif
}`,
  fragment: `
layout(location = 0) out highp vec4 where;
layout(location = 1) out vec4 what;
in vec3 facing;
in vec3 spot;
in vec2 across;
uniform float ink;
uniform float tone;
uniform float glow;
uniform float lines;         // whether it gets an outline
uniform sampler2D print;     // something printed on it, or showing on it
uniform float printed;       // 0 nothing, 1 on the surface, 2 it's only there where there's print
uniform vec3 printing;       // the print's ink, tone and glow
uniform vec4 pulse;          // light running along it: how many, how long, how far along, how bright
void main() {
  vec3 stuff = vec3(ink, tone, glow);
  if (printed > 0.0) {
    float there = texture(print, across).r;
    if (printed > 1.5 && there < 0.5) discard;
    stuff = mix(stuff, printing, step(0.5, there));
  }
  if (pulse.w > 0.0) stuff.z = max(stuff.z, pulse.w * step(fract(across.x * pulse.x - pulse.z), pulse.y));
  vec3 way = normalize(facing);
  where = vec4(gl_FrontFacing ? way : -way, distance(spot, cameraPosition));
  what = vec4(stuff.x / 8.0, stuff.y * 0.5, stuff.z, 0.6 + 0.4 * lines);
}`,
};

/** What a light can see. Only how far off it is matters. */
export const SHADOW = {
  vertex: `
void main() {
  vec4 place = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  place = instanceMatrix * place;
  #endif
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * place;
}`,
  fragment: `void main() { gl_FragColor = vec4(1.0); }`,
};

export const SHEET = `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Lights the facts and prints them, in dots of two strengths of each ink. */
export const DEVELOP = `
precision highp float;
precision highp sampler2D;
out vec4 result;

uniform sampler2D where;
uniform sampler2D what;

uniform vec3 eye;
uniform vec3 ahead;          // where the middle of the screen looks
uniform vec3 across;         // and from there to its right edge, and its top one
uniform vec3 above;

uniform vec3 sun;            // which way it is
uniform float sunny;
uniform sampler2D sunMap;
uniform mat4 sunView;
uniform float sunGrain;      // how much world fits in one spot of its map

uniform vec3 lamp;
uniform vec3 lampWay;
uniform vec4 lampBeam;       // the cosines of its cone, inside and outside, how far it reaches, how strong it is
uniform sampler2D lampMap;
uniform mat4 lampView;
uniform vec3 haze;           // how thick the air is, and how far off it starts and stops

uniform float sky;           // light from everywhere
uniform float far;           // where things have faded out completely
uniform float lines;         // how much of the outlines to draw
uniform float spread;        // how far the dark in a corner spreads

uniform vec4 ripples[8];     // somebody talking: where, and how long ago
uniform vec4 rippling;       // how fast it goes, how wide it is, how long it lasts, how strong it is
uniform float loudness[8];

uniform float mess;          // 1 is all in pieces, 0 is in order
uniform vec4 tidy;           // where the order starts, and how far it's got
uniform float moment;        // goes up by one each time a piece has another go
uniform float shown;         // 0 is a dark screen

uniform vec3 paper;
uniform vec3 inks[5];
uniform vec3 faded[5];       // the same inks, not as strong

float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
/** Which of sixteen dots this one is, in the order they get inked. Counted from nearby, because big numbers go wrong. */
float orderOf(vec2 a) { a = mod(a, 4.0); return bayer2(0.5 * a) * 0.25 + bayer2(a) + 0.03125; }
float chance(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

/** Which way a dot is from the eye. */
vec3 wayTo(ivec2 spot) {
  vec2 q = (vec2(spot) + 0.5) / vec2(textureSize(where, 0)) * 2.0 - 1.0;
  return normalize(ahead + q.x * across + q.y * above);
}

/** Words are the only things without outlines. */
bool isWord(ivec2 spot) { return abs(texelFetch(what, spot, 0).a - 0.6) < 0.1; }

/**
 * Which dot of the picture goes in this spot. In a mess it's in square pieces,
 * and none of them is quite where it should be until the order gets to it.
 * Words stay whole, so they can still be read.
 */
ivec2 dotFor(ivec2 spot) {
  if (mess <= 0.0 || isWord(spot)) return spot;
  ivec2 last = textureSize(where, 0) - 1;
  ivec2 piece = spot / 16;
  ivec2 middle = min(piece * 16 + 8, last);
  bool isSky = texelFetch(what, middle, 0).a < 0.5;
  vec3 p = eye + wayTo(middle) * (isSky ? far : texelFetch(where, middle, 0).w);
  float loose = mess * smoothstep(0.0, 26.0, distance(p, tidy.xyz) - tidy.w);
  // They don't all have another go at the same time.
  vec3 go = vec3(piece, floor(moment + chance(vec3(piece, 7.0))));
  vec2 slip = vec2(chance(go), chance(go + 31.0)) - 0.5;
  ivec2 there = clamp(spot + ivec2(floor(slip * 15.0 * loose + 0.5)), ivec2(0), last);
  return isWord(there) ? spot : there;
}

float seen(sampler2D map, mat4 view, vec3 p, float early, float spread) {
  vec4 q = view * vec4(p, 1.0);
  vec3 s = q.xyz / q.w * 0.5 + 0.5;
  if (q.w <= 0.0 || any(lessThan(s, vec3(0.0))) || any(greaterThan(s, vec3(1.0)))) return 1.0;
  float lit = 0.0;
  vec2 bit = spread / vec2(textureSize(map, 0));
  lit += step(s.z - early, texture(map, s.xy + bit * vec2(-0.5, -0.5)).r);
  lit += step(s.z - early, texture(map, s.xy + bit * vec2(0.5, -0.5)).r);
  lit += step(s.z - early, texture(map, s.xy + bit * vec2(-0.5, 0.5)).r);
  lit += step(s.z - early, texture(map, s.xy + bit * vec2(0.5, 0.5)).r);
  return lit * 0.25;
}

/** How much of the lamp gets to a spot, before asking which way the surface faces. */
float lampAt(vec3 p) {
  vec3 to = p - lamp;
  float off = length(to);
  float cone = smoothstep(lampBeam.y, lampBeam.x, dot(to / off, lampWay));
  float fade = max(0.0, 1.0 - off / lampBeam.z);
  return cone * fade * fade * lampBeam.w;
}

/** Light hanging in the air between here and there. */
float beam(vec3 way, float reach) {
  if (haze.x <= 0.0 || lampBeam.w <= 0.0 || reach <= haze.y) return 0.0;
  const int STEPS = 30;
  float stride = (min(reach, haze.z) - haze.y) / float(STEPS);
  float start = orderOf(gl_FragCoord.xy);
  float sum = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = eye + way * (haze.y + (float(i) + start) * stride);
    float bright = lampAt(p);
    if (bright > 0.001) sum += bright * seen(lampMap, lampView, p, 0.0006, 1.0);
  }
  return sum * stride * haze.x;
}

void main() {
  ivec2 last = textureSize(where, 0) - 1;
  ivec2 here = dotFor(ivec2(gl_FragCoord.xy));
  vec3 way = wayTo(here);
  vec4 fact = texelFetch(where, here, 0);
  vec4 stuff = texelFetch(what, here, 0);
  bool isSky = stuff.a < 0.5;

  float light = 0.0;
  int ink = 0;
  float off = isSky ? haze.z : fact.w;
  vec3 p = eye + way * off;

  if (!isSky) {
    vec3 n = normalize(fact.xyz);
    ink = int(stuff.x * 8.0 + 0.5);

    // Corners are darker than the middle of things.
    float shut = 0.0;
    for (int i = 0; i < 8; i++) {
      float turn = float(i) * 2.39996;
      vec2 step2 = vec2(cos(turn), sin(turn)) * (1.5 + float(i) * 1.1) * spread;
      ivec2 there = clamp(here + ivec2(step2), ivec2(0), last);
      vec4 other = texelFetch(where, there, 0);
      if (texelFetch(what, there, 0).a < 0.5) continue;
      vec3 gap = eye + wayTo(there) * other.w - p;
      float wide = length(gap);
      float reach = off * 0.05;
      shut += max(0.0, dot(n, gap / max(wide, 0.0001)) - 0.12) * smoothstep(reach, reach * 0.2, wide);
    }
    float open = clamp(1.0 - shut * 0.42, 0.25, 1.0);

    float day = max(dot(n, sun), 0.0);
    if (day > 0.0 && sunny > 0.0) day *= seen(sunMap, sunView, p + n * sunGrain * 2.0, 0.0012, 1.6);
    vec3 toLamp = normalize(lamp - p);
    float bulb = lampAt(p);
    if (bulb > 0.001) bulb *= max(dot(n, toLamp), 0.0) * seen(lampMap, lampView, p + n * 0.12, 0.0004, 1.6);
    light = stuff.y * 2.0 * (sky * open * (0.6 + 0.4 * n.z) + day * sunny * mix(open, 1.0, 0.5) + bulb);

    // Somebody's talking, and the ground feels it. Anything written on things stays as it is.
    float felt = 0.0;
    for (int i = 0; i < 8; i++) {
      if (loudness[i] <= 0.0) continue;
      float age = ripples[i].w;
      float gone = distance(p.xy, ripples[i].xy) - age * rippling.x;
      felt += loudness[i] * exp(-gone * gone / (rippling.y * rippling.y)) * max(0.0, 1.0 - age / rippling.z);
    }
    felt = min(1.0, felt * rippling.w) * smoothstep(0.55, 0.8, n.z) * step(0.8, stuff.a);
    light = mix(light, light > 0.5 ? light - 0.62 : light + 0.62, felt);

    light *= 1.0 - smoothstep(far * 0.45, far, off);

    // An outline where something's in front of something else, and a dark seam where it turns a corner.
    if (lines > 0.0 && stuff.a > 0.8) {
      float front = 0.0;
      float seam = 0.0;
      for (int i = 0; i < 4; i++) {
        ivec2 there = clamp(here + ivec2(i == 0 ? 1 : i == 1 ? -1 : 0, i == 2 ? 1 : i == 3 ? -1 : 0), ivec2(0), last);
        vec4 other = texelFetch(where, there, 0);
        float gap = texelFetch(what, there, 0).a < 0.5 ? 1e4 : other.w - off;
        front = max(front, step(off * 0.03 + 0.4, gap));
        if (abs(gap) < off * 0.03 + 0.4) seam = max(seam, step(0.4, 1.0 - dot(n, normalize(other.xyz))));
      }
      float fades = lines * (1.0 - smoothstep(far * 0.2, far * 0.6, off));
      if (light < 0.34) light = mix(light, max(light, 0.75), front * fades);
      if (light > 0.5) light = mix(light, 0.0, seam * (1.0 - front) * fades);
    }
    light += stuff.z;
  }

  float air = beam(way, off);
  if (isSky) ink = 0;
  light = 1.0 - (1.0 - min(light, 1.0)) * exp(-air);

  // There's a weaker ink halfway between the paper and the real one, so a dot's never far off the ones round it.
  const float HALFWAY = 0.42;
  float lit = clamp(pow(max(light, 0.0), 0.8) * shown, 0.0, 1.0);
  float order = orderOf(gl_FragCoord.xy);
  result.rgb = lit < HALFWAY
    ? mix(paper, faded[ink], step(order, lit / HALFWAY))
    : mix(faded[ink], inks[ink], step(order, (lit - HALFWAY) / (1.0 - HALFWAY)));
  result.a = 1.0;
}`;
