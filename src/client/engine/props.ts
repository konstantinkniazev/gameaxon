import { hash2 } from "@/game/world";
import { TOWN } from "@/game/world";
import { P, box, boxColors, gableRoof, groundShadow, poly, pyramidRoof, wallRect } from "./shapes";
import { isoX, isoY, shade, wind } from "./iso";
import type { FX } from "./fx";

/* ---------------------------------- trees --------------------------------- */

export function drawTree(ctx: CanvasRenderingContext2D, fx: FX, gx: number, gy: number) {
  const v = hash2(gx, gy, 31);
  const variant = v < 0.45 ? 0 : v < 0.8 ? 1 : 2;
  // jitter inside the tile so groves look natural
  const jx = (hash2(gx, gy, 32) - 0.5) * 0.4;
  const jy = (hash2(gx, gy, 33) - 0.5) * 0.4;
  const x = isoX(gx + 0.5 + jx, gy + 0.5 + jy);
  const y = isoY(gx + 0.5 + jx, gy + 0.5 + jy) + 6;
  const scale = 0.85 + hash2(gx, gy, 34) * 0.4;
  const phase = hash2(gx, gy, 35) * 6.28;
  // Wind pushes the crown; a faster flutter rides on top.
  const gust = wind(fx.t) * 4.5 + Math.sin(fx.t * 1.9 + phase) * 1.2;

  ctx.fillStyle = "rgba(15,40,15,.28)";
  ctx.beginPath();
  ctx.ellipse(x + 5 * scale, y + 1, 15 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  if (variant === 1) return drawPine(ctx, x, y, scale, gust, phase, fx.t);

  const h = (variant === 0 ? 30 : 38) * scale;
  const trunk = variant === 0 ? "#6b4526" : "#d9d4c6";
  // trunk bends with the wind
  ctx.strokeStyle = trunk;
  ctx.lineWidth = (variant === 0 ? 5 : 3.4) * scale;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + gust * 0.15, y - h * 0.5, x + gust * 0.45, y - h * 0.85);
  ctx.stroke();

  const cx = x + gust * 0.55;
  const cy = y - h;
  const dark = variant === 0 ? "#2c7a3c" : "#5fa646";
  const mid = variant === 0 ? "#3d9a4a" : "#79bd54";
  const light = variant === 0 ? "#63bb62" : "#a3d86a";
  const blobs: [number, number, number, string][] =
    variant === 0
      ? [
          [-9, 4, 11, dark],
          [9, 5, 10.5, dark],
          [0, -2, 13, mid],
          [-6, -8, 9, mid],
          [6, -7, 9.5, mid],
          [-3, -11, 7, light],
        ]
      : [
          [0, 6, 8, dark],
          [-4, -4, 8, mid],
          [4, -6, 8.5, mid],
          [0, -14, 8, light],
        ];
  blobs.forEach(([dx, dy, r, color], i) => {
    const flutter = Math.sin(fx.t * 2.6 + phase + i) * 0.9 + gust * 0.12 * (i / 3);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx + (dx + flutter) * scale, cy + dy * scale, r * scale, 0, Math.PI * 2);
    ctx.fill();
  });
  // sun-lit rim
  ctx.fillStyle = "rgba(255,255,200,.16)";
  ctx.beginPath();
  ctx.arc(cx - 5 * scale + gust * 0.1, cy - 7 * scale, 6 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function drawPine(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, gust: number, phase: number, t: number) {
  ctx.fillStyle = "#5b3a1f";
  ctx.fillRect(x - 2 * s, y - 8 * s, 4 * s, 9 * s);
  const tiers: [number, number, number, string][] = [
    [-6, 17, 15, "#1f6a3b"],
    [-17, 14, 14, "#2a8147"],
    [-28, 11, 13, "#369a55"],
    [-38, 7.5, 11, "#4cb36a"],
  ];
  tiers.forEach(([dy, hw, hh, color], i) => {
    const sway = gust * (0.25 + i * 0.22) + Math.sin(t * 2.2 + phase + i * 0.5) * 0.6;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + sway, y + (dy - hh) * s);
    ctx.lineTo(x + (hw + sway * 0.4) * s, y + dy * s);
    ctx.lineTo(x - (hw - sway * 0.4) * s, y + dy * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.1)";
    ctx.beginPath();
    ctx.moveTo(x + sway, y + (dy - hh) * s);
    ctx.lineTo(x - (hw - sway * 0.4) * s, y + dy * s);
    ctx.lineTo(x - hw * 0.2 * s, y + dy * s);
    ctx.closePath();
    ctx.fill();
  });
}

/* ------------------------------- small props ------------------------------ */

export function drawDecoration(
  ctx: CanvasRenderingContext2D,
  fx: FX,
  kind: "flowers" | "rock" | "grass",
  gx: number,
  gy: number,
) {
  const x = isoX(gx + 0.5, gy + 0.5);
  const y = isoY(gx + 0.5, gy + 0.5);
  const sway = wind(fx.t) * 1.6;
  if (kind === "rock") {
    ctx.fillStyle = "rgba(0,0,0,.2)";
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 3, 8, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#8f9aa0";
    poly(ctx, [[x - 7, y + 2], [x - 3, y - 5], [x + 4, y - 4], [x + 8, y + 2]], "#9aa5ab");
    poly(ctx, [[x + 4, y - 4], [x + 8, y + 2], [x, y + 3], [x + 1, y - 3]], "#7c878d");
    return;
  }
  if (kind === "grass") {
    ctx.strokeStyle = "#3f8f3a";
    ctx.lineWidth = 1.6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * 2.5, y + 3);
      ctx.quadraticCurveTo(x + i * 2.5 + sway * 0.4, y - 3, x + i * 3 + sway, y - 7 + Math.abs(i));
      ctx.stroke();
    }
    return;
  }
  const colors = ["#ff7aa8", "#ffd84d", "#ffffff", "#8e7bff"];
  for (let i = 0; i < 4; i++) {
    const fx0 = x + (hash2(gx, gy, 40 + i) - 0.5) * 22;
    const fy0 = y + (hash2(gx, gy, 50 + i) - 0.5) * 8 + 2;
    ctx.strokeStyle = "#3f8f3a";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(fx0, fy0 + 2);
    ctx.lineTo(fx0 + sway * 0.5, fy0 - 4);
    ctx.stroke();
    ctx.fillStyle = colors[(gx + gy + i) % colors.length];
    ctx.beginPath();
    ctx.arc(fx0 + sway * 0.5, fy0 - 5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe9a0";
    ctx.fillRect(fx0 + sway * 0.5 - 0.5, fy0 - 5.5, 1, 1);
  }
}

/* -------------------------------- town hall ------------------------------- */

export function drawTownHall(ctx: CanvasRenderingContext2D, fx: FX) {
  const cx = TOWN.gx + TOWN.size / 2;
  const cy = TOWN.gy + TOWN.size / 2;
  groundShadow(ctx, cx + 0.2, cy + 0.3, 70, 26, 0.3);

  // low stone platform
  box(ctx, cx, cy, 1.45, 1.45, 5, 0, boxColors("#b9ad95"));
  // main hall
  const hall = boxColors("#e8dcc0");
  box(ctx, cx - 0.1, cy + 0.1, 1.05, 1.0, 30, 5, hall);
  // timber framing on the walls
  ctx.strokeStyle = "#7a5230";
  ctx.lineWidth = 2;
  for (const u of [0, 0.34, 0.66, 1]) {
    const a = P(cx - 0.1 - 1.05 + 2.1 * u, cy + 0.1 + 1.0, 5);
    const b = P(cx - 0.1 - 1.05 + 2.1 * u, cy + 0.1 + 1.0, 35);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  // door and windows (left wall)
  wallRect(ctx, cx - 0.1, cy + 0.1, 1.05, 1.0, "left", 0.42, 0.58, 5, 21, "#5a3418", "#2f1b0b");
  wallRect(ctx, cx - 0.1, cy + 0.1, 1.05, 1.0, "left", 0.1, 0.27, 15, 27, fx.night > 0.4 ? "#ffd770" : "#8fd0f0", "#4a3017");
  wallRect(ctx, cx - 0.1, cy + 0.1, 1.05, 1.0, "left", 0.73, 0.9, 15, 27, fx.night > 0.4 ? "#ffd770" : "#8fd0f0", "#4a3017");
  wallRect(ctx, cx - 0.1, cy + 0.1, 1.05, 1.0, "right", 0.25, 0.45, 15, 27, fx.night > 0.4 ? "#e8b85a" : "#6fb0d0", "#3d2812");
  wallRect(ctx, cx - 0.1, cy + 0.1, 1.05, 1.0, "right", 0.6, 0.8, 15, 27, fx.night > 0.4 ? "#e8b85a" : "#6fb0d0", "#3d2812");

  gableRoof(ctx, cx - 0.1, cy + 0.1, 1.05, 1.0, 35, 24, 0.14, "#b8463a");

  // clock tower
  const tx = cx + 0.75;
  const ty = cy - 0.75;
  box(ctx, tx, ty, 0.36, 0.36, 46, 5, boxColors("#dccfb0"));
  wallRect(ctx, tx, ty, 0.36, 0.36, "left", 0.28, 0.72, 34, 46, "#f8f4e6", "#4a3017");
  const [clx, cly] = P(tx, ty + 0.36, 40);
  ctx.strokeStyle = "#3a2a18";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(clx, cly);
  ctx.lineTo(clx, cly - 4);
  ctx.moveTo(clx, cly);
  ctx.lineTo(clx + 3 * Math.cos(fx.t * 0.2), cly + 3 * Math.sin(fx.t * 0.2));
  ctx.stroke();
  pyramidRoof(ctx, tx, ty, 0.46, 0.46, 51, 26, "#a73c32");

  // flag on the tower: the cloth ripples with the wind
  const [px, py] = P(tx, ty, 77);
  ctx.strokeStyle = "#3a3a3a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, py - 24);
  ctx.stroke();
  const w = wind(fx.t);
  ctx.fillStyle = "#35b6f0";
  ctx.beginPath();
  ctx.moveTo(px, py - 24);
  for (let i = 1; i <= 6; i++) {
    ctx.lineTo(px + i * 4.2 * (0.6 + 0.4 * (w * 0.5 + 0.5)), py - 24 + Math.sin(fx.t * 5 + i * 0.9) * (1 + Math.abs(w) * 2.2) * (i / 6));
  }
  ctx.lineTo(px + 24 * (0.6 + 0.4 * (w * 0.5 + 0.5)), py - 12);
  for (let i = 6; i >= 1; i--) {
    ctx.lineTo(px + i * 4.2 * (0.6 + 0.4 * (w * 0.5 + 0.5)), py - 14 + Math.sin(fx.t * 5 + i * 0.9) * (1 + Math.abs(w) * 2.2) * (i / 6));
  }
  ctx.closePath();
  ctx.fill();

  // chimney + smoke
  const [chx, chy] = P(cx - 0.55, cy - 0.3, 52);
  ctx.fillStyle = "#8c6a52";
  ctx.fillRect(chx - 4, chy - 10, 8, 14);
  ctx.fillStyle = "#6e4f3b";
  ctx.fillRect(chx - 5, chy - 12, 10, 3);
  fx.every("hall-smoke", 0.55, () => {
    fx.particles.add({
      kind: "smoke",
      x: chx + (Math.random() - 0.5) * 3,
      y: chy - 14,
      vx: 2,
      vy: -13 - Math.random() * 5,
      life: 0,
      max: 3.2,
      size: 3,
      color: "#cfd3d6",
    });
  });

  // lanterns glow at night
  fx.light(P(cx - 0.1, cy + 1.15, 18)[0], P(cx - 0.1, cy + 1.15, 18)[1], 70, [255, 200, 110], 0.9);
  fx.light(P(cx - 0.1 - 0.9, cy + 1.1, 20)[0], P(cx - 0.1 - 0.9, cy + 1.1, 20)[1], 40, [255, 190, 100], 0.6);
  void shade;
}
