// Saved pages are compact brush paths. The preview, outfit, cheek decals,
// bow and stage all use the same transparent stamp, including after a reload.
import { applyBucket } from "./bucket.js";

const stamps = new WeakMap();
const tiles = new WeakMap();

function flower(ctx) {
  ctx.save();
  ctx.translate(120, 120);
  ctx.fillStyle = "#fffbec";
  for (let i = 0; i < 7; i++) {
    ctx.rotate((Math.PI * 2) / 7);
    ctx.beginPath();
    ctx.ellipse(0, -55, 30, 40, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ffce39";
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ctx.strokeStyle = "#6c3934";
  for (const x of [-14, 14]) {
    ctx.beginPath();
    ctx.ellipse(x, -5, 3, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 3, 10, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
}

export function stamp(sketch) {
  if (stamps.has(sketch)) return stamps.get(sketch);
  const image = document.createElement("canvas");
  image.width = image.height = 240;
  const ctx = image.getContext("2d");
  ctx.lineCap = ctx.lineJoin = "round";
  if (sketch.flower) flower(ctx);
  for (const op of sketch.strokes) {
    if (!Array.isArray(op)) {
      const pixels = ctx.getImageData(0,0,240,240);
      applyBucket(pixels, op.fill, op.at);
      ctx.putImageData(pixels,0,0);
      continue;
    }
    const [ink, width, x, y, ...points] = op;
    ctx.globalCompositeOperation = ink ? "source-over" : "destination-out";
    ctx.fillStyle = ctx.strokeStyle = ink || "black";
    ctx.lineWidth = width;
    ctx.beginPath();
    if (!points.length) {
      ctx.arc(x, y, width / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.moveTo(x, y);
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  }
  stamps.set(sketch, image);
  return image;
}

export function printTile(sketch) {
  if (tiles.has(sketch)) return tiles.get(sketch);
  const tile = document.createElement("canvas");
  tile.width = tile.height = 512;
  const ctx = tile.getContext("2d");
  const image = stamp(sketch);
  // Offset alternate rows and repeat over the edge for a seamless swatch.
  for (let j = 0; j < 4; j++) {
    for (let i = -1; i < 4; i++) {
      ctx.drawImage(image, i * 128 + 8 + (j % 2) * 64, j * 128 + 8, 112, 112);
    }
  }
  tiles.set(sketch, tile);
  return tile;
}

export function petBow(ctx, look) {
  if (!look?.sketch?.bow) return;
  ctx.save();
  ctx.translate(0, 36);
  ctx.strokeStyle = "#512d35";
  ctx.lineWidth = 3.5;
  ctx.fillStyle = look.dress?.[0]?.startsWith("#") ? look.dress[0] : "#ee73b6";
  const ribbon = new Path2D("M1 -4 C47 -37 49 -21 44 11 Q42 28 1 5Z");
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.fill(ribbon);
    ctx.stroke(ribbon);
    ctx.clip(ribbon);
    ctx.drawImage(stamp(look.sketch), 11, -16, 31, 31);
    ctx.restore();
  }
  ctx.fillStyle = "#ffda53";
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
