// The logo is an island, and the page is a trip round it.

import * as THREE from "./three/three.min.js";
import {
  $, $$, Dictation, HoldKey, SAMPLES, Sound, Timeline, clamp, copyOnClick, damp, defined, isTouch, onFrame, range,
  reduceMotion, sendToMacOnPhones, smooth,
} from "./listen.js";
import { Darkroom } from "./darkroom.js";
import { chooseKeys } from "./keys.js";
import { wordsAfter } from "./passes.js";
import { Rig } from "./rig.js";
import { TALL, WIDE } from "./setups.js";
import { buildMachine } from "./sound.js";
import { Cuts, moodsOf, setLights, tallShots, wideShots } from "./trip.js";
import { Windows, letDrag } from "./windows.js";
import { World } from "./world.js";

const root = document.documentElement;
const canvas = $("[data-world]");
const tallScreen = matchMedia("(max-aspect-ratio: 1/1)");

/**
 * Swaps the world for pictures of it, or back again, and keeps your place.
 * Everything's still there to read and click.
 */
function goWithout(isWithout) {
  const here = $$("[data-beat]").findLast((place) => place.getBoundingClientRect().top < 2);
  root.classList.toggle("is-still", isWithout);
  // The pictures have a size of dot of their own.
  if (isWithout) root.style.removeProperty("--d");
  here?.scrollIntoView({ behavior: "instant" });
}

function openDarkroom() {
  try { return new Darkroom({ canvas, detail: isTouch ? 0.67 : 1 }); } catch { return null; }
}
/** Both of these are null when there's no graphics card to draw with. */
const darkroom = openDarkroom();
const world = darkroom && new World();

const timeline = new Timeline($$("[data-beat]"));
const sound = new Sound({ build: buildMachine });
sound.attach($("[data-sound]"));
const windows = new Windows({
  onOpen: (element) => { if (element.matches(".win, .receipt")) sound.play(element.matches(".receipt") ? "print" : "open"); },
});
const dictation = new Dictation();
const holdKey = new HoldKey({ dictation });
holdKey.attach($("[data-hold]"));

/** How far down the page it is, in places: 3.5 is halfway through the fourth one. */
let t = 0;
/** Which place it's at. It counts as there a little early. */
const beat = () => Math.floor(t + 0.12);
const PLACE = { key: 1, speakers: 2, computer: 3, pedals: 4, room: 5, pi: 6 };

/* the menubar */

const clock = $("[data-clock]");
const tellTime = () => { clock.textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
tellTime();
setInterval(tellTime, 10_000);

/* talking: what you say goes up in lights at the top, and after that each place does its own thing with it */

const mic = $("[data-mic]");
const pad = $("[data-pad]");
const page = $("[data-heard]");
const announce = $("[data-announce]");
const caret = Object.assign(document.createElement("i"), { className: "caret" });
let padUntil = 0;
/** Where you were when you last said something. */
let saidAt = 0;
let saidUntil = 0;
let startedAt = 0;
let onScreen = "";

dictation.addEventListener("state", ({ detail: { state } }) => {
  mic.textContent = state === "listening" ? "listening" : "mic off";
  if (state !== "listening") return;
  startedAt = performance.now();
  saidAt = beat();
  saidUntil = 0;
  padUntil = Infinity;
  onScreen = "";
  page.replaceChildren(caret);
  if (saidAt === PLACE.pedals) putThrough({ tokens: [], clean: null });
  sound.play("down");
});

dictation.addEventListener("words", ({ detail: { tokens } }) => {
  page.replaceChildren(...tokens.flatMap(({ word, filler }) => [filler ? Object.assign(document.createElement("i"), { textContent: word }) : word, " "]), caret);
  onScreen = tokens.map(({ word }) => word).join(" ");
  if (saidAt === PLACE.pedals) putThrough({ tokens, clean: null });
  if (!dictation.isListening) return;
  const { word } = defined(tokens.at(-1), "a word that was just heard");
  // Nothing leaves the room, once its door's shut.
  const isKeptIn = saidAt === PLACE.room && t > 5.2;
  if (world && !reduceMotion && !isKeptIn) darkroom.ripple({ spot: world.mouthAt(t), strength: clamp(0.5 + word.length * 0.08) });
  sound.play("babble", { word });
});

dictation.addEventListener("cancelled", () => {
  page.replaceChildren(caret);
  padUntil = 0;
  onScreen = "";
  putThrough(null);
});

dictation.addEventListener("final", ({ detail: { text, tokens } }) => {
  page.replaceChildren(text, caret);
  onScreen = text;
  if (saidAt === PLACE.pedals) putThrough({ tokens, clean: text });
  // At the top it's always out, and that's where it stays when you leave.
  padUntil = t < 0.2 ? 0 : performance.now() + 4200;
  // The demo talks to itself all day long. Only what the visitor says is read out.
  if (dictation.touched) announce.textContent = text;
  sound.play("up");
  if (t > 0.1) return;
  world?.said.show(text);
  saidUntil = performance.now() + 3400;
  sound.play("land");
});

// The demo doesn't run for anyone who'd rather things kept still, so for them it's already been typed.
if (reduceMotion) {
  onScreen = defined(SAMPLES.at(0), "something to say").clean;
  page.replaceChildren(onScreen, caret);
}

/**
 * The notepad's always out at the start. After that it's there while you talk,
 * and for a bit once you've finished, wherever there's nothing else to put it in.
 */
function isPadOut({ now, here }) {
  if (t < 0.2) return true;
  if (now > padUntil || here !== saidAt || [PLACE.computer, PLACE.pedals, PLACE.pi].includes(here)) return false;
  return !dictation.auto || (here === PLACE.speakers && tallScreen.matches);
}

/** Breaks what's been said into lines for the computer's little screen. */
function wrap({ text, columns, rows }) {
  const lines = [];
  for (const word of text.split(" ").filter(Boolean)) {
    const line = lines.at(-1);
    if (line !== undefined && line.length + word.length < columns) lines[lines.length - 1] = `${line} ${word}`;
    else lines.push(word);
  }
  return lines.slice(-rows);
}

/* the pill */

const wave = defined($("[data-wave]").getContext("2d"), "somewhere to draw the wave");
const timer = $("[data-timer]");
const bars = Array.from({ length: 28 }, () => 0);
let barAt = 0;

function drawPill(time) {
  if (!dictation.isListening) { bars.fill(0); return; }
  const seconds = Math.floor((performance.now() - startedAt) / 1000);
  timer.textContent = `0:${String(seconds % 60).padStart(2, "0")}`;
  if (time - barAt < 0.05) return;
  barAt = time;
  bars.shift();
  bars.push(clamp(dictation.level * 1.3));
  wave.clearRect(0, 0, 84, 11);
  wave.fillStyle = "#d5f66b";
  bars.forEach((bar, i) => {
    const tall = Math.max(1, Math.round(bar * 5) * 2 + 1);
    wave.fillRect(i * 3, (11 - tall) / 2, 2, tall);
  });
}

/* the pedals */

const PEDALS = ["cleanup", "dictionary", "style", "shorter"];
const passes = { cleanup: false, dictionary: false, style: false, shorter: false };
const output = $("[data-output]");
let hasStomped = false;
let arrivedAtPedals = 0;
/** How hard the ground's shaking, after one's been stamped on. */
let jolt = 0;
/** What you've said here yourself, and how it comes out clean. Until you do, there's a sentence waiting. */
let yours = null;

function wordsOut() {
  if (!yours) return wordsAfter(passes);
  if (yours.clean && passes.cleanup) return yours.clean.split(" ").map((word) => ({ word, isFiller: false }));
  return yours.tokens.map(({ word, filler }) => ({ word, isFiller: filler }));
}

function showOutput() {
  const before = new Set([...output.childNodes].map((node) => node.textContent?.trim()));
  const isFirst = !output.childNodes.length && !yours;
  output.replaceChildren(...wordsOut().flatMap(({ word, isFiller }) => {
    const kind = isFiller ? "s" : isFirst || before.has(word) ? "span" : "mark";
    return [Object.assign(document.createElement(kind), { textContent: word }), " "];
  }));
  const isClean = yours ? Boolean(yours.clean) && passes.cleanup : Object.values(passes).some(Boolean);
  $("[data-output-title]").textContent = isClean ? "cleaned up" : "as said";
  for (const button of $$("[data-pass]")) button.setAttribute("aria-checked", String(passes[button.dataset.pass]));
  world?.pedals.forEach((pedal, i) => { pedal.isOn = passes[PEDALS[i]]; });
  setTimeout(() => { for (const mark of $$("mark", output)) mark.replaceWith(Object.assign(document.createElement("span"), { textContent: mark.textContent })); }, 900);
}

/** Puts what you've said through the pedals, or with nothing to put through, goes back to the sentence that was waiting. */
function putThrough(words) {
  if (!words && !yours) return;
  if (!words) output.replaceChildren();
  yours = words;
  showOutput();
}

function stomp(name) {
  hasStomped = true;
  // The others need a sentence with something for them to do.
  if (name !== "cleanup") putThrough(null);
  passes[name] = !passes[name];
  // The last two work on what the cleanup gives them.
  if (passes[name] && (name === "style" || name === "shorter")) passes.cleanup = true;
  if (name === "cleanup" && !passes.cleanup) passes.style = passes.shorter = false;
  world?.pedals[PEDALS.indexOf(name)]?.press();
  jolt = reduceMotion ? 0 : 1;
  sound.play("stomp", { isOn: passes[name] });
  showOutput();
}
for (const button of $$("[data-pass]")) button.addEventListener("click", () => stomp(defined(button.dataset.pass, "a pass")));
showOutput();

/* things you can touch out there */

const pointer = { x: 0, y: 0, isInside: false };
const ray = new THREE.Raycaster();
const isOnPage = (target) => target instanceof Element && Boolean(target.closest("a, button, .win, .receipt, .menubar"));

/** What's under the pointer: a pedal, the key, or nothing. */
function touched({ clientX, clientY }) {
  if (!world) return null;
  ray.setFromCamera(new THREE.Vector2(clientX / canvas.clientWidth * 2 - 1, 1 - clientY / canvas.clientHeight * 2), darkroom.camera);
  const isHit = ({ group }) => ray.intersectObject(group, true).length > 0;
  if (beat() === PLACE.pedals) return PEDALS.find((_, i) => isHit(defined(world.pedals[i], "a pedal"))) ?? null;
  if (beat() === PLACE.key) return isHit(world.key) ? "key" : null;
  return null;
}

let isHoldingKey = false;
let holdTimer = 0;

function letTouch() {
  addEventListener("pointermove", (event) => {
    Object.assign(pointer, { x: event.clientX / innerWidth * 2 - 1, y: event.clientY / innerHeight * 2 - 1, isInside: true });
    if (!isTouch) root.style.cursor = !isOnPage(event.target) && touched(event) ? "pointer" : "";
  }, { passive: true });
  root.addEventListener("pointerleave", () => { pointer.isInside = false; });

  addEventListener("click", (event) => {
    const thing = isOnPage(event.target) ? null : touched(event);
    if (thing && thing !== "key") stomp(thing);
  });
  addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || isOnPage(event.target) || touched(event) !== "key") return;
    const hold = () => { isHoldingKey = true; dictation.takeOver(); dictation.start(); };
    // A finger might be about to scroll, so touch waits a moment to find out.
    if (event.pointerType === "touch") holdTimer = setTimeout(hold, 170);
    else hold();
  });
  for (const name of ["pointerup", "pointercancel"]) {
    addEventListener(name, () => {
      clearTimeout(holdTimer);
      if (isHoldingKey) { isHoldingKey = false; dictation.finish(); }
    });
  }
}

let isTaking = false;
const take = $("[data-take]");
for (const name of ["pointerenter", "focus"]) take.addEventListener(name, () => { if (!isTaking) sound.play("disk"); isTaking = true; });
for (const name of ["pointerleave", "blur"]) take.addEventListener(name, () => { isTaking = false; });

/* pi's prompt */

const PROMPT = "fix the flaky login test and tell me what was wrong";
const prompt = $("[data-prompt]");
let typedFor = 0;

/* the world, a frame at a time */

let dot = 3;

function begin() {
  const { places, name: { box } } = world;
  const { uniforms, light } = darkroom;
  const rig = new Rig({ camera: darkroom.camera, shots: [] });
  const cuts = new Cuts();
  const lamp = { x: -0.4, y: 0.3 };
  let moods = [];
  let size = "";
  /** How much of the name has landed, how far the pedals have swapped the sign, and how far the tidying's got. */
  let [arrived, swap, tidied] = [0, 0, 0];
  let wasLoud = false;
  const keepPad = letDrag({ handle: $("[data-drag]"), element: pad, ceiling: $(".menubar"), dotSize: () => dot });
  /** As short as the screen ever gets, which is while a phone's address bar is out. */
  const shortest = Object.assign(document.createElement("div"), { className: "shortest" });
  document.body.append(shortest);

  /** The windows are in big dots, about as many across as an old computer had, and the world's in finer ones. */
  function layOut() {
    // There's nothing to measure while it's only pictures.
    if (root.classList.contains("is-still")) return;
    const ratio = devicePixelRatio;
    const isTall = tallScreen.matches;
    // It's as tall as a phone's screen ever gets, so nothing moves when the address bar does.
    canvas.removeAttribute("style");
    const { clientWidth: wide, clientHeight: tall } = canvas;
    const across = isTall ? clamp(wide * 0.5, 180, 320) : 492;
    // Every window has to fit under its place, even with the address bar there.
    const most = Math.floor(shortest.clientHeight * ratio / (isTall ? 340 : 236));
    dot = clamp(Math.round(wide * ratio / across), 1, Math.max(1, most)) / ratio;
    root.style.setProperty("--d", `${dot}px`);
    // Two pixels is about right. Any bigger and it's all grain, and any smaller and you can't tell it's dots.
    const fine = Math.max(1, Math.round(wide * ratio / clamp(wide / 2, 300, 960))) / ratio;
    const [columns, rows] = [wide, tall].map((side) => Math.ceil(side / fine));
    Object.assign(canvas.style, { width: `${columns * fine}px`, height: `${rows * fine}px` });
    // Setting the size wipes the picture, so it's only done when it has to be.
    if (size === `${columns} ${rows}`) return;
    size = `${columns} ${rows}`;
    darkroom.resize({ columns, rows, fineness: dot / fine });
    // The name goes round the notepad where it is at the top, so that's where it's measured.
    pad.classList.remove("is-away");

    /**
     * What's free between two things: where the middle of it is, and how much of
     * the screen it takes up. The lower ones ride up and down with a phone's
     * address bar, so it's what's free while the bar's out.
     */
    const between = (upper, lower) => {
      const top = $(upper).offsetTop + $(upper).offsetHeight;
      const bottom = $(lower).offsetTop - (innerHeight - shortest.clientHeight);
      return { over: 1 - (top + bottom) / tall, high: (bottom - top) / tall };
    };
    const rooms = {
      name: isTall ? between(".intro", ".note-pad") : between(".note-pad", ".pill"),
      logo: between(".menubar", ".pill"), type: between("#type .caption", ".pill"), end: between(".menubar", ".foot"),
      ...(isTall ? {
        key: between(".menubar", ".keys"), talk: between("#talk .caption", ".note-pad"), clean: between(".menubar", ".output"),
        room: between(".menubar", ".receipt"), pi: between(".menubar", ".term"), get: between(".menubar", ".dmg"),
      } : {
        clean: between(".output", ".pill"),
        // The words keep to the left edge, however wide it is, so the disk's label isn't behind the window.
        get: { aside: Math.min(0, 1.5 * tall / wide - 1) },
      }),
    };
    // The key keeps out from under the notepad where it goes after that.
    pad.classList.add("is-away");
    if (!isTall) rooms.key = between(".note-pad", ".pill");
    world.setUp({ setup: isTall ? TALL : WIDE, saidTall: rooms.name.high * tall / wide });
    rig.shots = (isTall ? tallShots : wideShots)({ places, box, rooms });
    moods = moodsOf({ places, isTall });
  }

  function frame({ time, dt }) {
    const scrolled = timeline.read(dt);
    t = reduceMotion ? cuts.step({ t: scrolled, dt }) : scrolled;
    uniforms.shown.value = cuts.shown;
    const now = performance.now();
    const here = beat();
    windows.step(t);
    // Your words come along with you if you're still talking. The ones up in lights stay behind for good.
    if (dictation.state !== "idle") saidAt = here;
    if (t > 0.1) saidUntil = 0;
    pad.classList.toggle("is-open", isPadOut({ now, here }));
    const isAway = here > 0;
    if (pad.classList.contains("is-away") !== isAway) { pad.classList.toggle("is-away", isAway); keepPad(); }
    drawPill(time);

    // The cleanup pedal goes first by itself, if nobody's had a go.
    if (here !== PLACE.pedals) arrivedAtPedals = 0;
    else if (!arrivedAtPedals) arrivedAtPedals = time;
    if (here === PLACE.pedals && !hasStomped && time - arrivedAtPedals > 2.6) { stomp("cleanup"); hasStomped = false; arrivedAtPedals = Infinity; }
    if (here !== PLACE.pedals && dictation.state === "idle") putThrough(null);

    typedFor = here === PLACE.pi ? typedFor + dt : 0;
    // Once you've talked here, it's what you said.
    prompt.textContent = saidAt === PLACE.pi ? onScreen : PROMPT.slice(0, reduceMotion ? PROMPT.length : Math.max(0, Math.floor((typedFor - 0.9) * 24)));
    world.computer.show({ lines: wrap({ text: onScreen, columns: 12, rows: 5 }), hasCaret: reduceMotion || time % 1 < 0.6 });

    swap = reduceMotion ? Number(passes.cleanup) : damp(swap, passes.cleanup ? 1.02 : -0.02, 5, dt);
    tidied = reduceMotion ? Number(passes.cleanup) * 320 : clamp(tidied + (passes.cleanup ? dt * 130 : -dt * 420), 0, 320);
    arrived = reduceMotion ? 1 : Math.max(range(t, 0.05, 0.3), Math.min(1, arrived + dt * 0.62));
    const door = 1 - range(t, 5.08, 5.36);
    world.step({
      t, dt, time, arrived, level: dictation.level, saidOn: now < saidUntil ? 1 : 0, slid: smooth(range(t, 0.1, 0.6)),
      isHeld: dictation.isListening, isTidy: swap, door: smooth(door), isTaken: isTaking, lamp: light.lamp,
    });
    // The monitors keep murmuring to themselves.
    const isLoud = world.babble.level > 0.5;
    if (here === PLACE.speakers && isLoud && !wasLoud && !dictation.isListening) darkroom.ripple({ spot: world.mouthAt(t), strength: 0.45 });
    wasLoud = isLoud;

    jolt = damp(jolt, 0, 7, dt);
    rig.move({ t, dt, time, jolt, pointer });
    // The lamp follows the pointer. Left alone, it goes for a wander.
    const to = pointer.isInside ? pointer : { x: reduceMotion ? -0.2 : Math.sin(time * 0.55) * 0.62, y: 0.3 };
    for (const way of ["x", "y"]) lamp[way] = reduceMotion ? to[way] : damp(lamp[way], to[way], 4, dt);
    setLights({ light, moods, t, rig, lamp });

    const isAbove = t < 0.5 || t > 7.7;
    uniforms.rippling.value.set(isAbove ? rig.back * 0.9 : 62, isAbove ? rig.back * 0.035 : 2.6, 1.6, 1);
    uniforms.mess.value = range(t, 3.74, 3.98) * (1 - range(t, 4.76, 4.94));
    const { x, y, z } = world.cleanupSpot;
    uniforms.tidy.value.set(x, y, z, tidied);
    darkroom.print({ scene: world.scene, time, dt });
    sound.play("hum", { t, door, mess: uniforms.mess.value * (1 - tidied / 320) });
  }

  layOut();
  addEventListener("resize", layOut);
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); goWithout(true); });
  canvas.addEventListener("webglcontextrestored", () => { goWithout(false); layOut(); });
  letTouch();
  const start = () => {
    // The windows might be a different size now they're in the right letters.
    size = "";
    layOut();
    onFrame(frame);
    dictation.play({ while: () => (t < 0.2 || (t > 0.95 && t < 3.72)) && !dictation.touched, first: 2600, gap: 5200 });
  };
  // The computer's screen is written in it, so it's worth the wait.
  document.fonts.load('11px "Departure Mono"').then(start, start);
}

// Some things are only any use once this is running.
for (const element of $$("[hidden]")) element.hidden = false;
chooseKeys({ holdKey, onShow: (labels) => world?.key.show(labels.join(" ")), onChange: () => sound.play("click") });
copyOnClick({ button: $("[data-copy]"), text: defined($("[data-command]").textContent, "a command to copy") });
sendToMacOnPhones($$("[data-download]"));
if (world) begin();
else goWithout(true);
