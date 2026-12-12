import { compositeDoll, isDollReady, wardrobeLayer } from "./dollEngine.js?v=9";

// Keep a single large working canvas. A phone should never need ten full-size
// doll canvases just to offer ten little dress buttons.
let scratch;
const crops = {
  face:   [201, 143, 432, 432],
  hair:   [42, 0, 748, 748],
  dress:  [82, 519, 670, 670],
  shoe:   [220, 960, 390, 202]
};

export function preview(canvas, look, crop, paint = true) {
  if (!isDollReady()) return;
  scratch ??= document.createElement("canvas");
  let source = scratch;
  if (crop === "dress" || crop === "shoe") source = wardrobeLayer(look,crop);
  else compositeDoll(scratch, look, 0, { includePet: false, includeFingerPaint: paint });
  const [x,y,w,h] = crops[crop];
  canvas.width = 168;
  canvas.height = Math.round(168 * h / w);
  canvas.getContext("2d").drawImage(source,x,y,w,h,0,0,canvas.width,canvas.height);
}

export function pictureChoice(label, look, kind, picked) {
  const item = document.createElement("button");
  item.className = "picCard" + (picked ? " picked" : "");
  item.setAttribute("aria-pressed", picked);
  const pic = document.createElement("span");
  pic.className = "picThumb " + kind + "Thumb";
  const canvas = document.createElement("canvas");
  pic.append(canvas);
  preview(canvas, { ...look, accs: [] }, kind, kind === "hair");
  const name = document.createElement("span");
  name.className = "picLbl";
  name.textContent = label;
  item.append(pic,name);
  return item;
}

// Tapping the arrow is an alternative to swiping. Keep the last column
// unobstructed, even when a phone is rotated or a category changes height.
export function trayNavigation(tray, button) {
  const update = () => {
    const limit = tray.scrollHeight - tray.clientHeight;
    button.hidden = limit < 4;
    const end = tray.scrollTop >= limit - 2;
    button.classList.toggle("up", end);
    button.setAttribute("aria-label", end ? "First choices" : "More choices");
  };
  button.onclick = () => {
    const row = tray.querySelector(".picCard, .itemCard");
    const page = row ? row.offsetHeight + 8 : tray.clientHeight - 24;
    tray.scrollTo({
      top: button.classList.contains("up") ? 0 : tray.scrollTop + Math.max(44,page),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
    });
  };
  tray.addEventListener("scroll", update, { passive:true });
  new ResizeObserver(update).observe(tray);
  return update;
}
