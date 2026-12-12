// Zoey’s Sparkle Studio v3 — High-Detail Chibi-Style Accessory Overlays (832x1248 coordinate space)
// Matches the warm dark-brown (#4b2d22) rounded outline & soft cel shading of doll/body.png

export function renderBackAccessories(ctx, look) {
  const accs = look.accs || [];
  if (accs.includes("butterflies")) {
    drawButterflyWings(ctx);
  }
}

export function renderFrontAccessories(ctx, look, hands = ctx) {
  const accs = look.accs || [];
  if (accs.includes("boa")) drawFeatherBoa(ctx);
  if (accs.includes("necklace")) drawGemNecklace(ctx);
  if (accs.includes("earrings")) drawSparkleHoops(ctx);
  if (accs.includes("headband")) drawPearlHeadband(ctx);
  if (accs.includes("tiara")) drawPrincessTiara(ctx);
  if (accs.includes("heartsunglasses")) drawHeartSunglasses(ctx);
  if (accs.includes("starglasses")) drawStarSunglasses(ctx);
  if (accs.includes("wand")) drawStarWand(hands);
  if (accs.includes("purse")) drawGlamPurse(hands);
}

function drawButterflyWings(ctx) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(417, 690);
    ctx.scale(side, 1);

    // Upper wing
    const g1 = ctx.createLinearGradient(0, -180, 290, 40);
    g1.addColorStop(0, "rgba(255, 110, 199, 0.92)");
    g1.addColorStop(0.45, "rgba(180, 120, 255, 0.90)");
    g1.addColorStop(1, "rgba(114, 239, 221, 0.92)");
    ctx.fillStyle = g1;
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(40, -15);
    ctx.bezierCurveTo(135, -185, 310, -190, 295, -45);
    ctx.bezierCurveTo(285, 35, 185, 65, 55, 25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lower wing
    const g2 = ctx.createLinearGradient(40, 20, 220, 210);
    g2.addColorStop(0, "rgba(255, 214, 102, 0.92)");
    g2.addColorStop(0.5, "rgba(255, 110, 180, 0.90)");
    g2.addColorStop(1, "rgba(155, 93, 229, 0.92)");
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.moveTo(50, 20);
    ctx.bezierCurveTo(205, 55, 255, 165, 165, 205);
    ctx.bezierCurveTo(95, 235, 45, 145, 40, 40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wing inner shimmer spots
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.beginPath(); ctx.ellipse(215, -80, 32, 22, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(150, -35, 18, 13, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(155, 125, 24, 18, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd60a";
    ctx.beginPath(); ctx.arc(245, -35, 10, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(118, 148, 8, 0, Math.PI * 2); ctx.fill();

    ctx.restore();
  }
  ctx.restore();
}

function drawPrincessTiara(ctx) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // Delicate curved silver-gold filigree tiara sitting cleanly on forehead crown
  const grad = ctx.createLinearGradient(310, 140, 524, 240);
  grad.addColorStop(0, "#fff5cc");
  grad.addColorStop(0.5, "#ffd60a");
  grad.addColorStop(1, "#f4a261");

  ctx.fillStyle = grad;
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 6.5;

  ctx.beginPath();
  ctx.moveTo(316, 226);
  ctx.quadraticCurveTo(336, 175, 355, 198);
  ctx.quadraticCurveTo(372, 142, 392, 182);
  ctx.quadraticCurveTo(417, 114, 442, 182);
  ctx.quadraticCurveTo(462, 142, 479, 198);
  ctx.quadraticCurveTo(498, 175, 518, 226);
  ctx.quadraticCurveTo(417, 206, 316, 226);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner highlight rim
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(334, 214);
  ctx.quadraticCurveTo(417, 196, 500, 214);
  ctx.stroke();

  // Center heart diamond gem
  ctx.fillStyle = "#ff4d94";
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(417, 150);
  ctx.lineTo(432, 174);
  ctx.lineTo(417, 196);
  ctx.lineTo(402, 174);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffd6ec";
  ctx.beginPath();
  ctx.moveTo(417, 155);
  ctx.lineTo(426, 173);
  ctx.lineTo(417, 174);
  ctx.closePath();
  ctx.fill();

  // Side gems + pearl tips
  const gems = [[368, 190, "#7fd8ff"], [466, 190, "#7fd8ff"]];
  for (const [gx, gy, col] of gems) {
    ctx.fillStyle = col;
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(gx, gy, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  const pearls = [[417, 134, 8], [372, 162, 6.5], [462, 162, 6.5], [336, 186, 5.5], [498, 186, 5.5]];
  for (const [px, py, r] of pearls) {
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawPearlHeadband(ctx) {
  ctx.save();
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 14;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(417, 385, 184, -Math.PI * 0.87, -Math.PI * 0.13);
  ctx.stroke();

  ctx.strokeStyle = "#ff8fab";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(417, 385, 184, -Math.PI * 0.87, -Math.PI * 0.13);
  ctx.stroke();

  // Row of glossy pearls along arch
  const count = 13;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const a = -Math.PI * 0.84 + t * (Math.PI * 0.68);
    const x = 417 + Math.cos(a) * 184;
    const y = 385 + Math.sin(a) * 184;
    const r = i === 6 ? 13 : 10.5;
    const g = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.7, "#f7e8f0");
    g.addColorStop(1, "#d8bfd0");
    ctx.fillStyle = g;
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSparkleHoops(ctx) {
  ctx.save();
  const ears = [
    [224, 474],
    [611, 474]
  ];
  for (const [ex, ey] of ears) {
    // Outer gold hoop with dark brown chibi outline
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(ex, ey + 14, 18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#ffd60a";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(ex, ey + 14, 18, 0, Math.PI * 2);
    ctx.stroke();

    // Little pink gem drop charm
    ctx.fillStyle = "#ff4d94";
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(ex, ey + 34, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sparkle highlight
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex - 2.5, ey + 31.5, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGemNecklace(ctx) {
  ctx.save();
  // Pearl + gold beaded strand around neck
  const pts = 11;
  for (let i = 0; i < pts; i++) {
    const t = i / (pts - 1);
    const x = 358 + t * 118;
    const y = 594 + Math.sin(t * Math.PI) * 32;
    ctx.fillStyle = i % 2 === 0 ? "#ffffff" : "#ffd60a";
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Heart pendant at bottom center
  const cx = 417, cy = 640;
  ctx.fillStyle = "#ff2d95";
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy + 16);
  ctx.bezierCurveTo(cx - 24, cy + 2, cx - 22, cy - 18, cx, cy - 6);
  ctx.bezierCurveTo(cx + 22, cy - 18, cx + 24, cy + 2, cx, cy + 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(cx - 5, cy - 3, 4.5, 2.8, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHeartSunglasses(ctx) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const drawHeartLens = (cx, cy, s) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.72);
    ctx.bezierCurveTo(cx - s * 0.22, cy + s * 0.3, cx - s * 1.15, cy + s * 0.05, cx - s * 0.75, cy - s * 0.45);
    ctx.bezierCurveTo(cx - s * 0.45, cy - s * 0.85, cx - s * 0.05, cy - s * 0.55, cx, cy - s * 0.25);
    ctx.bezierCurveTo(cx + s * 0.05, cy - s * 0.55, cx + s * 0.45, cy - s * 0.85, cx + s * 0.75, cy - s * 0.45);
    ctx.bezierCurveTo(cx + s * 1.15, cy + s * 0.05, cx + s * 0.22, cy + s * 0.3, cx, cy + s * 0.72);
    ctx.closePath();
  };

  // Bridge & temples
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(240, 405); ctx.lineTo(282, 405);
  ctx.moveTo(382, 405); ctx.lineTo(452, 405);
  ctx.moveTo(552, 405); ctx.lineTo(594, 405);
  ctx.stroke();

  ctx.strokeStyle = "#ff4d94";
  ctx.lineWidth = 5;
  ctx.stroke();

  for (const cx of [332, 502]) {
    const cy = 416;
    const g = ctx.createLinearGradient(cx - 45, cy - 45, cx + 45, cy + 45);
    g.addColorStop(0, "rgba(255, 95, 162, 0.88)");
    g.addColorStop(0.5, "rgba(210, 40, 120, 0.84)");
    g.addColorStop(1, "rgba(131, 56, 236, 0.88)");
    drawHeartLens(cx, cy, 58);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 11;
    ctx.stroke();
    ctx.strokeStyle = "#ffccd5";
    ctx.lineWidth = 5;
    ctx.stroke();

    // Glossy diagonal reflection
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy - 18);
    ctx.lineTo(cx - 8, cy - 30);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStarSunglasses(ctx) {
  ctx.save();
  ctx.lineJoin = "round";
  const drawStarLens = (cx, cy, r) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? r : r * 0.52;
      const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(240, 404); ctx.lineTo(282, 404);
  ctx.moveTo(382, 404); ctx.lineTo(452, 404);
  ctx.moveTo(552, 404); ctx.lineTo(594, 404);
  ctx.stroke();
  ctx.strokeStyle = "#ffd60a";
  ctx.lineWidth = 5;
  ctx.stroke();

  for (const cx of [332, 502]) {
    const cy = 414;
    const g = ctx.createLinearGradient(cx - 45, cy - 45, cx + 45, cy + 45);
    g.addColorStop(0, "rgba(76, 201, 240, 0.88)");
    g.addColorStop(0.5, "rgba(114, 9, 183, 0.88)");
    g.addColorStop(1, "rgba(32, 16, 64, 0.92)");
    drawStarLens(cx, cy, 58);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "#4b2d22";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = "#ffd60a";
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx - 22, cy - 12);
    ctx.lineTo(cx - 4, cy - 26);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFeatherBoa(ctx) {
  ctx.save();
  // Fluffy pastel-pink cloud puffs draped around shoulders
  const puffs = [
    [325, 615, 28], [352, 632, 30], [385, 642, 31], [417, 646, 32],
    [450, 642, 31], [483, 632, 30], [510, 615, 28],
    [306, 650, 26], [298, 690, 25], [295, 730, 24],
    [528, 650, 26], [536, 690, 25], [539, 730, 24]
  ];
  // Outer outline pass
  ctx.fillStyle = "#4b2d22";
  for (const [x, y, r] of puffs) {
    ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.fill();
  }
  // Base fluffy fill
  for (const [x, y, r] of puffs) {
    const g = ctx.createRadialGradient(x - 6, y - 6, 4, x, y, r);
    g.addColorStop(0, "#ffe0f0");
    g.addColorStop(0.6, "#ff8fab");
    g.addColorStop(1, "#ff5fa2");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // Subtle sparkle flecks
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (const [x, y] of [[350,625],[417,638],[485,626],[304,685],[534,685]]) {
    ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawStarWand(ctx) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Held angled up-left from left hand (212, 800)
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.moveTo(220, 825);
  ctx.lineTo(138, 645);
  ctx.stroke();

  ctx.strokeStyle = "#ffd6ec";
  ctx.lineWidth = 8;
  ctx.stroke();

  // Flowing ribbons
  ctx.strokeStyle = "#ff4d94";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(148, 668);
  ctx.bezierCurveTo(105, 695, 138, 725, 98, 755);
  ctx.stroke();
  ctx.strokeStyle = "#4cc9f0";
  ctx.beginPath();
  ctx.moveTo(148, 668);
  ctx.bezierCurveTo(175, 700, 145, 735, 172, 768);
  ctx.stroke();

  // Golden star tip
  const sx = 132, sy = 632, r = 42;
  const g = ctx.createRadialGradient(sx - 6, sy - 6, 4, sx, sy, r);
  g.addColorStop(0, "#fff8cc");
  g.addColorStop(0.55, "#ffd60a");
  g.addColorStop(1, "#ff9505");
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const x = sx + Math.cos(a) * rad, y = sy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 6;
  ctx.stroke();

  // Inner heart jewel
  ctx.fillStyle = "#ff2d95";
  ctx.beginPath();
  ctx.arc(sx, sy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(sx - 3, sy - 3, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGlamPurse(ctx) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Hanging neatly from right hand (620, 815)
  const cx = 634, cy = 895;

  // Gold chain strap
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(608, 868);
  ctx.quadraticCurveTo(626, 795, 658, 868);
  ctx.stroke();
  ctx.strokeStyle = "#ffd60a";
  ctx.lineWidth = 5.5;
  ctx.stroke();

  // Purse body (rounded glam handbag)
  const g = ctx.createLinearGradient(cx - 48, cy - 35, cx + 48, cy + 45);
  g.addColorStop(0, "#ff7aa2");
  g.addColorStop(1, "#e0218a");
  ctx.fillStyle = g;
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(cx - 48, cy - 34, 96, 76, 18);
  ctx.fill();
  ctx.stroke();

  // Flap
  ctx.fillStyle = "#ff9ebb";
  ctx.beginPath();
  ctx.moveTo(cx - 48, cy - 18);
  ctx.quadraticCurveTo(cx, cy + 16, cx + 48, cy - 18);
  ctx.lineTo(cx + 48, cy - 30);
  ctx.quadraticCurveTo(cx + 48, cy - 34, cx + 40, cy - 34);
  ctx.lineTo(cx - 40, cy - 34);
  ctx.quadraticCurveTo(cx - 48, cy - 34, cx - 48, cy - 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Gold bow / heart clasp
  ctx.fillStyle = "#ffd60a";
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy + 2, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
