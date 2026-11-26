// Zoey's Runway v3 — Precision WebGL + High-DPI Canvas Doll & Realistic Makeup Engine
// Uses cleaned doll_opt/*.png (3.3 MB total) + exact measured facial & fingertip landmarks on body.png (832x1248).

import { getPatternCanvas } from "./patterns.js";
import { renderBackAccessories, renderFrontAccessories } from "./accessories.js";
import { drawPet } from "./pets.js";
import {
  loadZoeyWasm, initWasmMasksFromBody,
  hasFingerPaint, getFingerPaintCanvas,
  renderDeformedLayer, MESH_KINDS
} from "./wasmBridge.js";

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

    // Anatomical curved upper-eyelid eyeshadow field for one eye
    float eyeShadowMask(vec2 px, vec2 eyeCenter, float sideSign) {
      // sideSign: -1.0 for left eye (outer toward left), +1.0 for right eye (outer toward right)
      vec2 d = px - eyeCenter;
      // Only above eye equator, extending softly into outer wing
      float outerShift = sideSign * 6.0;
      // Elliptical normalized distance from eye boundary
      vec2 eNorm = d / vec2(32.0, 27.5);
      float eyeDist = length(eNorm);

      // Crescent center slightly above & outward from eyeball
      vec2 lidVec = (px - vec2(eyeCenter.x + outerShift, eyeCenter.y - 25.0)) / vec2(43.0, 22.0);
      // Slight upward wing tilt toward outer corner
      float wingLift = clamp(d.x * sideSign / 42.0, -0.5, 1.2) * 0.26;
      lidVec.y += wingLift;
      float lidDist = length(lidVec);

      // Soft envelope between eye upper edge (eyeDist > 0.96) and below brow (px.y > 362)
      float outsideEye = smoothstep(0.92, 1.06, eyeDist);
      float belowBrow  = smoothstep(362.0, 376.0, px.y);
      float aboveMid   = smoothstep(412.0, 392.0, px.y);
      float shape      = smoothstep(1.02, 0.12, lidDist);

      // Slightly deeper pigment right along the crease/lash arch
      float lashBoost = smoothstep(1.55, 1.02, eyeDist);
      return clamp(shape * outsideEye * belowBrow * aboveMid * (0.68 + 0.45 * lashBoost), 0.0, 1.0);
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
          // Neutralize built-in pink cheek spots when computing base skin luminance so blush color is true
          vec2 bL0 = (px - vec2(295.0, 481.0)) / vec2(45.0, 34.0);
          vec2 bR0 = (px - vec2(540.0, 481.0)) / vec2(45.0, 34.0);
          float inBuiltBlush = smoothstep(1.05, 0.35, min(length(bL0), length(bR0)));
          float skinLum = mix(lum, max(lum, 0.81), inBuiltBlush * 0.65);
          col = clamp(tint * (skinLum / 0.82), 0.0, 1.0);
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

        // Realistic Airbrushed Cheek Blush (exact measured cheek apples, tilted softly toward temples)
        if (uBlushOn > 0.5 && isSkin) {
          vec2 dL = px - vec2(296.0, 479.0);
          vec2 rL = vec2(dL.x * 0.96 + dL.y * 0.28, -dL.x * 0.28 + dL.y * 0.96) / vec2(47.0, 32.0);
          vec2 dR = px - vec2(539.0, 479.0);
          vec2 rR = vec2(dR.x * 0.96 - dR.y * 0.28,  dR.x * 0.28 + dR.y * 0.96) / vec2(47.0, 32.0);
          float bd = min(dot(rL, rL), dot(rR, rR));
          if (bd < 1.0) {
            float falloff = pow(max(1.0 - bd, 0.0), 1.65) * uBlushInt * 0.78;
            vec3 blended = mix(softLight(col, uBlushCol), uBlushCol * clamp(lum / 0.86, 0.78, 1.05), 0.58);
            col = mix(col, blended, falloff);
          }
        }

        // Realistic Anatomical Curved Eyeshadow
        if (uShadowOn > 0.5 && isSkin && px.y > 356.0 && px.y < 418.0) {
          float mL = eyeShadowMask(px, vec2(331.0, 414.0), -1.0);
          float mR = eyeShadowMask(px, vec2(504.0, 414.0),  1.0);
          float sm = max(mL, mR);
          if (sm > 0.01) {
            vec3 sc = uShadowRain > 0.5 ? rainbow((px.x - 270.0) / 300.0) : uShadowCol;
            // Blend organically with skin luminosity so crease has depth
            vec3 pigmented = mix(softLight(col, sc), sc * clamp(lum / 0.86, 0.75, 1.06), 0.72);
            col = mix(col, pigmented, sm * 0.90);
            // Pearlescent shimmer sheen + micro-glitter on lid center
            if (uShadowShim > 0.5) {
              float lidGlow = sm * smoothstep(372.0, 386.0, px.y) * smoothstep(404.0, 386.0, px.y);
              float spark = step(0.955, hash(floor(px * 0.55)));
              col = mix(col, vec3(1.0, 0.98, 0.95), lidGlow * 0.26 + spark * sm * 0.55);
            }
          }
        }

        // Dewy Highlighter (upper cheekbones, inner eye corners, nose tip, brow bone)
        if (uHighlightOn > 0.5 && isSkin) {
          float h1 = exp(-dot((px - vec2(276.0, 456.0)) / vec2(24.0, 12.0), (px - vec2(276.0, 456.0)) / vec2(24.0, 12.0)));
          float h2 = exp(-dot((px - vec2(558.0, 456.0)) / vec2(24.0, 12.0), (px - vec2(558.0, 456.0)) / vec2(24.0, 12.0)));
          float h3 = exp(-dot((px - vec2(417.0, 434.0)) / vec2(11.0, 8.0),  (px - vec2(417.0, 434.0)) / vec2(11.0, 8.0)));
          float h4 = exp(-dot((px - vec2(365.0, 410.0)) / vec2(10.0, 10.0), (px - vec2(365.0, 410.0)) / vec2(10.0, 10.0)));
          float h5 = exp(-dot((px - vec2(470.0, 410.0)) / vec2(10.0, 10.0), (px - vec2(470.0, 410.0)) / vec2(10.0, 10.0)));
          float hl = clamp(h1 * 0.55 + h2 * 0.55 + h3 * 0.5 + h4 * 0.6 + h5 * 0.6, 0.0, 0.72);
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
      vec3 baseFab = clamp(tint * (0.52 + lum * 0.64), 0.0, 1.0);
      if (uPatOn > 0.5) {
        vec2 patUv = fract(px / 340.0);
        vec4 pcol = texture2D(uPatTex, patUv);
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
  gl.uniform1f(g.u.uMode, opts.mode === "skin" ? 1 : (opts.mode === "hair" ? 2 : 0));
  gl.uniform1f(g.u.uRainbow, isRainbow ? 1 : 0);
  gl.uniform1f(g.u.uShimmer, opts.shimmer ? 1 : 0);
  gl.uniform2f(g.u.uSize, w, h);

  // Pattern texture for dresses
  const patId = opts.mode === "dress" && opts.pat ? opts.pat : "";
  if (patId) {
    const pCanvas = getPatternCanvas(patId);
    if (pCanvas) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, g.patTex);
      if (g.lastPat !== patId) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pCanvas);
        g.lastPat = patId;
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
function paintRealisticMakeup(ctx, look) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  const expr = look.expression || "smile";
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

  if (expr === "grin") {
    // Erase default closed smile softly with matched skin tone before drawing joyful open-mouth grin!
    ctx.fillStyle = skinHex;
    ctx.beginPath();
    ctx.ellipse(417.5, 483, 46, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Open cheerful smile cavity
    ctx.fillStyle = "#8a223a";
    ctx.strokeStyle = "#4b2320";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(380, 470);
    ctx.quadraticCurveTo(417.5, 476, 455, 470);
    ctx.quadraticCurveTo(450, 508, 417.5, 509);
    ctx.quadraticCurveTo(385, 508, 380, 470);
    ctx.closePath();
    ctx.fill();
    // Cute white upper teeth + rosy tongue
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(380, 468, 76, 12);
    ctx.fillStyle = "#ff7aa2";
    ctx.beginPath();
    ctx.ellipse(417.5, 506, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.stroke();

    // Optional tinted glossy upper & lower lip rim around grin!
    if (hasLips) {
      ctx.save();
      ctx.globalAlpha = 0.25 + intensity * 0.65;
      ctx.strokeStyle = lipFill;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(380, 470);
      ctx.quadraticCurveTo(417.5, 474, 455, 470);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(386, 492);
      ctx.quadraticCurveTo(417.5, 514, 449, 492);
      ctx.stroke();
      if (finish !== "matte") {
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.beginPath(); ctx.ellipse(412, 508, 9, 2.5, 0.1, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  } else if (expr === "kiss") {
    // Soft skin cover over wide smile, then draw adorable sculpted glam kissy lips!
    ctx.fillStyle = skinHex;
    ctx.beginPath();
    ctx.ellipse(417.5, 483, 46, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.globalAlpha = hasLips ? (0.3 + intensity * 0.68) : 0.85;
    ctx.fillStyle = lipFill;
    ctx.strokeStyle = "#4b2320";
    ctx.lineWidth = 3.2;
    // Plump heart-shaped kiss lips
    ctx.beginPath();
    ctx.moveTo(395, 484);
    ctx.bezierCurveTo(399, 469, 412, 469, 417.5, 476);
    ctx.bezierCurveTo(423, 469, 436, 469, 440, 484);
    ctx.bezierCurveTo(436, 500, 424, 503, 417.5, 503);
    ctx.bezierCurveTo(411, 503, 399, 500, 395, 484);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Little kiss center dimple
    ctx.fillStyle = "#5c162b";
    ctx.beginPath(); ctx.ellipse(417.5, 486, 5, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    // Wet gloss shine
    if (finish !== "matte") {
      ctx.fillStyle = "rgba(255,255,255,0.82)";
      ctx.beginPath(); ctx.ellipse(412, 495, 7, 2.8, 0.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  } else if (hasLips) {
    // Classic Smile + Soft Airbrushed Realistic Lips (balanced Cupid's bow + delicate lower lip, zero sticker look!)
    ctx.save();
    ctx.shadowColor = isRain ? "rgba(255,95,162,0.35)" : lipHex;
    ctx.shadowBlur = 3.5;
    ctx.globalAlpha = 0.22 + intensity * 0.62;

    // Upper lip: soft natural Cupid's bow arching gracefully ABOVE the smile line
    ctx.beginPath();
    ctx.moveTo(380, 472);
    ctx.bezierCurveTo(391, 469, 402, 468, 410, 472);
    ctx.quadraticCurveTo(417.5, 476.5, 425, 472);
    ctx.bezierCurveTo(433, 468, 444, 469, 455, 472);
    ctx.quadraticCurveTo(417.5, 497, 380, 472);
    ctx.closePath();
    ctx.fillStyle = lipFill;
    ctx.fill();

    // Lower lip: balanced, softly rounded plush lip tucked neatly beneath the smile curve
    ctx.beginPath();
    ctx.moveTo(382, 474);
    ctx.quadraticCurveTo(417.5, 496, 453, 474);
    ctx.bezierCurveTo(444, 493, 432, 500, 417.5, 500);
    ctx.bezierCurveTo(403, 500, 391, 493, 382, 474);
    ctx.closePath();
    ctx.fillStyle = lipFill;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Soft natural lip contour shading (slightly deeper at mouth corners, lighter in center)
    const lipDepth = ctx.createRadialGradient(417.5, 488, 5, 417.5, 484, 38);
    lipDepth.addColorStop(0, "rgba(255,255,255,0.14)");
    lipDepth.addColorStop(0.68, "rgba(60,10,25,0.05)");
    lipDepth.addColorStop(1, "rgba(60,10,25,0.22)");
    ctx.fillStyle = lipDepth;
    ctx.fill();

    // Preserve Zoey's soft adorable smile parting curve
    ctx.globalAlpha = 0.62;
    ctx.strokeStyle = "#5c2624";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(380, 472);
    ctx.quadraticCurveTo(417.5, 497, 455, 472);
    ctx.stroke();

    // Soft airbrushed Juicy Gloss / Glitter Shimmer sheen (no stark opaque stickers!)
    if (finish === "gloss" || finish === "shimmer") {
      const glossG = ctx.createRadialGradient(412, 493, 1, 412, 493, 13);
      glossG.addColorStop(0, "rgba(255,255,255,0.72)");
      glossG.addColorStop(0.6, "rgba(255,255,255,0.25)");
      glossG.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = finish === "gloss" ? 0.92 : 0.78;
      ctx.fillStyle = glossG;
      ctx.beginPath(); ctx.ellipse(411, 493, 13, 3.8, 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath(); ctx.ellipse(427, 492, 4.2, 1.8, -0.15, 0, Math.PI * 2); ctx.fill();
    }
    if (finish === "shimmer") {
      ctx.globalAlpha = 0.88;
      const specks = [
        [398, 485, 1.4], [407, 491, 1.7], [417, 495, 1.6],
        [426, 493, 1.8], [435, 489, 1.4], [417, 478, 1.4]
      ];
      for (const [sx, sy, r] of specks) {
        ctx.fillStyle = "#fff8dc";
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // Cute Wink Expression (covers right eye with a happy curved winking arch!)
  if (expr === "wink") {
    ctx.save();
    ctx.fillStyle = skinHex;
    ctx.beginPath();
    ctx.ellipse(504, 415, 36, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(504, 424, 24, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    // Playful outer wink lashes
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(526, 413); ctx.lineTo(540, 405);
    ctx.moveTo(529, 421); ctx.lineTo(542, 418);
    ctx.stroke();
    ctx.restore();
  }

  // 2. PRECISION EYELINER (exact upper lash arch: L 362..298, R 473..537)
  const linerStyle = look.linerStyle || (look.wing ? "cat" : "none");
  if (linerStyle && linerStyle !== "none") {
    const linerHex = (look.linerCol && look.linerCol[0]) || "#1a1024";
    ctx.save();
    ctx.strokeStyle = linerHex;
    ctx.fillStyle = linerHex;

    // Left & Right upper lash curves
    const eyes = [
      { dir: -1, inX: 361, topX: 332, topY: 384, outX: 299, outY: 397 },
      { dir:  1, inX: 474, topX: 503, topY: 384, outX: 536, outY: 397 }
    ];

    for (const e of eyes) {
      // Tapered lashline hug
      ctx.lineWidth = linerStyle === "classic" ? 4.8 : 5.6;
      ctx.beginPath();
      ctx.moveTo(e.inX, 397);
      ctx.quadraticCurveTo(e.topX, e.topY, e.outX, e.outY);
      ctx.stroke();

      if (linerStyle === "cat" || linerStyle === "double") {
        // Crisp tapered cat-eye flick emerging organically from outer corner
        ctx.beginPath();
        ctx.moveTo(e.outX - e.dir * 8, e.outY - 4);
        ctx.quadraticCurveTo(e.outX + e.dir * 8, e.outY - 5, e.outX + e.dir * 24, e.outY - 15);
        ctx.quadraticCurveTo(e.outX + e.dir * 10, e.outY + 2, e.outX - e.dir * 4, e.outY + 3);
        ctx.closePath();
        ctx.fill();
      }

      if (linerStyle === "double") {
        // Floating graphic crease wing above!
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(e.topX + e.dir * 4, e.topY - 10);
        ctx.quadraticCurveTo(e.outX + e.dir * 6, e.outY - 22, e.outX + e.dir * 26, e.outY - 26);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3. CURVED FEATHERED LASHES (aligned directly along the real upper lash curve!)
  const lashStyle = look.lashStyle || (look.lash ? "doll" : "natural");
  if (lashStyle && lashStyle !== "natural") {
    ctx.save();
    ctx.strokeStyle = "#22141a";
    const isDoll = lashStyle === "doll";
    const leftLashes = isDoll
      ? [
          [352, 389, 355, 376, 360, 372],
          [341, 385, 342, 370, 345, 365],
          [329, 384, 326, 368, 324, 363],
          [316, 386, 309, 371, 304, 367],
          [304, 392, 292, 379, 285, 375],
          [297, 399, 283, 390, 276, 388]
        ]
      : [
          [316, 386, 309, 374, 305, 371],
          [304, 392, 293, 382, 288, 379],
          [297, 399, 285, 393, 280, 391]
        ];
    ctx.lineWidth = isDoll ? 3.8 : 3.2;
    for (const [x0, y0, cx, cy, x1, y1] of leftLashes) {
      // Left eye
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();
      // Right eye mirrored cleanly across x = 417.5
      const mx = x => 835 - x;
      ctx.beginPath();
      ctx.moveTo(mx(x0), y0);
      ctx.quadraticCurveTo(mx(cx), cy, mx(x1), y1);
      ctx.stroke();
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

  ctx.restore();
}

// Optional realistic eyelid blink overlay (drawn smoothly over eyes!)
export function paintBlink(ctx, look, blinkAmount) {
  if (blinkAmount <= 0.02) return;
  const skinHex = (look.skin && look.skin[0]) || "#f2c19a";
  ctx.save();
  for (const [cx, cy] of [[331, 415], [504, 415]]) {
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

  const key = JSON.stringify([file, opts.tint, opts.mode, opts.pat, opts.shimmer, opts.streak, opts.streakc,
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
  const draw = (file, o, physKind = 0) => {
    let layer = getCachedLayer(file, o);
    if (!layer) return;
    if (usePhys && physKind) {
      layer = renderDeformedLayer(layer, physKind);
    }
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
  paintRealisticMakeup(ctx, look);

  // 4.5 Rust WASM "Never-Outside-the-Lines" Finger-Paint Makeup Layer (vivid on top, eyeballs & dark linework preserved by WASM mask!)
  if (opts.includeFingerPaint !== false && hasFingerPaint()) {
    ctx.drawImage(getFingerPaintCanvas(), 0, 0, DOLL_W, DOLL_H);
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
    draw("fit-" + look.style, {
      tint: look.dress[0],
      mode: "dress",
      pat: look.pat && look.pat[0],
      shimmer: !!look.dressShimmer
    }, MESH_KINDS.dress);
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
  renderFrontAccessories(ctx, look);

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
    drawPet(ctx, look.pet, opts.petHop || 0);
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
    img.src = "doll_opt/" + f + ".png";
  })));

  return Promise.all([imgPromise, wasmPromise]).then(() => {
    if (DOLL_IMAGES["body"]) {
      initWasmMasksFromBody(DOLL_IMAGES["body"]);
    }
    DOLL_READY = true;
  });
}
