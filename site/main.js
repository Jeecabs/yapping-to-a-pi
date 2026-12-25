// One set of lines, and somebody talking at them.

import {
  $, $$, Dictation, HoldKey, Sound, clamp, comboLabels, copyOnClick, damp, defined, isModifier, isTouch, keyLabel,
  onFrame, recordKeys, reduceMotion, sendToMacOnPhones,
} from "./listen.js";
import { Pace, Painter } from "./gl.js";
import { loadLetters } from "./letters.js";
import { Lips, edges } from "./lips.js";
import { Words, makeScenes } from "./scenes.js";
import { buildVoice } from "./sound.js";
import { Strings } from "./strings.js";

const root = document.documentElement;
const painter = new Painter({ canvas: $("[data-lines]") });
const sound = new Sound({ build: buildVoice });
sound.attach($("[data-sound]"));

const dictation = new Dictation();
const holdKey = new HoldKey({ dictation });
holdKey.attach($("[data-hold]"));

const [topBar, bottomBar] = [$("[data-top]"), $("[data-hold]")];
const lips = new Lips();
const sections = $$("[data-beat]");

/* what's going on */

let stage = "section";
let scenes = [];
let strings = null;
let pace = null;
/** The screen, in CSS pixels, under a phone's toolbars too. */
let view = { width: innerWidth, height: innerHeight, bars: { top: 0, bottom: 0 } };
let pitch = 10;
let here = 0;
let awakeUntil = 0;

const setStage = (name) => { stage = name; root.dataset.stage = name; wake(); };
/** Nothing gets drawn while nothing moves. This keeps it drawing for a moment. */
function wake(seconds = 3) { awakeUntil = Math.max(awakeUntil, performance.now() / 1000 + seconds); }
const sceneOf = (id) => defined(scenes.find(({ section }) => section.id === id), `a scene for ${id}`);

/* talking, and letting go */

const said = $("[data-said]");
const typed = $("[data-typed]");
const heard = $("[data-heard]");
const saidWords = new Words({ painter, name: "said", element: said });
let saidOn = 0;
let saidAt = 0;
let backAgain = 0;

/** Sets the words as big as the screen allows, ready for the lines to draw. */
function prepare(text) {
  said.textContent = text;
  said.style.fontSize = "";
  for (let size = parseFloat(getComputedStyle(said).fontSize); size > 14; size *= 0.95) {
    said.style.fontSize = `${size}px`;
    if (said.scrollHeight <= said.clientHeight + 1 && said.scrollWidth <= said.clientWidth + 1) break;
  }
  saidWords.measure();
}

function backToSection() {
  clearTimeout(backAgain);
  setStage("section");
}

dictation.addEventListener("state", ({ detail: { state } }) => {
  if (state !== "listening") return;
  clearTimeout(backAgain);
  root.toggleAttribute("data-auto", dictation.auto);
  setStage("talking");
  heard.textContent = "";
  // What it'll be is already known, so the letters can be worked out while nobody's waiting for them.
  setTimeout(() => prepare(dictation.clean), 90);
});

dictation.addEventListener("words", ({ detail: { tokens } }) => {
  const words = document.createElement("bdi");
  words.append(...tokens.flatMap(({ word, filler }) => [filler ? Object.assign(document.createElement("i"), { textContent: word }) : word, " "]));
  heard.replaceChildren(words);
  if (dictation.isListening) lips.say(defined(tokens.at(-1), "a word that was just heard").word);
});

dictation.addEventListener("cancelled", backToSection);

dictation.addEventListener("final", ({ detail: { text } }) => {
  if (said.textContent !== text) prepare(text);
  typed.textContent = text;
  saidAt = scrollY;
  strings?.hush(0.4);
  setStage("said");
  sound.play("snap");
  backAgain = setTimeout(backToSection, 4200);
});

/** The demo gives way as soon as somebody goes for a link that's under it. */
const isReaching = () => [topBar, $(".pitch")].some((element) => element.matches(":hover, :focus-within"));

/* cleanup */

const cleanSwitch = $("[data-clean]");
let hasCombed = false;

function setClean(isTidy) {
  hasCombed = true;
  if (painter.isSupported) sceneOf("clean").isTidy = isTidy;
  cleanSwitch.setAttribute("aria-checked", String(isTidy));
  $("[data-messy]").setAttribute("aria-hidden", String(isTidy));
  $("[data-tidy]").setAttribute("aria-hidden", String(!isTidy));
  sound.play(isTidy ? "comb" : "tangle");
  wake();
}

/* choosing keys */

const DEFAULTS = { fn: ["fn"], "fn+space": ["fn", "space"], "control+fn": ["control", "fn"], esc: ["esc"] };
let stopRecording = null;

function shout(labels) {
  if (!painter.isSupported) return;
  sceneOf("keys").show(labels.join("\n").replaceAll(" ", "\n"));
  sound.play("pluck", { at: 0.2 + Math.random() * 0.6, force: 1 });
  wake();
}

function bindKeys() {
  for (const button of $$("[data-bind]")) {
    const name = button.getAttribute("aria-label");
    const show = (labels) => {
      button.replaceChildren(...labels.map((label) => Object.assign(document.createElement("b"), { textContent: label })));
      button.setAttribute("aria-label", `${name}: ${labels.join(" and ")}. change it`);
    };
    let labels = defined(DEFAULTS[button.dataset.default], "a default shortcut");
    show(labels);
    button.addEventListener("click", () => {
      stopRecording?.();
      button.dataset.listening = "";
      show(["any key"]);
      shout(labels);
      stopRecording = recordKeys({
        onChange: (held) => { show(held); shout(held); },
        onDone: (binding) => {
          stopRecording = null;
          delete button.dataset.listening;
          if (binding) {
            labels = comboLabels(binding);
            if (button.dataset.bind === "hold") {
              holdKey.hold = binding;
              for (const label of $$("[data-hold-label]")) label.textContent = labels.join(" ");
            }
            if (button.dataset.bind === "cancel") holdKey.cancel = binding;
            shout(labels);
          }
          show(labels);
        },
      });
    });
  }
}

// Down here any key gets shouted, just because it can.
const MOVES_THE_PAGE = /^(Tab|Space|Enter|Arrow|Page|Home|End|Escape)/;
addEventListener("keydown", (event) => {
  if (sections[here]?.id !== "keys" || stage !== "section" || stopRecording || event.repeat || event.metaKey || event.ctrlKey) return;
  if (MOVES_THE_PAGE.test(event.code) || event.code === holdKey.hold.code) return;
  shout([isModifier(event.code) ? keyLabel(event.code).replace("right ", "") : keyLabel(event.code)]);
});

/* a hand on the strings */

const pointer = { at: null, last: null, line: 0, pluckedAt: 0 };
addEventListener("pointermove", (event) => { pointer.at = [event.clientX, event.clientY]; }, { passive: true });
for (const name of ["pointerleave", "pointercancel"]) root.addEventListener(name, () => { pointer.at = null; pointer.last = null; });

/** What the pointer did to the strings since the last frame. */
function hand(time) {
  const { at, last } = pointer;
  pointer.last = at;
  if (!at || !last || reduceMotion) return null;
  const [across, down] = [at[0] - last[0], at[1] - last[1]];
  const far = Math.hypot(across, down);
  if (far < 1) return null;
  const line = Math.floor(at[1] / pitch);
  if (line !== pointer.line && time - pointer.pluckedAt > 0.045) {
    pointer.line = line;
    pointer.pluckedAt = time;
    sound.play("pluck", { at: at[1] / view.height, force: clamp(far / 60, 0.1, 0.7) });
  }
  return { from: last, to: at, along: clamp(down, -60, 60) * 0.075, apart: Math.min(far, 60) * 0.05, reach: isTouch ? 30 : 38 };
}

/* the loop */

const browserBar = $("meta[name='theme-color']");

/** Dresses one of the bars in the colours of whatever's behind it. Safari's own bar matches the top one. */
function dress(bar, scene) {
  if (bar.dataset.on === scene.section.id) return;
  bar.dataset.on = scene.section.id;
  const style = getComputedStyle(scene.section);
  for (const name of ["--ink", "--paper"]) bar.style.setProperty(name, style.getPropertyValue(name));
  if (bar === topBar) browserBar.setAttribute("content", style.getPropertyValue("--ink").trim());
}

/** The solid blocks on the screen: the middle of each, and half its size. */
function blocksOf(scene) {
  const blocks = new Float32Array(8 * 4);
  scene.blocks.slice(0, 8).forEach((element, i) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    blocks.set([left + width / 2, top + height / 2, width / 2, height / 2], i * 4);
  });
  return blocks;
}

let blocksOn = 1;
let scrolledTo = -1;
let arrivedAt = 0;
/** How far across the screen the lines have got, the first time. They start at different times, so it takes a bit more than 1. */
let drawn = reduceMotion ? 2 : 0;
const FAR = 1e5;

function frame({ time, dt }) {
  const touch = hand(time);
  if (touch || scrollY !== scrolledTo || stage !== "section" || scenes[here].isRestless) wake();
  if (time > awakeUntil) return;
  scrolledTo = scrollY;
  drawn = Math.min(2, drawn + dt * 1.7);

  const boxes = sections.map((section) => section.getBoundingClientRect());
  const { width, height, bars } = view;
  const at = (y) => Math.max(0, boxes.findLastIndex(({ top }) => top <= y));
  const now = at(innerHeight * 0.5);
  if (now !== here) { here = now; arrivedAt = time; }
  dress(topBar, scenes[at(bars.top * 0.5)]);
  dress(bottomBar, scenes[at(innerHeight - bars.bottom * 0.5)]);

  if (stage === "said" && (Math.abs(scrollY - saidAt) > innerHeight * 0.4 || (dictation.auto && isReaching()))) backToSection();
  if (sections[here].id === "clean" && !hasCombed && stage === "section" && time - arrivedAt > 2.6) setClean(true);

  const { level } = dictation;
  lips.step({ dt, isTalking: dictation.isListening, level });
  saidOn = reduceMotion ? Number(stage === "said") : damp(saidOn, stage === "said" ? 1 : 0, stage === "said" ? 15 : 9, dt);
  blocksOn = reduceMotion ? Number(stage === "section") : damp(blocksOn, stage === "section" ? 1 : 0, 14, dt);

  const seen = scenes.map((scene, i) => {
    const { top, bottom } = boxes[i];
    // Nothing turns into the first one, and the last one doesn't turn into anything.
    const edge = [i === 0 ? -FAR : top, i === scenes.length - 1 ? FAR : bottom];
    return { scene, top, bottom, edge, isHere: i === here };
  }).filter(({ scene, top, bottom }) => scene.isMeasured && bottom > 0 && top < height);
  let noise = {};
  for (const { scene, top, bottom, isHere } of seen) {
    const isSeen = drawn > 0.95 && top < innerHeight * 0.72 && bottom > innerHeight * 0.28;
    const made = scene.step({ dt, time, level, stage, isSeen, top, bottom });
    if (isHere) noise = made;
  }
  strings.step({ dt, hand: touch, weight: noise.weight, voice: noise.voice ? { ...noise.voice, level: dictation.isListening ? level : 0 } : null });
  if (painter.dab()) wake();

  for (const { scene, top, bottom, edge } of seen) {
    const { textures, values } = scene.picture();
    painter.paint({
      id: scene.id,
      fragment: scene.fragment,
      band: { top, bottom },
      textures: { waves: strings.texture, words: scene.words?.name, said: saidWords.name, ...textures },
      values: {
        size: [width, height], ratio: painter.ratio, edge, ink: scene.ink, paper: scene.paper,
        pitch, thin: scene.thin, filling: Math.min(460, innerHeight * 0.52), shown: scene.shown, drawn,
        wordsAt: scene.words?.place() ?? [0, 0, 1, 1], wordsOn: scene.words?.at ? scene.wordsOn : 0,
        saidAt: saidWords.place(), saidOn: saidWords.at ? saidOn : 0,
        blocks: blocksOf(scene), blocksOn, ...values,
      },
    });
  }
  sound.play("mouth", { level: dictation.isListening ? level : 0, open: lips.open, wide: lips.wide });
  pace.step(dt);
}

/* getting started */

function layOut() {
  const { clientWidth: width, clientHeight: height } = painter.canvas;
  view = { width, height, bars: { top: topBar.offsetHeight, bottom: bottomBar.offsetHeight } };
  pitch = clamp(width * 0.0072, 7.2, 15);
  painter.resize({ width, height });
  strings.resize({ width, height });
  wake();
}

/** Works out where everything goes in a scene. Until then it doesn't get drawn. */
function measure(scene) {
  scene.measure({ width: view.width, height: innerHeight, bars: view.bars });
  scene.isMeasured = true;
}

async function begin() {
  await Promise.all([
    document.fonts.load('900 100px "Anybody"'),
    loadLetters(),
    painter.load("mouth", "img/mouth.avif"),
  ]);
  painter.numbers("lips", edges());
  strings = new Strings({ painter });
  scenes = makeScenes({ painter, lips, sections });
  painter.prepare(scenes.map(({ id, fragment }) => ({ id, fragment })));
  pace = new Pace({ painter, onChange: layOut });
  layOut();
  sceneOf("keys").fit();
  // What's on the screen comes first. The rest gets worked out a frame at a time, while the lines come in.
  const isOnScreen = ({ section }) => {
    const { top, bottom } = section.getBoundingClientRect();
    return bottom > 0 && top < innerHeight;
  };
  const later = scenes.filter((scene) => !isOnScreen(scene));
  for (const scene of scenes.filter(isOnScreen)) measure(scene);
  setStage("section");
  onFrame(frame);
  const pictures = Promise.all(["finger", "key", "ear", "hush"].map((name) => painter.load(name, `img/${name}.avif`)));
  for (const scene of later) {
    await new Promise(requestAnimationFrame);
    measure(scene);
  }
  await pictures;
  wake();
  dictation.play({ while: () => here === 0 && stage !== "said" && scrollY < innerHeight * 0.3 && !isReaching(), first: 4200, gap: 9000 });

  let settling = 0;
  let was = innerWidth;
  addEventListener("resize", () => {
    layOut();
    clearTimeout(settling);
    settling = setTimeout(() => {
      // Phones change height all the time, when their bars come and go. Only a new width moves the words.
      if (isTouch && innerWidth === was) return;
      was = innerWidth;
      sceneOf("keys").fit();
      for (const scene of scenes) measure(scene);
      wake();
    }, 140);
  });
}

/** Tabbing to the links inside the mouth goes all the way in, so they're there to be seen. */
function letTabsIn() {
  const inside = $("[data-inside]");
  inside.addEventListener("focusin", () => {
    if (!inside.closest("[data-in]")) scrollTo({ top: root.scrollHeight, behavior: "instant" });
  });
}

/** The page without the lines: everything's still there to read, and to click. */
const goWithout = () => root.classList.add("no-gl");

bindKeys();
letTabsIn();
cleanSwitch.addEventListener("click", () => setClean(cleanSwitch.getAttribute("aria-checked") !== "true"));
copyOnClick({ button: $("[data-copy]"), text: defined($("[data-command]").textContent, "a command to copy") });
sendToMacOnPhones($$("[data-download]"));
painter.canvas.addEventListener("webglcontextlost", goWithout);
if (painter.isSupported) begin().catch((error) => { goWithout(); throw error; });
else goWithout();
