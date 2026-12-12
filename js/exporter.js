// Zoey’s Sparkle Studio v3 — Magazine Cover PNG Exporter, Animated Video Highlight Reel Recorder & iOS Photos Bridge
import { DOLL_W, DOLL_H, compositeDoll } from "./dollEngine.js?v=9";
import { cameraShutter, fanfare } from "./audio.js?v=9";

const filePrefix = "zoeys-sparkle-studio";

// Reuse the same embedded artwork in the offline game and in exported keepsakes.
function drawStudioLogo(ctx, cx, top, width) {
  const mark = document.getElementById("studioLogo");
  if (mark?.naturalWidth) {
    ctx.drawImage(mark, cx - width / 2, top, width, width * 224 / 400);
  } else {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 " + width / 8 + "px system-ui, sans-serif";
    ctx.fillStyle = "#bd1b62";
    ctx.fillText("Zoey’s Sparkle Studio", cx, top + width / 3, width);
    ctx.restore();
  }
}

function drawMagazineCoverToCanvas(ctx, W, H, dollCanvas, meta) {
  // Glossy editorial pink-pearl gradient background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#fff8fc");
  bg.addColorStop(0.55, "#ffe4f2");
  bg.addColorStop(1, "#e7c6ff");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle sunburst spotlight rays behind Zoey
  ctx.save();
  ctx.translate(W / 2, H * 0.52);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-42, -H);
    ctx.lineTo(42, -H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.textAlign = "center";
  drawStudioLogo(ctx, W / 2, 18, 360);

  // Subhead
  ctx.fillStyle = "#7209b7";
  ctx.font = "700 28px 'Arial Rounded MT Bold', system-ui, sans-serif";
  ctx.fillText((meta.edition || "SUPERSTAR ISSUE").toUpperCase(), W / 2, 245, W - 90);

  // Zoey Doll centered cleanly
  const targetH = H * 0.69;
  const targetW = targetH * (DOLL_W / DOLL_H);
  ctx.save();
  ctx.shadowColor = "rgba(131,56,236,0.25)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 12;
  ctx.drawImage(dollCanvas, (W - targetW) / 2, 223, targetW, targetH);
  ctx.restore();

  // Editorial Cover Callout Badges
  ctx.save();
  ctx.fillStyle = "#ffd60a";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(W - 125, 290, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#a4133c";
  ctx.font = "900 28px 'Arial Rounded MT Bold', system-ui, sans-serif";
  ctx.fillText("SCORE", W - 125, 280);
  ctx.font = "900 42px 'Arial Rounded MT Bold', system-ui, sans-serif";
  ctx.fillText(String(meta.score || "30") + "★", W - 125, 322);
  ctx.restore();

  // Tilted Winner Banner Ribbon
  ctx.save();
  ctx.translate(W / 2, H - 155);
  ctx.rotate(-0.045);
  ctx.fillStyle = "rgba(255, 45, 149, 0.94)";
  ctx.fillRect(-W * 0.56, -42, W * 1.12, 84);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 58px 'Arial Rounded MT Bold', system-ui, sans-serif";
  ctx.fillText(((meta.starName || "ZOEY") + " WINS!").toUpperCase(), 0, 20);
  ctx.restore();

  // Bottom Tagline
  ctx.fillStyle = "#5a189a";
  ctx.font = "700 30px 'Arial Rounded MT Bold', system-ui, sans-serif";
  ctx.fillText(meta.tagline || "Fashion Champion!", W / 2, H - 46, W - 70);

  // Decorative glossy border
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, W - 18, H - 18);
}

export const BOOTH_FRAMES = [
  { id: "hearts",  label: "💖 Pink Hearts",   bg: ["#ffe0f0", "#ffb6de"], border: "#ff2d95", deco: ["💖", "💕", "✨", "🎀"] },
  { id: "stars",   label: "⭐ Gold Star",     bg: ["#fff8d6", "#ffe394"], border: "#ffb703", deco: ["⭐", "🌟", "👑", "✨"] },
  { id: "rainbow", label: "🌈 Rainbow Cloud", bg: ["#d8f3ff", "#e7c6ff"], border: "#8338ec", deco: ["🌈", "🦄", "☁️", "✨"] },
  { id: "garden",  label: "🦋 Fairy Garden",  bg: ["#e3fce8", "#ffebf4"], border: "#57cc99", deco: ["🦋", "🌸", "🌺", "🌼"] },
  { id: "disco",   label: "🪩 Neon Disco",    bg: ["#240046", "#7209b7"], border: "#4cc9f0", deco: ["🪩", "⚡", "🎵", "🌟"] }
];

export function renderPhotoBoothCanvas(targetCanvas, look, frameId, starName) {
  const frame = BOOTH_FRAMES.find(f => f.id === frameId) || BOOTH_FRAMES[0];
  const W = 720, H = 900;
  targetCanvas.width = W;
  targetCanvas.height = H;
  const ctx = targetCanvas.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, frame.bg[0]);
  bg.addColorStop(1, frame.bg[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Playful bokeh dots
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    ctx.arc(((i * 137) % W), ((i * 211) % H), 16 + (i % 4) * 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Composite doll + pet cleanly centered
  const dollCanvas = document.createElement("canvas");
  compositeDoll(dollCanvas, look, 0);
  const dh = H * 0.80;
  const dw = dh * (DOLL_W / DOLL_H);
  ctx.save();
  ctx.shadowColor = "rgba(90,24,154,0.22)";
  ctx.shadowBlur = 22;
  ctx.drawImage(dollCanvas, (W - dw) / 2, 54, dw, dh);
  ctx.restore();

  // Polaroid glossy white bottom strip + border
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 28;
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.strokeStyle = frame.border;
  ctx.lineWidth = 8;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(28, H - 122, W - 56, 94);

  ctx.fillStyle = "#722482";
  ctx.font = "900 41px 'Arial Rounded MT Bold', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText((starName || "Zoey") + "’s look", W / 2, H - 78);
  ctx.font = "800 26px 'Arial Rounded MT Bold', system-ui, sans-serif";
  ctx.fillStyle = "#ac205d";
  ctx.fillText("Zoey’s Sparkle Studio", W / 2, H - 44);

  // Cute corner stickers
  ctx.font = "54px serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(frame.deco[0], 78, 80);
  ctx.fillText(frame.deco[1], W - 78, 80);
  ctx.fillText(frame.deco[2], 82, H - 160);
  ctx.fillText(frame.deco[3], W - 82, H - 160);
}

export function downloadPhotoBoothPNG(look, frameId, starName) {
  cameraShutter();
  const c = document.createElement("canvas");
  renderPhotoBoothCanvas(c, look, frameId, starName);
  const dataUrl = c.toDataURL("image/png");
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.savePhoto) {
    window.webkit.messageHandlers.savePhoto.postMessage(dataUrl);
    return true;
  }
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${filePrefix}-${(starName || "zoey").toLowerCase()}-photo-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

export function exportMagazineCoverPNG(look, meta) {
  cameraShutter();
  const dollCanvas = document.createElement("canvas");
  compositeDoll(dollCanvas, look, 0);

  const W = 900, H = 1230;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  drawMagazineCoverToCanvas(ctx, W, H, dollCanvas, meta);

  const dataUrl = c.toDataURL("image/png");

  // If running inside the Swift iOS app, send directly to native Photos Library!
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.savePhoto) {
    window.webkit.messageHandlers.savePhoto.postMessage(dataUrl);
    return true;
  }

  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${filePrefix}-cover-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

// Renders a real 5-second animated 1080x1480 vertical highlight reel video in-browser!
export async function exportRunwayHighlightVideo(look, meta, onStatus) {
  if (typeof MediaRecorder === "undefined") {
    exportMagazineCoverPNG(look, meta);
    return false;
  }
  const dollCanvas = document.createElement("canvas");
  compositeDoll(dollCanvas, look, 0);

  const W = 720, H = 984;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");

  const stream = c.captureStream(30);
  const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : (MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "");
  const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  const done = new Promise(resolve => {
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: rec.mimeType || mime || "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${filePrefix}-reel-${Date.now()}.${blob.type.includes("mp4") ? "mp4" : "webm"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      resolve(true);
    };
  });

  // Confetti seeds
  const conf = Array.from({ length: 65 }, (_, i) => ({
    x: (i * 97) % W,
    y: -((i * 53) % H),
    vy: 5 + (i % 6) * 1.4,
    rot: i,
    col: ["#ff2d95", "#ffd60a", "#4cc9f0", "#8fe388", "#c77dff"][i % 5]
  }));

  if (onStatus) onStatus("Recording highlight reel...");
  rec.start();
  const totalFrames = 135; // 4.5 seconds @ 30fps

  for (let f = 0; f < totalFrames; f++) {
    const p = f / totalFrames;
    if (p < 0.25) {
      // Scene 1: Sparkling Venue Intro Card
      const t = p / 0.25;
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, "#2d1b4e");
      g.addColorStop(0.5, "#7209b7");
      g.addColorStop(1, "#ff2d95");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      const sc = 0.75 + 0.25 * Math.sin(t * Math.PI * 0.5);
      ctx.scale(sc, sc);
      ctx.textAlign = "center";
      drawStudioLogo(ctx, 0, -206, 580);
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 32px 'Arial Rounded MT Bold', system-ui, sans-serif";
      ctx.fillText(meta.tagline || "Superstar Edition", 0, 178, W - 80);
      ctx.restore();
    } else if (p < 0.65) {
      // Scene 2: Sparkling Twirl Showcase
      const t = (p - 0.25) / 0.4;
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#1d0f3a");
      g.addColorStop(0.65, "#4a1c7a");
      g.addColorStop(1, "#ff2d95");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      // Floor catwalk glow
      ctx.fillStyle = "rgba(255, 95, 162, 0.7)";
      ctx.beginPath();
      ctx.moveTo(W * 0.35, H * 0.68);
      ctx.lineTo(W * 0.65, H * 0.68);
      ctx.lineTo(W * 0.92, H);
      ctx.lineTo(W * 0.08, H);
      ctx.closePath();
      ctx.fill();

      // Twirling Zoey
      const spinX = Math.cos(t * Math.PI * 2);
      const bobY = Math.sin(t * Math.PI * 6) * 10;
      const dh = H * 0.68, dw = dh * (DOLL_W / DOLL_H);
      ctx.save();
      ctx.translate(W / 2, H * 0.54 + bobY);
      ctx.scale(Math.abs(spinX) < 0.14 ? 0.14 : spinX, 1);
      ctx.drawImage(dollCanvas, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();

      ctx.fillStyle = "#ffd60a";
      ctx.font = "900 46px 'Arial Rounded MT Bold', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("★ SUPERSTAR LOOK ★", W / 2, 92);
    } else {
      // Scene 3: Magazine Cover Reveal + Confetti
      ctx.save();
      ctx.scale(W / 900, H / 1230);
      drawMagazineCoverToCanvas(ctx, 900, 1230, dollCanvas, meta);
      ctx.restore();
    }

    // Falling confetti overlay on scenes 2 & 3
    if (p >= 0.25) {
      for (const pt of conf) {
        pt.y += pt.vy;
        if (pt.y > H + 20) pt.y = -20;
        ctx.save();
        ctx.translate(pt.x + Math.sin(f * 0.1 + pt.rot) * 14, pt.y);
        ctx.rotate(f * 0.12 + pt.rot);
        ctx.fillStyle = pt.col;
        ctx.fillRect(-6, -10, 12, 20);
        ctx.restore();
      }
    }

    await new Promise(r => setTimeout(r, 33));
  }

  rec.stop();
  fanfare();
  if (onStatus) onStatus("Saved!");
  return done;
}
