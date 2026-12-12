// Zoey’s Sparkle Studio — Zero-Copy Rust WebAssembly Bridge (`vendor/zoey_wasm.wasm`)
import { mediaURL } from "./media.js";
// Powers:
//   #1: 60fps 2D Verlet Spring-Mesh Physics (bouncy ponytails, pigtails, gowns, tutus, capes & wings!)
//   #2: Real-Time "Never-Outside-the-Lines" Finger-Paint Makeup Engine (Lips, Eyeshadow, Blush & Face Paint!)

const W = 832;
const H = 1248;
const RGBA_BYTES = W * H * 4;

export const PAINT_ZONES = {
  lips:   1,
  eyes:   2,
  cheeks: 4,
  face:   8
};

export const BRUSH_MODES = {
  airbrush: 0,
  glitter:  1,
  eraser:   2
};

export const MESH_KINDS = {
  hair:  1,
  dress: 2,
  wing:  3
};

let wasm = null;
let wasmMem = null;
let bodyInitialized = false;
let hasPaintPixels = false;

// Live offscreen 2D canvas synced with WASM PAINT_RGBA buffer
const paintCanvas = document.createElement("canvas");
paintCanvas.width = W;
paintCanvas.height = H;
const paintCtx = paintCanvas.getContext("2d");

// Fast WebGL 768-triangle Spring-Mesh Deformer
let meshGL = null;

function initMeshGL() {
  if (meshGL) return meshGL.gl ? meshGL : null;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const gl = c.getContext("webgl", { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) {
    meshGL = { gl: null };
    return null;
  }

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };

  const vs = `
    attribute vec2 aPos;
    attribute vec2 aUv;
    varying vec2 vUv;
    void main() {
      vUv = aUv;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;
  const fs = `
    precision mediump float;
    varying vec2 vUv;
    uniform sampler2D uTex;
    void main() {
      gl_FragColor = texture2D(uTex, vUv);
    }
  `;

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, 9216 * 4, gl.DYNAMIC_DRAW);

  const aPos = gl.getAttribLocation(prog, "aPos");
  const aUv = gl.getAttribLocation(prog, "aUv");
  gl.enableVertexAttribArray(aPos);
  gl.enableVertexAttribArray(aUv);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
  gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(gl.getUniformLocation(prog, "uTex"), 0);

  meshGL = { gl, canvas: c, vbo, tex };
  return meshGL;
}

export async function loadZoeyWasm() {
  if (wasm) return true;
  try {
    const resp = await fetch(mediaURL("vendor/zoey_wasm.wasm?v=6"));
    let inst;
    if (WebAssembly.instantiateStreaming) {
      try {
        const res = await WebAssembly.instantiateStreaming(resp, {});
        inst = res.instance;
      } catch (_) {
        const bytes = await (await fetch(mediaURL("vendor/zoey_wasm.wasm?v=6"))).arrayBuffer();
        inst = (await WebAssembly.instantiate(bytes, {})).instance;
      }
    } else {
      const bytes = await resp.arrayBuffer();
      inst = (await WebAssembly.instantiate(bytes, {})).instance;
    }
    wasm = inst.exports;
    wasmMem = wasm.memory;
    return true;
  } catch (err) {
    console.warn("Zoey WASM engine failed to load:", err);
    return false;
  }
}

export function isWasmReady() {
  return !!(wasm && bodyInitialized);
}

export function initWasmMasksFromBody(bodyImg) {
  if (!wasm || bodyInitialized || !bodyImg) return;
  const tmp = document.createElement("canvas");
  tmp.width = W;
  tmp.height = H;
  const ctx = tmp.getContext("2d");
  ctx.drawImage(bodyImg, 0, 0, W, H);
  const imgData = ctx.getImageData(0, 0, W, H);
  const dst = new Uint8Array(wasmMem.buffer, wasm.get_body_rgba_ptr(), RGBA_BYTES);
  dst.set(imgData.data);
  wasm.init_engine();
  bodyInitialized = true;
}

// ---------- ENGINE #2: FINGER-PAINT MAKEUP BRUSH ----------

let savedPaint = null;
let pendingPaint = null;
function syncPaintCanvasFromWasm() {
  const ptr = wasm.get_paint_rgba_ptr();
  const view = new Uint8ClampedArray(wasmMem.buffer, ptr, RGBA_BYTES);
  // Every mask lies inside this rectangle. Leave the rest of the doll alone.
  paintCtx.putImageData(new ImageData(view, W, H), 0, 0, 208, 232, 420, 350);
  savedPaint = null;
}

export function paintMakeupStroke(x0, y0, x1, y1, opts = {}) {
  if (!isWasmReady() || pendingPaint) return false;
  const hex = opts.hex || "#ff4d94";
  const isRainbow = String(hex).startsWith("url") || opts.rainbow ? 1 : 0;
  let r = 255, g = 77, b = 148;
  if (!isRainbow && hex[0] === "#") {
    r = parseInt(hex.slice(1, 3), 16) || 0;
    g = parseInt(hex.slice(3, 5), 16) || 0;
    b = parseInt(hex.slice(5, 7), 16) || 0;
  }
  const radius = opts.radius || 24;
  const strength = opts.strength != null ? opts.strength : 0.85;
  const zone = opts.zone || PAINT_ZONES.eyes;
  const mode = opts.mode != null ? opts.mode : BRUSH_MODES.airbrush;
  const seed = opts.seed ?? 0;
  const dab = (from, to) => wasm.paint_stroke(from, y0, to, y1, radius, r, g, b, strength, zone, mode, isRainbow, seed);
  const changed = dab(x0, x1);
  const mirrored = opts.mirror && dab(835 - x0, 835 - x1);
  if (!changed && !mirrored) return false;
  hasPaintPixels = true;
  syncPaintCanvasFromWasm();
  return true;
}

export function clearFingerPaint() {
  if (!wasm) return;
  wasm.clear_paint();
  pendingPaint = savedPaint = null;
  paintCtx.clearRect(0, 0, W, H);
  hasPaintPixels = false;
}

export function hasFingerPaint() {
  return hasPaintPixels;
}

export function getFingerPaintCanvas() {
  return paintCanvas;
}

export function serializeFingerPaint() {
  if (pendingPaint) return pendingPaint.src;
  if (!hasPaintPixels) return null;
  return savedPaint ??= paintCanvas.toDataURL("image/png");
}

export async function restoreFingerPaint(dataUrl) {
  if (!wasm) return;
  if (dataUrl && savedPaint === dataUrl) return;
  clearFingerPaint();
  if (!dataUrl) return;
  // Rapid changes of star, closet look or undo can decode out of order.
  // Keep the requested PNG available for saving until its pixels are ready.
  const img = new Image();
  pendingPaint = img;
  img.src = dataUrl;
  try {
    await img.decode();
    if (pendingPaint !== img) return;
    paintCtx.drawImage(img, 0, 0, W, H);
    const data = paintCtx.getImageData(0, 0, W, H).data;
    new Uint8Array(wasmMem.buffer, wasm.get_paint_rgba_ptr(), RGBA_BYTES).set(data);
    hasPaintPixels = true;
    savedPaint = dataUrl;
  } catch {
    // A damaged save should still let the player paint a new look.
  } finally {
    if (pendingPaint === img) pendingPaint = null;
  }
}

// ---------- ENGINE #1: 2D VERLET SPRING-MESH PHYSICS ----------

let physicsActiveFrames = 0;

export function triggerPhysicsJolt(impX, impY, frames = 55) {
  if (!isWasmReady()) return;
  physicsActiveFrames = Math.max(physicsActiveFrames, frames);
  wasm.step_all_physics(0.016, impX, impY, 0.0, performance.now() * 0.001);
}

export function applySwipePhysics(cx, cy, vx, vy, radius = 140) {
  if (!isWasmReady()) return;
  physicsActiveFrames = Math.max(physicsActiveFrames, 65);
  wasm.apply_swipe_impulse(cx, cy, vx, vy, radius);
}

export function stepWasmPhysics(dt, impX = 0, impY = 0, windX = 0, timeSec = 0) {
  if (!isWasmReady()) return false;
  wasm.step_all_physics(dt, impX, impY, windX, timeSec);
  if (physicsActiveFrames > 0) physicsActiveFrames--;
  return physicsActiveFrames > 0 || Math.abs(impX) > 0.01 || Math.abs(impY) > 0.01 || Math.abs(windX) > 0.01;
}

export function isPhysicsSimulating() {
  return physicsActiveFrames > 0;
}

export function renderDeformedLayer(source, kind) {
  if (!isWasmReady() || !source) return source;
  const active = wasm.build_mesh_vertices(kind);
  if (!active) return source;

  const m = initMeshGL();
  if (!m) return source;
  const gl = m.gl;

  gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, m.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

  const floatLen = wasm.get_mesh_float_len();
  const verts = new Float32Array(wasmMem.buffer, wasm.get_mesh_ptr(), floatLen);
  gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);

  gl.drawArrays(gl.TRIANGLES, 0, floatLen / 4);
  return m.canvas;
}
