// Zoey’s Sparkle Studio v3 — Precision WebGL + High-DPI Canvas Doll & Realistic Makeup Engine
import { mediaURL } from "./media.js";
// Uses cleaned doll_opt/*.png (3.3 MB total) + exact measured facial & fingertip landmarks on body.png (832x1248).

import { stamp, printTile } from "./prints.js?v=9";
import { getPatternCanvas } from "./patterns.js";
import { renderBackAccessories, renderFrontAccessories } from "./accessories.js?v=7";
import { drawPet } from "./pets.js?v=9";
import {
  loadZoeyWasm, initWasmMasksFromBody,
  hasFingerPaint, getFingerPaintCanvas,
  renderDeformedLayer, MESH_KINDS
} from "./wasmBridge.js?v=6";

export const DOLL_W = 832;
export const DOLL_H = 1248;

const DOLL_IMAGES = {};
let DOLL_READY = false;
let GPU = null;

// Bounded LRU cache of offscreen canvases (zero slow PNG toDataURL encoding!)
const LAYER_CACHE = new Map();
const MAX_CACHE = 48;

function cacheSet(k, v) {
  if (LAYER_CACHE.size >= MAX_CACHE) {
    const first = LAYER_CACHE.keys().next().value;
    LAYER_CACHE.delete(first);
  }
  LAYER_CACHE.set(k, v);
}

function hexRgb(hex) {
  if (!hex || hex[0] !== "#") return [1, 1, 1];
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255
  ];
}

function initGPU() {
  if (GPU) return GPU.gl ? GPU : null;
  const canvas = document.createElement("canvas");
  canvas.width = DOLL_W;
  canvas.height = DOLL_H;
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) {
    GPU = { gl: null };
    return null;
  }

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s));
    }
    return s;
  }

  const vs = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  // Precision fragment shader:
  // mode 0 = garment/shoe (with real high-res pattern texture sampling + shimmer!)
  // mode 1 = skin + iris + brows + anatomical curved eyeshadow + airbrushed blush + dewy highlighter
  // mode 2 = hair (with working sun-streak / colorful highlight strands!)
  const fs = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uTex;
    uniform sampler2D uIrisTex;
    uniform sampler2D uPatTex;
    uniform vec3 uTint;
    uniform float uMode;
    uniform float uRainbow;
    uniform float uPatOn;
    uniform float uShimmer;
    uniform vec2 uSize;

    // Skin/makeup uniforms
    uniform vec3 uBlushCol;
    uniform float uBlushOn;
    uniform float uBlushInt;
    uniform vec3 uShadowCol;
    uniform float uShadowOn;
    uniform float uShadowRain;
    uniform float uShadowShim;
    uniform vec3 uIris;
    uniform float uIrisOn;
    uniform vec3 uBrowCol;
    uniform float uBrowOn;
    uniform float uHighlightOn;

    // Hair streak uniforms
    uniform float uStreakOn;
    uniform vec3 uStreakCol;
    uniform float uStreakRain;

    vec3 rainbow(float x) {
      float t = clamp(x, 0.0, 0.999) * 5.0;
      float i = floor(t);
      float f = fract(t);
      vec3 A = i < 1.0 ? vec3(1.0, 0.176, 0.584) :
               i < 2.0 ? vec3(1.0, 0.584, 0.020) :
               i < 3.0 ? vec3(1.0, 0.839, 0.039) :
               i < 4.0 ? vec3(0.341, 0.800, 0.600) :
                         vec3(0.227, 0.525, 1.000);
      vec3 B = i < 1.0 ? vec3(1.0, 0.584, 0.020) :
               i < 2.0 ? vec3(1.0, 0.839, 0.039) :
               i < 3.0 ? vec3(0.341, 0.800, 0.600) :
               i < 4.0 ? vec3(0.227, 0.525, 1.000) :
                         vec3(0.514, 0.220, 0.925);
      return mix(A, B, f);
    }

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    vec3 softLight(vec3 base, vec3 blend) {
      return mix(
        2.0 * base * blend + base * base * (1.0 - 2.0 * blend),
        sqrt(max(base, vec3(0.0001))) * (2.0 * blend - 1.0) + 2.0 * base * (1.0 - blend),
        step(0.5, blend)
      );
    }

    // Color follows the lash arch and feathers out below the brow.
    float lidMask(vec2 px) {
      vec2 p = vec2(abs(px.x - 417.5) - 86.5, px.y);
      float crease = 382.0 + 0.015 * p.x * p.x - 0.16 * p.x;
      return (1.0 - smoothstep(4.0, 23.0, abs(p.y - crease))) *
             (1.0 - smoothstep(23.0, 54.0, abs(p.x - 6.0))) *
             smoothstep(360.0, 375.0, p.y) * (1.0 - smoothstep(399.0, 416.0, p.y));
    }

    void main() {
      vec4 c = texture2D(uTex, vUv);
      if (c.a < 0.03) discard;

      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      vec3 tint = uRainbow > 0.5 ? rainbow(vUv.x * 1.15 - 0.08) : uTint;
      vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uSize;

      // ===== MODE 1: SKIN & FACE MAKEUP =====
      if (uMode > 0.5 && uMode < 1.5) {
        // Detect skin & built-in cheek blush pixels (exclude white tank top, white sclera, dark outlines)
        bool isSkin = (c.r > 0.55 && c.g > 0.35 && c.b > 0.24 && c.r > c.b + 0.055 && lum > 0.45 && sat > 0.06 && sat < 0.56);
        vec3 col = c.rgb;

        if (isSkin) {
          // Restore the base skin under the two printed peach ovals first.
          vec2 cheek = vec2(abs(px.x - 417.5) - 112.5, px.y - 470.0);
          float disc = 1.0 - smoothstep(1.02, 1.19, length(cheek / vec2(34.0, 22.5)));
          col = clamp(tint * (mix(lum, .833, disc) / .83), 0.0, 1.0);
          vec2 face = (px - vec2(417.5, 402.0)) / vec2(177.0, 185.0);
          float shade = smoothstep(.44, 1.1, length(face)) * (1.0 - smoothstep(1.1, 1.22, length(face)));
          col *= vec3(1.0) - shade * vec3(.026, .072, .079);
        }

        // Eyebrow tinting (exact measured boxes: L 303..346, R 490..534, y 349..371)
        if (uBrowOn > 0.5 && lum < 0.44 && px.y >= 348.0 && px.y <= 372.0) {
          if ((px.x >= 301.0 && px.x <= 347.0) || (px.x >= 489.0 && px.x <= 535.0)) {
            col = mix(col, clamp(uBrowCol * (0.45 + lum * 1.3), 0.0, 1.0), 0.82);
          }
        }

        // Iris recoloring
        if (uIrisOn > 0.5 && texture2D(uIrisTex, vUv).a > 0.42) {
          // Keep specular catchlights white and deep pupil dark
          if (lum < 0.82 && lum > 0.14) {
            col = clamp(uIris * clamp(lum / 0.33, 0.48, 1.25), 0.0, 1.0);
          }
        }

        if (isSkin && uBlushOn > .5) {
          vec2 d = vec2(abs(px.x - 417.5) - 109.0, px.y - 472.0);
          vec2 q = vec2(d.x*.94 - d.y*.34, d.x*.34 + d.y*.94) / vec2(57.0, 31.0);
          float powder = exp(-1.38 * dot(q, q)) * smoothstep(438.0, 456.0, px.y);
          vec2 nose = (px-vec2(417.5,447.0))/vec2(40.0,15.0);
          float bridge = .18 * exp(-dot(nose,nose));
          vec3 blush = mix(softLight(col, uBlushCol), uBlushCol, .64);
          col = mix(col, blush, clamp((powder + bridge)*uBlushInt,0.0,.94));
        }

        if (isSkin && uShadowOn > .5 && px.y > 356.0 && px.y < 420.0) {
          float m = lidMask(px);
          vec3 sc = uShadowRain > .5 ? rainbow((px.x - 270.0) / 300.0) : uShadowCol;
          float outerLid = smoothstep(70.0, 134.0, abs(px.x - 417.5));
          sc *= 1.0 - .22 * outerLid;
          col = mix(col, mix(softLight(col, sc), sc, .81), m * .93);
          if (uShadowShim > .5) {
            float light = (1.0-outerLid) * smoothstep(368.0, 388.0, px.y);
            float fleck = step(.957,hash(floor(px*.72)));
            col = mix(col, vec3(1.0,.949,.83), m * (.32 * light + .68 * fleck));
          }
        }

        // Dewy Highlighter (upper cheekbones, inner eye corners, nose tip, brow bone)
        if (uHighlightOn > 0.5 && isSkin) {
          float h1 = exp(-dot((px - vec2(276.0, 456.0)) / vec2(24.0, 12.0), (px - vec2(276.0, 456.0)) / vec2(24.0, 12.0)));
          float h2 = exp(-dot((px - vec2(558.0, 456.0)) / vec2(24.0, 12.0), (px - vec2(558.0, 456.0)) / vec2(24.0, 12.0)));
          float h3 = exp(-dot((px - vec2(417.0, 434.0)) / vec2(11.0, 8.0),  (px - vec2(417.0, 434.0)) / vec2(11.0, 8.0)));
          float h4 = exp(-dot((px - vec2(365.0, 410.0)) / vec2(10.0, 10.0), (px - vec2(365.0, 410.0)) / vec2(10.0, 10.0)));
          float h5 = exp(-dot((px - vec2(470.0, 410.0)) / vec2(10.0, 10.0), (px - vec2(470.0, 410.0)) / vec2(10.0, 10.0)));
          float hl = clamp(h1 * 0.32 + h2 * 0.32 + h3 * 0.5 + h4 * 0.6 + h5 * 0.6, 0.0, 0.72);
          col = mix(col, vec3(1.0, 0.97, 0.92), hl * 0.52);
        }

        gl_FragColor = vec4(col, c.a);
        return;
      }

      // Smooth outline preservation (zero harsh speckle cliff along dark chibi outlines!)
      float outlineKeep = 1.0 - smoothstep(0.16, 0.36, lum);

      // ===== MODE 2: HAIR (silky curved anime crown sheen + delicate highlight wisps!) =====
      if (uMode >= 1.5) {
        vec3 baseHair = clamp(tint * (0.48 + lum * 0.72), 0.0, 1.0);
        if (uStreakOn > 0.5) {
          // 1. Curved glossy crown halo following head arc around (417, 365)
          vec2 hd = px - vec2(417.0, 395.0);
          float rad = length(hd * vec2(0.88, 1.05));
          float ang = atan(hd.y, hd.x);
          // Smooth scalloped shine arc on upper hair crown (above bangs)
          float crownArc = exp(-pow((rad - 178.0) / 17.0, 2.0)) * smoothstep(-0.35, -0.85, ang) * smoothstep(-2.85, -2.35, ang);
          float scallop = 0.55 + 0.45 * sin(ang * 18.0);
          float crownShine = crownArc * scallop * 0.58;

          // 2. Delicate vertical face-framing highlight wisps (fine strands, never thick zebra bars!)
          float distFromCenter = abs(px.x - 417.0);
          float fineStrands = pow(max(0.0, sin(px.x * 0.19 + sin(px.y * 0.012) * 0.9)), 6.0);
          float sideMask = smoothstep(85.0, 165.0, distFromCenter) * smoothstep(285.0, 215.0, distFromCenter)
                         * smoothstep(260.0, 380.0, px.y) * smoothstep(920.0, 560.0, px.y);
          float wispMask = fineStrands * sideMask * 0.52;

          float totalHi = clamp(crownShine + wispMask, 0.0, 0.65);
          vec3 sc = uStreakRain > 0.5 ? rainbow(vUv.x * 1.2) : uStreakCol;
          baseHair = mix(baseHair, clamp(sc * (0.76 + lum * 0.35), 0.0, 1.0), totalHi);
        }
        vec3 col = mix(baseHair, c.rgb, outlineKeep);
        gl_FragColor = vec4(col, c.a);
        return;
      }

      // ===== MODE 0: CLOTHES & SHOES (seamless fabric texture + smooth crisp outlines!) =====
      // Exclude the baked-in skin just below the skirts from the fabric
      // tint. The real legs underneath move independently of the hem.
      if (uMode < -0.5 && px.y > 844.0 && abs(px.x - 417.5) < 110.0 &&
          c.r > .68 && c.g > .49 && c.b > .37 && c.r > c.g+.095 && c.g > c.b+.06 && sat < .48) {
        gl_FragColor = vec4(0.);
        return;
      }
      vec3 baseFab = clamp(tint * (0.52 + lum * 0.64), 0.0, 1.0);
      if (uPatOn > 0.5) {
        vec2 patUv = fract(px / 340.0);
        vec4 pcol = texture2D(uPatTex, vec2(patUv.x, 1.0 - patUv.y));
        vec3 shadedPat = pcol.rgb * clamp(0.64 + lum * 0.46, 0.48, 1.08);
        baseFab = mix(baseFab, shadedPat, pcol.a * 0.84);
      }
      if (uShimmer > 0.5) {
        float sp = step(0.968, hash(floor(px * 0.5)));
        float sheen = 0.06 * sin(px.x * 0.028 + px.y * 0.02);
        baseFab = clamp(baseFab + vec3(sheen) + vec3(1.0, 0.96, 0.88) * sp * 0.68, 0.0, 1.0);
      }
      vec3 col = mix(baseFab, c.rgb, outlineKeep);
      gl_FragColor = vec4(col, c.a);
    }
  `;

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(prog));
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  function makeTex(unit) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    return t;
  }

  const tex = makeTex(0);
  const irisTex = makeTex(1);
  const patTex = makeTex(2);
  gl.uniform1i(gl.getUniformLocation(prog, "uTex"), 0);
  gl.uniform1i(gl.getUniformLocation(prog, "uIrisTex"), 1);
  gl.uniform1i(gl.getUniformLocation(prog, "uPatTex"), 2);
  gl.activeTexture(gl.TEXTURE0);

  const u = {};
  [
    "uTint", "uMode", "uRainbow", "uPatOn", "uShimmer", "uSize",
    "uBlushCol", "uBlushOn", "uBlushInt",
    "uShadowCol", "uShadowOn", "uShadowRain", "uShadowShim",
    "uIris", "uIrisOn", "uBrowCol", "uBrowOn", "uHighlightOn",
    "uStreakOn", "uStreakCol", "uStreakRain"
  ].forEach(name => {
    u[name] = gl.getUniformLocation(prog, name);
  });

  GPU = { gl, canvas, prog, tex, irisTex, patTex, u, irisUploaded: false, lastPat: "" };
  return GPU;
}

function setUniformCol(gl, loc, hex) {
  const c = hexRgb(hex);
  gl.uniform3f(loc, c[0], c[1], c[2]);
}

function renderShadedLayer(img, opts) {
  const g = initGPU();
  if (!g) return img;
  const gl = g.gl;
  const w = img.naturalWidth || DOLL_W;
  const h = img.naturalHeight || DOLL_H;
  if (g.canvas.width !== w || g.canvas.height !== h) {
    g.canvas.width = w;
    g.canvas.height = h;
  }
  gl.viewport(0, 0, w, h);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, g.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  const hex = opts.tint || "#ffffff";
  const isRainbow = String(hex).startsWith("url");
  setUniformCol(gl, g.u.uTint, isRainbow ? "#ffffff" : hex);
  gl.uniform1f(g.u.uMode, opts.mode === "skin" ? 1 : opts.mode === "hair" ? 2 : opts.mode === "dress" ? -1 : 0);
  gl.uniform1f(g.u.uRainbow, isRainbow ? 1 : 0);
  gl.uniform1f(g.u.uShimmer, opts.shimmer ? 1 : 0);
  gl.uniform2f(g.u.uSize, w, h);

  // Pattern texture for dresses
  const patId = opts.mode === "dress" && opts.pat ? opts.pat : "";
  if (patId) {
    const pCanvas = opts.sketch ? printTile(opts.sketch) : getPatternCanvas(patId);
    if (pCanvas) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, g.patTex);
      if (g.lastPat !== pCanvas) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pCanvas);
        g.lastPat = pCanvas;
      }
      gl.uniform1f(g.u.uPatOn, 1);
    } else {
      gl.uniform1f(g.u.uPatOn, 0);
    }
  } else {
    gl.uniform1f(g.u.uPatOn, 0);
  }

  // Skin / face shader uniforms
  const face = opts.mode === "skin" ? opts.face : null;
  const blush = face && face.blush && face.blush[0];
  const shadow = face && face.shadow && face.shadow[0];
  const iris = face && face.iris && face.iris[0] && String(face.iris[0]).toLowerCase() !== "#6b4423" && DOLL_IMAGES["face-iris"];
  let browHex = null;
  if (face && face.brows && face.brows[0]) {
    if (face.brows[0] === "auto") {
      if (face.hairc && face.hairc[0] && face.hairc[0][0] === "#") browHex = face.hairc[0];
    } else if (face.brows[0][0] === "#") {
      browHex = face.brows[0];
    }
  }

  gl.uniform1f(g.u.uBlushOn, blush ? 1 : 0);
  gl.uniform1f(g.u.uBlushInt, face && face.blushIntensity != null ? face.blushIntensity : 0.72);
  if (blush) setUniformCol(gl, g.u.uBlushCol, blush);

  gl.uniform1f(g.u.uShadowOn, shadow ? 1 : 0);
  gl.uniform1f(g.u.uShadowRain, shadow && String(shadow).startsWith("url") ? 1 : 0);
  gl.uniform1f(g.u.uShadowShim, face && face.shadowShimmer ? 1 : 0);
  if (shadow) setUniformCol(gl, g.u.uShadowCol, shadow);

  gl.uniform1f(g.u.uIrisOn, iris ? 1 : 0);
  if (iris) {
    setUniformCol(gl, g.u.uIris, face.iris[0]);
    if (!g.irisUploaded && DOLL_IMAGES["face-iris"]) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, g.irisTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, DOLL_IMAGES["face-iris"]);
      g.irisUploaded = true;
    }
  }

  gl.uniform1f(g.u.uBrowOn, browHex ? 1 : 0);
  if (browHex) setUniformCol(gl, g.u.uBrowCol, browHex);
  gl.uniform1f(g.u.uHighlightOn, face && face.highlighter ? 1 : 0);

  // Hair streaks
  const streakOn = opts.mode === "hair" && opts.streak;
  gl.uniform1f(g.u.uStreakOn, streakOn ? 1 : 0);
  const scHex = (opts.streakc && opts.streakc[0]) || "#ffe0a3";
  gl.uniform1f(g.u.uStreakRain, String(scHex).startsWith("url") ? 1 : 0);
  setUniformCol(gl, g.u.uStreakCol, scHex);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, g.tex);
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  // Snapshot into a fast offscreen canvas
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d").drawImage(g.canvas, 0, 0);
  return out;
}

// ---------- High-DPI Realistic Facial Makeup & Expression Overlay ----------
// Drawn directly onto the composited canvas with exact measured facial landmarks!
function paintRealisticMakeup(ctx, look, paint, hands = ctx) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const joy = look.expression === "joy";
  const surprised = look.expression === "wow";
  const expr = joy ? "grin" : surprised ? "kiss" : look.expression || "smile";
  const skinHex = (look.skin && look.skin[0]) || "#f2c19a";

  // 0. CHARACTER EYE SPARKLE STYLES (starry / sparkle catchlights inside irises!)
  if (look.eyeStyle === "starry" || look.eyeStyle === "sparkle") {
    const drawEyeStar = (cx, cy, r) => {
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? r : r * 0.34;
        const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    };
    if (look.eyeStyle === "starry") {
      drawEyeStar(339, 419, 8.5);
      drawEyeStar(511, 419, 8.5);
    } else {
      // Soft glossy crescent shimmer at lower iris
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.beginPath(); ctx.ellipse(336, 427, 8, 3.8, 0.15, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(508, 427, 8, 3.8, -0.15, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 1. REALISTIC SCULPTED LIPS + EXPRESSIONS (smile / grin / kiss!)
  const hasLips = !!(look.lips && look.lips[0]);
  const lipHex = hasLips ? look.lips[0] : "#e88a96";
  const isRain = String(lipHex).startsWith("url");
  const intensity = look.lipIntensity != null ? look.lipIntensity : 0.85;
  const finish = look.lipFinish || "gloss";

  let lipFill;
  if (isRain) {
    lipFill = ctx.createLinearGradient(378, 475, 457, 495);
    lipFill.addColorStop(0, "#ff2d95");
    lipFill.addColorStop(0.25, "#ff9505");
    lipFill.addColorStop(0.5, "#ffd60a");
    lipFill.addColorStop(0.75, "#2ec4b6");
    lipFill.addColorStop(1, "#8338ec");
  } else {
    lipFill = lipHex;
  }

  if (expr === "grin" || expr === "kiss") {
    // The brush has one canonical smile mask. Fit its pigment to the lips
    // before adding teeth or gloss so changing expression preserves the art.
    const grin = expr === "grin";
    const lips = new Path2D(grin
      ? "M377 469 Q397 464 409 469 Q417 473 426 469 Q438 464 458 469 C451 527 384 527 377 469Z"
      : surprised ? "M402 486 a15 17 0 1 0 30 0 a15 17 0 1 0 -30 0"
      : "M394 484 C399 469 411 468 417.5 476 C424 468 436 469 441 484 C433 510 402 510 394 484Z");
    ctx.save();
    ctx.fillStyle = skinHex;
    ctx.beginPath();
    ctx.ellipse(417.5, 483, 50, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.clip(lips);
    ctx.globalAlpha = hasLips ? 0.3 + intensity * 0.68 : (grin ? 0.45 : 0.85);
    ctx.fillStyle = lipFill;
    ctx.fill(lips);
    if (paint && look.paintedLips) {
      ctx.globalAlpha = .9;
      if (grin) ctx.drawImage(paint, 381, 476, 73, 25, 377, 465, 81, 49);
      else ctx.drawImage(paint, 381, 470, 73, 33, 394, 470, 47, 34);
    }
    ctx.globalAlpha = 1;
    if (grin) {
      const opening = new Path2D("M381 472 Q417.5 480 454 472 C444 517 391 517 381 472Z");
      ctx.save();
      ctx.clip(opening);
      ctx.fillStyle = "#762339";
      ctx.fill(opening);
      ctx.fillStyle = "#fffaf8";
      ctx.fillRect(380, 468, 76, 15);
      ctx.fillStyle = "#ff82a2";
      ctx.beginPath();
      ctx.ellipse(417.5, 504, 19, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "#511b2bb8";
      ctx.lineWidth = 2;
      ctx.stroke(opening);
    } else {
      ctx.fillStyle = "#5c162b";
      ctx.beginPath();
      ctx.ellipse(417.5, 486, surprised ? 10 : 5, surprised ? 12 : 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!surprised && finish !== "matte" && (!grin || hasLips || (paint && look.paintedLips))) {
      ctx.fillStyle = "rgba(255,255,255,.72)";
      ctx.beginPath();
      ctx.ellipse(414, grin ? 509 : 495, 7, 2, .1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (hasLips) {
    ctx.save();
    const mouth = new Path2D("M379 470 Q397 468 408 474 Q417 480 427 474 Q438 468 456 470 C447 495 434 503 417 503 C400 503 387 495 379 470Z");
    ctx.clip(mouth);
    ctx.globalAlpha = intensity * .92;
    ctx.fillStyle = lipFill;
    ctx.fillRect(377,467,82,38);
    const depth = ctx.createLinearGradient(0,470,0,504);
    depth.addColorStop(0,"#49122947");
    depth.addColorStop(.4,"#68213837");
    depth.addColorStop(.72,"#ffebee52");
    depth.addColorStop(1,"#63172f67");
    ctx.fillStyle = depth;
    ctx.fillRect(377,467,82,38);
    ctx.restore();
  }

  // Keep hand-drawn pigment underneath the gloss, lashes and face jewelry.
  if (paint) {
    ctx.save();
    if (expr === "kiss" || expr === "grin") {
      ctx.beginPath();
      ctx.rect(0, 0, DOLL_W, DOLL_H);
      ctx.ellipse(417.5, 486, 45, 29, 0, 0, Math.PI * 2);
      ctx.clip("evenodd");
    }
    ctx.globalAlpha = .88;
    ctx.drawImage(paint,0,0);
    ctx.restore();
  }
  if (expr !== "grin" && expr !== "kiss" && (hasLips || (paint && look.paintedLips))) {
    ctx.save();
    ctx.strokeStyle = "rgba(77,27,34,.76)";
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(380,471); ctx.bezierCurveTo(392,497,443,497,455,471); ctx.stroke();
    if (finish !== "matte") {
      const shine = ctx.createLinearGradient(397,0,436,0);
      shine.addColorStop(0,"#ffffff00");
      shine.addColorStop(.4,"#ffffffbf");
      shine.addColorStop(1,"#ffffff00");
      ctx.fillStyle = shine;
      ctx.beginPath(); ctx.ellipse(416,495,19,3.6,-.04,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = "#ffffffaf";
      ctx.beginPath(); ctx.ellipse(428,494,3,1.6,-.25,0,Math.PI*2); ctx.fill();
    }
    if (finish === "shimmer") {
      ctx.fillStyle = "#fff3c6";
      for (const [x,y] of [[398,483],[407,481],[414,496],[425,483],[434,491],[439,480]]) {
        ctx.beginPath(); ctx.arc(x,y,1.35,0,Math.PI*2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // The happy squint closes both eyes, while a wink keeps one eye open.
  for (const side of [-1, 1]) {
    if (!joy && !(expr === "wink" && side === 1)) continue;
    ctx.save();
    ctx.translate(side === 1 ? 504 : 331, 415);
    ctx.scale(side, 1);
    ctx.fillStyle = skinHex;
    ctx.beginPath();
    ctx.ellipse(4, -1, 45, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = look.linerStyle !== "none" ? look.linerCol?.[0] || "#38222b" : "#4b2d22";
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(-25, 5);
    ctx.quadraticCurveTo(-2, -19, 25, 4);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(19, 0); ctx.lineTo(31, -8);
    ctx.moveTo(24, 4); ctx.lineTo(36, 1);
    ctx.stroke();
    ctx.restore();
  }

  // Taper both lash lines out from the inner corners.
  for (const side of [-1, 1]) {
    if (joy || (expr === "wink" && side === 1)) continue;
    ctx.save();
    ctx.translate(side === 1 ? 504 : 331,415);
    ctx.scale(side,1);
    const liner = look.linerStyle || "none";
    if (liner !== "none") {
      ctx.fillStyle = look.linerCol?.[0] || "#271720";
      const edge = liner === "classic" ? "Q36 -6 33 0" : "Q44 -13 55 -27 Q48 -7 33 0";
      ctx.fill(new Path2D("M-32 -6 C-25 -42 15 -45 33 -12 " + edge + " C20 -32 -13 -35 -32 -6Z"));
      if (liner === "double") ctx.fill(new Path2D("M-12 -40 Q19 -45 49 -39 Q22 -50 -12 -40Z"));
    }
    if (look.lashStyle === "doll" || look.lashStyle === "wispy") {
      ctx.fillStyle = "#38222b";
      const n = look.lashStyle === "doll" ? 7 : 4;
      for (let i=0; i<n; i++) {
        const a=1.21-i*.25;
        const x=33*Math.sin(a), y=-30*Math.cos(a);
        const dx=16*Math.sin(a+.14), dy=-18*Math.cos(a*.68);
        ctx.beginPath(); ctx.moveTo(x-2.5,y+1);
        ctx.quadraticCurveTo(x+dx*.38,y+dy*.75,x+dx,y+dy);
        ctx.quadraticCurveTo(x+dx*.62,y+dy*.6,x+2.4,y+3); ctx.fill();
      }
    }
    ctx.restore();
  }

  // 4. UNDER-EYE RAINBOW / SHIMMER GLAM
  if (look.undereyeGlam) {
    ctx.save();
    for (const [cx, cy] of [[331, 444], [504, 444]]) {
      const g = ctx.createLinearGradient(cx - 26, cy, cx + 26, cy);
      g.addColorStop(0, "rgba(255,95,162,0.55)");
      g.addColorStop(0.5, "rgba(255,214,10,0.65)");
      g.addColorStop(1, "rgba(76,201,240,0.65)");
      ctx.strokeStyle = g;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy - 28, 32, Math.PI * 0.25, Math.PI * 0.75);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      for (const ox of [-14, 0, 14]) {
        ctx.beginPath();
        ctx.arc(cx + ox, cy + 3, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 5. CUTE FRECKLES (natural nose bridge & upper cheek scatter)
  if (look.frk) {
    ctx.save();
    ctx.fillStyle = "rgba(154, 78, 44, 0.72)";
    const pts = [
      [394, 449, 2.4], [417, 452, 2.1], [440, 449, 2.4],
      [350, 463, 2.6], [334, 457, 2.2], [364, 453, 2.0], [322, 468, 2.1],
      [485, 463, 2.6], [501, 457, 2.2], [471, 453, 2.0], [513, 468, 2.1]
    ];
    for (const [x, y, r] of pts) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 6. FACE GEMS (forehead bindi + outer eye crystal trio!)
  if (look.gem) {
    const drawCrystal = (cx, cy, s, col = "#3a86ff", hi = "#cfe8ff") => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.72, cy);
      ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s * 0.72, cy);
      ctx.closePath();
      ctx.fillStyle = col; ctx.strokeStyle = "#1d4e89"; ctx.lineWidth = 1.6;
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.72, cy); ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fillStyle = hi; ctx.fill();
    };
    drawCrystal(417, 368, 12, "#7fd8ff", "#ffffff");
    drawCrystal(276, 405, 7, "#ff5fa2", "#ffd6ec");
    drawCrystal(268, 422, 5.5, "#ffd60a", "#fff8cc");
    drawCrystal(559, 405, 7, "#ff5fa2", "#ffd6ec");
    drawCrystal(567, 422, 5.5, "#ffd60a", "#fff8cc");
  }

  // 7. GLITTER DUST
  if (look.glit) {
    const drawFourStar = (cx, cy, r, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? r : r * 0.32;
        const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    };
    drawFourStar(282, 368, 11, "#ffe566");
    drawFourStar(552, 368, 11, "#ffe566");
    drawFourStar(265, 456, 8, "#ffffff");
    drawFourStar(568, 456, 8, "#ffffff");
    drawFourStar(417, 308, 9, "#fff3b0");
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (const [x, y] of [[298,452],[288,468],[536,452],[546,468],[346,368],[488,368]]) {
      ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 8. HEART CHEEKS
  if (look.hearts) {
    ctx.fillStyle = "#ff2d95";
    ctx.strokeStyle = "#8f1448";
    ctx.lineWidth = 2.4;
    for (const [cx, cy] of [[292, 476], [543, 476]]) {
      const s = 15;
      ctx.beginPath();
      ctx.moveTo(cx, cy + s * 0.55);
      ctx.bezierCurveTo(cx - s * 0.15, cy + s * 0.1, cx - s * 1.15, cy - s * 0.05, cx - s * 0.62, cy - s * 0.48);
      ctx.bezierCurveTo(cx - s * 0.28, cy - s * 0.95, cx, cy - s * 0.55, cx, cy - s * 0.32);
      ctx.bezierCurveTo(cx, cy - s * 0.55, cx + s * 0.28, cy - s * 0.95, cx + s * 0.62, cy - s * 0.48);
      ctx.bezierCurveTo(cx + s * 1.15, cy - s * 0.05, cx + s * 0.15, cy + s * 0.1, cx, cy + s * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // 9. GOLD STAR STICKERS
  if (look.stickers) {
    ctx.fillStyle = "#ffd60a";
    ctx.strokeStyle = "#c48a00";
    ctx.lineWidth = 2.2;
    for (const [cx, cy] of [[275, 452], [559, 452]]) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? 12 : 5;
        const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // 10. BUTTERFLY CHEEK STAMP (NEW!)
  if (look.butterflyCheek) {
    ctx.save();
    ctx.translate(546, 466);
    ctx.rotate(0.22);
    ctx.fillStyle = "#c77dff";
    ctx.strokeStyle = "#5a189a";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(-7, -5, 8, 6, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(7, -5, 8, 6, 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ff5fa2";
    ctx.beginPath(); ctx.ellipse(-5, 5, 6, 4.5, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(5, 5, 6, 4.5, -0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#3c096c";
    ctx.beginPath(); ctx.ellipse(0, 0, 2.2, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  ctx.restore();
  paintNails(hands, look);
}

function paintNails(ctx, look) {
  // 11. EXACT 8-FINGERTIP GLOSSY NAIL POLISH (measured directly on body.png!)
  if (look.nails && look.nails[0] && look.nails[0][0] === "#") {
    const nailCol = look.nails[0];
    const tips = [
      // Left hand: index, mid, pinky, thumb
      [192, 794, -0.55], [188, 809, -0.35], [199, 821, -0.18], [242, 828, 0.25],
      // Right hand: index, mid, pinky, thumb
      [642, 794, 0.55], [646, 809, 0.35], [635, 821, 0.18], [592, 828, -0.25]
    ];
    for (const [x, y, rot] of tips) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = nailCol;
      ctx.strokeStyle = "#4b2d22";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Glossy nail highlight
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath();
      ctx.ellipse(-1.4, -1.1, 2.0, 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

}

// Optional realistic eyelid blink overlay (drawn smoothly over eyes!)
export function paintBlink(ctx, look, blinkAmount) {
  if (blinkAmount <= 0.02 || look.expression === "joy") return;
  const skinHex = (look.skin && look.skin[0]) || "#f2c19a";
  ctx.save();
  for (const [cx, cy] of [[331, 415], [504, 415]]) {
    if (cx === 504 && look.expression === "wink") continue;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 33, 27, 0, 0, Math.PI * 2);
    ctx.clip();
    const lidH = 56 * blinkAmount;
    ctx.fillStyle = skinHex;
    ctx.fillRect(cx - 38, cy - 30, 76, lidH);
    // Cute curved closed-lash line
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy - 30 + lidH - 12, 24, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function getCachedLayer(file, opts) {
  const raw = DOLL_IMAGES[file];
  if (!raw) return null;
  if (!opts || (!opts.tint && !opts.face && !opts.pat && !opts.streak)) return raw;

  if (opts.sketch && !opts.sketch.id) return renderShadedLayer(raw, opts);
  const key = JSON.stringify([file, opts.sketch?.id, opts.tint, opts.mode, opts.pat, opts.shimmer, opts.streak, opts.streakc,
    opts.face ? [
      opts.face.blush && opts.face.blush[0], opts.face.blushIntensity,
      opts.face.shadow && opts.face.shadow[0], opts.face.shadowShimmer,
      opts.face.iris && opts.face.iris[0],
      opts.face.brows && opts.face.brows[0],
      opts.face.hairc && opts.face.hairc[0],
      opts.face.highlighter
    ] : null
  ]);
  if (LAYER_CACHE.has(key)) return LAYER_CACHE.get(key);

  const canvas = renderShadedLayer(raw, opts);
  cacheSet(key, canvas);
  return canvas;
}

// Native artwork coordinates. Split layers before compositing so a moving
// hand reveals the actual skirt or hair behind it. Mirrored across x=417.5.
function armMask(outline) {
  const path = new Path2D(outline);
  const pair = new Path2D(path);
  pair.addPath(path, new DOMMatrix([-1,0,0,1,835,0]));
  return pair;
}
const bareArms = armMask("M490 638 Q491 652 503 683 L512 726 L571 836 H668 V598 H552 Z");
const armOpenings = armMask("M501 613 Q510 660 513 724 L571 836 H668 V609 Z");
const sleeves = armMask("M492 603 L507 665 L517 722 L540 780 L579 815 H664 V612 L555 598 Z");
const puffs = armMask("M492 595 V662 L518 695 H580 V573 H492 Z");

// Cover the hidden end of each shoulder with the same skin or sleeve
// material. The original drawing only has an outline on its outer edge.
function roundShoulders(parts,layer,skin) {
  for (const x of [337,498]) {
    parts.save();
    parts.beginPath();
    parts.arc(x,642,skin ? 21:28,0,Math.PI*2);
    parts.strokeStyle = "#4b2d22";
    parts.lineWidth = skin ? 2 : 4;
    parts.stroke();
    if (skin) {
      parts.fillStyle=skin;
      parts.fill();
    } else {
      parts.clip();
      parts.drawImage(layer, x<417?348:419,673,68,68,x-34,608,68,68);
    }
    parts.restore();
  }
}

function splitLayer(ctx, parts, layer, file, look) {
  const body = file === "body";
  const pants = file === "fit-onesie";
  const shoes = file.startsWith("shoe-");
  const arms = body ? bareArms : file === "fit-gown" ? puffs :
    pants || file === "fit-hoodie" || file === "fit-twopiece" ? sleeves : null;
  if (body || pants || shoes) parts.drawImage(layer,0,837,DOLL_W,280,0,837,DOLL_W,280);
  if (shoes) return true;
  // Some outfit drawings have hand-shaped cutouts. Complete the cloth
  // under the hands before moving them away from their starting pose.
  if (file === "fit-gown") {
    ctx.save();
    ctx.clip(armMask("M569 815 L574 795 Q612 812 635 851 L571 859Z"));
    ctx.drawImage(layer,0,-78);
    ctx.restore();
  }
  if (file === "fit-cape") {
    ctx.save();
    ctx.fillStyle="#221d1e";
    ctx.fill(armMask("M480 615 Q567 656 644 845 L536 885 L482 722Z"));
    ctx.restore();
  }
  if (!arms) return false;
  if (body || arms === sleeves) roundShoulders(parts,layer,body ? look.skin?.[0] || "#f2c19a" : null);
  parts.save();
  parts.clip(arms);
  parts.drawImage(layer,0,0);
  parts.restore();
  const torso = new Path2D(body ? armOpenings : arms);
  torso.rect(0,0,DOLL_W,body || pants ? 879 : DOLL_H);
  ctx.save();
  ctx.clip(torso,"evenodd");
  ctx.drawImage(layer,0,0);
  ctx.restore();
  return true;
}

// Shelf previews and the dressed doll share the same fabric and shoe layers.
function outfitOptions(look) {
  return {
    tint: look.dress[0],
    mode: "dress",
    pat: look.pat && look.pat[0],
    sketch: look.sketch,
    shimmer: !!look.dressShimmer
  };
}

export function wardrobeLayer(look, kind) {
  return kind === "shoe"
    ? getCachedLayer("shoe-" + look.shoe, { tint:look.shoec[0], mode:"shoe" })
    : getCachedLayer("fit-" + look.style, outfitOptions(look));
}

// Composite full doll onto a target 2D canvas (832x1248 native coordinate space)
export function compositeDoll(canvas, look, blinkAmount = 0, opts = {}) {
  if (!DOLL_READY || !look) return;
  if (canvas.width !== DOLL_W || canvas.height !== DOLL_H) {
    canvas.width = DOLL_W;
    canvas.height = DOLL_H;
  }
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, DOLL_W, DOLL_H);

  const accs = look.accs || [];
  const usePhys = !!opts.usePhysics;
  const parts = opts.walkParts?.getContext("2d");
  if (parts) parts.clearRect(0,0,DOLL_W,DOLL_H);
  const draw = (file, o, physKind = 0) => {
    let layer = getCachedLayer(file, o);
    if (!layer) return;
    if (usePhys && physKind) {
      layer = renderDeformedLayer(layer, physKind);
    }
    if (parts && splitLayer(ctx, parts, layer, file, look)) return;
    ctx.drawImage(layer, 0, 0, DOLL_W, DOLL_H);
  };

  // 1. Back wings (PNG fairy wings + vector rainbow butterfly wings)
  if (accs.includes("wings")) draw("acc-wings", null, MESH_KINDS.wing);
  renderBackAccessories(ctx, look);

  // 2. Hair back (deformed by Rust WASM Verlet spring solver when moving!)
  const hair = look.hair || "long";
  draw("hair-" + hair + "-back", {
    tint: look.hairc && look.hairc[0],
    mode: "hair",
    streak: !!look.streak,
    streakc: look.streakc
  }, MESH_KINDS.hair);

  // 3. Body + WebGL skin/blush/shadow/iris/brows/highlighter
  draw("body", {
    tint: look.skin && look.skin[0],
    mode: "skin",
    face: look
  });

  // 4. Precision High-DPI Lips, Expressions, Eye Sparkles, Eyeliner, Lashes, Gems, Nails
  const paint = opts.includeFingerPaint !== false && hasFingerPaint() ? getFingerPaintCanvas() : null;
  paintRealisticMakeup(ctx, look, paint, parts || ctx);

  if (look.sketch?.cheeks) {
    for (const x of [305,530]) ctx.drawImage(stamp(look.sketch), x-22,449,44,44);
  }

  // 5. Realistic blink animation if active (skip right eye if winking)
  if (blinkAmount > 0.02) paintBlink(ctx, look, blinkAmount);

  // 6. Hair front (deformed by Rust WASM Verlet spring solver when moving!)
  draw("hair-" + hair + "-front", {
    tint: look.hairc && look.hairc[0],
    mode: "hair",
    streak: !!look.streak,
    streakc: look.streakc
  }, MESH_KINDS.hair);

  // 7. Outfit (with high-res seamless fabric pattern + Rust WASM cloth physics!)
  if (look.style && look.dress) {
    draw("fit-" + look.style, outfitOptions(look), MESH_KINDS.dress);
  }

  // 8. Shoes
  if (look.shoe && look.shoec) {
    draw("shoe-" + look.shoe, {
      tint: look.shoec[0],
      mode: "shoe"
    });
  }

  // 9. PNG Accessories
  const PNG_ACCS = new Set(["crown", "sunglasses", "bow", "hat", "scarf", "flower", "bunny", "catears"]);
  for (const a of accs) {
    if (PNG_ACCS.has(a)) draw("acc-" + a);
  }

  // 10. High-detail vector accessories
  // The upper part of the limb texture holds props in hand-local space.
  if (parts) { parts.save(); parts.translate(0,-560); }
  renderFrontAccessories(ctx, look, parts || ctx);
  if (parts) parts.restore();

  // 10.5 Custom tap-to-place face/outfit stickers stamped directly by Zoey!
  if (look.customStamps && look.customStamps.length) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const st of look.customStamps) {
      ctx.font = (st.size || 40) + "px serif";
      ctx.fillText(st.emoji, st.x, st.y);
    }
    ctx.restore();
  }

  // 11. Adorable Pet Sidekick (optional hop phase for 3D runway!)
  if (opts.includePet !== false && look.pet && look.pet !== "none") {
    drawPet(ctx, look.pet, opts.petHop || 0, look);
  }
}

export function isDollReady() {
  return DOLL_READY;
}

export function preloadDollAssets(onProgress) {
  const files = ["body", "face-iris"];
  ["long", "bob", "braid", "pony", "spacebuns", "bun", "curly", "pigtails"].forEach(h => {
    files.push("hair-" + h + "-back", "hair-" + h + "-front");
  });
  ["sundress", "gown", "aline", "party", "hoodie", "tutu", "cape", "mermaid", "onesie", "twopiece"].forEach(f => {
    files.push("fit-" + f);
  });
  ["slides", "sneakers", "flats", "rainboots", "heels", "boots", "ballet"].forEach(s => {
    files.push("shoe-" + s);
  });
  ["crown", "sunglasses", "wings", "bow", "hat", "scarf", "flower", "bunny", "catears"].forEach(a => {
    files.push("acc-" + a);
  });

  let loaded = 0;
  const wasmPromise = loadZoeyWasm();
  const imgPromise = Promise.all(files.map(f => new Promise(res => {
    const img = new Image();
    img.onload = () => {
      DOLL_IMAGES[f] = img;
      loaded++;
      if (onProgress) onProgress(loaded, files.length);
      res();
    };
    img.onerror = () => {
      // Fallback to original doll/ if doll_opt/ isn't present
      if (img.src.includes("doll_opt/")) {
        img.src = "doll/" + f + ".png";
      } else {
        loaded++;
        if (onProgress) onProgress(loaded, files.length);
        res();
      }
    };
    img.src = mediaURL("doll_opt/" + f + ".png");
  })));

  return Promise.all([imgPromise, wasmPromise]).then(() => {
    if (DOLL_IMAGES["body"]) {
      initWasmMasksFromBody(DOLL_IMAGES["body"]);
    }
    DOLL_READY = true;
  });
}
