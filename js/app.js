// Zoey’s Sparkle Studio v3 — Main Controller, Mobbin-Inspired Studio UI, State Machine & Career Loop
import {
  COLORS, DRESSCOL, SHOECOL, HAIRCOL, STREAKCOL, EYECOL, SKINCOL,
  PATTERNS, FITN, SHOEN, ACC_LIST, ACCN, THEMES, RIVALS, VENUES, LOCKED,
  DEF_LOOK, CHARACTERS, PETS, EXPRESSIONS
} from "./catalog.js?v=7";
import { compositeDoll, preloadDollAssets, isDollReady } from "./dollEngine.js?v=9";
import { createSketchbook } from "./sketchbook.js?v=9";
import { preview, pictureChoice, trayNavigation } from "./wardrobe.js?v=9";
import { drawIcons, setIcon } from "./icons.js?v=9";
import { applicator, choiceRow, moveApplicator } from "./vanity.js";
import { drawPet } from "./pets.js?v=9";
import {
  PAINT_ZONES, BRUSH_MODES,
  paintMakeupStroke, clearFingerPaint, hasFingerPaint,
  serializeFingerPaint, restoreFingerPaint,
  triggerPhysicsJolt, applySwipePhysics, stepWasmPhysics, isPhysicsSimulating
} from "./wasmBridge.js?v=6";
import {
  unlockAudio, ding, sparkleChime, fanfare, applause,
  playVoice, playVoiceSeq, stopVoice, waitVoice, prefetchVoice,
  setMuted, isMuted, haptic, startRunwayMusic, stopRunwayMusic,
  DJ_TRACKS, setTrack, getTrack, popNote, petChirp, wheelTick
} from "./audio.js?v=9";
import { walks } from "./motion.js";
import { Runway3D } from "./runway3d.js?v=9";
import {
  exportMagazineCoverPNG, exportRunwayHighlightVideo,
  BOOTH_FRAMES, renderPhotoBoothCanvas, downloadPhotoBoothPNG
} from "./exporter.js?v=9";

const $ = id => document.getElementById(id);
const rand = arr => arr[Math.floor(Math.random() * arr.length)];
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const wait = ms => new Promise(r => setTimeout(r, ms));
const clone = obj => JSON.parse(JSON.stringify(obj));

drawIcons();
const updateTrayArrow = trayNavigation($("trayContent"), $("moreItems"));
const testing = new URLSearchParams(location.search).has("test");
$("testToggleBtn").hidden = !testing;

function showScreen(id) {
  stopDemo();
  $("muteBtn").hidden = id === "screen-studio";
  $("showSettings").close();
  $("studioMenu").close();
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("on"));
  $(id).classList.add("on");
}

// ---------- Persistent State (Per-Character Saved Looks!) ----------
// Keep the original key so returning players still have their closet and drawings.
const SAVE_KEY = "zoeyRunway4";
let S = {
  venue: 0, wins: 0, stars: 6, trophies: [], unlocked: [],
  legend: false, charId: "zoey", looks: {}, lastTheme: "", lookbook: [], sketches: []
};
try {
  const raw = localStorage.getItem(SAVE_KEY) || localStorage.getItem("zoeyRunway3") || localStorage.getItem("zoeyRunway2");
  if (raw) {
    const parsed = JSON.parse(raw);
    S = Object.assign(S, parsed);
    if (parsed.look && (!S.looks || !S.looks.zoey)) {
      S.looks = S.looks || {};
      S.looks.zoey = parsed.look;
    }
  }
} catch (_) {}

function curChar() {
  return CHARACTERS.find(c => c.id === S.charId) || CHARACTERS[0];
}

function loadCharLook(charId) {
  const ch = CHARACTERS.find(c => c.id === charId) || CHARACTERS[0];
  const saved = (S.looks && S.looks[ch.id]) || {};
  const merged = Object.assign(clone(DEF_LOOK), clone(ch.starter), clone(saved));
  if (merged.pat && merged.pat.length === 3) merged.pat = [merged.pat[2], merged.pat[1]];
  return merged;
}

const zoey = loadCharLook(S.charId);

let theme = THEMES[0];
let rival = RIVALS[0];
let cpu = null;
let lastScore = 29;
let runwayHype = 15;
let poppedStarsCount = 0;
let activeStamp = null; // null | "💖" | "⭐" | "🦋" | "🌸" | "💎" | "🌈"
// Rust WASM Finger-Paint Brush State
let fingerPaintOn = false;
let mirrorBrush = true;
let strokeSeed = 0;
let strokeStart = null;
let brushZone = "eyes";        // "eyes" | "lips" | "cheeks" | "face"
let brushTool = "airbrush";    // "airbrush" | "glitter" | "rainbow" | "eraser"
let brushSize = 28;            // 16 | 28 | 44
let brushColor = COLORS.shadow[8];
let studioPhysRaf = null;
let activeBoothFrame = "hearts";
let starSpawnTimer = null;
let undoStack = [];
let peekingBare = false;
let currentTab = "clothes";
let currentSub = "fit";
let challenge = false;
let saidWelcome = false;
let runwayAbort = false;

const runway3d = new Runway3D($("screen-runway"));

function saveState() {
  S.looks = S.looks || {};
  const copy = clone(zoey);
  copy.fingerPaintData = serializeFingerPaint();
  S.looks[curChar().id] = copy;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); }
  catch { showShadeToast("Storage full. This look is only saved until you close the game."); }
}

async function selectCharacter(charId, announce = true) {
  saveState();
  clearTimeout(reactionTimer);
  reaction = null;
  S.charId = charId;
  const fresh = loadCharLook(charId);
  Object.keys(zoey).forEach(k => delete zoey[k]);
  Object.assign(zoey, fresh);
  undoStack = [];
  await restoreFingerPaint(zoey.fingerPaintData || null);
  if (S.charId !== charId) return;
  saveState();
  refreshZoey(false);
  joltStudioPhysics(7, -6);
  renderTitleChars();
  if (testing) renderTestChars();
  if ($("screen-studio").classList.contains("on")) renderTray();
  if ($("screen-runway").classList.contains("on")) {
    $("walkerName").textContent = curChar().name + (runwayAbort ? " (Walk Loop)" : "");
    runway3d.setPerformerLook(zoey, true);
  }
  if (announce) {
    sparkleChime();
    if ($("screen-studio").classList.contains("on")) showShadeToast(curChar().name + "!");
    playVoice("starring_" + curChar().id);
  }
}

function curVenue() {
  return VENUES[Math.min(S.venue, VENUES.length - 1)];
}

function pushUndo() {
  const snap = clone(zoey);
  snap._paint = serializeFingerPaint();
  undoStack.push(snap);
  if (undoStack.length > 20) undoStack.shift();
}

function startStudioPhysicsLoop() {
  if (studioPhysRaf) return;
  let lastT = performance.now();
  const step = now => {
    const dt = Math.min(0.033, (now - lastT) * 0.001);
    lastT = now;
    const keepGoing = stepWasmPhysics(dt, 0, 0, 0, now * 0.001);
    if ($("screen-studio").classList.contains("on") && isDollReady()) {
      refreshZoey(false);
    }
    if (keepGoing && $("screen-studio").classList.contains("on")) {
      studioPhysRaf = requestAnimationFrame(step);
    } else {
      studioPhysRaf = null;
      if ($("screen-studio").classList.contains("on") && isDollReady()) {
        refreshZoey(false);
      }
    }
  };
  studioPhysRaf = requestAnimationFrame(step);
}

function joltStudioPhysics(ix = 0, iy = -6.5) {
  triggerPhysicsJolt(ix || ((Math.random() - 0.5) * 9.0), iy, 50);
  startStudioPhysicsLoop();
}

// ---------- Live Doll Rendering + Realistic Blink Loop ----------
let blinkAmount = 0;
let reaction = null;
let reactionTimer = null;

// Temporary responses stay separate from the look, closet and undo stack.
function respond(expression, ms = 650) {
  clearTimeout(reactionTimer);
  reaction = expression;
  refreshZoey(false);
  if (expression) reactionTimer = setTimeout(() => respond(null), ms);
}

function getDisplayLook() {
  if (!peekingBare) return reaction ? { ...zoey, expression:reaction } : zoey;
  return Object.assign(clone(zoey), {
    lips: null, shadow: null, blush: null, highlighter: false, customStamps: [],
    sketch: zoey.sketch && {...zoey.sketch, cheeks:false},
    linerStyle: "none", lashStyle: "natural", glit: false, frk: false,
    gem: false, hearts: false, stickers: false, butterflyCheek: false, undereyeGlam: false
  });
}

function refreshZoey(save = true) {
  if (!isDollReady()) return;
  compositeDoll($("studioCanvas"), getDisplayLook(), blinkAmount, {
    usePhysics: isPhysicsSimulating(),
    includeFingerPaint: !peekingBare
  });
  $("undoBtn").disabled = !undoStack.length;
  if (save) saveState();
}

// Natural periodic blink in the studio (Rive-style life!)
function scheduleBlink() {
  const delay = 2600 + Math.random() * 2600;
  setTimeout(() => {
    if ($("screen-studio").classList.contains("on") && isDollReady()) {
      const start = performance.now();
      const dur = 190;
      const step = now => {
        const p = Math.min(1, (now - start) / dur);
        blinkAmount = Math.sin(p * Math.PI);
        refreshZoey(false);
        if (p < 1) requestAnimationFrame(step);
        else { blinkAmount = 0; refreshZoey(false); }
      };
      requestAnimationFrame(step);
    }
    scheduleBlink();
  }, delay);
}
scheduleBlink();

// Sparkle brush feedback right where makeup/clothes apply!
let toastTimer = null;
function showShadeToast(label) {
  if (!label) return;
  const el = $("shadeToast");
  el.textContent = label;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 1500);
}

function spawnSparkles(zone = "face", col = "#ffd60a") {
  const layer = $("sparkleLayer");
  const vp = $("studioViewport");
  vp.classList.remove("pop");
  void vp.offsetWidth;
  vp.classList.add("pop");

  // Zone positions in viewport percentages (adjusted for zoom)
  const isFace = vp.classList.contains("zoom-face");
  const spots = {
    lips:   isFace ? [50, 56] : [50, 40],
    eyes:   isFace ? [50, 38] : [50, 33],
    cheeks: isFace ? [50, 50] : [50, 38],
    hair:   [50, 22],
    outfit: [50, 62],
    shoes:  [50, 86],
    face:   [50, 44]
  };
  const [bx, by] = spots[zone] || spots.face;
  const colors = [col && !String(col).startsWith("url") ? col : "#ff5fa2", "#ffd60a", "#ffffff", "#4cc9f0"];

  for (let i = 0; i < 10; i++) {
    const s = document.createElement("div");
    s.className = "mkSpark";
    const angle = (Math.PI * 2 * i) / 10 + Math.random() * 0.4;
    const dist = 26 + Math.random() * 44;
    s.style.left = (bx + (Math.random() - 0.5) * 14) + "%";
    s.style.top = (by + (Math.random() - 0.5) * 10) + "%";
    s.style.setProperty("--dx", Math.cos(angle) * dist + "px");
    s.style.setProperty("--dy", Math.sin(angle) * dist + "px");
    const c = colors[i % colors.length];
    s.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="${c}"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z"/></svg>`;
    layer.appendChild(s);
    setTimeout(() => s.remove(), 700);
  }
}

const openSketchbook = createSketchbook((page, color, enterContest) => {
  pushUndo();
  zoey.dress = color;
  zoey.sketch = page.solid ? null : page;
  zoey.pat = page.solid ? null : ["sketch", "hand-drawn"];
  const paths = JSON.stringify(page.strokes);
  const sameDrawing = ({ page: old, color: fabric }) => old.flower === page.flower &&
    color[0] === fabric[0] && JSON.stringify(old.strokes) === paths;
  S.sketches = [{page,color}, ...S.sketches.filter(item => !sameDrawing(item))];
  chooseTab("clothes");
  refreshZoey();
  if (enterContest) {
    if (challenge) $("runwayBtn").click();
    else startRound(true, true);
    return;
  }
  spawnSparkles("outfit", color[0]);
  respond("joy");
});
$("sketchBtn").onclick = () => openSketchbook(zoey, S.sketches, S.charId, challenge ? theme.name : "");

// ---------- Unlockables ----------
function lockKey(key, id) { return key + ":" + id; }
function isLocked(key, id) {
  const k = lockKey(key, id);
  return LOCKED[k] !== undefined && !S.unlocked.includes(k);
}
// Spend earned stars only after a separate tap on the price.
function confirmChoice(title, detail, yes, onYes) {
  $("choiceTitle").textContent = title;
  $("choiceDetail").textContent = detail;
  $("choiceOK").textContent = yes;
  $("choiceOK").onclick = () => {
    $("choiceDialog").close();
    onYes();
  };
  $("choiceDialog").showModal();
}

function tryUnlock(el, key, id, displayName) {
  const k = lockKey(key, id);
  const cost = LOCKED[k];
  if (S.stars >= cost) {
    confirmChoice("Unlock " + (displayName || id) + "?", "You have " + S.stars + " ⭐", "Use " + cost + " ⭐", () => {
      if (!isLocked(key,id) || S.stars < cost) return;
      S.stars -= cost;
      S.unlocked.push(k);
      refreshHud();
      el.click();
      fanfare();
      confettiBurst();
      playVoice("unlock_item");
    });
    return false;
  }
  el.classList.add("shake");
  setTimeout(() => el.classList.remove("shake"), 420);
  ding(280, 0.25);
  haptic("medium");
  showShadeToast("Need " + cost + " ★ (You have " + S.stars + " ★)");
  playVoice("need_stars");
  return false;
}

// ---------- Studio Tabs & Sub-Pills (6-Year-Old Friendly!) ----------
const SUB_CONFIG = {
  makeup: [
    { id: "lips",   label: "💋 Lips" },
    { id: "eyes",   label: "👁️ Eyes" },
    { id: "cheeks", label: "🌸 Blush" },
    { id: "extras", label: "🦋 Stickers" },
    { id: "paint",  label: "🖌️ Paint" }
  ],
  hair: [
    { id: "hstyle", label: "✂️ Cuts" },
    { id: "hcolor", label: "🎨 Color" },
    { id: "hstreak",label: "⚡ Shine" },
    { id: "eyeskin",label: "👀 Face" }
  ],
  clothes: [
    { id: "fit",    label: "👗 Dress" },
    { id: "dcol",   label: "🎨 Color" },
    { id: "pat",    label: "✨ Print" },
    { id: "shoes",  label: "👠 Shoes" }
  ],
  accs: [
    { id: "head",   label: "👑 Hats" },
    { id: "jewel",  label: "🕶 Bling" },
    { id: "flair",  label: "🦋 Magic" }
  ],
  pets: [
    { id: "pets",   label: "🐶 Pick a Pet Friend!" }
  ],
  cast: [
    { id: "stars",  label: "🌟 Stars & Walks" },
    { id: "saved",  label: "📸 My Closet" }
  ]
};

function setZoom(mode) {
  const closer = mode === "full";
  $("zoomBtn").setAttribute("aria-label", closer ? "See the face" : "See the whole look");
  setIcon($("zoomBtn"), closer ? "zoomIn" : "zoomOut");
  const vp = $("studioViewport");
  vp.classList.remove("zoom-face", "zoom-head", "zoom-full");
  vp.classList.add("zoom-" + mode);
  document.querySelectorAll("#stageSideLeft .dockPill").forEach(b => {
    b.classList.toggle("on", b.dataset.zoom === mode);
  });
}

function makeColorSwatches(items, currentVal, onPick, opts = {}) {
  const grid = document.createElement("div");
  grid.className = "swatchGrid";

  if (opts.clearable) {
    const cl = document.createElement("button");
    cl.setAttribute("aria-label", "No color");
    cl.className = "sw clear" + (!currentVal ? " picked" : "");
    cl.title = "None";
    cl.onclick = () => {
      pushUndo();
      onPick(null);
      ding(420, 0.2);
      showShadeToast("Cleared");
      renderTray();
    };
    grid.appendChild(cl);
  }

  for (const item of items) {
    const [val, name] = item;
    const sw = document.createElement("button");
    sw.setAttribute("aria-label", name);
    sw.className = "sw";
    sw.title = name;
    if (val === "auto") {
      sw.style.background = "linear-gradient(135deg,#7a4a21,#f4c95d,#ff5fa2)";
      sw.innerHTML = '<span style="font-size:11px;font-weight:900;color:#fff;text-shadow:0 1px 3px #000">Auto</span>';
    } else if (String(val).startsWith("url")) {
      sw.style.background = "conic-gradient(#ff2d95,#ff9505,#ffd60a,#57cc99,#3a86ff,#8338ec,#ff2d95)";
    } else {
      sw.style.background = val;
    }

    const locked = opts.lockGroup && isLocked(opts.lockGroup, name);
    if (locked) {
      sw.classList.add("locked");
      const b = document.createElement("div");
      b.className = "lockBadge";
      b.textContent = "🔒" + LOCKED[lockKey(opts.lockGroup, name)];
      sw.appendChild(b);
    }

    if (currentVal && currentVal[1] === name) sw.classList.add("picked");

    sw.onclick = () => {
      if (opts.lockGroup && isLocked(opts.lockGroup, name)) {
        if (!tryUnlock(sw, opts.lockGroup, name, name)) return;
      }
      if (!opts.brush) pushUndo();
      onPick(item);
      if (opts.brush) {
        grid.querySelector(".picked")?.classList.remove("picked");
        sw.classList.add("picked");
        ding(800, .1);
        return;
      }
      sparkleChime();
      spawnSparkles(opts.zone || "face", val);
      showShadeToast(name);
      renderTray();
      if (currentTab === "makeup" && ["lips","eyes","cheeks"].includes(currentSub)) showStroke(currentSub,val);
    };
    grid.appendChild(sw);
  }
  return grid;
}

function renderSubPills() {
  const subs = SUB_CONFIG[currentTab] || [];
  if (!subs.find(s => s.id === currentSub)) currentSub = subs[0].id;
  const bar = $("subPills");
  bar.hidden = subs.length <= 1;
  bar.replaceChildren();
  for (const s of subs) {
    const b = document.createElement("button");
    b.className = "subPill" + (s.id === currentSub ? " on" : "");
    const [emoji, ...words] = s.label.split(" ");
    b.innerHTML = "<span>" + emoji + "</span>" + words.join(" ");
    b.setAttribute("aria-pressed", s.id === currentSub);
    b.onclick = () => {
      currentSub = s.id;
      ding(720, 0.16);
      setBrush(s.id === "paint");
      $("trayContent").scrollTop = 0;
      if (s.id === "shoes" || s.id === "fit" || s.id === "dcol" || s.id === "pat" || s.id === "flair" || s.id === "pets") setZoom("full");
      else if (s.id === "hstyle" || s.id === "hcolor" || s.id === "hstreak" || s.id === "head") setZoom("head");
      else if (s.id === "paint" || s.id === "lips" || s.id === "eyes" || s.id === "cheeks" || s.id === "jewel" || s.id === "extras" || s.id === "eyeskin") setZoom("face");
      else setZoom("full");
      renderSubPills();
      renderTray();
      if (s.id === "paint") showStroke(brushZone);
    };
    bar.appendChild(b);
  }
}

// Model the gesture without painting over the child's work.
let demoTimer;
let demoMotion;
function stopDemo() {
  clearTimeout(demoTimer);
  demoMotion?.cancel();
  $("brushAnim").classList.remove("active");
}

function showStroke(zone, color = brushColor[0]) {
  stopDemo();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  demoTimer = setTimeout(() => {
    if (activePointerId !== null || !$("screen-studio").classList.contains("on")) return;
    const el = $("brushAnim");
    const r = $("studioCanvas").getBoundingClientRect();
    const [cx,cy,dx,dy] = {
      eyes:[304,385,45,-7], lips:[391,478,54,5], cheeks:[277,479,43,-22], face:[270,459,40,22]
    }[zone];
    el.innerHTML = applicator(zone,"airbrush",color);
    moveApplicator(el,{ clientX:r.left + cx*r.width/832, clientY:r.top + cy*r.height/1248 },{x:500});
    const dist = "translate(" + dx*r.width/832 + "px," + dy*r.height/1248 + "px)";
    demoMotion = el.animate([{opacity:0},{opacity:1,offset:.18},{transform:dist,offset:.78},{transform:dist,opacity:0}],
      {duration:900, easing:"ease-in-out"});
    demoMotion.onfinish = () => el.classList.remove("active");
  }, 260);
}

function setBrush(enabled) {
  stopDemo();
  fingerPaintOn = enabled;
  activeStamp = null;
  $("studioCanvas").classList.remove("stampCursor");
  $("studioCanvas").classList.toggle("paintCursor", enabled);
  $("brushAnim").classList.remove("active");
  if (enabled) setZoom("face");
}

function renderBrush(tray) {
  const activate = () => { setBrush(true); ding(780,.12); renderTray(); };
  const palette = id => id === "cheeks" ? COLORS.blush : id === "lips" ? COLORS.lips : COLORS.shadow;
  choiceRow(tray, [["eyes","👁 Eyes"],["lips","💄 Lips"],["cheeks","🌸 Blush"],["face","🎨 Art"]],
    fingerPaintOn ? brushZone : null, id => {
      brushZone = id;
      brushColor = palette(id)[{eyes:8,lips:6,cheeks:3,face:12}[id]];
      if (brushTool === "eraser") brushTool = "airbrush";
      activate();
      showStroke(brushZone);
    }, "Paint area");
  const grid = makeColorSwatches(palette(brushZone), brushColor, shade => {
    brushColor = shade;
    if (brushTool === "eraser" || brushTool === "rainbow") {
      brushTool = "airbrush";
      renderTray();
    }
    setBrush(true);
  }, {brush: true});
  grid.classList.add("brushPalette");
  tray.append(grid);
  choiceRow(tray, [["airbrush","Soft"],["glitter","✨ Glitter"],["rainbow","🌈 Rainbow"],["eraser","Eraser"]],
    brushTool, id => { brushTool = id; activate(); }, "Brush finish");
  const tools = document.createElement("div");
  tools.className = "brushUtilities";
  choiceRow(tools, [[14,"S"],[28,"M"],[44,"L"]], brushSize, n => {
    brushSize = n; activate();
  }, "Brush size");
  const pair = brushZone === "eyes" || brushZone === "cheeks";
  const mirror = document.createElement("button");
  mirror.className = "miniPill" + (mirrorBrush ? " on" : "");
  mirror.textContent = mirrorBrush ? "✓ Both sides" : "One side";
  mirror.setAttribute("aria-pressed", mirrorBrush);
  mirror.onclick = () => { mirrorBrush = !mirrorBrush; activate(); };
  if (pair) tools.append(mirror);
  const wipe = document.createElement("button");
  wipe.className = "miniPill";
  wipe.textContent = "Wipe";
  wipe.title = "Remove brush strokes";
  wipe.disabled = !hasFingerPaint();
  wipe.onclick = () => {
    pushUndo();
    clearFingerPaint();
    zoey.paintedLips = false;
    refreshZoey();
    renderTray();
  };
  tools.append(wipe);
  tray.append(tools);
  const hint = document.createElement("p");
  hint.className = "brushExamples";
  hint.textContent = !fingerPaintOn ? "Pick a brush or color to start." : {
    eyes: "Brush above the eyes.",
    lips: "Paint the smile.",
    cheeks: "Brush the cheeks.",
    face: "Draw on the face."
  }[brushZone];
  tray.prepend(hint);
}

function renderTray() {
  const outer = $("trayContent");
  const oldScroll = outer.querySelector(".brushPalette")?.scrollLeft || 0;
  outer.replaceChildren();

  renderSubSection(outer, currentTab, currentSub);
  // Keep the colors in easy reach. Finishes and detail tools follow them.
  if (currentTab === "makeup" && ["lips","eyes","cheeks"].includes(currentSub)) {
    const colors = outer.querySelectorAll(".swatchGrid");
    outer.prepend(currentSub === "eyes" ? colors[colors.length-1] : colors[0]);
  }
  outer.querySelectorAll(".picCard,.itemCard,.starCard,.sw,.miniPill").forEach(el => {
    if (!el.hasAttribute("aria-pressed") && !el.hasAttribute("aria-haspopup") && !el.classList.contains("miniPill")) {
      el.setAttribute("aria-pressed", el.classList.contains("picked"));
    }
  });
  updateTrayArrow();
  const palette = outer.querySelector(".brushPalette");
  if (palette) {
    palette.scrollLeft = oldScroll;
    const active = palette.querySelector(".picked");
    if (active && palette.scrollWidth > palette.clientWidth) {
      const bounds = palette.getBoundingClientRect();
      const swatch = active.getBoundingClientRect();
      if (swatch.left < bounds.left + 4 || swatch.right > bounds.right - 4) {
        palette.scrollLeft += swatch.left + swatch.width / 2 - bounds.left - bounds.width / 2;
      }
    }
  }
}

function renderSubSection(tray, tab, subId) {
  // ===== MAKEUP =====
  if (tab === "makeup") {
    if (subId === "paint") {
      renderBrush(tray);
    }

    else if (subId === "lips") {
      // Finish & Intensity bar
      const strip = document.createElement("div");
      strip.className = "controlStrip";
      strip.innerHTML = `<span class="stripLabel">Finish</span>`;
      for (const [fid, flabel] of [["matte", "Matte"], ["gloss", "Juicy Gloss"], ["shimmer", "✨ Glitter"]]) {
        const p = document.createElement("button");
        p.className = "miniPill" + (zoey.lipFinish === fid ? " on" : "");
        p.textContent = flabel;
        p.onclick = () => {
          pushUndo(); zoey.lipFinish = fid; refreshZoey();
          sparkleChime(); spawnSparkles("lips", zoey.lips && zoey.lips[0]); renderTray();
        };
        strip.appendChild(p);
      }
      const rw = document.createElement("label");
      rw.className = "rangeWrap";
      rw.innerHTML = `<span>Strength</span><input type="range" min="0.35" max="1" step="0.05" value="${zoey.lipIntensity}">`;
      rw.querySelector("input").onpointerdown = pushUndo;
      rw.querySelector("input").oninput = e => {
        zoey.lipIntensity = parseFloat(e.target.value);
        refreshZoey();
      };
      strip.appendChild(rw);
      tray.appendChild(strip);

      tray.appendChild(makeColorSwatches(COLORS.lips, zoey.lips, val => {
        zoey.lips = val; refreshZoey();
      }, { clearable: true, zone: "lips" }));
    }

    else if (subId === "eyes") {
      // Eyeshadow Shimmer + Liner Style + Lash Style controls
      const strip1 = document.createElement("div");
      strip1.className = "controlStrip";
      strip1.innerHTML = `<span class="stripLabel">Eyeliner</span>`;
      for (const [lid, llabel] of [["none", "None"], ["classic", "Soft"], ["cat", "Cat-Eye"], ["double", "Graphic"]]) {
        const p = document.createElement("button");
        p.className = "miniPill" + ((zoey.linerStyle || "none") === lid ? " on" : "");
        p.textContent = llabel;
        p.onclick = () => {
          pushUndo(); zoey.linerStyle = lid; refreshZoey();
          sparkleChime(); spawnSparkles("eyes", zoey.linerCol && zoey.linerCol[0]); renderTray();
        };
        strip1.appendChild(p);
      }
      const shimBtn = document.createElement("button");
      shimBtn.className = "miniPill" + (zoey.shadowShimmer ? " on" : "");
      shimBtn.textContent = "✨ Shimmer Lid";
      shimBtn.onclick = () => { pushUndo(); zoey.shadowShimmer = !zoey.shadowShimmer; refreshZoey(); ding(950, 0.2); renderTray(); };
      strip1.appendChild(shimBtn);
      tray.appendChild(strip1);

      const strip2 = document.createElement("div");
      strip2.className = "controlStrip";
      strip2.innerHTML = `<span class="stripLabel">Lashes</span>`;
      for (const [id, lbl] of [["natural", "Natural"], ["wispy", "Wispy"], ["doll", "Superstar Doll"]]) {
        const p = document.createElement("button");
        p.className = "miniPill" + ((zoey.lashStyle || "natural") === id ? " on" : "");
        p.textContent = lbl;
        p.onclick = () => {
          pushUndo(); zoey.lashStyle = id; refreshZoey();
          sparkleChime(); spawnSparkles("eyes", "#ff5fa2"); renderTray();
        };
        strip2.appendChild(p);
      }
      tray.appendChild(strip2);

      // Liner Color Row when liner is active
      if (zoey.linerStyle && zoey.linerStyle !== "none") {
        const lLabel = document.createElement("div");
        lLabel.className = "stripLabel";
        lLabel.textContent = "Liner Color";
        tray.appendChild(lLabel);
        tray.appendChild(makeColorSwatches(COLORS.liner, zoey.linerCol, val => {
          zoey.linerCol = val; refreshZoey();
        }, { zone: "eyes" }));
      }

      tray.appendChild(makeColorSwatches(COLORS.shadow, zoey.shadow, val => {
        zoey.shadow = val; refreshZoey();
      }, { clearable: true, zone: "eyes" }));
    }

    else if (subId === "cheeks") {
      const strip = document.createElement("div");
      strip.className = "controlStrip";
      const hlBtn = document.createElement("button");
      hlBtn.className = "miniPill" + (zoey.highlighter ? " on" : "");
      hlBtn.textContent = "✨ Glow";
      hlBtn.onclick = () => {
        pushUndo(); zoey.highlighter = !zoey.highlighter; refreshZoey();
        sparkleChime(); spawnSparkles("cheeks", "#fff3b0"); renderTray();
      };
      strip.appendChild(hlBtn);

      const rw = document.createElement("label");
      rw.className = "rangeWrap";
      rw.innerHTML = `<span>Blush Glow</span><input type="range" min="0.3" max="1" step="0.05" value="${zoey.blushIntensity}">`;
      rw.querySelector("input").onpointerdown = pushUndo;
      rw.querySelector("input").oninput = e => {
        zoey.blushIntensity = parseFloat(e.target.value);
        refreshZoey();
      };
      strip.appendChild(rw);
      tray.appendChild(strip);

      tray.appendChild(makeColorSwatches(COLORS.blush, zoey.blush, val => {
        zoey.blush = val; refreshZoey();
      }, { clearable: true, zone: "cheeks" }));

      const brLabel = document.createElement("div");
      brLabel.className = "stripLabel";
      brLabel.textContent = "Eyebrow Tint";
      tray.appendChild(brLabel);
      tray.appendChild(makeColorSwatches(COLORS.brows, zoey.brows, val => {
        zoey.brows = val; refreshZoey();
      }, { zone: "eyes" }));
    }

    else if (subId === "extras") {
      const extras = [
        ["glit", "✨", "Glitter Dust"],
        ["frk", "🤎", "Cute Freckles"],
        ["gem", "💎", "Face Crystals"],
        ["hearts", "💖", "Heart Cheeks"],
        ["stickers", "⭐", "Star Stickers"],
        ["butterflyCheek", "🦋", "Butterfly Stamp"],
        ["undereyeGlam", "🌈", "Under-Eye Glam"]
      ];
      const grid = document.createElement("div");
      grid.className = "cardGrid";
      for (const [key, emoji, label] of extras) {
        const b = document.createElement("button");
        b.className = "itemCard" + (zoey[key] ? " picked" : "");
        b.innerHTML = `<span class="itemEmoji">${emoji}</span>${label}`;
        b.onclick = () => {
          pushUndo(); zoey[key] = !zoey[key]; refreshZoey();
          sparkleChime(); spawnSparkles("face", "#ffd60a"); showShadeToast(label); renderTray();
        };
        grid.appendChild(b);
      }
      tray.appendChild(grid);

      const nLabel = document.createElement("div");
      nLabel.className = "stripLabel";
      nLabel.textContent = "Pick a stamp. Tap the face!";
      tray.appendChild(nLabel);

      const stStrip = document.createElement("div");
      stStrip.className = "controlStrip";
      for (const [val, lbl] of [[null, "Off"], ["💖", "💖"], ["⭐", "⭐"], ["🦋", "🦋"], ["🌸", "🌸"], ["💎", "💎"], ["🌈", "🌈"]]) {
        const p = document.createElement("button");
        p.className = "miniPill" + (activeStamp === val ? " on" : "");
        p.textContent = lbl;
        p.onclick = () => {
          setBrush(false);
          activeStamp = val;
          $("studioCanvas").classList.toggle("stampCursor", !!val);
          ding(val ? 960 : 460, 0.16);
          if (val) showShadeToast("Tap anywhere on " + curChar().name + " to stamp " + val + "!");
          renderTray();
        };
        stStrip.appendChild(p);
      }
      if (zoey.customStamps && zoey.customStamps.length) {
        const clrSt = document.createElement("button");
        clrSt.className = "miniPill";
        clrSt.textContent = "✕ Clear Stamps";
        clrSt.onclick = () => {
          pushUndo(); zoey.customStamps = []; refreshZoey(); ding(420, 0.16); renderTray();
        };
        stStrip.appendChild(clrSt);
      }
      tray.appendChild(stStrip);

      const nailLabel = document.createElement("div");
      nailLabel.className = "stripLabel";
      nailLabel.textContent = "Nails";
      tray.appendChild(nailLabel);
      tray.appendChild(makeColorSwatches(COLORS.nails, zoey.nails, val => {
        zoey.nails = val; setZoom("full"); refreshZoey();
      }, { clearable: true, zone: "outfit" }));
    }
  }

  // ===== HAIR =====
  else if (tab === "hair") {
    if (subId === "hstyle") {
      // Visual Haircut Picture Cards with Ponytail right at #2 so a 6-year-old spots it instantly!
      const styles = [
        ["long", "Long Waves"], ["pony", "Ponytail"], ["pigtails", "Pigtails"], ["bun", "Princess Bun"],
        ["curly", "Bouncy Curls"], ["braid", "Side Braid"], ["bob", "Chic Bob"], ["spacebuns", "Space Buns"]
      ];
      const grid = document.createElement("div");
      grid.className = "cardGrid";
      for (const [id, lbl] of styles) {
        const b = pictureChoice(lbl, { ...zoey, hair: id }, "hair", zoey.hair === id);
        b.onclick = () => {
          pushUndo(); zoey.hair = id; setZoom("head"); refreshZoey();
          joltStudioPhysics(10, -7);
          sparkleChime(); spawnSparkles("hair", zoey.hairc && zoey.hairc[0]); showShadeToast(lbl); renderTray();
        };
        grid.appendChild(b);
      }
      tray.appendChild(grid);
    } else if (subId === "hcolor") {
      tray.appendChild(makeColorSwatches(HAIRCOL, zoey.hairc, val => {
        zoey.hairc = val; refreshZoey();
      }, { lockGroup: "hairc", zone: "hair" }));
    } else if (subId === "hstreak") {
      const strip = document.createElement("div");
      strip.className = "controlStrip";
      const tgl = document.createElement("button");
      tgl.className = "miniPill" + (zoey.streak ? " on" : "");
      tgl.textContent = zoey.streak ? "⚡ Highlights: ON" : "Highlights: OFF";
      tgl.onclick = () => {
        pushUndo(); zoey.streak = !zoey.streak; refreshZoey();
        sparkleChime(); spawnSparkles("hair", "#ffe0a3"); renderTray();
      };
      strip.appendChild(tgl);
      tray.appendChild(strip);

      tray.appendChild(makeColorSwatches(STREAKCOL, zoey.streakc, val => {
        zoey.streak = true;
        zoey.streakc = val;
        refreshZoey();
      }, { zone: "hair" }));
    } else if (subId === "eyeskin") {
      const eLabel = document.createElement("div");
      eLabel.className = "stripLabel";
      eLabel.textContent = "Eye Color";
      tray.appendChild(eLabel);
      tray.appendChild(makeColorSwatches(EYECOL, zoey.iris, val => {
        zoey.iris = val; setZoom("face"); refreshZoey();
      }, { zone: "eyes" }));

      const sLabel = document.createElement("div");
      sLabel.className = "stripLabel";
      sLabel.textContent = "Skin Tone";
      tray.appendChild(sLabel);
      tray.appendChild(makeColorSwatches(SKINCOL, zoey.skin, val => {
        zoey.skin = val; refreshZoey();
      }, { zone: "face" }));
    }
  }

  // ===== OUTFITS =====
  else if (tab === "clothes") {
    if (subId === "fit") {
      const fits = [
        ["aline", "👗", "A-Line Dress"], ["gown", "👑", "Princess Gown"], ["party", "🎉", "Party Dress"],
        ["twopiece", "👚", "Two-Piece"], ["tutu", "🩰", "Ballet Tutu"], ["mermaid", "🧜‍♀️", "Mermaid Gown"],
        ["hoodie", "🧥", "Cozy Hoodie"], ["sundress", "🌻", "Sundress"], ["onesie", "🧸", "Cute Onesie"],
        ["cape", "🦸‍♀️", "Superstar Cape"]
      ];
      const grid = document.createElement("div");
      grid.className = "cardGrid";
      // Put the sketchbook where a child looks for outfits.
      const create = document.createElement("button");
      create.id = "drawOutfitBtn";
      create.className = "picCard";
      create.setAttribute("aria-haspopup", "dialog");
      create.innerHTML = '<span class="picThumb"><span></span></span><span class="picLbl">Draw yours!</span>';
      setIcon(create.querySelector(".picThumb span"), "draw");
      create.onclick = () => $("sketchBtn").click();
      grid.append(create);
      for (const [id, em, lbl] of fits) {
        const b = pictureChoice(lbl, { ...zoey, style: id }, "dress", zoey.style === id);
        b.onclick = () => {
          pushUndo(); zoey.style = id; refreshZoey();
          joltStudioPhysics(9, -6);
          sparkleChime(); spawnSparkles("outfit", zoey.dress && zoey.dress[0]); showShadeToast(lbl); renderTray();
        };
        grid.appendChild(b);
      }
      tray.appendChild(grid);
    } else if (subId === "dcol") {
      const strip = document.createElement("div");
      strip.className = "controlStrip";
      const shBtn = document.createElement("button");
      shBtn.className = "miniPill" + (zoey.dressShimmer ? " on" : "");
      shBtn.textContent = "✨ Glitter";
      shBtn.onclick = () => { pushUndo(); zoey.dressShimmer = !zoey.dressShimmer; refreshZoey(); sparkleChime(); renderTray(); };
      strip.appendChild(shBtn);
      tray.appendChild(strip);

      tray.appendChild(makeColorSwatches(DRESSCOL, zoey.dress, val => {
        zoey.dress = val; refreshZoey();
      }, { zone: "outfit" }));
    } else if (subId === "pat") {
      const grid = document.createElement("div");
      grid.className = "cardGrid";

      const sketchBtn = document.createElement("button");
      sketchBtn.className = "itemCard" + (zoey.sketch ? " picked" : "");
      sketchBtn.textContent = "🎨 Sketchbook";
      sketchBtn.onclick = $("sketchBtn").onclick;
      grid.append(sketchBtn);
      const noneBtn = document.createElement("button");
      noneBtn.className = "itemCard" + (!zoey.pat ? " picked" : "");
      noneBtn.innerHTML = `<span class="itemEmoji">🚫</span>Solid Color`;
      noneBtn.onclick = () => { pushUndo(); zoey.sketch = null; zoey.pat = null; refreshZoey(); ding(460, 0.2); renderTray(); };
      grid.appendChild(noneBtn);

      for (const [pid, plabel, bg] of PATTERNS) {
        const locked = isLocked("pat", pid);
        const b = document.createElement("button");
        b.className = "itemCard" + (zoey.pat && zoey.pat[0] === pid ? " picked" : "") + (locked ? " locked" : "");
        b.innerHTML = `<span style="width:20px;height:20px;border-radius:50%;background:${bg};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.25);display:inline-block"></span>${plabel}`;
        if (locked) b.innerHTML += `<span class="lockBadge">🔒${LOCKED[lockKey("pat", pid)]}</span>`;
        b.onclick = () => {
          if (isLocked("pat", pid)) {
            if (!tryUnlock(b, "pat", pid, plabel)) return;
          }
          pushUndo(); zoey.sketch = null; zoey.pat = [pid, plabel]; refreshZoey();
          sparkleChime(); spawnSparkles("outfit", "#ffd60a"); showShadeToast(plabel); renderTray();
        };
        grid.appendChild(b);
      }
      tray.appendChild(grid);
    } else if (subId === "shoes") {
      const shoes = [
        ["flats", "🥿", "Flats"], ["slides", "🩴", "Slides"], ["sneakers", "👟", "Sneakers"],
        ["heels", "👠", "High Heels"], ["boots", "👢", "Boots"], ["rainboots", "🥾", "Rain Boots"],
        ["ballet", "🩰", "Ballet"]
      ];
      const grid = document.createElement("div");
      grid.className = "cardGrid";
      for (const [id, em, lbl] of shoes) {
        const b = pictureChoice(lbl, { ...zoey, shoe: id }, "shoe", zoey.shoe === id);
        b.onclick = () => {
          pushUndo(); zoey.shoe = id; refreshZoey();
          sparkleChime(); spawnSparkles("shoes", zoey.shoec && zoey.shoec[0]); showShadeToast(lbl); renderTray();
        };
        grid.appendChild(b);
      }
      tray.appendChild(grid);

      const cLabel = document.createElement("div");
      cLabel.className = "stripLabel";
      cLabel.textContent = "Shoe color";
      tray.appendChild(cLabel);
      tray.appendChild(makeColorSwatches(SHOECOL, zoey.shoec, val => {
        zoey.shoec = val; refreshZoey();
      }, { zone: "shoes" }));
    }
  }

  // ===== ACCESSORIES (19 Multi-Select Items!) =====
  else if (tab === "accs") {
    const emojis = {
      tiara: "👸", crown: "👑", bow: "🎀", headband: "🤍", hat: "👒", flower: "🌺", bunny: "🐰", catears: "🐱",
      sunglasses: "🕶", heartsunglasses: "😍", starglasses: "🤩", earrings: "💍", necklace: "📿", scarf: "🧣", boa: "🦩",
      wings: "🧚‍♀️", butterflies: "🦋", wand: "🪄", purse: "👜"
    };
    if (zoey.accs.length) {
      const strip = document.createElement("div");
      strip.className = "controlStrip";
      const clr = document.createElement("button");
      clr.className = "miniPill";
      clr.textContent = "✕ Take off extras";
      clr.onclick = () => { pushUndo(); zoey.accs = []; refreshZoey(); ding(420, 0.2); renderTray(); };
      strip.appendChild(clr);
      tray.appendChild(strip);
    }

    const grid = document.createElement("div");
    grid.className = "cardGrid";
    for (const acc of ACC_LIST.filter(a => a.cat === subId)) {
      const locked = isLocked("acc", acc.id);
      const on = zoey.accs.includes(acc.id);
      const b = document.createElement("button");
      b.className = "itemCard" + (on ? " picked" : "") + (locked ? " locked" : "");
      b.innerHTML = `<span class="itemEmoji">${emojis[acc.id] || "✨"}</span>${acc.name}`;
      if (locked) b.innerHTML += `<span class="lockBadge">🔒${LOCKED[lockKey("acc", acc.id)]}</span>`;
      b.onclick = () => {
        if (isLocked("acc", acc.id)) {
          if (!tryUnlock(b, "acc", acc.id, acc.name)) return;
        }
        pushUndo();
        const idx = zoey.accs.indexOf(acc.id);
        if (idx >= 0) { zoey.accs.splice(idx, 1); ding(440, 0.18); }
        else { zoey.accs.push(acc.id); sparkleChime(); spawnSparkles(subId === "flair" ? "outfit" : "head", "#ffd60a"); showShadeToast(acc.name); }
        refreshZoey();
        renderTray();
      };
      grid.appendChild(b);
    }
    tray.appendChild(grid);
  }

  // ===== DEDICATED PETS TAB (1-Tap Visual Pet Picture Cards!) =====
  else if (tab === "pets") {
    const grid = document.createElement("div");
    grid.className = "cardGrid";
    for (const pet of [...PETS.slice(1), PETS[0]]) {
      const b = document.createElement("button");
      b.className = "picCard" + ((zoey.pet || "none") === pet.id ? " picked" : "");
      if (pet.id === "none") {
        b.innerHTML = `<div class="picThumb" style="font-size:28px">🚫</div><span class="picLbl">No Pet</span>`;
      } else {
        b.innerHTML = `<div class="picThumb petThumb"><canvas width="180" height="180"></canvas></div><span class="picLbl">${pet.name}</span>`;
        const pc = b.querySelector("canvas");
        const pctx = pc.getContext("2d");
        pctx.save();
        pctx.translate(-628, -915);
        drawPet(pctx, pet.id, 0);
        pctx.restore();
      }
      b.onclick = () => {
        pushUndo(); zoey.pet = pet.id; setZoom("full"); refreshZoey();
        if (pet.id !== "none") petChirp();
        else ding(440, 0.16);
        spawnSparkles("shoes", "#ffd60a");
        showShadeToast(pet.name);
        renderTray();
      };
      grid.appendChild(b);
    }
    tray.appendChild(grid);
  }

  // ===== STARS, EXPRESSIONS & CLOSET =====
  else if (tab === "cast") {
    if (subId === "stars") {
      const walkTitle = document.createElement("div");
      walkTitle.className = "stripLabel";
      walkTitle.textContent = "Runway walk";
      tray.append(walkTitle);
      const buttons = choiceRow(tray, Object.entries(walks).map(([key, style]) => [key,style.label]),
        zoey.walk, walk => {
          if (zoey.walk === walk) return;
          pushUndo();
          zoey.walk = walk;
          saveState();
          setZoom("full");
          showShadeToast(walks[walk].label);
          respond(walk === "glide" ? "smile" : walk === "strut" ? "wink" : "grin");
          sparkleChime();
          renderTray();
        }, "Runway walk");
      buttons.id = "walkStyles";

      const cLabel = document.createElement("div");
      cLabel.className = "stripLabel";
      cLabel.textContent = "Choose a star";
      tray.appendChild(cLabel);

      const grid = document.createElement("div");
      grid.className = "cardGrid";
      for (const ch of CHARACTERS) {
        const card = document.createElement("button");
        card.className = "starCard" + (S.charId === ch.id ? " picked" : "");
        card.innerHTML = `<div class="charChipAvatar"><canvas width="832" height="1248"></canvas></div><span class="starName">${ch.emoji} ${ch.name}</span><span class="starSub">${ch.title}</span>`;
        if (isDollReady()) {
          preview(card.querySelector("canvas"), loadCharLook(ch.id),"face",ch.id === S.charId);
        }
        card.onclick = () => selectCharacter(ch.id, true);
        grid.appendChild(card);
      }
      tray.appendChild(grid);

      // Facial Expression Picker
      const eStrip = document.createElement("div");
      eStrip.className = "controlStrip";
      eStrip.innerHTML = `<span class="stripLabel">Face Mood</span>`;
      for (const ex of EXPRESSIONS) {
        const p = document.createElement("button");
        p.className = "miniPill" + ((zoey.expression || "smile") === ex.id ? " on" : "");
        p.textContent = ex.label;
        p.onclick = () => {
          respond(null);
          pushUndo(); zoey.expression = ex.id; setZoom("face"); refreshZoey();
          sparkleChime(); spawnSparkles("face", "#ffd60a"); showShadeToast(ex.label); renderTray();
        };
        eStrip.appendChild(p);
      }
      tray.appendChild(eStrip);

      // Eye Sparkle Style Picker
      const yStrip = document.createElement("div");
      yStrip.className = "controlStrip";
      yStrip.innerHTML = `<span class="stripLabel">Eye Style</span>`;
      for (const [id, lbl] of [["classic", "Classic"], ["sparkle", "✨ Glossy"], ["starry", "⭐ Anime Star"]]) {
        const p = document.createElement("button");
        p.className = "miniPill" + ((zoey.eyeStyle || "classic") === id ? " on" : "");
        p.textContent = lbl;
        p.onclick = () => {
          pushUndo(); zoey.eyeStyle = id; setZoom("face"); refreshZoey();
          sparkleChime(); spawnSparkles("eyes", "#ffffff"); renderTray();
        };
        yStrip.appendChild(p);
      }
      tray.appendChild(yStrip);
    } else if (subId === "saved") {
      const strip = document.createElement("div");
      strip.className = "controlStrip";
      const saveBtn = document.createElement("button");
      saveBtn.className = "miniPill on";
      saveBtn.textContent = "📸 Save my look";
      saveBtn.onclick = () => {
        const snap = document.createElement("canvas");
        snap.width = 166;
        snap.height = 250;
        const full = document.createElement("canvas");
        compositeDoll(full, zoey, 0);
        snap.getContext("2d").drawImage(full, 0, 0, 166, 250);
        const thumb = snap.toDataURL("image/png");
        S.lookbook = S.lookbook || [];
        S.lookbook.unshift({
          id: Date.now(),
          name: (theme ? theme.name : "Superstar") + " #" + (S.lookbook.length + 1),
          look: {...clone(zoey),fingerPaintData:serializeFingerPaint()},
          thumb
        });
        if (S.lookbook.length > 12) S.lookbook.pop();
        saveState();
        fanfare();
        showShadeToast("Saved to Closet!");
        renderTray();
      };
      strip.appendChild(saveBtn);
      tray.appendChild(strip);

      const grid = document.createElement("div");
      grid.className = "cardGrid";
      const list = S.lookbook || [];
      if (!list.length) {
        const empty = document.createElement("div");
        empty.style.cssText = "font-size:14px;color:#8338ec;padding:8px;";
        empty.textContent = "Save a look to wear it again!";
        grid.appendChild(empty);
      } else {
        for (const item of list) {
          const card = document.createElement("div");
          card.className = "lookCard";
          card.innerHTML = `<img src="${item.thumb}" alt=""><span>${item.name}</span><button class="lookDel" title="Delete">×</button>`;
          card.onclick = async e => {
            if (e.target.classList.contains("lookDel")) {
              confirmChoice("Take this look out?", item.name, "Remove", () => {
                S.lookbook = S.lookbook.filter(x => x.id !== item.id);
                saveState();
                renderTray();
              });
              return;
            }
            pushUndo();
            Object.assign(zoey,clone(DEF_LOOK),clone(item.look));
            await restoreFingerPaint(item.look.fingerPaintData || null);
            refreshZoey();
            sparkleChime();
            showShadeToast("Loaded " + item.name);
          };
          grid.appendChild(card);
        }
      }
      tray.appendChild(grid);
    }
  }
}

// ---------- HUD & Theme Round ----------
function refreshHud() {
  const v = curVenue();
  $("chipRank").textContent = "★ " + (S.legend ? "LEGEND" : v.rank);
  $("chipStars").textContent = "⭐ " + S.stars + " stars";
  $("chipTroph").textContent = "🏆 " + S.trophies.length + " trophies";
  $("venueLine").textContent = S.legend
    ? "You conquered the fashion world!"
    : "Next show: " + v.name + " (" + S.wins + "/" + v.need + " wins)";
}

function startRound(withWelcome = false, fromBook = false) {
  challenge = true;
  refreshHud();
  $("themeEnter").hidden = !fromBook && !zoey.sketch;
  const pool = THEMES.filter(t => t.id !== S.lastTheme);
  theme = rand(pool);
  S.lastTheme = theme.id;
  saveState();

  $("themeIcon").style.background = theme.bg;
  $("themeIcon").innerHTML = `<svg viewBox="0 0 24 24">${theme.icon}</svg>`;
  $("themeName").textContent = theme.name;
  $("themeLine").textContent = theme.line;
  $("themeDots").replaceChildren();

  const hexOf = {};
  DRESSCOL.concat(COLORS.shadow, COLORS.blush).forEach(c => { if (!hexOf[c[1]]) hexOf[c[1]] = c[0]; });
  theme.cols.slice(0, 5).forEach(n => {
    const d = document.createElement("div");
    d.className = "dot";
    d.style.background = hexOf[n] || "#ff5fa2";
    $("themeDots").appendChild(d);
  });

  $("pillDot").style.background = theme.bg;
  $("pillName").textContent = theme.name;
  showScreen("screen-theme");
  if (withWelcome) {
    playVoiceSeq(["welcome_title", "theme_" + theme.id]);
  } else {
    playVoice("theme_" + theme.id);
  }
}

function themeMatches(L) {
  const hits = [];
  if (L.dress && theme.cols.includes(L.dress[1])) hits.push("That " + L.dress[1] + " outfit is SO " + theme.name + "!");
  if (L.pat && theme.pats.includes(L.pat[0])) hits.push("The " + L.pat[1] + " fabric is PERFECT for " + theme.name + "!");
  if (theme.fits.includes(L.style)) hits.push("A " + FITN[L.style] + "! Exactly right for " + theme.name + "!");
  if (theme.shoes.includes(L.shoe)) hits.push("Those " + SHOEN[L.shoe] + " are just right for " + theme.name + "!");
  (L.accs || []).forEach(a => {
    if (theme.accs.includes(a)) {
      const n = ACCN[a];
      const verb = n.endsWith("s") ? "are SO " : "is SO ";
      hits.push("The " + n + " " + verb + theme.name + "!");
    }
  });
  if (L.hairc && theme.cols.includes(L.hairc[1])) hits.push("Even the " + L.hairc[1] + " hair matches " + theme.name + "!");
  return hits.slice(0, 4);
}

function cpuStyle() {
  const v = curVenue();
  rival = RIVALS[rand(v.rivals)];
  const silly = Math.random() < rival.silly;
  cpu = Object.assign(clone(DEF_LOOK), {
    walk: ["groove", "strut", "bounce", "glide"][RIVALS.indexOf(rival) % 4],
    skin: [rival.skin, ""], iris: [rival.iris, ""], hair: rival.hair, hairc: rival.hairc, streak: false,
    lips: rand(COLORS.lips), lipFinish: "gloss", shadow: rand(COLORS.shadow), blush: rand(COLORS.blush),
    linerStyle: Math.random() < 0.4 ? "cat" : "none", lashStyle: Math.random() < 0.4 ? "wispy" : "natural",
    style: rival.style, pat: Math.random() < 0.45 ? [rand(PATTERNS)[0], ""] : null,
    dress: rival.dress, shoe: rival.shoe, shoec: rand(SHOECOL), accs: [], silly
  });
  if (silly) {
    cpu.lips = [["#57cc99", "mint"], ["#3a86ff", "blue"], ["#ffb703", "gold"]][ri(0, 2)];
    cpu.accs = [rand(["hat", "sunglasses", "bow", "starglasses"])];
  } else {
    if (Math.random() < 0.5) {
      const found = DRESSCOL.find(c => c[1] === theme.cols[0]);
      if (found) cpu.dress = found;
    }
    if (Math.random() < 0.4 && theme.fits.length) cpu.style = theme.fits[0];
    cpu.accs = [rand(["", "tiara", "bow", "earrings", "necklace", "purse"])].filter(Boolean);
  }
}

function renderTitleChars() {
  const strip = $("titleCharStrip");
  if (!strip) return;
  strip.replaceChildren();
  compositeDoll($("titleArt"), zoey);
  $("titleArtWrap").setAttribute("aria-label", "Dress up " + curChar().name);
  for (const ch of CHARACTERS) {
    const btn = document.createElement("button");
    btn.className = "charChip" + (S.charId === ch.id ? " on" : "");
    btn.innerHTML = `<div class="charChipAvatar"><canvas width="832" height="1248"></canvas></div><span>${ch.name}</span>`;
    btn.setAttribute("aria-pressed", ch.id === S.charId);
    if (isDollReady()) {
      preview(btn.querySelector("canvas"), loadCharLook(ch.id), "face", ch.id === S.charId);
    }
    btn.onclick = () => {
      unlockAudio();
      selectCharacter(ch.id, true);
    };
    strip.appendChild(btn);
  }
}

function setHype(val) {
  runwayHype = Math.max(0, Math.min(100, val));
  const fill = $("hypeFill");
  if (fill) fill.style.width = runwayHype + "%";
  const txt = $("hypeText");
  if (txt) {
    const bonus = Math.floor(runwayHype / 34);
    txt.textContent = bonus > 0 ? `🔥 HYPE +${bonus}★` : "🔥 CROWD HYPE";
  }
}

// ---------- Floating Tap-to-Pop Runway Stars Mini-Game ----------
function stopStarPoppers() {
  if (starSpawnTimer) { clearInterval(starSpawnTimer); starSpawnTimer = null; }
  const layer = $("starPopLayer");
  if (layer) layer.replaceChildren();
}

function startStarPoppers() {
  stopStarPoppers();
  poppedStarsCount = 0;
  const pill = $("popScorePill");
  if (pill) pill.textContent = "⭐ +0";

  const icons = ["⭐", "💖", "💎", "🌟", "✨"];
  const spawnOne = () => {
    if (!$("screen-runway").classList.contains("on")) { stopStarPoppers(); return; }
    if (runway3d.paused) return;
    const layer = $("starPopLayer");
    if (!layer) return;
    const el = document.createElement("div");
    el.className = "popStar";
    el.textContent = rand(icons);
    // Keep stars mostly flanking left/right so they don't cover her face
    const onLeft = Math.random() < 0.5;
    el.style[onLeft ? "left" : "right"] = (1 + Math.random()*5) + "%";
    el.style.top = (36 + Math.random() * 38) + "%";
    el.onpointerdown = e => {
      e.stopPropagation();
      if (el.classList.contains("popped")) return;
      el.classList.add("popped");
      poppedStarsCount++;
      S.stars += 1;
      saveState();
      refreshHud();
      popNote(poppedStarsCount);
      runway3d.cheer(onLeft ? -1 : 1);
      setHype(runwayHype + 14);
      if (pill) pill.textContent = "⭐ +" + poppedStarsCount;
      setTimeout(() => el.remove(), 360);
    };
    layer.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.remove(); }, 3900);
  };

  setTimeout(spawnOne, 500);
  starSpawnTimer = setInterval(spawnOne, 950);
}

const RIVAL_VO_IDS = ["sally", "bella", "tessa", "nina", "gwen", "cocochic", "ruby", "mystique"];
let resultsRunId = 0;

// ---------- 3D Three.js Runway Flow ----------
async function startRunwayShow() {
  runwayAbort = false;
  resultsRunId++;
  const v = curVenue();
  const ch = curChar();
  const starName = ch.name;
  $("skipRunwayBtn").textContent = challenge ? "★ Judges" : "★ Finish";
  $("rwLoopBtn").hidden = !challenge;
  $("screen-runway").classList.toggle("solo", !challenge);
  if (!challenge) {
    setHype(15);
    showScreen("screen-runway");
    $("venueName").textContent = v.name.toUpperCase();
    $("walkerName").textContent = starName;
    runway3d.buildVenue(v.id);
    startStarPoppers();
    playVoice("here_comes_" + ch.id);
    startRunwayMusic();
    runway3d.startLoopWalk(zoey);
    return;
  }
  cpuStyle();
  const rIdx = Math.max(0, RIVALS.indexOf(rival));
  const rivalVo = "rival_" + (RIVAL_VO_IDS[rIdx] || "sally");
  prefetchVoice("go_" + ch.id);
  prefetchVoice(rivalVo);
  prefetchVoice("judges_ask_" + ch.id);

  setHype(15);
  showScreen("screen-runway");
  $("venueName").textContent = v.name.toUpperCase();
  runway3d.buildVenue(v.id);
  startStarPoppers();

  $("walkerName").textContent = starName;
  playVoiceSeq(["venue_welcome_" + v.id, "here_comes_" + ch.id]);
  $("rwLoopBtn").classList.remove("on");
  const walked = await runway3d.walkPerformer(zoey, true, () => {
    if (!runwayAbort) playVoice("go_" + ch.id);
  });
  if (!walked || runwayAbort) return;

  $("walkerName").textContent = rival.name;
  playVoice(rivalVo);
  const finished = await runway3d.walkPerformer(cpu,false);
  if (!finished || runwayAbort) return;

  stopStarPoppers();
  runway3d.stopLoop();
  showResults();
}

// ---------- Judging & Animated Chibi Judge Reactions ----------
function makeScores(zb, cb) {
  const zoeyWins = Math.random() < curVenue().winP;
  const z = [ri(8, 10), ri(7, 10), ri(8, 10)];
  let c;
  if (zoeyWins) c = z.map(s => Math.max(3, s - ri(1, 4)));
  else { c = z.map(s => Math.min(10, s + 1)); c[0] = Math.min(10, c[0] + 1); }

  let guard = 20;
  while (guard-- && zoeyWins && (z[0] + z[1] + z[2] + zb) <= (c[0] + c[1] + c[2] + cb)) {
    const i = [0, 1, 2].find(idx => c[idx] > 2);
    if (i === undefined) break;
    c[i]--;
  }
  guard = 20;
  while (guard-- && !zoeyWins && (c[0] + c[1] + c[2] + cb) <= (z[0] + z[1] + z[2] + zb)) {
    const i = [0, 1, 2].find(idx => c[idx] < 10);
    if (i === undefined) break;
    c[i]++;
  }
  return { z, c, zoeyWins };
}

function buildCompliments(themeLines) {
  const pool = [];
  if (zoey.lips) pool.push({ text: "That " + zoey.lips[1] + " " + (zoey.lipFinish === "gloss" ? "lip gloss" : "lipstick") + " looks SO good!", cat: "makeup" });
  if (zoey.shadow) pool.push({ text: "The " + zoey.shadow[1] + " eyeshadow is stunning!", cat: "makeup" });
  if (zoey.blush) pool.push({ text: "Gorgeous " + zoey.blush[1] + " blush!", cat: "makeup" });
  if (zoey.highlighter) pool.push({ text: "That dewy glow is pure magic!", cat: "makeup" });
  if (zoey.linerStyle && zoey.linerStyle !== "none") pool.push({ text: "That eyeliner is runway perfection!", cat: "makeup" });
  if (zoey.nails) pool.push({ text: zoey.nails[1] + " nails! Every detail counts!", cat: "makeup" });
  if (zoey.dress) pool.push({ text: "That " + zoey.dress[1] + " " + FITN[zoey.style] + " is a showstopper!", cat: "outfit" });
  if (zoey.pat) pool.push({ text: "I adore the " + zoey.pat[1] + " fabric!", cat: "outfit" });
  if (zoey.shoe) pool.push({ text: "Those " + (zoey.shoec ? zoey.shoec[1] + " " : "") + SHOEN[zoey.shoe] + " rock the catwalk!", cat: "shoes" });
  if (zoey.hair) pool.push({ text: "That bouncy hairstyle looks fabulous!", cat: "hair" });
  (zoey.accs || []).forEach(a => pool.push({ text: "The " + ACCN[a] + "! Adorable!", cat: "acc" }));
  pool.sort(() => Math.random() - 0.5);

  const out = [];
  if (zoey.sketch) {
    const matchingBow = zoey.sketch.bow && zoey.pet && zoey.pet !== "none";
    const text = matchingBow ? "I spotted your drawing on the outfit AND the little bow!"
      : "You turned your drawing into a whole outfit!";
    out.push({ text, cat: "outfit" });
  }
  if (hasFingerPaint()) {
    out.push({ text: "You painted that makeup by hand! I love your colors!", cat: "makeup" });
  }
  for (const text of themeLines.slice(0, Math.min(2, 3 - out.length))) {
    out.push({ text, cat: "theme" });
  }
  while (out.length < 3 && pool.length) out.push(pool.pop());
  while (out.length < 3) {
    out.push({ text: rand(["What a superstar smile!", "The confidence! Wow!", "Pure fashion magic!"]), cat: "gen" });
  }
  return out;
}

function cheerJudge(idx) {
  const cell = $("jCell" + idx);
  if (!cell) return;
  cell.classList.remove("react");
  void cell.offsetWidth;
  cell.classList.add("react");
}

async function showResults() {
  const myRun = ++resultsRunId;
  stopVoice();
  showScreen("screen-results");
  ["zc0", "zc1", "zc2", "cc0", "cc1", "cc2"].forEach(id => {
    $(id).classList.remove("flip");
    $(id).textContent = "";
  });
  $("ztot").classList.remove("show");
  $("ctot").classList.remove("show");
  $("banner").classList.remove("show");
  $("againBtn").style.visibility = "hidden";

  compositeDoll($("lblZ"), zoey, 0, { includePet: false });
  compositeDoll($("lblC"), cpu, 0, { includePet:false, includeFingerPaint:false });
  const ch = curChar();
  const starName = ch.name;
  $("lblZName").textContent = starName;
  $("lblCName").textContent = rival.name;
  $("bubble").textContent = "The judges are ready...";
  playVoice("judges_ask_" + ch.id);

  const themeLines = themeMatches(zoey);
  const hypeBonus = Math.floor(runwayHype / 34);
  const zb = themeLines.length + hypeBonus;
  const cb = Math.min(2, themeMatches(cpu).length);
  const { z, c, zoeyWins } = makeScores(zb, cb);
  const nice = buildCompliments(themeLines);
  const judgeIds = ["coco", "pearl", "rocky"];
  nice.forEach((item, idx) => prefetchVoice(judgeIds[idx] + "_" + item.cat));

  await waitVoice(1650, 6500);
  if (myRun !== resultsRunId) return;

  for (let i = 0; i < 3; i++) {
    cheerJudge(i);
    $("bubble").textContent = nice[i].text;
    playVoice(judgeIds[i] + "_" + nice[i].cat);
    compositeDoll($("lblZ"), { ...zoey, expression: ["wow","grin","joy"][i] }, 0, {includePet:false});
    $("zc" + i).textContent = z[i];
    $("zc" + i).classList.add("flip");
    ding(900 + i * 150, 0.35);
    haptic("light");
    await waitVoice(1950, 6500);
    if (myRun !== resultsRunId) return;
  }

  let ztotal = z[0] + z[1] + z[2];
  $("ztot").textContent = ztotal;
  $("ztot").classList.add("show");
  if (zb > 0) {
    await wait(450);
    if (myRun !== resultsRunId) return;
    const bline = hypeBonus > 0
      ? "Superstar Bonus! +" + zb + " points for style & crowd hype!"
      : "Theme bonus! +" + zb + " points for nailing " + theme.name + "!";
    $("bubble").textContent = bline;
    playVoice(hypeBonus > 0 ? "bonus_hype" : "bonus_theme");
    fanfare();
    ztotal += zb;
    $("ztot").textContent = ztotal + " ★";
    cheerJudge(0); cheerJudge(1); cheerJudge(2);
    applause(1.1);
    await waitVoice(1600, 6500);
  } else {
    applause(1.1);
    await wait(1000);
  }
  if (myRun !== resultsRunId) return;
  lastScore = ztotal;

  let cline, cvo, cjudge;
  if (cpu.silly) {
    const pick = ri(0, 2);
    cline = [
      "Hmm... well, that is certainly an interesting choice!",
      "Whoa, bold! Very, very bold!",
      "Oh dear, maybe just a tiny bit more practice, sweetheart!"
    ][pick];
    cvo = "cpu_silly_" + pick;
    cjudge = [0, 2, 1][pick];
  } else {
    cline = "That was a lovely walk, " + rival.name + "!";
    cvo = "cpu_nice";
    cjudge = 1;
  }
  cheerJudge(cjudge);
  $("bubble").textContent = cline;
  playVoice(cvo);
  for (let i = 0; i < 3; i++) {
    $("cc" + i).textContent = c[i];
    $("cc" + i).classList.add("flip");
    ding(520 + i * 90, 0.25);
    await wait(550);
    if (myRun !== resultsRunId) return;
  }
  $("ctot").textContent = c[0] + c[1] + c[2] + cb;
  $("ctot").classList.add("show");
  await waitVoice(850, 6500);
  if (myRun !== resultsRunId) return;

  compositeDoll($("lblZ"), { ...zoey, expression: zoeyWins ? "joy" : "smile" }, 0, {includePet:false});
  compositeDoll($("lblC"), { ...cpu, expression: zoeyWins ? "smile" : "grin" }, 0,
    {includePet:false, includeFingerPaint:false});
  if (zoeyWins) {
    $("banner").textContent = starName.toUpperCase() + " WINS!";
    $("banner").classList.add("show");
    fanfare();
    applause(2.2);
    confettiBurst();
    cheerJudge(0); cheerJudge(1); cheerJudge(2);

    S.stars += 3 + (zb >= 2 ? 1 : 0);
    S.wins++;
    let advanced = false;
    const oldName = curVenue().name;
    if (!S.legend && S.wins >= curVenue().need) {
      S.trophies.push(oldName);
      S.wins = 0;
      if (S.venue < VENUES.length - 1) { S.venue++; advanced = true; }
      else S.legend = true;
    }
    saveState();

    if (S.legend && !advanced && S.trophies.length === VENUES.length) playVoice("legend_" + ch.id);
    else if (advanced) playVoice("next_venue_" + curVenue().id);
    else playVoice("win_" + ch.id);

    await wait(1200);
    if (myRun !== resultsRunId) return;
    showMagazineCover(advanced);
  } else {
    $("banner").textContent = "Sooo close!";
    $("banner").classList.add("show");
    playVoice("close_" + ch.id);
    $("againBtn").style.visibility = "visible";
  }
}

// ---------- Magazine Cover + Photo & Video Exporters ----------
let currentMeta = {};
function showMagazineCover(advanced) {
  compositeDoll($("magCanvas"), zoey, 0);
  const starName = curChar().name;
  const edition = S.legend ? "FASHION LEGEND EDITION" : curVenue().rank.toUpperCase() + " ISSUE";
  const tagline = advanced ? "Next stop: " + curVenue().name + "!" : theme.name + " Champion — " + curVenue().name;
  currentMeta = { edition, tagline, score: lastScore, starName };

  $("magSub").textContent = edition;
  $("magBanner").textContent = starName.toUpperCase() + " WINS!";
  $("magTag").textContent = tagline;
  $("coverStatus").textContent = "";
  $("cover").classList.add("on");
}

function confettiBurst() {
  const layer = $("confetti");
  const colors = ["#ff2d95", "#ffd60a", "#3a86ff", "#8fe388", "#9b5de5", "#ff7f50"];
  for (let i = 0; i < 85; i++) {
    const p = document.createElement("div");
    p.className = "conf";
    p.style.left = Math.random() * 100 + "vw";
    p.style.background = rand(colors);
    p.style.animationDuration = (2.1 + Math.random() * 1.9) + "s";
    p.style.animationDelay = (Math.random() * 0.9) + "s";
    layer.appendChild(p);
  }
  setTimeout(() => { layer.replaceChildren(); }, 4800);
}

// ---------- Wiring All Controls ----------
function updateSound() {
  const icon = isMuted() ? "muted" : "sound";
  setIcon($("muteBtn"), icon);
  $("muteBtn").setAttribute("aria-label", isMuted() ? "Turn sound on" : "Turn sound off");
  setIcon($("studioSound").firstElementChild, icon);
  $("studioSound").lastChild.nodeValue = isMuted() ? "Sound off" : "Sound on";
}

$("studioSound").onclick = $("muteBtn").onclick = () => {
  unlockAudio();
  setMuted(!isMuted());
  S.muted = isMuted();
  if (isDollReady()) saveState();
  if (runway3d.running && !S.muted) startRunwayMusic();
  updateSound();
  ding(800,.2);
};
setMuted(S.muted);
updateSound();

function leaveStage() {
  runwayAbort = true;
  resultsRunId++;
  stopVoice();
  stopStarPoppers();
  runway3d.stopLoop();
}

function goHome() {
  leaveStage();
  saveState();
  challenge = false;
  refreshHud();
  renderTitleChars();
  showScreen("screen-title");
}

function enterStudio(tab, sub) {
  stopVoice();
  $("themePill").hidden = !challenge;
  showScreen("screen-studio");
  chooseTab(tab,sub);
  refreshZoey(false);
}

function freePlay(activity) {
  unlockAudio();
  challenge = false;
  const drawing = activity === "draw";
  enterStudio(drawing ? "clothes" : activity);
  if (drawing) $("sketchBtn").click();
  else if (activity === "clothes" && !saidWelcome) { playVoice("welcome_title"); saidWelcome = true; }
  else playVoice("starring_" + curChar().id);
}

$("titleArtWrap").onclick = $("startBtn").onclick = () => freePlay("clothes");
document.querySelectorAll("[data-play]").forEach(b => b.onclick = () => freePlay(b.dataset.play));

$("challengeBtn").onclick = $("studioChallenge").onclick = () => {
  unlockAudio();
  startRound(true);
};
$("themeGo").onclick = () => enterStudio("clothes");
$("themeDraw").onclick = () => {
  enterStudio("clothes");
  $("sketchBtn").click();
};
$("themeEnter").onclick = () => {
  $("themePill").hidden = false;
  $("runwayBtn").click();
};
for (const id of ["homeBtn","themeHome","showHomeBtn","resultsHome","bowHome"]) $(id).onclick = goHome;

for (const button of document.querySelectorAll("[data-close]")) {
  button.onclick = () => button.closest("dialog").close();
}
$("moreBtn").onclick = () => {
  $("studioChallenge").hidden = challenge;
  $("studioMenu").showModal();
};
$("showSettings").onclose = () => runway3d.setPaused(false);
$("showSettingsBtn").onclick = () => {
  runway3d.setPaused(true);
  $("showSettings").showModal();
};
$("closetBtn").onclick = () => {
  $("studioMenu").close();
  chooseTab("cast","saved");
};
$("zoomBtn").onclick = () => {
  setZoom($("studioViewport").classList.contains("zoom-full") ? "face" : "full");
  ding(700,.12);
};

// A solo show has no timer or rival. Celebrate the child's choices and
// let them decide when to take a bow, perform again or change the look.
function takeBow() {
  leaveStage();
  const pet = PETS.find(p => p.id === zoey.pet && p.id !== "none");
  const award = zoey.sketch ? "Artist award!" : pet ? "Best friends!" :
    zoey.customStamps.length || hasFingerPaint() ? "Makeup magic!" : "Style star!";
  $("awardName").textContent = award;
  $("awardLine").textContent = pet ? curChar().name + " & " + pet.name : curChar().name;
  compositeDoll($("awardArt"), { ...zoey, expression:"joy" });
  $("awardStars").textContent = "⭐ +" + (1 + poppedStarsCount);
  // Tapped stars have already been credited. Add just the show star.
  S.stars++;
  saveState();
  showScreen("screen-bow");
  fanfare();
  applause(1);
  confettiBurst();
}

$("bowStudio").onclick = () => enterStudio("clothes");
$("encoreBtn").onclick = () => {
  unlockAudio();
  startRunwayShow();
};

$("runwayBtn").onclick = () => {
  unlockAudio();
  ding(1050);
  startRunwayShow();
};

$("skipRunwayBtn").onclick = () => {
  if (!challenge) return takeBow();
  if (!cpu) cpuStyle();
  runwayAbort = true;
  stopStarPoppers();
  runway3d.stopLoop();
  showResults();
};

// Live 3D Runway Controls (Studio back, DJ Beat, Camera Angle, Slow-Mo, Loop Walk!)
$("rwBackStudio").onclick = () => {
  leaveStage();
  enterStudio(currentTab,currentSub);
};

// 4-Track Runway DJ Jukebox Switcher!
let djIdx = 0;
$("rwDjBtn").onclick = () => {
  djIdx = (djIdx + 1) % DJ_TRACKS.length;
  const tr = DJ_TRACKS[djIdx];
  setTrack(tr.id);
  $("rwDjBtn").textContent = tr.label;
  sparkleChime();
};

const CAM_MODES = [["auto", "Auto"], ["side", "Side"], ["low", "Low"], ["front", "Front"]];
let camIdx = 0;
$("rwCamBtn").onclick = () => {
  camIdx = (camIdx + 1) % CAM_MODES.length;
  const [id, lbl] = CAM_MODES[camIdx];
  runway3d.setCameraMode(id);
  $("rwCamBtn").textContent = "🎥 Cam: " + lbl;
  ding(760, 0.15);
};

let slowMo = false;
$("rwSlowBtn").onclick = () => {
  slowMo = !slowMo;
  runway3d.setSpeed(slowMo ? 0.5 : 1.0);
  $("rwSlowBtn").textContent = slowMo ? "🐢 0.5×" : "🐢 1×";
  $("rwSlowBtn").classList.toggle("on", slowMo);
  ding(slowMo ? 520 : 880, 0.15);
};

$("rwLoopBtn").onclick = () => {
  $("showSettings").close();
  runwayAbort = true;
  $("walkerName").textContent = curChar().name + " (Walk Loop)";
  runway3d.startLoopWalk(zoey);
  $("rwLoopBtn").classList.add("on");
  ding(880, 0.18);
};

// Interactive Runway Pose Buttons (fill Crowd Hype Meter + burst 3D Hearts/Stars/Twirl!)
const firePose = kind => {
  if (!runway3d.triggerEmote(kind)) return;
  setHype(runwayHype + 28);
  haptic("medium");
};
runway3d.onTap = firePose;
$("poseKissBtn").onclick = () => firePose("kiss");
$("posePeaceBtn").onclick = () => firePose("peace");
$("poseTwirlBtn").onclick = () => firePose("twirl");
$("posePetBtn").onclick = () => firePose("pet");

// ---------- 🧪 QUICK TEST / PREVIEW PANEL ----------
const SHOWCASE_PRESETS = {
  princess: {
    hair: "bun", hairc: ["#f4c95d", "blonde"], streak: true, streakc: ["#ffe0a3", "sun gold"],
    lips: ["#ff4d94", "pink"], lipFinish: "gloss", lipIntensity: 0.9,
    shadow: ["#e8b4b8", "rose quartz"], shadowShimmer: true,
    blush: ["#ff9ebb", "baby pink"], blushIntensity: 0.72, highlighter: true,
    linerStyle: "cat", linerCol: ["#1a1024", "classic black"], lashStyle: "doll",
    nails: ["#ff2d95", "pink"], gem: true, glit: true,
    style: "gown", dress: ["#ff8fab", "blush pink"], pat: ["sparkle", "sequin sparkle"], dressShimmer: true,
    shoe: "heels", shoec: ["#ffd60a", "gold"],
    accs: ["tiara", "earrings", "necklace", "wand"]
  },
  mermaid: {
    hair: "long", hairc: ["#2ec4b6", "teal"], streak: true, streakc: ["#c77dff", "unicorn lilac"],
    lips: ["#d6336c", "raspberry"], lipFinish: "shimmer", lipIntensity: 0.88,
    shadow: ["#72efdd", "mermaid aqua"], shadowShimmer: true,
    blush: ["#ffb5a7", "soft peach"], blushIntensity: 0.68, highlighter: true,
    linerStyle: "cat", linerCol: ["#2ec4b6", "teal"], lashStyle: "doll",
    nails: ["#2ec4b6", "teal"], gem: true, undereyeGlam: true,
    style: "mermaid", dress: ["#4cc9f0", "sky blue"], pat: ["scales", "mermaid scales"], dressShimmer: true,
    shoe: "ballet", shoec: ["#7fd8ff", "sky blue"],
    accs: ["headband", "necklace", "earrings"]
  },
  rockstar: {
    hair: "spacebuns", hairc: ["#e0218a", "hot pink"], streak: true, streakc: ["#ffffff", "frost pearl"],
    lips: ["#e63946", "cherry red"], lipFinish: "matte", lipIntensity: 0.95,
    shadow: ["#9d4edd", "orchid"], shadowShimmer: true,
    blush: ["#ff758f", "strawberry"], blushIntensity: 0.65, highlighter: true,
    linerStyle: "double", linerCol: ["#1a1024", "classic black"], lashStyle: "doll",
    nails: ["#212529", "black"], stickers: true,
    style: "party", dress: ["#212529", "black"], pat: ["stars", "starlight"], dressShimmer: true,
    shoe: "boots", shoec: ["#f72585", "hot pink"],
    accs: ["starglasses", "earrings", "boa", "purse"]
  },
  unicorn: {
    hair: "pigtails", hairc: ["url(#rbow)", "rainbow"], streak: false,
    lips: ["#c77dff", "lavender"], lipFinish: "shimmer", lipIntensity: 0.88,
    shadow: ["url(#rbow)", "rainbow"], shadowShimmer: true,
    blush: ["#c77dff", "lilac fairy"], blushIntensity: 0.72, highlighter: true,
    linerStyle: "cat", linerCol: ["#ff2d95", "hot pink"], lashStyle: "wispy",
    nails: ["#cdb4db", "lavender"], hearts: true, butterflyCheek: true, glit: true,
    style: "tutu", dress: ["#cdb4db", "lavender"], pat: ["tiedye", "tie-dye"], dressShimmer: true,
    shoe: "ballet", shoec: ["#ff5fa2", "pink"],
    accs: ["butterflies", "tiara", "wand"]
  }
};

function renderTestChars() {
  const box = $("tdChars");
  if (!box) return;
  box.replaceChildren();
  for (const ch of CHARACTERS) {
    const b = document.createElement("button");
    b.className = "tdBtn" + (S.charId === ch.id ? " on" : "");
    b.textContent = ch.emoji + " " + ch.name;
    b.onclick = () => selectCharacter(ch.id, true);
    box.appendChild(b);
  }
}

function setupTestPanel() {
  const drawer = $("testDrawer");
  $("testToggleBtn").onclick = () => {
    unlockAudio();
    drawer.classList.toggle("on");
  };
  $("testCloseBtn").onclick = () => drawer.classList.remove("on");
  renderTestChars();

  // Populate 5 Venues
  const vBox = $("tdVenues");
  const renderVenueBtns = () => {
    vBox.replaceChildren();
    VENUES.forEach((v, idx) => {
      const b = document.createElement("button");
      b.className = "tdBtn" + (S.venue === idx ? " on" : "");
      b.textContent = v.name.replace(" Show", "").replace(" Fashion Week", " FW");
      b.onclick = () => {
        S.venue = idx;
        saveState();
        refreshHud();
        renderVenueBtns();
        if ($("screen-runway").classList.contains("on")) {
          $("venueName").textContent = v.name.toUpperCase();
          runway3d.buildVenue(v.id);
          runway3d.startLoopWalk(zoey);
        }
        ding(880, 0.16);
      };
      vBox.appendChild(b);
    });
  };
  renderVenueBtns();

  // Populate 10 Themes
  const sel = $("tdThemeSelect");
  THEMES.forEach(t => {
    const opt = document.createElement("option");
    opt.value = t.id;
    opt.textContent = t.name + " — " + t.line;
    sel.appendChild(opt);
  });
  sel.onchange = () => {
    const found = THEMES.find(t => t.id === sel.value);
    if (!found) return;
    theme = found;
    $("pillDot").style.background = theme.bg;
    $("pillName").textContent = theme.name;
    ding(800, 0.16);
  };

  // Jump-to-screen buttons
  drawer.querySelectorAll("[data-jump]").forEach(btn => {
    btn.onclick = () => {
      const target = btn.dataset.jump;
      challenge = true;
      drawer.classList.remove("on");
      $("cover").classList.remove("on");
      runwayAbort = true;
      resultsRunId++;
      stopVoice();
      runway3d.stopLoop();
      stopRunwayMusic();

      if (target === "title") {
        refreshHud();
        showScreen("screen-title");
      } else if (target === "studio") {
        $("themePill").hidden = false;
        $("pillDot").style.background = theme.bg;
        $("pillName").textContent = theme.name;
        showScreen("screen-studio");
        renderSubPills();
        renderTray();
        refreshZoey(false);
      } else if (target === "runway") {
        const v = curVenue();
        setHype(25);
        showScreen("screen-runway");
        $("venueName").textContent = v.name.toUpperCase();
        $("walkerName").textContent = curChar().name + " (Walk Loop)";
        runway3d.buildVenue(v.id);
        runway3d.startLoopWalk(zoey);
        startStarPoppers();
        $("rwLoopBtn").classList.add("on");
      } else if (target === "judging") {
        stopStarPoppers();
        cpuStyle();
        showResults();
      } else if (target === "cover") {
        stopStarPoppers();
        showScreen("screen-results");
        showMagazineCover(false);
      } else if (target === "wheel") {
        openPrizeWheel();
      } else if (target === "booth") {
        openPhotoBooth();
      }
    };
  });

  // 1-Tap Showcase Presets
  drawer.querySelectorAll("[data-preset]").forEach(btn => {
    btn.onclick = () => {
      const p = SHOWCASE_PRESETS[btn.dataset.preset];
      if (!p) return;
      pushUndo();
      Object.assign(zoey, clone(DEF_LOOK), clone(p));
      refreshZoey();
      renderTray();
      if ($("screen-runway").classList.contains("on")) {
        runway3d.setPerformerLook(zoey);
      }
      fanfare();
      showShadeToast("Loaded " + btn.textContent + " Look!");
    };
  });

  // Unlock All + 100 Stars
  $("tdUnlockAll").onclick = () => {
    S.stars += 100;
    Object.keys(LOCKED).forEach(k => {
      if (!S.unlocked.includes(k)) S.unlocked.push(k);
    });
    saveState();
    refreshHud();
    renderTray();
    fanfare();
    confettiBurst();
    showShadeToast("🔓 Everything Unlocked + 100★!");
  };
}
if (testing) setupTestPanel();

$("againBtn").onclick = () => {
  unlockAudio();
  resultsRunId++;
  ding(880);
  refreshHud();
  startRound(false);
};

// One active shelf on every device, including after rotation.
function chooseTab(tab, sub = SUB_CONFIG[tab][0].id, sound = true) {
  currentTab = tab;
  currentSub = sub;
  document.querySelectorAll("#mainTabs .tabBtn").forEach(b => {
    b.classList.toggle("on", b.dataset.tab === tab);
    b.setAttribute("aria-pressed", b.dataset.tab === tab);
  });
  setBrush(sub === "paint");
  $("trayContent").scrollTop = 0;
  setZoom(tab === "makeup" ? "face" : tab === "hair" || sub === "head" ? "head" : "full");
  if (sound) ding(760, 0.14);
  renderSubPills();
  renderTray();
}
document.querySelectorAll("#mainTabs .tabBtn").forEach(btn => {
  btn.onclick = () => chooseTab(btn.dataset.tab);
});

// Stage Dock Zoom & Lighting Backdrop Switchers
document.querySelectorAll("#stageSideLeft .dockPill").forEach(btn => {
  btn.onclick = () => { setZoom(btn.dataset.zoom); $("studioMenu").close(); ding(700, 0.15); };
});
document.querySelectorAll("#stageSideRight .dockPill").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll("#stageSideRight .dockPill").forEach(b => b.classList.remove("on"));
    btn.classList.add("on");
    const scr = $("screen-studio");
    scr.classList.remove("bg-day", "bg-glam", "bg-gold", "bg-night");
    scr.classList.add("bg-" + btn.dataset.bg);
    $("studioMenu").close();
    ding(820, 0.15);
  };
});

// Undo (restores both wardrobe state AND Rust WASM finger-paint layer!)
$("undoBtn").onclick = async () => {
  if (!undoStack.length) { ding(320, 0.15); showShadeToast("Nothing to undo"); return; }
  const prev = undoStack.pop();
  const prevPaint = prev._paint || null;
  delete prev._paint;
  Object.assign(zoey, prev);
  await restoreFingerPaint(prevPaint);
  refreshZoey();
  renderTray();
  ding(560, 0.2);
  showShadeToast("Undone!");
};

// Surprise Randomizer!
$("surpriseBtn").onclick = () => {
  pushUndo();
  zoey.lips = rand(COLORS.lips.slice(0, 20));
  zoey.lipFinish = rand(["matte", "gloss", "shimmer"]);
  zoey.shadow = rand(COLORS.shadow.slice(0, 20));
  zoey.shadowShimmer = Math.random() < 0.7;
  zoey.blush = rand(COLORS.blush);
  zoey.highlighter = Math.random() < 0.65;
  zoey.linerStyle = rand(["none", "classic", "cat", "double"]);
  zoey.lashStyle = rand(["natural", "wispy", "doll"]);
  zoey.hair = rand(["long", "pigtails", "curly", "bun", "braid", "pony", "bob", "spacebuns"]);
  zoey.hairc = rand(HAIRCOL.filter(c => !isLocked("hairc", c[1])));
  zoey.streak = Math.random() < 0.6;
  zoey.streakc = rand(STREAKCOL);
  zoey.style = rand(Object.keys(FITN));
  zoey.dress = rand(DRESSCOL);
  const availPats = PATTERNS.filter(p => !isLocked("pat", p[0]));
  zoey.sketch = null;
  zoey.pat = Math.random() < 0.75 ? [rand(availPats)[0], ""] : null;
  zoey.shoe = rand(Object.keys(SHOEN));
  zoey.shoec = rand(SHOECOL);
  const availAccs = ACC_LIST.filter(a => !isLocked("acc", a.id));
  zoey.accs = [rand(availAccs).id, rand(availAccs).id].filter((v, i, a) => a.indexOf(v) === i);
  refreshZoey();
  renderTray();
  fanfare();
  spawnSparkles("face", "#ffd60a");
  showShadeToast("🎲 Surprise Makeover!");
};

// Before / After
$("peekBtn").onclick = () => {
  $("studioMenu").close();
  peekingBare = true;
  refreshZoey(false);
  showShadeToast("Before");
  setTimeout(() => {
    peekingBare = false;
    refreshZoey(false);
    if ($("screen-studio").classList.contains("on")) showShadeToast("After!");
  }, 1100);
};

$("clearAllBtn").onclick = () => {
  $("studioMenu").close();
  confirmChoice("A fresh look?", "You can undo it.", "↺ Fresh look", resetLook);
};
function resetLook() {
  pushUndo();
  clearFingerPaint();
  Object.assign(zoey, clone(DEF_LOOK), clone(curChar().starter));
  zoey.customStamps = [];
  refreshZoey();
  joltStudioPhysics(8, -6);
  renderTray();
  ding(440, 0.25);
  playVoice("fresh_start");
  showShadeToast("Fresh look!");
}

// Title screen Reset Career
let resetArmed = false;
$("resetBtn").onclick = () => {
  if (!resetArmed) {
    resetArmed = true;
    $("resetBtn").classList.add("armed");
    $("resetBtn").textContent = "tap again to erase career";
    setTimeout(() => {
      resetArmed = false;
      $("resetBtn").classList.remove("armed");
      $("resetBtn").textContent = "start over";
    }, 3000);
    return;
  }
  localStorage.removeItem(SAVE_KEY);
  localStorage.removeItem("zoeyRunway2");
  location.reload();
};

// ---------- 🎡 RAINBOW MYSTERY PRIZE WHEEL ----------
const WHEEL_SLICES = [
  { label: "+5 Stars ⭐",     color: "#ff5fa2", reward: () => { S.stars += 5; return { msg: "You won 5 Bonus Stars!", vo: "wheel_5" }; } },
  { label: "Free Unlock 🔓",  color: "#ffd60a", reward: () => {
      const stillLocked = Object.keys(LOCKED).filter(k => !S.unlocked.includes(k));
      if (stillLocked.length) {
        const pick = rand(stillLocked);
        S.unlocked.push(pick);
        return { msg: "FREE UNLOCK: " + pick.split(":")[1] + "!", vo: "wheel_unlock" };
      }
      S.stars += 8;
      return { msg: "All unlocked! +8 Bonus Stars!", vo: "wheel_all_un" };
    }
  },
  { label: "+10 Mega 🌟",     color: "#4cc9f0", reward: () => { S.stars += 10; return { msg: "MEGA PRIZE! +10 Stars!", vo: "wheel_10" }; } },
  { label: "Party Rain 🎉",   color: "#9b5de5", reward: () => { S.stars += 4; confettiBurst(); return { msg: "Confetti Party + 4 Stars!", vo: "wheel_party" }; } },
  { label: "+6 Stars ✨",     color: "#57cc99", reward: () => { S.stars += 6; return { msg: "Sparkle Win! +6 Stars!", vo: "wheel_6" }; } },
  { label: "Pet Treat 🦴",    color: "#ff9505", reward: () => { S.stars += 5; petChirp(); return { msg: "Happy Pet Treat + 5 Stars!", vo: "wheel_pet" }; } }
];

let wheelAngle = 0;
let wheelSpinning = false;

function drawWheel(angle) {
  const c = $("wheelCanvas");
  if (!c) return;
  const ctx = c.getContext("2d");
  const W = c.width, R = W / 2 - 8;
  ctx.clearRect(0, 0, W, W);
  ctx.save();
  ctx.translate(W / 2, W / 2);
  ctx.rotate(angle);

  const n = WHEEL_SLICES.length;
  const step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const a0 = i * step, a1 = a0 + step;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R, a0, a1);
    ctx.closePath();
    ctx.fillStyle = WHEEL_SLICES[i].color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.save();
    ctx.rotate(a0 + step / 2);
    ctx.fillStyle = i === 1 ? "#5a189a" : "#ffffff";
    ctx.font = "900 16px 'Arial Rounded MT Bold', system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(WHEEL_SLICES[i].label, R - 18, 0);
    ctx.restore();
  }

  // Shiny center star button
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#ff2d95";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = "#ff2d95";
  ctx.font = "900 22px serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("★", 0, 1);
  ctx.restore();
}

function openPrizeWheel() {
  drawWheel(wheelAngle);
  $("wheelResult").textContent = "Tap SPIN to win a surprise prize!";
  $("spinWheelBtn").disabled = false;
  $("wheelModal").classList.add("on");
}

$("openWheelFromCoverBtn").onclick = () => {
  $("cover").classList.remove("on");
  openPrizeWheel();
};

$("closeWheelBtn").onclick = () => {
  $("wheelModal").classList.remove("on");
  if ($("screen-results").classList.contains("on")) {
    $("againBtn").style.visibility = "visible";
  }
};

$("spinWheelBtn").onclick = () => {
  if (wheelSpinning) return;
  wheelSpinning = true;
  $("spinWheelBtn").disabled = true;
  $("wheelResult").textContent = "Spinning... good luck!!";
  const startAngle = wheelAngle;
  const spinDelta = Math.PI * 2 * (5 + Math.random() * 3) + Math.random() * Math.PI * 2;
  const dur = 3200;
  const t0 = performance.now();
  const sliceArc = (Math.PI * 2) / WHEEL_SLICES.length;
  let lastSliceIdx = -1;

  const step = now => {
    const p = Math.min(1, (now - t0) / dur);
    const ease = 1 - Math.pow(1 - p, 4);
    wheelAngle = startAngle + spinDelta * ease;
    drawWheel(wheelAngle);

    // Pointer sits at top (-PI/2)
    const norm = (((-Math.PI / 2 - wheelAngle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const idx = Math.floor(norm / sliceArc) % WHEEL_SLICES.length;
    if (idx !== lastSliceIdx) {
      lastSliceIdx = idx;
      wheelTick();
    }

    if (p < 1) {
      requestAnimationFrame(step);
    } else {
      wheelSpinning = false;
      const prize = WHEEL_SLICES[idx];
      const res = prize.reward();
      saveState();
      refreshHud();
      if ($("screen-studio").classList.contains("on")) renderTray();
      $("wheelResult").textContent = "🎉 " + res.msg;
      fanfare();
      confettiBurst();
      playVoice(res.vo);
      $("spinWheelBtn").disabled = false;
    }
  };
  requestAnimationFrame(step);
};

// ---------- 📸 SUPERSTAR PHOTO BOOTH ----------
function openPhotoBooth() {
  const fBox = $("boothFrames");
  fBox.replaceChildren();
  for (const fr of BOOTH_FRAMES) {
    const b = document.createElement("button");
    b.className = "miniPill" + (activeBoothFrame === fr.id ? " on" : "");
    b.textContent = fr.label.split(" ")[0];
    b.setAttribute("aria-label", fr.label);
    b.setAttribute("aria-pressed", activeBoothFrame === fr.id);
    b.onclick = () => {
      activeBoothFrame = fr.id;
      ding(820, 0.16);
      openPhotoBooth();
    };
    fBox.appendChild(b);
  }
  renderPhotoBoothCanvas($("boothCanvas"), zoey, activeBoothFrame, curChar().name);
  $("boothModal").classList.add("on");
}

$("boothOpenBtn").onclick = () => { $("studioMenu").close(); unlockAudio(); openPhotoBooth(); };
$("closeBoothBtn").onclick = () => $("boothModal").classList.remove("on");
$("snapBoothBtn").onclick = () => {
  unlockAudio();
  const fl = $("cameraFlashOverlay");
  fl.classList.add("flash");
  setTimeout(() => fl.classList.remove("flash"), 80);
  downloadPhotoBoothPNG(zoey, activeBoothFrame, curChar().name);
  confettiBurst();
  playVoice("photo_saved");
};

// ---------- DIRECT INTERACTIVE TAPS, WASM FINGER-PAINT & SWIPE HAIR/GOWN PHYSICS! ----------
let activePointerId = null;
let lastPt = null;
let dragMoved = false;

function canvasCoords(e) {
  const canvas = $("studioCanvas");
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return {
    x: ((e.clientX - rect.left) / rect.width) * 832,
    y: ((e.clientY - rect.top) / rect.height) * 1248
  };
}

function doFingerPaintSegment(x0, y0, x1, y1) {
  const zoneMap = {
    lips: PAINT_ZONES.lips,
    eyes: PAINT_ZONES.eyes,
    cheeks: PAINT_ZONES.cheeks,
    face: PAINT_ZONES.face
  };
  const mode = brushTool === "eraser"
    ? BRUSH_MODES.eraser
    : (brushTool === "glitter" ? BRUSH_MODES.glitter : BRUSH_MODES.airbrush);
  const isRainbow = brushTool === "rainbow" || (brushColor && String(brushColor[0]).startsWith("url"));

  const applied = paintMakeupStroke(x0, y0, x1, y1, {
    hex: (brushColor && brushColor[0]) || "#ff4d94",
    radius: brushSize,
    strength: brushTool === "eraser" ? 1 : ({eyes:.44, lips:.68, cheeks:.29, face:.76})[brushZone],
    seed: strokeSeed,
    mirror: mirrorBrush && (brushZone === "eyes" || brushZone === "cheeks"),
    zone: zoneMap[brushZone] || PAINT_ZONES.eyes,
    mode,
    rainbow: isRainbow
  });
  if (!applied) return;
  if (strokeStart) {
    undoStack.push(strokeStart);
    if (undoStack.length > 20) undoStack.shift();
    strokeStart = null;
    ding(930,.09);
  }
  if (brushZone === "lips" && brushTool !== "eraser") zoey.paintedLips = true;
  refreshZoey(false);
}

$("studioCanvas").addEventListener("pointerdown", e => {
  if (activePointerId !== null || e.button !== 0) return;
  stopDemo();
  const pt = canvasCoords(e);
  if (!pt) return;
  const { x: cx, y: cy } = pt;

  // 1. Sticker Stamp Mode: stamp directly where she tapped!
  if (activeStamp) {
    pushUndo();
    zoey.customStamps = zoey.customStamps || [];
    zoey.customStamps.push({ x: Math.round(cx), y: Math.round(cy), emoji: activeStamp, size: 38 });
    if (zoey.customStamps.length > 24) zoey.customStamps.shift();
    refreshZoey();
    sparkleChime();
    spawnSparkles("face", "#ffd60a");
    renderTray();
    return;
  }

  // 2. Rust WASM "Never-Outside-the-Lines" Finger-Paint Brush!
  if (fingerPaintOn) {
    strokeStart = {...clone(zoey), _paint: serializeFingerPaint()};
    strokeSeed = Math.floor(Math.random() * 1000000);
    $("brushAnim").innerHTML = applicator(brushZone, brushTool, brushColor[0]);
    moveApplicator($("brushAnim"), e, pt);
    activePointerId = e.pointerId;
    try { $("studioCanvas").setPointerCapture(e.pointerId); } catch (_) {}
    lastPt = { x: cx, y: cy };
    dragMoved = false;
    doFingerPaintSegment(cx, cy, cx + 0.1, cy + 0.1);
    return;
  }

  // 3. Start tracking swipe for Rust WASM Bouncy Hair / Gown / Wing Physics!
  activePointerId = e.pointerId;
  try { $("studioCanvas").setPointerCapture(e.pointerId); } catch (_) {}
  lastPt = { x: cx, y: cy };
  dragMoved = false;
});

$("studioCanvas").addEventListener("pointermove", e => {
  if (activePointerId !== e.pointerId || !lastPt) return;
  const pt = canvasCoords(e);
  if (!pt) return;
  const dx = pt.x - lastPt.x;
  const dy = pt.y - lastPt.y;
  if (Math.hypot(dx, dy) > 4) dragMoved = true;

  if (fingerPaintOn) {
    moveApplicator($("brushAnim"),e,pt);
    doFingerPaintSegment(lastPt.x, lastPt.y, pt.x, pt.y);
    lastPt = pt;
    return;
  }

  // Swipe across ponytail, gown, tutu, or wings -> physically swish & bounce via Rust WASM!
  if (Math.hypot(dx, dy) > 1.5) {
    applySwipePhysics(pt.x, pt.y, dx * 1.15, dy * 1.15, 160);
    startStudioPhysicsLoop();
    lastPt = pt;
  }
});

const finishStudioPointer = e => {
  if (activePointerId !== e.pointerId) return;
  const pt = canvasCoords(e) || lastPt;
  activePointerId = null;

  $("brushAnim").classList.remove("active");
  if (fingerPaintOn) {
    if (strokeStart && e.type === "pointerup" && brushTool !== "eraser") {
      showShadeToast("Try here!");
      showStroke(brushZone);
    } else if (!strokeStart) saveState();
    strokeStart = null;
    renderTray();
    lastPt = null;
    return;
  }

  // If it was a clean tap (not a swipe), trigger Pet Boop or Face Giggle Wink!
  if (!dragMoved && pt) {
    const canvas = $("studioCanvas");
    const cx = pt.x, cy = pt.y;
    if (zoey.pet && zoey.pet !== "none" && cx > 635 && cy > 900) {
      petChirp();
      spawnSparkles("shoes", "#ff5fa2");
      const petObj = PETS.find(p => p.id === zoey.pet);
      showShadeToast((petObj ? petObj.emoji + " " + petObj.name : "Pet") + " loves you! 💖");
      respond("wow");
      const start = performance.now();
      const hopAnim = now => {
        const p = Math.min(1, (now - start) / 420);
        if (zoey.pet !== petObj?.id || !$("screen-studio").classList.contains("on")) return;
        compositeDoll(canvas, getDisplayLook(), blinkAmount, { petHop: p * Math.PI * 2 });
        if (p < 1) requestAnimationFrame(hopAnim);
        else respond("joy",550);
      };
      requestAnimationFrame(hopAnim);
    } else if (cy < 580) {
      sparkleChime();
      joltStudioPhysics(6, -5);
      spawnSparkles("face", "#ffd60a");
      respond(zoey.expression === "wink" ? "joy" : "wink",500);
    }
  }
  lastPt = null;
};

$("studioCanvas").addEventListener("pointerup", finishStudioPointer);
$("studioCanvas").addEventListener("pointercancel", finishStudioPointer);
$("studioCanvas").addEventListener("lostpointercapture", finishStudioPointer);

// Magazine Cover Exporters
$("saveCoverBtn").onclick = () => {
  exportMagazineCoverPNG(zoey, currentMeta);
  $("coverStatus").textContent = "📸 Magazine Cover saved!";
};
$("saveVideoBtn").onclick = async () => {
  $("saveVideoBtn").disabled = true;
  await exportRunwayHighlightVideo(zoey, currentMeta, msg => {
    $("coverStatus").textContent = "🎬 " + msg;
  });
  $("saveVideoBtn").disabled = false;
};
$("closeCoverBtn").onclick = () => {
  $("cover").classList.remove("on");
  $("againBtn").click();
};

// ---------- Boot & Preload Optimized Assets (3.3 MB total!) ----------
refreshHud();
$("loadBarWrap").style.display = "block";
preloadDollAssets((loaded, total) => {
  $("loadBar").style.width = Math.round((loaded / total) * 100) + "%";
}).then(async () => {
  if (zoey.fingerPaintData) await restoreFingerPaint(zoey.fingerPaintData);
  renderTitleChars();
  refreshZoey(false);
  $("loadBarWrap").style.display = "none";
  document.querySelectorAll("#screen-title button").forEach(b => b.disabled = false);
  if (location.hash === "#draw") {
    challenge = false;
    $("themePill").hidden = true;
    showScreen("screen-studio");
    chooseTab("clothes", "fit", false);
    refreshZoey(false);
    $("sketchBtn").click();
  }
});
