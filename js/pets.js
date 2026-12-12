// Zoey’s Sparkle Studio v4 — 6 Adorable Chibi-Outlined Pet Sidekicks!
// Grounded precisely at FOOT_SOLE_Y = 1094 beside the model's right foot (cx = 715),
// with optional hopOffset (0..1) so the pet bounds happily down the 3D runway!

import { petBow } from "./prints.js?v=9";

export function drawPet(ctx, petId, hopPhase = 0, look = null) {
  if (!petId || petId === "none") return;
  const hop = Math.abs(Math.sin(hopPhase)) * 22;
  const tilt = Math.sin(hopPhase) * 0.08;

  ctx.save();
  ctx.translate(718, 1020 - hop);
  ctx.rotate(tilt);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (petId === "puppy") drawPuppy(ctx);
  else if (petId === "kitty") drawKitty(ctx);
  else if (petId === "unicorn") drawMiniUnicorn(ctx);
  else if (petId === "bunny") drawBunny(ctx);
  else if (petId === "fox") drawFox(ctx);
  else if (petId === "dragon") drawDragon(ctx);
  petBow(ctx,look);

  ctx.restore();
}

function drawChibiEyes(ctx, lx, rx, y, irisCol = "#2b1912") {
  for (const x of [lx, rx]) {
    ctx.fillStyle = irisCol;
    ctx.beginPath(); ctx.ellipse(x, y, 8.5, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(x - 3, y - 3.5, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 2.5, y + 3, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  // Rosy cheeks
  ctx.fillStyle = "rgba(255, 120, 155, 0.55)";
  ctx.beginPath(); ctx.ellipse(lx - 13, y + 10, 9, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(rx + 13, y + 10, 9, 5.5, 0, 0, Math.PI * 2); ctx.fill();
}

function drawPuppy(ctx) {
  // Tail wagging
  ctx.fillStyle = "#f7d9b0";
  ctx.strokeStyle = "#4b2d22";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(42, 34, 18, 10, -0.7, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  // Body & paws seated neatly at y = +70 (world y=1090)
  ctx.fillStyle = "#fff1dc";
  ctx.beginPath(); ctx.ellipse(0, 36, 40, 36, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (const px of [-20, 20]) {
    ctx.fillStyle = "#fff1dc";
    ctx.beginPath(); ctx.ellipse(px, 65, 14, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Floppy golden ears
  ctx.fillStyle = "#d99b66";
  ctx.beginPath(); ctx.ellipse(-48, -10, 18, 34, 0.28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(48, -10, 18, 34, -0.28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Round head
  ctx.fillStyle = "#fff1dc";
  ctx.beginPath(); ctx.ellipse(0, -18, 48, 42, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Cute forehead patch
  ctx.fillStyle = "#e6b482";
  ctx.beginPath(); ctx.ellipse(-20, -28, 16, 13, -0.3, 0, Math.PI * 2); ctx.fill();

  drawChibiEyes(ctx, -18, 18, -18);

  // Nose & happy tongue
  ctx.fillStyle = "#4b2d22";
  ctx.beginPath(); ctx.ellipse(0, -6, 6.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ff6b9d";
  ctx.beginPath(); ctx.arc(0, 6, 6, 0, Math.PI); ctx.fill();
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-10, 2); ctx.quadraticCurveTo(-5, 8, 0, 2);
  ctx.quadraticCurveTo(5, 8, 10, 2);
  ctx.stroke();

  // Pink bow on head!
  ctx.fillStyle = "#ff4d94"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(-11, -58, 12, 8, -0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(11, -58, 12, 8, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ffd60a";
  ctx.beginPath(); ctx.arc(0, -58, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawKitty(ctx) {
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 5;
  // Curled tail
  ctx.beginPath();
  ctx.moveTo(32, 48); ctx.bezierCurveTo(68, 46, 70, 4, 48, 2);
  ctx.lineWidth = 14; ctx.strokeStyle = "#4b2d22"; ctx.stroke();
  ctx.lineWidth = 7; ctx.strokeStyle = "#f9d6b5"; ctx.stroke();

  // Body + paws
  ctx.lineWidth = 5; ctx.strokeStyle = "#4b2d22"; ctx.fillStyle = "#ffe5cc";
  ctx.beginPath(); ctx.ellipse(0, 38, 36, 34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (const px of [-18, 18]) {
    ctx.beginPath(); ctx.ellipse(px, 66, 13, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Pointy ears
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#ffe5cc";
    ctx.beginPath();
    ctx.moveTo(side * 16, -48); ctx.lineTo(side * 46, -74); ctx.lineTo(side * 44, -28);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ff9ebb";
    ctx.beginPath();
    ctx.moveTo(side * 22, -46); ctx.lineTo(side * 41, -63); ctx.lineTo(side * 40, -34);
    ctx.closePath(); ctx.fill();
  }

  // Head
  ctx.fillStyle = "#ffe5cc";
  ctx.beginPath(); ctx.ellipse(0, -18, 46, 40, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  drawChibiEyes(ctx, -18, 18, -18, "#2d6a4f");

  // Nose, smile & whiskers
  ctx.fillStyle = "#ff5fa2";
  ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(5, -6); ctx.lineTo(0, -1); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-9, 3); ctx.quadraticCurveTo(-4, 9, 0, 3); ctx.quadraticCurveTo(4, 9, 9, 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-40, -10); ctx.lineTo(-56, -13); ctx.moveTo(-40, -2); ctx.lineTo(-56, -1);
  ctx.moveTo(40, -10); ctx.lineTo(56, -13); ctx.moveTo(40, -2); ctx.lineTo(56, -1);
  ctx.stroke();

  // Lavender collar + gold bell
  ctx.strokeStyle = "#9b5de5"; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(-24, 18); ctx.quadraticCurveTo(0, 28, 24, 18); ctx.stroke();
  ctx.fillStyle = "#ffd60a"; ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 26, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawMiniUnicorn(ctx) {
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 5;
  // Rainbow tail
  const tg = ctx.createLinearGradient(25, 25, 70, 55);
  tg.addColorStop(0, "#ff5fa2"); tg.addColorStop(0.5, "#ffd60a"); tg.addColorStop(1, "#4cc9f0");
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.moveTo(28, 36); ctx.bezierCurveTo(68, 20, 74, 58, 42, 62); ctx.closePath();
  ctx.fill(); ctx.stroke();

  // Body & hooves
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.ellipse(0, 36, 38, 34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (const px of [-18, 18]) {
    ctx.fillStyle = "#c77dff";
    ctx.beginPath(); ctx.ellipse(px, 66, 12, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Ears + rainbow mane tuft
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(side * 16, -48); ctx.lineTo(side * 38, -74); ctx.lineTo(side * 38, -32);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // Head
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.ellipse(0, -18, 46, 40, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Pastel mane puffs
  const mane = [["-22", "-54", "#ff7aa2"], ["-6", "-60", "#ffd60a"], ["14", "-56", "#72efdd"], ["28", "-46", "#c77dff"]];
  for (const [mx, my, col] of mane) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(Number(mx), Number(my), 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Golden spiral horn!
  ctx.fillStyle = "#ffd60a";
  ctx.beginPath();
  ctx.moveTo(-10, -56); ctx.lineTo(0, -96); ctx.lineTo(10, -56); ctx.closePath();
  ctx.fill(); ctx.stroke();

  drawChibiEyes(ctx, -18, 18, -16, "#5a189a");
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.arc(0, -2, 8, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
}

function drawBunny(ctx) {
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 5;
  // Fluffy cotton tail
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(38, 44, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // Body & paws
  ctx.beginPath(); ctx.ellipse(0, 38, 38, 34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (const px of [-18, 18]) {
    ctx.beginPath(); ctx.ellipse(px, 66, 13, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Tall bunny ears
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.ellipse(side * 22, -74, 15, 38, side * 0.14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffb6de";
    ctx.beginPath(); ctx.ellipse(side * 22, -72, 7.5, 25, side * 0.14, 0, Math.PI * 2); ctx.fill();
  }

  // Head
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.ellipse(0, -18, 46, 40, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  drawChibiEyes(ctx, -18, 18, -18);

  ctx.fillStyle = "#ff8fab";
  ctx.beginPath(); ctx.ellipse(0, -6, 5.5, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-8, 3); ctx.quadraticCurveTo(-4, 8, 0, 3); ctx.quadraticCurveTo(4, 8, 8, 3);
  ctx.stroke();
}

function drawFox(ctx) {
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 5;
  // Big fluffy white-tipped fox tail
  ctx.fillStyle = "#ff924c";
  ctx.beginPath(); ctx.ellipse(46, 36, 26, 16, -0.45, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff5eb";
  ctx.beginPath(); ctx.arc(62, 26, 11, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = "#ff924c";
  ctx.beginPath(); ctx.ellipse(0, 38, 36, 34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff5eb";
  ctx.beginPath(); ctx.ellipse(0, 42, 20, 22, 0, 0, Math.PI * 2); ctx.fill();
  for (const px of [-17, 17]) {
    ctx.fillStyle = "#4b2d22";
    ctx.beginPath(); ctx.ellipse(px, 66, 12, 8.5, 0, 0, Math.PI * 2); ctx.fill();
  }

  // Big fennec fox ears
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#ff924c";
    ctx.beginPath();
    ctx.moveTo(side * 14, -46); ctx.lineTo(side * 56, -80); ctx.lineTo(side * 46, -24);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fff1dc";
    ctx.beginPath();
    ctx.moveTo(side * 22, -45); ctx.lineTo(side * 47, -67); ctx.lineTo(side * 41, -30);
    ctx.closePath(); ctx.fill();
  }

  // Head with cream cheeks
  ctx.fillStyle = "#ff924c";
  ctx.beginPath(); ctx.ellipse(0, -18, 46, 39, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff5eb";
  ctx.beginPath(); ctx.ellipse(0, -2, 36, 22, 0, 0, Math.PI * 2); ctx.fill();

  drawChibiEyes(ctx, -18, 18, -18);
  ctx.fillStyle = "#4b2d22";
  ctx.beginPath(); ctx.ellipse(0, -6, 5.5, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 1, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
}

function drawDragon(ctx) {
  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 5;
  // Little mint wings
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#ffd60a";
    ctx.beginPath();
    ctx.moveTo(side * 26, 24); ctx.quadraticCurveTo(side * 68, -6, side * 56, 34);
    ctx.quadraticCurveTo(side * 42, 42, side * 26, 38); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }

  // Mint dragon body & belly
  ctx.fillStyle = "#57cc99";
  ctx.beginPath(); ctx.ellipse(0, 38, 38, 34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#fff3b0";
  ctx.beginPath(); ctx.ellipse(0, 42, 22, 22, 0, 0, Math.PI * 2); ctx.fill();
  for (const px of [-18, 18]) {
    ctx.fillStyle = "#57cc99";
    ctx.beginPath(); ctx.ellipse(px, 66, 13, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Cute little gold horns
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#ffd60a";
    ctx.beginPath();
    ctx.moveTo(side * 14, -52); ctx.lineTo(side * 26, -78); ctx.lineTo(side * 30, -46);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // Head
  ctx.fillStyle = "#57cc99";
  ctx.beginPath(); ctx.ellipse(0, -18, 46, 40, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  drawChibiEyes(ctx, -18, 18, -18, "#7209b7");

  ctx.strokeStyle = "#4b2d22"; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.arc(0, -1, 10, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
}
