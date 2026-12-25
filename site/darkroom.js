// The darkroom. The world's drawn as facts, lit by a sun and a lamp that both
// throw real shadows, and printed in dots. It all happens at about the size of
// an old computer's screen, so there's light to spare.

import * as THREE from "./three/three.min.js";
import { reduceMotion } from "./listen.js";
import { DEVELOP, FACTS, SHADOW, SHEET } from "./glsl.js";

const INKS = ["white", "lime", "pink", "blue", "paper"];
const COLOURS = { white: "#edf1e8", lime: "#d5f66b", pink: "#ff7cbf", blue: "#8fb2ff", paper: "#e9e6dc" };
/** The same ones in the shade. Lime needs more colour in it than you'd think, or it goes to mud. */
const FADED = { white: "#6d756d", lime: "#768e2f", pink: "#9b3b6e", blue: "#4c65ab", paper: "#75736a" };
const DARK = "#171b17";

/** Straight from the hex to the screen. Nothing gets mixed, so there's nothing to convert. */
const colour = (hex) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));

const nothing = new THREE.DataTexture(new Uint8Array(4), 1, 1);
nothing.needsUpdate = true;

/**
 * What something's made of: which ink it prints in, how light it is, and how
 * much light it gives off. `print` is a picture on it, in ink, tone and glow of
 * its own. With `isCut` it's only there where the print is. `isDots` is for
 * things that are one dot each, however far off they are.
 */
export function matter({ ink = "white", tone = 1, glow = 0, lines = 1, print = null, printing = {}, isCut = false, isBothSides = false, isDots = false } = {}) {
  const { ink: printInk = ink, tone: printTone = 0, glow: printGlow = 0 } = printing;
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    defines: isDots ? { DOTS: "" } : {},
    vertexShader: FACTS.vertex,
    fragmentShader: FACTS.fragment,
    side: isBothSides ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      ink: { value: INKS.indexOf(ink) },
      tone: { value: tone },
      glow: { value: glow },
      lines: { value: lines },
      print: { value: print ?? nothing },
      printed: { value: print ? (isCut ? 2 : 1) : 0 },
      printing: { value: new THREE.Vector3(INKS.indexOf(printInk), printTone, printGlow) },
      pulse: { value: new THREE.Vector4(1, 0, 0, 0) },
    },
  });
}

const RIPPLES = 8;

/** The layer for things too small to throw a shadow. The camera sees them and the lights don't. */
export const NO_SHADOW = 1;

export class Darkroom {
  /** `detail` is how sharp the shadows are. Phones can do with less. */
  constructor({ canvas, detail = 1 }) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance" });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(1);
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 3000);
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
    this.camera.layers.enable(NO_SHADOW);

    const flat = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    this.facts = new THREE.WebGLRenderTarget(1, 1, { ...flat, count: 2, type: THREE.HalfFloatType });
    this.facts.textures[1].type = THREE.UnsignedByteType;
    const map = (size) => {
      const target = new THREE.WebGLRenderTarget(size, size, flat);
      target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
      return target;
    };
    this.sunMap = map(Math.round(1536 * detail));
    this.lampMap = map(Math.round(1024 * detail));
    this.sunCamera = new THREE.OrthographicCamera();
    this.lampCamera = new THREE.PerspectiveCamera(60, 1, 1, 400);
    this.shadow = new THREE.ShaderMaterial({ vertexShader: SHADOW.vertex, fragmentShader: SHADOW.fragment, side: THREE.DoubleSide, colorWrite: false });

    /** Everything the print depends on. The world sets most of it. */
    this.light = {
      sun: new THREE.Vector3(-0.5, 0.4, 0.7).normalize(), sunny: 0.7, sunReach: 60,
      lamp: new THREE.Vector3(0, 0, 30), lampAim: new THREE.Vector3(), lampAngle: 60, lampReach: 80, lampStrength: 1, haze: 0,
      sky: 0.12, far: 220, lines: 1,
    };
    this.ripples = Array.from({ length: RIPPLES }, () => ({ spot: new THREE.Vector3(), age: 99, strength: 0 }));
    this.uniforms = {
      where: { value: this.facts.textures[0] }, what: { value: this.facts.textures[1] },
      eye: { value: new THREE.Vector3() }, ahead: { value: new THREE.Vector3() }, across: { value: new THREE.Vector3() }, above: { value: new THREE.Vector3() },
      sun: { value: this.light.sun }, sunny: { value: 0 }, sunMap: { value: this.sunMap.depthTexture }, sunView: { value: new THREE.Matrix4() }, sunGrain: { value: 0 },
      lamp: { value: this.light.lamp }, lampWay: { value: new THREE.Vector3() }, lampBeam: { value: new THREE.Vector4() },
      lampMap: { value: this.lampMap.depthTexture }, lampView: { value: new THREE.Matrix4() }, haze: { value: new THREE.Vector3() },
      sky: { value: 0 }, far: { value: 200 }, lines: { value: 1 }, spread: { value: 1 },
      ripples: { value: this.ripples.map(() => new THREE.Vector4()) }, loudness: { value: this.ripples.map(() => 0) }, rippling: { value: new THREE.Vector4(60, 2.4, 1.5, 1) },
      mess: { value: 0 }, tidy: { value: new THREE.Vector4() }, moment: { value: 0 }, shown: { value: 1 },
      paper: { value: colour(DARK) }, inks: { value: INKS.map((name) => colour(COLOURS[name])) }, faded: { value: INKS.map((name) => colour(FADED[name])) },
    };
    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.sheet = new THREE.Mesh(sheet, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: SHEET, fragmentShader: DEVELOP, uniforms: this.uniforms, depthTest: false, depthWrite: false }));
    this.sheet.frustumCulled = false;
    this.developing = new THREE.Scene().add(this.sheet);
  }

  /** `columns` and `rows` are how many dots there are, and `fineness` is how many of them go across one of the windows' dots. */
  resize({ columns, rows, fineness }) {
    this.renderer.setSize(columns, rows, false);
    this.facts.setSize(columns, rows);
    this.camera.aspect = columns / rows;
    this.uniforms.spread.value = fineness;
  }

  /** Something made a noise there. It spreads out from the spot, over whatever's flat. */
  ripple({ spot, strength = 1 }) {
    const oldest = this.ripples.reduce((a, b) => (b.age > a.age ? b : a));
    oldest.spot.copy(spot);
    oldest.age = 0;
    oldest.strength = strength;
  }

  /** Sees the world from the lights first, then from the camera, then prints it. */
  print({ scene, time, dt }) {
    const { renderer, camera, light, uniforms } = this;
    this.aim(camera);
    const shoot = (target, from) => {
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, from);
    };
    scene.overrideMaterial = this.shadow;
    if (light.sunny > 0) shoot(this.sunMap, this.sunCamera);
    if (light.lampStrength > 0) shoot(this.lampMap, this.lampCamera);
    scene.overrideMaterial = null;
    renderer.setClearColor(0x000000, 0);
    shoot(this.facts, camera);

    this.ripples.forEach((ripple, i) => {
      ripple.age += dt;
      uniforms.ripples.value[i].set(ripple.spot.x, ripple.spot.y, ripple.spot.z, ripple.age);
      uniforms.loudness.value[i] = ripple.age < uniforms.rippling.value.z ? ripple.strength : 0;
    });
    // The pieces keep shifting about, unless somebody's asked for less of that sort of thing.
    if (!reduceMotion) uniforms.moment.value = (time * 0.9) % 997;
    renderer.setRenderTarget(null);
    renderer.render(this.developing, camera);
  }

  /** Points both lights, and works out the camera's corners. */
  aim(camera) {
    const { light, uniforms, sunCamera, lampCamera } = this;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const back = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
    uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld);
    const [wide, tall] = [1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]];
    // The middle of the picture can sit off to one side of where the camera points.
    const [aside, over] = [camera.projectionMatrix.elements[8], camera.projectionMatrix.elements[9]];
    uniforms.across.value.copy(right).multiplyScalar(wide);
    uniforms.above.value.copy(up).multiplyScalar(tall);
    uniforms.ahead.value.copy(back).negate().addScaledVector(right, aside * wide).addScaledVector(up, over * tall);

    const reach = light.sunReach;
    Object.assign(sunCamera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 6 });
    sunCamera.position.copy(light.focus).addScaledVector(light.sun, reach * 3);
    sunCamera.up.set(0, 1, 0);
    sunCamera.lookAt(light.focus);
    sunCamera.updateProjectionMatrix();
    sunCamera.updateMatrixWorld();
    uniforms.sunView.value.multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse.copy(sunCamera.matrixWorld).invert());
    uniforms.sunGrain.value = reach * 2 / this.sunMap.width;

    Object.assign(lampCamera, { fov: Math.min(150, light.lampAngle * 1.1), near: Math.max(0.5, light.lampReach * 0.01), far: light.lampReach });
    lampCamera.position.copy(light.lamp);
    lampCamera.up.set(0, 1, 0.001);
    lampCamera.lookAt(light.lampAim);
    lampCamera.updateProjectionMatrix();
    lampCamera.updateMatrixWorld();
    uniforms.lampView.value.multiplyMatrices(lampCamera.projectionMatrix, lampCamera.matrixWorldInverse.copy(lampCamera.matrixWorld).invert());
    uniforms.lampWay.value.copy(light.lampAim).sub(light.lamp).normalize();
    const half = light.lampAngle * Math.PI / 360;
    uniforms.lampBeam.value.set(Math.cos(half * 0.7), Math.cos(half), light.lampReach, light.lampStrength);

    uniforms.sunny.value = light.sunny;
    uniforms.sky.value = light.sky;
    uniforms.far.value = light.far;
    uniforms.lines.value = light.lines;
    // The air's only worth looking through near the lamp.
    const off = light.lamp.distanceTo(uniforms.eye.value);
    uniforms.haze.value.set(light.haze, Math.max(0, off - light.lampReach), Math.min(light.far, off + light.lampReach));
  }
}
