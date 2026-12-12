// Zoey’s Sparkle Studio v3 — Procedural High-Res Seamless Fabric Pattern Generator
// Renders crisp 512x512 tileable fabric textures sampled directly inside the WebGL shader!

const PATTERN_CACHE = new Map();

function drawStar(ctx, cx, cy, r, pts = 5) {
  ctx.beginPath();
  for (let i = 0; i < pts * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / pts;
    const rad = i % 2 === 0 ? r : r * 0.42;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawHeart(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.6);
  ctx.bezierCurveTo(cx - s * 0.2, cy + s * 0.1, cx - s * 1.1, cy - s * 0.1, cx - s * 0.58, cy - s * 0.5);
  ctx.bezierCurveTo(cx - s * 0.25, cy - s * 0.9, cx, cy - s * 0.48, cx, cy - s * 0.25);
  ctx.bezierCurveTo(cx, cy - s * 0.48, cx + s * 0.25, cy - s * 0.9, cx + s * 0.58, cy - s * 0.5);
  ctx.bezierCurveTo(cx + s * 1.1, cy - s * 0.1, cx + s * 0.2, cy + s * 0.1, cx, cy + s * 0.6);
  ctx.closePath();
}

function drawFlower(ctx, cx, cy, r, col) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = col;
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * r * 0.65, Math.sin(a) * r * 0.65, r * 0.48, r * 0.34, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ffd60a";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Deterministic pseudo-random so textures look consistent across renders
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getPatternCanvas(patId) {
  if (!patId) return null;
  if (PATTERN_CACHE.has(patId)) return PATTERN_CACHE.get(patId);

  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, S, S);
  const rng = mulberry32(patId.split("").reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7));

  if (patId === "dots") {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    const step = 48;
    for (let y = 0; y < S; y += step) {
      for (let x = 0; x < S; x += step) {
        const ox = ((y / step) % 2) * (step / 2);
        ctx.beginPath();
        ctx.arc((x + ox) % S, y + step / 2, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (patId === "stripes") {
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(Math.PI / 4);
    for (let i = -S; i < S; i += 34) {
      ctx.fillStyle = "rgba(255,255,255,0.52)";
      ctx.fillRect(i, -S, 14, S * 2);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(i + 18, -S, 4, S * 2);
    }
    ctx.restore();
  } else if (patId === "hearts") {
    const step = 64;
    for (let y = 0; y < S; y += step) {
      for (let x = 0; x < S; x += step) {
        const ox = ((y / step) % 2) * (step / 2);
        const hx = (x + ox + 18) % S;
        const hy = y + 28;
        ctx.fillStyle = (x + y) % 128 === 0 ? "rgba(255,255,255,0.8)" : "rgba(255,230,242,0.68)";
        drawHeart(ctx, hx, hy, 14);
        ctx.fill();
      }
    }
  } else if (patId === "stars") {
    for (let i = 0; i < 65; i++) {
      const x = rng() * S, y = rng() * S;
      const r = 6 + rng() * 11;
      ctx.fillStyle = i % 3 === 0 ? "rgba(255,238,136,0.9)" : "rgba(255,255,255,0.82)";
      drawStar(ctx, x, y, r, i % 4 === 0 ? 4 : 5);
      ctx.fill();
    }
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath();
      ctx.arc(rng() * S, rng() * S, 1.5 + rng() * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (patId === "sparkle") {
    // Rich metallic sequin + four-point sparkle shimmer
    for (let y = 8; y < S; y += 16) {
      for (let x = 8; x < S; x += 16) {
        const ox = ((y / 16) % 2) * 8;
        const bright = rng();
        if (bright > 0.35) {
          ctx.fillStyle = bright > 0.82 ? "rgba(255,255,255,0.88)" : (bright > 0.6 ? "rgba(255,235,140,0.65)" : "rgba(255,255,255,0.3)");
          ctx.beginPath();
          ctx.arc((x + ox) % S, y, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    for (let i = 0; i < 28; i++) {
      const x = rng() * S, y = rng() * S;
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      drawStar(ctx, x, y, 9 + rng() * 8, 4);
      ctx.fill();
    }
  } else if (patId === "flowers") {
    const palette = ["rgba(255,255,255,0.88)", "rgba(255,220,235,0.88)", "rgba(255,244,190,0.86)", "rgba(220,240,255,0.85)"];
    const step = 76;
    for (let y = 26; y < S; y += step) {
      for (let x = 26; x < S; x += step) {
        const ox = ((Math.floor(y / step)) % 2) * 36;
        const fx = (x + ox + (rng() - 0.5) * 14) % S;
        const fy = y + (rng() - 0.5) * 14;
        // little leaves
        ctx.fillStyle = "rgba(120,220,145,0.65)";
        ctx.beginPath();
        ctx.ellipse(fx + 14, fy + 10, 9, 4.5, 0.5, 0, Math.PI * 2);
        ctx.fill();
        drawFlower(ctx, fx, fy, 13 + rng() * 5, palette[Math.floor(rng() * palette.length)]);
      }
    }
  } else if (patId === "leo") {
    for (let i = 0; i < 75; i++) {
      const x = rng() * S, y = rng() * S;
      const rx = 10 + rng() * 9, ry = 8 + rng() * 7;
      const rot = rng() * Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = "rgba(218,162,92,0.62)";
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(74,38,16,0.78)";
      ctx.lineWidth = 4.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, rx * 0.9, 0.3, 2.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, rx * 0.9, 3.3, 5.6);
      ctx.stroke();
      ctx.restore();
    }
  } else if (patId === "tiedye") {
    // Lush pastel watercolor tie-dye swirls
    const blobs = [
      ["#ff5fa2", 0.72], ["#ffd60a", 0.68], ["#2ec4b6", 0.68],
      ["#9b5de5", 0.68], ["#4cc9f0", 0.65], ["#ff9505", 0.62]
    ];
    for (let i = 0; i < 36; i++) {
      const x = rng() * S, y = rng() * S, r = 55 + rng() * 85;
      const [col, alpha] = blobs[i % blobs.length];
      ctx.globalAlpha = alpha;
      // Wrap across all 9 tile neighbors for 100% seamless tiling!
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          const bx = x + ox, by = y + oy;
          if (bx + r < 0 || bx - r > S || by + r < 0 || by - r > S) continue;
          const grad = ctx.createRadialGradient(bx, by, 4, bx, by, r);
          grad.addColorStop(0, col);
          grad.addColorStop(0.55, col + "88");
          grad.addColorStop(1, col + "00");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  } else if (patId === "scales") {
    // Iridescent mermaid scales
    const r = 24;
    for (let row = 0; row < S / (r * 0.85) + 2; row++) {
      for (let col = -1; col < S / (r * 1.7) + 2; col++) {
        const cx = col * r * 1.7 + (row % 2) * (r * 0.85);
        const cy = row * r * 0.85;
        const g = ctx.createRadialGradient(cx, cy - r * 0.3, 2, cx, cy, r);
        g.addColorStop(0, "rgba(255,255,255,0.68)");
        g.addColorStop(0.6, "rgba(114,239,221,0.35)");
        g.addColorStop(1, "rgba(131,56,236,0.45)");
        ctx.fillStyle = g;
        ctx.strokeStyle = "rgba(255,255,255,0.72)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI);
        ctx.fill();
        ctx.stroke();
      }
    }
  } else if (patId === "plaid") {
    const step = 64;
    for (let i = 0; i < S; i += step) {
      ctx.fillStyle = "rgba(255,255,255,0.36)";
      ctx.fillRect(i, 0, 22, S);
      ctx.fillRect(0, i, S, 22);
      ctx.fillStyle = "rgba(255,255,255,0.58)";
      ctx.fillRect(i + 34, 0, 5, S);
      ctx.fillRect(0, i + 34, S, 5);
      ctx.fillStyle = "rgba(90,24,154,0.18)";
      ctx.fillRect(i + 44, 0, 10, S);
      ctx.fillRect(0, i + 44, S, 10);
    }
  } else if (patId === "galaxy") {
    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, "rgba(36,0,70,0.82)");
    bg.addColorStop(0.5, "rgba(114,9,183,0.72)");
    bg.addColorStop(1, "rgba(58,134,255,0.76)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);
    const neb = ["#f72585", "#4cc9f0", "#c77dff", "#72efdd"];
    for (let i = 0; i < 18; i++) {
      const x = rng() * S, y = rng() * S, r = 50 + rng() * 90;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, neb[i % neb.length] + "99");
      g.addColorStop(1, neb[i % neb.length] + "00");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 130; i++) {
      ctx.fillStyle = i % 5 === 0 ? "#ffd60a" : "#ffffff";
      const x = rng() * S, y = rng() * S;
      if (i % 9 === 0) {
        drawStar(ctx, x, y, 4 + rng() * 5, 4);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, 1 + rng() * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (patId === "ombre") {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, "rgba(255,45,149,0.72)");
    g.addColorStop(0.35, "rgba(255,149,5,0.68)");
    g.addColorStop(0.7, "rgba(255,214,10,0.68)");
    g.addColorStop(1, "rgba(114,239,221,0.72)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }

  PATTERN_CACHE.set(patId, c);
  return c;
}
