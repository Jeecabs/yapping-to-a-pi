// Just enough WebGL2 to paint pictures with small programs: one triangle that
// covers the canvas, programs by name, textures by name, and buffers to paint
// into on the way. Points run from 0,0 at the top left to 1,1.

import { defined, invariant } from "./listen.js";

const VERTEX = `#version 300 es
in vec2 corner;
out vec2 at;
void main() {
  at = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

// Browsers without WebGL2 still load this file. They just get told there's no picture.
const KIND = globalThis.WebGL2RenderingContext ?? {};
const SETTERS = {
  [KIND.FLOAT]: (gl, at, value) => gl.uniform1f(at, value),
  [KIND.FLOAT_VEC2]: (gl, at, value) => gl.uniform2fv(at, value),
  [KIND.FLOAT_VEC3]: (gl, at, value) => gl.uniform3fv(at, value),
  [KIND.FLOAT_VEC4]: (gl, at, value) => gl.uniform4fv(at, value),
};

export class Painter {
  constructor({ canvas }) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    this.programs = new Map();
    this.linking = new Map();
    this.cold = [];
    this.textures = new Map();
    this.buffers = new Map();
    this.sharpness = 1;
    if (!this.gl) return;
    const { gl } = this;
    this.anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");
    /** Whether buffers can hold numbers past 1, which anything worked out on the graphics card needs. */
    this.floats = gl.getExtension("EXT_color_buffer_float");
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  get isSupported() { return Boolean(this.gl); }

  /** `most` caps the pixels: past a few million nobody sees the difference, but every fan hears it. */
  resize({ width, height, most = 4.2e6 }) {
    this.ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(most / (width * height))) * this.sharpness;
    const [across, down] = [width, height].map((side) => Math.round(side * this.ratio));
    // Setting a size wipes the canvas, even when it's the same one.
    if (this.canvas.width === across && this.canvas.height === down) return;
    this.canvas.width = across;
    this.canvas.height = down;
  }

  /**
   * Starts on programs that'll be needed later, without waiting for them. The
   * first time each one paints would hold everything up otherwise.
   */
  prepare(paints) {
    this.parallel = this.gl.getExtension("KHR_parallel_shader_compile");
    this.cold = [...new Map(paints.map((paint) => [paint.id, paint])).values()];
    for (const paint of this.cold) this.link(paint);
  }

  /**
   * Browsers leave the last of the work until a program paints something, so
   * this paints a dot with the next one that's ready. Call it right before
   * painting over everything. Gives back whether there are any left.
   */
  dab() {
    const { gl, parallel } = this;
    const isReady = (paint) => !parallel || gl.getProgramParameter(this.link(paint).program, parallel.COMPLETION_STATUS_KHR);
    const next = this.cold.findIndex(isReady);
    if (next >= 0) this.paint({ ...this.cold.splice(next, 1).at(0), band: { top: 0, bottom: 1 } });
    return this.cold.length > 0;
  }

  /** Hands a program to the graphics card, which gets on with it in its own time. */
  link({ id, fragment }) {
    const started = this.linking.get(id);
    if (started) return started;
    const { gl } = this;
    const compile = (type, source) => {
      const shader = defined(gl.createShader(type), "a shader");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };
    const program = gl.createProgram();
    const shaders = [compile(gl.VERTEX_SHADER, VERTEX), compile(gl.FRAGMENT_SHADER, fragment)];
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.bindAttribLocation(program, 0, "corner");
    gl.linkProgram(program);
    const result = { program, shaders };
    this.linking.set(id, result);
    return result;
  }

  program(paint) {
    const { id } = paint;
    const made = this.programs.get(id);
    if (made) return made;
    const { gl } = this;
    const { program, shaders } = this.link(paint);
    const isLinked = gl.getProgramParameter(program, gl.LINK_STATUS);
    invariant(isLinked, `${id} to compile: ${isLinked ? "" : [...shaders.map((shader) => gl.getShaderInfoLog(shader)), gl.getProgramInfoLog(program)].join("\n")}`);
    const slots = [];
    let unit = 0;
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const info = defined(gl.getActiveUniform(program, i), "an active uniform");
      slots.push({
        name: info.name.replace("[0]", ""),
        location: gl.getUniformLocation(program, info.name),
        set: SETTERS[info.type],
        unit: info.type === gl.SAMPLER_2D ? unit++ : null,
      });
    }
    const result = { program, slots };
    this.programs.set(id, result);
    return result;
  }

  /** The texture called `name`, made the first time it's asked for, ready to be filled. */
  texture(name) {
    const { gl } = this;
    const known = this.textures.get(name);
    const texture = known ?? gl.createTexture();
    this.textures.set(name, texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (!known) for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    return texture;
  }

  filter(shrunk) {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, shrunk);
  }

  /** A picture straight from its file. Lossless data and photos alike: no colour management, no surprises. */
  async load(name, url) {
    const { gl, anisotropy } = this;
    const response = await fetch(url);
    invariant(response.ok, `${url} to load`);
    const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "premultiply" });
    this.texture(name);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    this.filter(gl.LINEAR_MIPMAP_LINEAR);
    if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.generateMipmap(gl.TEXTURE_2D);
    image.close();
  }

  /** A grid of plain numbers instead of a picture, one or four to a spot. Read in between spots and they blend. */
  numbers(name, { data, width, height }) {
    const { gl } = this;
    const isSingle = data.length === width * height;
    invariant(isSingle || data.length === width * height * 4, `${name} to hold one or four numbers a spot`);
    this.texture(name);
    gl.texImage2D(gl.TEXTURE_2D, 0, isSingle ? gl.R16F : gl.RGBA16F, width, height, 0, isSingle ? gl.RED : gl.RGBA, gl.FLOAT, data);
    this.filter(gl.LINEAR);
  }

  /** Something to paint into and read back as a texture. Its rows run bottom up, as WebGL likes them. */
  buffer(name, { width, height }) {
    const { gl } = this;
    const made = this.buffers.get(name);
    if (made && made.width === width && made.height === height) return made;
    const texture = this.texture(name);
    if (this.floats) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.filter(gl.LINEAR);
    const target = made?.target ?? gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const result = { target, width, height };
    this.buffers.set(name, result);
    return result;
  }

  /**
   * Runs a program over the whole canvas, or over a buffer. `textures` maps the
   * names the program uses to the names things were loaded under. `band` keeps
   * the paint between two heights, in CSS pixels from the top.
   */
  paint({ id, fragment, textures = {}, values = {}, into = null, band = null }) {
    const { gl } = this;
    const { program, slots } = this.program({ id, fragment });
    const { width, height } = into ?? this.canvas;
    gl.useProgram(program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, into?.target ?? null);
    gl.viewport(0, 0, width, height);
    if (band) {
      const [top, bottom] = [band.top, band.bottom].map((y) => Math.min(height, Math.max(0, Math.round(y * this.ratio))));
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, height - bottom, width, bottom - top);
    }
    for (const { name, location, set, unit } of slots) {
      if (unit !== null) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, this.textures.get(textures[name]) ?? this.blank);
        gl.uniform1i(location, unit);
      } else if (values[name] !== undefined) {
        set(gl, location, values[name]);
      }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (band) gl.disable(gl.SCISSOR_TEST);
  }
}

/** Watches the frame rate and gives up a little sharpness on machines that can't keep up. */
export class Pace {
  constructor({ painter, onChange }) {
    this.painter = painter;
    this.onChange = onChange;
    this.slow = 0;
    this.settled = 0;
  }

  step(dt) {
    this.settled += dt;
    // The first moments are busy with loading, and a hidden tab isn't a slow one.
    if (this.settled < 2 || dt > 0.09) return;
    this.slow = Math.max(0, this.slow + (dt > 0.0235 ? 1 : -0.6));
    if (this.slow < 45 || this.painter.sharpness < 0.5) return;
    this.slow = 0;
    this.painter.sharpness *= 0.8;
    this.onChange();
  }
}
