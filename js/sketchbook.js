import { stamp } from "./prints.js?v=9";
import { applyBucket } from "./bucket.js";
import { compositeDoll } from "./dollEngine.js?v=9";
import { ding, sparkleChime } from "./audio.js?v=9";

const inks = [
  ["#fff9e9", "Cream"],
  ["#ffdc33", "Sunshine"],
  ["#df235a", "Berry"],
  ["#7a29cf", "Grape"],
  ["#155ed8", "Blue"],
  ["#008763", "Jade"],
  ["#4a2632", "Cocoa"],
  [null, "Eraser"]
];
const fabrics = [
  ["#ff78ab", "pink"],
  ["#795be7", "purple"],
  ["#2ec4b6", "teal"],
  ["#8fcdff", "sky blue"],
  ["#ffcf60", "gold"],
  ["#3c315d", "velvet plum"],
  ["#fff9ef", "white"]
];

export function createSketchbook(onWear) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("sketchbook");
  const canvas = $("drawing");
  const ctx = canvas.getContext("2d", {willReadFrequently:true});
  let look, page, color, pointer, stroke, frame, ink, star;
  // A close tap should be reversible. Drafts stay in this play session.
  const drafts = new Map();
  const history = [];
  let bucket = false;
  const blank = () => ({ flower: false, strokes: [], cheeks: true, bow: true });
  function render() {
    frame = 0;
    // Use a fresh preview key. No draft should ever replace a saved texture.
    const preview = { ...page, id: null };
    canvas.style.background = color[0];
    ctx.clearRect(0, 0, 240, 240);
    ctx.drawImage(stamp(preview), 0, 0);
    compositeDoll($("sketchModel"), { ...look, dress: color, pat: ["sketch", "my print"], sketch: preview });
    $("facePrint").setAttribute("aria-pressed", page.cheeks);
    $("petPrint").setAttribute("aria-pressed", page.bow);
    $("artUndo").disabled = !history.length;
    $("wearArt").disabled = $("contestArt").disabled =
      !page.paintedCloth && !page.flower && !page.strokes.some(s => !Array.isArray(s) || s[0]);
  }
  function refresh() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function remember() {
    history.push({ page, color });
    if (history.length > 30) history.shift();
    page = { ...page, strokes: page.strokes.slice() };
  }
  function setTool(fill) {
    bucket = fill;
    $("artPen").setAttribute("aria-pressed", !bucket);
    $("artFill").setAttribute("aria-pressed", bucket);
    $("artHint").textContent = bucket ? "Tap to fill!" : "Draw here!";
    canvas.classList.toggle("filling", bucket);
  }
  function chooseInk(i) {
    ink = inks[i][0];
    if (!ink) setTool(false);
    $("artFill").style.setProperty("--ink-color", ink || "#eee");
    [...$("artColors").children].forEach((b, n) => b.setAttribute("aria-pressed", n === i));
  }
  inks.forEach(([hex, name], i) => {
    const b = document.createElement("button");
    b.title = name;
    b.setAttribute("aria-label", name);
    b.style.background = hex || "#ffeff7";
    if (!hex) b.textContent = "🧽";
    b.onclick = () => {
      chooseInk(i);
      ding(550 + i * 80, 0.1);
    };
    $("artColors").append(b);
  });
  function point(e) {
    const rect = canvas.getBoundingClientRect();
    const coord = v => Math.max(0, Math.min(239, Math.round(v * 240)));
    return [coord((e.clientX - rect.left) / rect.width), coord((e.clientY - rect.top) / rect.height)];
  }
  function completeFrame() {
    if (frame) {
      cancelAnimationFrame(frame);
      render();
    }
  }
  function fill(at) {
    if (pointer != null) return;
    if (!ink) chooseInk(2);
    completeFrame();
    const action = applyBucket(ctx.getImageData(0,0,240,240), ink, at);
    if (action === "same" || (action === "fabric" && color[0] === ink)) return;
    remember();
    if (action === "fabric") {
      color = [ink, inks.find(([hex]) => hex === ink)[1].toLowerCase()];
      page.paintedCloth = true;
    } else {
      page.strokes.push({fill:ink, at});
    }
    refresh();
    ding(810, .15);
  }
  $("artPen").onclick = () => {
    if (!ink) chooseInk(2);
    setTool(false);
  };
  $("artFill").onclick = () => {
    if (!ink) chooseInk(2);
    setTool(true);
  };
  $("artAll").onclick = () => fill(null);

  function addPoint(e) {
    const [x,y] = point(e);
    if (stroke.length > 2 && Math.hypot(stroke.at(-2) - x, stroke.at(-1) - y) < 1.6) return;
    stroke.push(x, y);
    refresh();
  }
  canvas.onpointerdown = (e) => {
    if (pointer != null || e.button !== 0) return;
    if (bucket) { fill(point(e)); return; }
    canvas.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    remember();
    if (page.flower && !page.strokes.length && ink) page.flower = false;
    stroke = [ink, ink ? 12 : 24];
    page.strokes.push(stroke);
    addPoint(e);
  };
  canvas.onpointermove = (e) => {
    if (pointer === e.pointerId) addPoint(e);
  };
  canvas.onpointercancel =
    canvas.onpointerup =
    canvas.onlostpointercapture =
      (e) => {
        if (e.pointerId === pointer) {
          pointer = null;
          ding(880, 0.085);
        }
      };
  $("artUndo").onclick = () => {
    if (!history.length) return;
    ({ page, color } = history.pop());
    refresh();
  };
  $("artNew").onclick = () => {
    remember();
    page = blank();
    setTool(false);
    chooseInk(color[0] === "#fff9ef" ? 3 : 0);
    refresh();
  };
  $("artFabric").onclick = () => {
    remember();
    page.paintedCloth = true;
    color = fabrics[(fabrics.findIndex((c) => c[0] === color[0]) + 1) % fabrics.length];
    refresh();
  };
  for (const [id, key] of [
    ["facePrint", "cheeks"],
    ["petPrint", "bow"]
  ]) {
    $(id).onclick = () => {
      remember();
      page[key] = !page[key];
      refresh();
    };
  }
  function wear(enterContest) {
    if (pointer != null) return;
    completeFrame();
    const solid = !ctx.getImageData(0,0,240,240).data.some((v, i) => i % 4 === 3 && v > 0);
    if (solid && !page.paintedCloth) {
      $("wearArt").disabled = $("contestArt").disabled = true;
      return;
    }
    drafts.delete(star);
    history.length = 0;
    dialog.close();
    sparkleChime();
    onWear({ ...page, solid, id: Date.now() }, color, enterContest);
  }
  $("wearArt").onclick = () => wear(false);
  $("contestArt").onclick = () => wear(true);
  $("closeSketch").onclick = () => dialog.close();
  dialog.onclose = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    pointer = null;
    if (history.length) drafts.set(star,{ page, color, history:history.slice(), ink });
    else drafts.delete(star);
    history.length = 0;
  };
  return (current, pages, starId, contest) => {
    setTool(false);
    $("contestArt").textContent = contest ? "🏆 Enter show" : "🏆 Contest";
    $("sketchTitle").textContent = contest ? "🏆 " + contest : "🎨 Magic Sketchbook";
    star = starId;
    look = current;
    page = look.sketch || { ...blank(), flower: true };
    color = look.sketch ? look.dress : fabrics[0];
    chooseInk(color[0] === "#fff9ef" ? 3 : 0);
    const draft = drafts.get(star);
    if (draft) {
      ({ page, color } = draft);
      history.push(...draft.history);
      chooseInk(inks.findIndex(([hex]) => hex === draft.ink));
    }
    const shelf = $("artShelf");
    shelf.replaceChildren();
    for (const [index, saved] of pages.entries()) {
      const b = document.createElement("button");
      b.setAttribute("aria-label", "Wear drawing " + (pages.length - index));
      b.style.background = saved.color[0];
      const thumb = document.createElement("canvas");
      thumb.width = thumb.height = 84;
      thumb.getContext("2d").drawImage(stamp(saved.page), 0, 0, 84, 84);
      b.append(thumb);
      b.onclick = () => {
        remember();
        page = saved.page;
        color = saved.color;
        refresh();
      };
      shelf.append(b);
    }
    $("petPrint").hidden = !look.pet || look.pet === "none";
    dialog.showModal();
    dialog.scrollTop = 0;
    render();
  };
}
