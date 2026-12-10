/**
 * 1930s Cuphead / Classic Disney Rubber-Hose Cartoon Drawing Helpers
 */

export const PALETTE = {
  ink: "#1E1612",
  cream: "#F5E8CC",
  creamLight: "#FBF4E4",
  creamDark: "#DEC79A",
  truckYellow: "#F3BA1B",
  truckYellowDark: "#D6930B",
  truckYellowLight: "#FFE066",
  red: "#CF3D32",
  redLight: "#EA5C4F",
  teal: "#2E8477",
  tealLight: "#49A899",
  blue: "#2E67A8",
  m575Blue: "#2C7BE5",
  m575BlueLight: "#6EB0FF",
  m575Body: "#E9DEC7",
  asphalt: "#4F463F",
  asphaltDark: "#3C342E",
  sidewalk: "#D9C7A3",
  skyTop: "#A9D3C5",
  skyMid: "#E6DFBE",
  skyHorizon: "#F7D9A4",
};

/**
 * Draws an iconic 1930s pie-cut cartoon eye.
 */
export function drawPieEye(ctx, x, y, rx, ry, lookX = 0, lookY = 0, blink = false) {
  ctx.save();
  ctx.translate(x, y);

  if (blink) {
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-rx, 0);
    ctx.quadraticCurveTo(0, ry * 0.5, rx, 0);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // White sclera
  ctx.fillStyle = PALETTE.creamLight;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Pie-cut pupil
  const px = Math.max(-rx * 0.35, Math.min(rx * 0.35, lookX * rx * 0.35));
  const py = Math.max(-ry * 0.35, Math.min(ry * 0.35, lookY * ry * 0.35));
  const prx = rx * 0.48;
  const pry = ry * 0.56;

  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.ellipse(px, py, prx, pry, 0, 0.35, Math.PI * 2 - 0.38);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/**
 * Draws a jagged comic starburst for hits, "WALLOP!" moments, and combos.
 */
export function drawComicStarburst(
  ctx,
  x,
  y,
  outerR,
  innerR,
  spikes = 10,
  fill = PALETTE.truckYellowLight,
  stroke = PALETTE.ink,
  rotation = 0
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  const step = Math.PI / spikes;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = i * step;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = stroke;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a rounded cartoon box with bold vintage ink border & hard shadow.
 */
export function drawCartoonPanel(ctx, x, y, w, h, radius = 14, fill = PALETTE.creamLight) {
  ctx.save();
  // Hard offset shadow
  ctx.fillStyle = PALETTE.ink;
  roundRectPath(ctx, x + 4, y + 4, w, h, radius);
  ctx.fill();

  // Main fill + stroke
  ctx.fillStyle = fill;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3.2;
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Draws a Cuphead-style announcer ribbon banner (e.g., "準備開丟！" / "倒垃圾啦！").
 */
export function drawAnnouncerBanner(ctx, cx, cy, mainText, subText, scale = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Decorative starburst behind
  drawComicStarburst(ctx, 0, 0, 210, 155, 16, PALETTE.truckYellow, PALETTE.ink, 0.1);

  // Ribbon band
  ctx.fillStyle = PALETTE.red;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(-250, -48);
  ctx.quadraticCurveTo(0, -64, 250, -48);
  ctx.lineTo(230, 48);
  ctx.quadraticCurveTo(0, 64, -230, 48);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Main text
  ctx.font = '900 54px "Noto Sans TC", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 9;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineJoin = "round";
  ctx.strokeText(mainText, 0, -4);
  ctx.fillStyle = PALETTE.creamLight;
  ctx.fillText(mainText, 0, -4);

  if (subText) {
    ctx.font = '900 20px "Bungee", "Noto Sans TC", sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = PALETTE.ink;
    ctx.strokeText(subText, 0, 34);
    ctx.fillStyle = PALETTE.truckYellowLight;
    ctx.fillText(subText, 0, 34);
  }

  ctx.restore();
}

/**
 * Draws a charming 1930s cartoonized Logitech ERGO M575 trackball widget
 * that mirrors thumb rolling and left clicks in real time!
 */
export function drawErgoM575Widget(ctx, cx, cy, scale, state) {
  const {
    ballRotX = 0,
    ballRotY = 0,
    leftFlash = 0,
    vx = 0,
    vy = 0,
  } = state || {};

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Ergonomic sculpted M575 body (tilted right-hand silhouette)
  ctx.save();
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.ellipse(4, 5, 42, 31, -0.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.m575Body;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-26, -24);
  ctx.bezierCurveTo(-10, -34, 24, -33, 38, -14);
  ctx.bezierCurveTo(47, 0, 43, 24, 20, 31);
  ctx.bezierCurveTo(-4, 36, -34, 29, -40, 10);
  ctx.bezierCurveTo(-45, -6, -37, -19, -26, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle ribbed palm rest lines (signature ERGO M575 texture!)
  ctx.strokeStyle = "rgba(30, 22, 18, 0.22)";
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(8, 12 + i * 4.5, 18 - i * 2, 0.2, 1.8);
    ctx.stroke();
  }

  // Left Click Button (highlights bright red/yellow when clicked!)
  ctx.fillStyle = leftFlash > 0.05 ? PALETTE.redLight : "#FBF4E4";
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-14, -27);
  ctx.quadraticCurveTo(2, -31, 13, -27);
  ctx.lineTo(10, -4);
  ctx.quadraticCurveTo(-2, -6, -13, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Scroll wheel between buttons
  ctx.fillStyle = PALETTE.ink;
  roundRectPath(ctx, 11, -24, 6, 15, 3);
  ctx.fill();

  // Right Click seam
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(19, -25);
  ctx.quadraticCurveTo(26, -15, 22, -3);
  ctx.stroke();

  // Signature Blue Thumb Trackball (left thumb cradle!)
  const bx = -22;
  const by = 1;
  const br = 15.5;

  // Socket rim
  ctx.fillStyle = "#2E2520";
  ctx.beginPath();
  ctx.arc(bx, by, br + 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Blue ball clipped region
  ctx.save();
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.clip();

  const grad = ctx.createRadialGradient(bx - 5, by - 5, 2, bx, by, br);
  grad.addColorStop(0, PALETTE.m575BlueLight);
  grad.addColorStop(0.65, PALETTE.m575Blue);
  grad.addColorStop(1, "#184688");
  ctx.fillStyle = grad;
  ctx.fillRect(bx - br, by - br, br * 2, br * 2);

  // Moving meridian/speckle dots on the ball to visualize spinning!
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  for (let i = 0; i < 6; i++) {
    const a = ballRotX + (i * Math.PI) / 3;
    const lat = Math.sin(ballRotY + i * 1.1) * br * 0.65;
    const dx = Math.sin(a) * br * 0.72;
    const vis = Math.cos(a);
    if (vis > -0.2) {
      ctx.beginPath();
      ctx.arc(bx + dx, by + lat, 2.2 + vis * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Glossy cartoon highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
  ctx.beginPath();
  ctx.ellipse(bx - 5, by - 6, 4.5, 2.8, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Ball outline
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.stroke();

  // Live flick direction arrow from ball if moving
  const speed = Math.hypot(vx, vy);
  if (speed > 45) {
    const len = Math.min(24, speed * 0.028);
    const angle = Math.atan2(vy, vx);
    const tx = bx + Math.cos(angle) * len;
    const ty = by + Math.sin(angle) * len;
    ctx.strokeStyle = PALETTE.truckYellowLight;
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }

  // Click starburst flash on Left Button
  if (leftFlash > 0.1) {
    drawComicStarburst(
      ctx,
      -2,
      -26,
      14 * leftFlash,
      7 * leftFlash,
      7,
      PALETTE.truckYellowLight,
      PALETTE.ink,
      leftFlash * 2
    );
  }

  ctx.restore();
  ctx.restore();
}

/**
 * Draws subtle 1930s Cuphead-style vintage film scratches, dust specks & vignette.
 */
export function drawFilmOverlay(ctx, w, h, time, enabled = true) {
  if (!enabled) return;

  ctx.save();

  // Subtle warm sepia tint + flicker
  const flicker = 0.022 + Math.sin(time * 27) * 0.008;
  ctx.fillStyle = `rgba(110, 74, 34, ${flicker.toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);

  // Occasional thin vertical vintage film scratch
  const scratchSeed = Math.floor(time * 12);
  if (scratchSeed % 5 === 0) {
    const sx = ((scratchSeed * 197) % (w - 80)) + 40;
    ctx.strokeStyle = "rgba(255, 245, 220, 0.16)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx + ((scratchSeed % 3) - 1) * 4, h);
    ctx.stroke();
  }

  // Tiny dust specks (deterministic per 12fps film frame so it feels authentic, not noisy)
  ctx.fillStyle = "rgba(30, 22, 18, 0.16)";
  for (let i = 0; i < 6; i++) {
    const px = ((scratchSeed * 131 + i * 263) % w);
    const py = ((scratchSeed * 97 + i * 179) % h);
    const r = (i % 2) + 1;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft corner vignette
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.42, w * 0.5, h * 0.5, w * 0.68);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(26, 15, 7, 0.34)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();
}

