import type { MineKindId } from "@/game/rules";
import { SPRITE_SCALE, hexCorners, hexPath, isoX, isoY, shade, wind } from "./iso";
import { P, box, boxColors, gableRoof, groundShadow, poly, type Pt } from "./shapes";
import { drawPerson, randomLook, type Look } from "./folk";
import type { FX } from "./fx";

export type MineVisual = {
  id: string;
  kind: MineKindId;
  gx: number;
  gy: number;
  /** 0 (bare site) .. 6 (fully developed). */
  tier: number;
  working: boolean;
  /** When set, the scene decides `working` every frame from the (server-synced) clock. */
  endMs?: number | null;
  startMs?: number | null;
  /** The running deposit, used to show live earnings above the mine. */
  run?: { amount: number; minutes: number; seed: number; level: number } | null;
  level?: number;
  /** 0..1 progress of the current run. */
  progress?: number;
  seed: number;
  ghost?: boolean;
};

/** Approximate sprite height in px, used to place badges and hit-test clicks. */
export function mineHeight(kind: MineKindId, tier: number): number {
  if (kind === "vein") return 52 + tier * 3;
  if (kind === "ore") return 66 + tier * 2;
  return 100 + tier * 3;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* -------------------------------- primitives ------------------------------ */

const CRYSTALS = [
  { light: "#b8f6ff", mid: "#52d3f2", dark: "#2b8fc6" },
  { light: "#c4d6ff", mid: "#6f9eff", dark: "#3f62d2" },
  { light: "#e4cdff", mid: "#ab80ff", dark: "#6b46c9" },
  { light: "#ffcdee", mid: "#ff80d2", dark: "#c3479f" },
];
const CRYSTALS_IDLE = { light: "#c3cdd4", mid: "#8a9ca8", dark: "#5f7280" };

function crystal(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, hue: number, lit: boolean, lean = 0) {
  const c = lit ? CRYSTALS[hue % 4] : CRYSTALS_IDLE;
  const BL: Pt = [x - w, y];
  const BM: Pt = [x, y + w * 0.4];
  const BR: Pt = [x + w, y];
  const UL: Pt = [x - w * 0.85, y - h * 0.6];
  const UM: Pt = [x + lean * 0.3, y - h * 0.52];
  const UR: Pt = [x + w * 0.85, y - h * 0.6];
  const T: Pt = [x + lean, y - h];
  poly(ctx, [BL, BM, UM, UL], c.mid);
  poly(ctx, [BM, BR, UR, UM], c.dark);
  poly(ctx, [UL, UM, T], c.light);
  poly(ctx, [UM, UR, T], c.mid);
  ctx.strokeStyle = "rgba(255,255,255,.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(UL[0] + 1, UL[1] + 2);
  ctx.lineTo(T[0], T[1] + 1);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,40,.25)";
  ctx.beginPath();
  ctx.moveTo(BL[0], BL[1]);
  ctx.lineTo(UL[0], UL[1]);
  ctx.lineTo(T[0], T[1]);
  ctx.lineTo(UR[0], UR[1]);
  ctx.lineTo(BR[0], BR[1]);
  ctx.stroke();
}

function boulder(ctx: CanvasRenderingContext2D, gx: number, gy: number, r: number, h: number, base = "#8c8f94") {
  const [x, y] = P(gx, gy);
  const pts: Pt[] = [
    [x - r, y],
    [x - r * 0.9, y - h * 0.55],
    [x - r * 0.3, y - h],
    [x + r * 0.5, y - h * 0.9],
    [x + r, y - h * 0.35],
    [x + r * 0.9, y + r * 0.1],
    [x, y + r * 0.45],
  ];
  poly(ctx, pts, base, "rgba(0,0,0,.25)");
  poly(ctx, [pts[2], pts[3], pts[4], [x + r * 0.15, y - h * 0.4], pts[1]], shade(base, 0.18));
  poly(ctx, [pts[4], pts[5], pts[6], [x + r * 0.15, y - h * 0.4]], shade(base, -0.28));
}

/** Footprint of a mine on its honeycomb cell, in sprite units (the whole sprite is scaled up later). */
const PAD_SCALE = 0.8 / SPRITE_SCALE;

function plot(ctx: CanvasRenderingContext2D, cx: number, cy: number, tier: number) {
  const [x, y] = P(cx, cy);
  hexPath(ctx, x, y, PAD_SCALE);
  ctx.fillStyle = "#8d6e48";
  ctx.fill();
  hexPath(ctx, x, y, PAD_SCALE * 0.82);
  ctx.fillStyle = "#a1815a";
  ctx.fill();
  if (tier >= 3) {
    hexPath(ctx, x, y, PAD_SCALE);
    ctx.strokeStyle = "#c9c2b2";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  for (let k = 0; k < 7; k++) {
    const px = x - 14 + ((k * 37) % 28);
    const py = y - 6 + ((k * 53) % 12);
    ctx.fillStyle = k % 2 ? "rgba(0,0,0,.18)" : "rgba(255,255,255,.16)";
    ctx.fillRect(px - 1, py, 3, 1.5);
  }
}

function fence(ctx: CanvasRenderingContext2D, cx: number, cy: number, gold: boolean) {
  const [x, y] = P(cx, cy);
  const c = hexCorners(x, y, PAD_SCALE);
  const wood = gold ? "#e6b93a" : "#8b6238";
  // the three front edges of the hexagon: right, lower-right, lower-left, left
  const line = [c[1], c[2], c[3], c[4]];
  for (let i = 0; i < line.length - 1; i++) {
    const [x1, y1] = line[i];
    const [x2, y2] = line[i + 1];
    ctx.strokeStyle = shade(wood, -0.2);
    ctx.lineWidth = 1.6;
    for (const z of [5, 9]) {
      ctx.beginPath();
      ctx.moveTo(x1, y1 - z);
      ctx.lineTo(x2, y2 - z);
      ctx.stroke();
    }
    const n = 3;
    for (let k = 0; k < n; k++) {
      const px = x1 + ((x2 - x1) * k) / n;
      const py = y1 + ((y2 - y1) * k) / n;
      ctx.strokeStyle = wood;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py - 12);
      ctx.stroke();
    }
  }
  const [lx, ly] = line[line.length - 1];
  ctx.strokeStyle = wood;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.lineTo(lx, ly - 12);
  ctx.stroke();
}

function lamp(ctx: CanvasRenderingContext2D, fx: FX, gx: number, gy: number, on: boolean) {
  const [x, y] = P(gx, gy);
  ctx.strokeStyle = "#3d3d46";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 30);
  ctx.stroke();
  ctx.fillStyle = on || fx.night > 0.3 ? "#ffe49a" : "#d9e7ee";
  ctx.beginPath();
  ctx.roundRect(x - 3.5, y - 38, 7, 8, 2);
  ctx.fill();
  ctx.fillStyle = "#3d3d46";
  ctx.fillRect(x - 4.5, y - 40, 9, 2.4);
  fx.light(x, y - 34, 52, [255, 205, 120], 0.85);
}

function banner(ctx: CanvasRenderingContext2D, fx: FX, gx: number, gy: number, color: string, height = 52) {
  const [x, y] = P(gx, gy);
  ctx.strokeStyle = "#3a3a42";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - height);
  ctx.stroke();
  const w = wind(fx.t);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - height);
  for (let i = 1; i <= 5; i++) ctx.lineTo(x + i * 3.6, y - height + Math.sin(fx.t * 5 + i) * (0.8 + Math.abs(w) * 2) * (i / 5));
  for (let i = 5; i >= 1; i--) ctx.lineTo(x + i * 3.6, y - height + 9 + Math.sin(fx.t * 5 + i) * (0.8 + Math.abs(w) * 2) * (i / 5));
  ctx.lineTo(x, y - height + 9);
  ctx.closePath();
  ctx.fill();
}

function crates(ctx: CanvasRenderingContext2D, gx: number, gy: number, glow = false) {
  box(ctx, gx, gy, 0.1, 0.1, 9, 0, boxColors("#b88a52"));
  box(ctx, gx + 0.16, gy - 0.02, 0.08, 0.08, 7, 0, boxColors("#a87a45"));
  if (glow) {
    const [x, y] = P(gx, gy, 9);
    crystal(ctx, x, y + 1, 2.6, 7, 0, true);
  }
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color.replace("A", String(a)));
  g.addColorStop(1, color.replace("A", "0"));
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* --------------------------------- workers -------------------------------- */

const lastSwing = new Map<string, number>();
const looks = new Map<string, Look>();

function workers(ctx: CanvasRenderingContext2D, fx: FX, v: MineVisual, cx: number, cy: number) {
  const n = 1 + (v.tier >= 2 ? 1 : 0) + (v.tier >= 4 ? 1 : 0);
  const spots: [number, number, 1 | -1][] = [
    [cx - 0.2, cy + 0.36, 1],
    [cx + 0.34, cy + 0.18, -1],
    [cx - 0.38, cy + 0.02, 1],
  ];
  for (let i = 0; i < n; i++) {
    const key = `${v.id}:${i}`;
    let look = looks.get(key);
    if (!look) {
      look = randomLook(rng(hashString(key)), "miner");
      looks.set(key, look);
    }
    const [gx, gy, dir] = spots[i];
    const ph = fx.t * 1.25 + i * 0.37 + (v.seed % 100) / 100;
    const k = ph - Math.floor(ph);
    const swing = k < 0.62 ? 1 - Math.pow(1 - k / 0.62, 2) : 1 - (k - 0.62) / 0.38;
    const x = isoX(gx, gy);
    const y = isoY(gx, gy);
    const prev = lastSwing.get(key) ?? 0;
    if (prev < 0.62 && k >= 0.62 && fx.quality === 1) {
      for (let s = 0; s < 4; s++) {
        fx.particles.add({
          kind: "spark",
          x: x + dir * 12,
          y: y - 6,
          vx: dir * (10 + Math.random() * 30),
          vy: -30 - Math.random() * 40,
          life: 0,
          max: 0.5 + Math.random() * 0.3,
          size: 2,
          color: "#ffe9a0",
        });
      }
      fx.particles.add({ kind: "dust", x: x + dir * 11, y: y - 1, vx: dir * 6, vy: -8, life: 0, max: 0.6, size: 3, color: "#c9b48a" });
    }
    lastSwing.set(key, k);
    drawPerson(ctx, x, y, { look, dir, walk: null, swing, t: fx.t });
  }
}

/* ------------------------------- crystal vein ------------------------------ */

function drawVein(ctx: CanvasRenderingContext2D, fx: FX, v: MineVisual, cx: number, cy: number) {
  const { tier, working } = v;
  const r = rng(v.seed);
  plot(ctx, cx, cy, tier);
  groundShadow(ctx, cx, cy, 34, 12, 0.22);
  if (tier >= 1) fence(ctx, cx, cy, tier >= 6);

  // rock outcrop
  boulder(ctx, cx - 0.12, cy - 0.12, 17, 20, "#7d8187");
  boulder(ctx, cx + 0.12, cy - 0.14, 14, 15, "#8d9096");
  boulder(ctx, cx - 0.02, cy + 0.04, 15, 12, "#9a9da2");

  // crystals, back to front
  const n = 4 + tier * 2;
  const list: { dx: number; dy: number; w: number; h: number; hue: number; lean: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283;
    const rad = i === 0 ? 0 : 0.1 + r() * 0.2;
    list.push({
      dx: Math.cos(a) * rad,
      dy: Math.sin(a) * rad * 0.9,
      w: 4.2 + r() * 2.6 + tier * 0.25,
      h: (i === 0 ? 30 : 15 + r() * 12) + tier * 2.5,
      hue: Math.floor(r() * 4),
      lean: (r() - 0.5) * 5,
    });
  }
  list.sort((a, b) => a.dx + a.dy - (b.dx + b.dy));
  const centre = P(cx, cy, 14);
  if (working) {
    const pulse = 0.38 + Math.sin(fx.t * 3 + v.seed) * 0.12;
    glow(ctx, centre[0], centre[1] - 10, 54 + tier * 3, "rgba(90,220,255,A)", pulse);
  }
  for (const c of list) {
    const [x, y] = P(cx + c.dx, cy + c.dy, 6);
    crystal(ctx, x, y, c.w, c.h, c.hue, working, c.lean);
  }
  if (working) {
    fx.every(`glint:${v.id}`, 0.28, () => {
      const c = list[Math.floor(Math.random() * list.length)];
      const [x, y] = P(cx + c.dx, cy + c.dy, 6);
      fx.particles.add({
        kind: "glint",
        x: x + (Math.random() - 0.5) * c.w,
        y: y - c.h * (0.5 + Math.random() * 0.5),
        vx: 0,
        vy: -6,
        life: 0,
        max: 0.9,
        size: 4 + Math.random() * 3,
        color: "#ffffff",
      });
    });
    fx.light(centre[0], centre[1] - 10, 60 + tier * 4, [90, 220, 255], 0.8);
  }
  if (tier >= 3) crates(ctx, cx + 0.3, cy + 0.26, working);
  if (tier >= 2) lamp(ctx, fx, cx - 0.4, cy + 0.34, working);
  if (tier >= 4) banner(ctx, fx, cx + 0.38, cy - 0.34, "#35b6f0", 56);
  if (tier >= 5) {
    // small miners' tent
    const [tx, ty] = P(cx - 0.36, cy - 0.3);
    poly(ctx, [[tx - 12, ty], [tx, ty - 20], [tx + 12, ty]], "#d9c9a0", "rgba(0,0,0,.25)");
    poly(ctx, [[tx, ty - 20], [tx + 12, ty], [tx + 3, ty]], "#b8a67c");
  }
  if (tier >= 6 && working) {
    for (let i = 0; i < 5; i++) {
      const a = fx.t * 1.2 + (i / 5) * 6.283;
      const x = centre[0] + Math.cos(a) * 36;
      const y = centre[1] - 20 + Math.sin(a) * 10 - Math.sin(fx.t * 2 + i) * 4;
      ctx.fillStyle = "rgba(255,238,160,.95)";
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, 6.283);
      ctx.fill();
    }
  }
  if (working) workers(ctx, fx, v, cx, cy);
}

/* ---------------------------------- ore mine ------------------------------- */

function drawOre(ctx: CanvasRenderingContext2D, fx: FX, v: MineVisual, cx: number, cy: number) {
  const { tier, working } = v;
  plot(ctx, cx, cy, tier);
  groundShadow(ctx, cx, cy, 36, 13, 0.24);
  if (tier >= 1) fence(ctx, cx, cy, tier >= 6);

  // hillside
  const hill: Pt[] = [
    P(cx - 0.46, cy + 0.12, 0),
    P(cx - 0.46, cy - 0.3, 20),
    P(cx - 0.25, cy - 0.46, 42),
    P(cx + 0.12, cy - 0.46, 50),
    P(cx + 0.46, cy - 0.36, 34),
    P(cx + 0.46, cy + 0.08, 8),
    P(cx, cy + 0.16, 0),
  ];
  poly(ctx, hill, "#8f8a82", "rgba(0,0,0,.3)");
  poly(ctx, [hill[2], hill[3], hill[4], P(cx + 0.1, cy - 0.1, 28), hill[1]], "#a39e94");
  poly(ctx, [hill[4], hill[5], hill[6], P(cx + 0.1, cy - 0.1, 14)], "#6f6a63");
  // grassy cap
  poly(ctx, [hill[2], hill[3], hill[4], P(cx + 0.15, cy - 0.34, 38), P(cx - 0.12, cy - 0.34, 40)], "#5aa646");
  ctx.strokeStyle = "rgba(0,0,0,.18)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) {
    const a = P(cx - 0.3 + i * 0.1, cy - 0.1, 14 + (i % 3) * 7);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(a[0] + 7, a[1] + 3);
    ctx.stroke();
  }

  // tunnel mouth with timber frame
  const [ex, ey] = P(cx + 0.02, cy + 0.2);
  ctx.fillStyle = "#17110e";
  ctx.beginPath();
  ctx.moveTo(ex - 15, ey);
  ctx.lineTo(ex - 15, ey - 17);
  ctx.quadraticCurveTo(ex - 15, ey - 31, ex, ey - 31);
  ctx.quadraticCurveTo(ex + 15, ey - 31, ex + 15, ey - 17);
  ctx.lineTo(ex + 15, ey);
  ctx.closePath();
  ctx.fill();
  const inner = ctx.createLinearGradient(0, ey - 30, 0, ey);
  inner.addColorStop(0, "rgba(0,0,0,0)");
  inner.addColorStop(1, working ? "rgba(255,170,70,.28)" : "rgba(255,170,70,.0)");
  ctx.fillStyle = inner;
  ctx.fillRect(ex - 14, ey - 30, 28, 30);
  ctx.strokeStyle = "#7a5230";
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(ex - 15, ey + 1);
  ctx.lineTo(ex - 15, ey - 18);
  ctx.moveTo(ex + 15, ey + 1);
  ctx.lineTo(ex + 15, ey - 18);
  ctx.moveTo(ex - 18, ey - 19);
  ctx.lineTo(ex + 18, ey - 19);
  ctx.stroke();
  ctx.strokeStyle = "#5a3a20";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ex - 15, ey - 10);
  ctx.lineTo(ex - 6, ey - 19);
  ctx.moveTo(ex + 15, ey - 10);
  ctx.lineTo(ex + 6, ey - 19);
  ctx.stroke();

  // rails
  ctx.strokeStyle = "#5a5560";
  ctx.lineWidth = 1.6;
  for (const off of [-6, 6]) {
    ctx.beginPath();
    ctx.moveTo(ex + off, ey - 1);
    ctx.lineTo(ex + off * 1.6, ey + 22);
    ctx.stroke();
  }
  ctx.strokeStyle = "#7a5230";
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const yy = ey + 2 + i * 5;
    ctx.beginPath();
    ctx.moveTo(ex - 8 - i * 0.7, yy);
    ctx.lineTo(ex + 8 + i * 0.7, yy);
    ctx.stroke();
  }

  // ore cart rolling out of the tunnel and back
  const roll = working ? (Math.sin(fx.t * 0.9 + v.seed) * 0.5 + 0.5) : 0.2;
  const cartY = ey + 3 + roll * 17;
  const cartX = ex + (roll * 17) * 0.1;
  ctx.fillStyle = "#4f5560";
  ctx.beginPath();
  ctx.moveTo(cartX - 9, cartY - 9);
  ctx.lineTo(cartX + 9, cartY - 9);
  ctx.lineTo(cartX + 7, cartY);
  ctx.lineTo(cartX - 7, cartY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#6c7380";
  ctx.fillRect(cartX - 9, cartY - 10, 18, 2.4);
  const lump = working ? "#6fe3ff" : "#9aa7b0";
  poly(ctx, [[cartX - 7, cartY - 10], [cartX - 3, cartY - 15], [cartX + 1, cartY - 11], [cartX + 4, cartY - 14], [cartX + 8, cartY - 10]], "#7f8790");
  poly(ctx, [[cartX - 2, cartY - 11], [cartX + 1, cartY - 17], [cartX + 4, cartY - 11]], lump);
  ctx.fillStyle = "#23262b";
  const wheel = working ? fx.t * 6 : 0;
  for (const off of [-5, 5]) {
    ctx.beginPath();
    ctx.arc(cartX + off, cartY + 0.5, 2.6, 0, 6.283);
    ctx.fill();
    ctx.strokeStyle = "#aab0b8";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(cartX + off, cartY + 0.5);
    ctx.lineTo(cartX + off + Math.cos(wheel) * 2.2, cartY + 0.5 + Math.sin(wheel) * 2.2);
    ctx.stroke();
  }

  // engine shed with a chimney
  const sx = cx + 0.3;
  const sy = cy - 0.02;
  box(ctx, sx, sy, 0.13, 0.17, 17, 0, boxColors("#b98a5a"));
  gableRoof(ctx, sx, sy, 0.13, 0.17, 17, 9, 0.05, tier >= 6 ? "#e1b13a" : "#8f3f36");
  const [chx, chy] = P(sx - 0.05, sy - 0.06, 24);
  ctx.fillStyle = "#6b625a";
  ctx.fillRect(chx - 2.5, chy - 14, 5, 16);
  if (working) {
    fx.every(`smoke:${v.id}`, 0.45, () =>
      fx.particles.add({
        kind: "smoke",
        x: chx + (Math.random() - 0.5) * 2,
        y: chy - 16,
        vx: 2,
        vy: -14 - Math.random() * 6,
        life: 0,
        max: 3.4,
        size: 2.6,
        color: "#8d9298",
      }),
    );
    const [lx, ly] = [ex, ey - 20];
    glow(ctx, lx, ly, 26, "rgba(255,180,80,A)", 0.5 + Math.sin(fx.t * 9 + v.seed) * 0.08);
    fx.light(lx, ly + 6, 56, [255, 170, 80], 0.8);
  }

  // ore heap
  const [hx, hy] = P(cx - 0.34, cy + 0.2);
  poly(ctx, [[hx - 10, hy + 2], [hx - 4, hy - 8], [hx + 5, hy - 7], [hx + 10, hy + 2]], "#7b7f86");
  poly(ctx, [[hx + 5, hy - 7], [hx + 10, hy + 2], [hx, hy + 3]], "#5f636a");
  crystal(ctx, hx + 1, hy - 4, 2.6, 8, 0, working);

  if (tier >= 2) lamp(ctx, fx, cx - 0.42, cy + 0.38, working);
  if (tier >= 3) crates(ctx, cx + 0.34, cy + 0.34, working);
  if (tier >= 4) banner(ctx, fx, cx + 0.4, cy - 0.38, "#ffb347", 70);
  if (tier >= 5) {
    // bucket conveyor up the hill
    const a = P(cx - 0.1, cy + 0.0, 6);
    const b = P(cx - 0.18, cy - 0.34, 44);
    ctx.strokeStyle = "#4a4a52";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    if (working) {
      const k = (fx.t * 0.35 + v.seed / 1000) % 1;
      ctx.fillStyle = "#c0a070";
      ctx.fillRect(a[0] + (b[0] - a[0]) * k - 3, a[1] + (b[1] - a[1]) * k - 3, 6, 5);
    }
  }
  if (working) workers(ctx, fx, v, cx, cy);
}

/* ------------------------------- deep shaft -------------------------------- */

function sheave(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, gold: boolean) {
  ctx.strokeStyle = gold ? "#e9bd45" : "#4a4f58";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 6.283);
  ctx.stroke();
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 8; i++) {
    const a = angle + (i / 8) * 6.283;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.fillStyle = "#2f3238";
  ctx.beginPath();
  ctx.arc(x, y, 2.4, 0, 6.283);
  ctx.fill();
}

function headframe(ctx: CanvasRenderingContext2D, fx: FX, v: MineVisual, gx: number, gy: number, scale: number, spin: number) {
  const H = (78 + v.tier * 3) * scale;
  const a = 0.22 * scale;
  const base = 4;
  const apex = P(gx, gy, H);
  const legs: [Pt, Pt, string, number][] = [
    [P(gx - a, gy - a, base), apex, "#5b4129", 2.2],
    [P(gx + a, gy - a, base), apex, "#5b4129", 2.2],
    [P(gx - a, gy + a, base), apex, "#7a5632", 3.4],
    [P(gx + a, gy + a, base), apex, "#6b4a2a", 3.4],
  ];
  for (const [p, q, color, w] of legs) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  }
  // cross braces
  ctx.strokeStyle = "#7a5632";
  ctx.lineWidth = 2;
  for (const f of [0.28, 0.55]) {
    const k = 1 - f;
    const l = P(gx - a * k, gy + a * k, base + (H - base) * f);
    const r = P(gx + a * k, gy + a * k, base + (H - base) * f);
    ctx.beginPath();
    ctx.moveTo(l[0], l[1]);
    ctx.lineTo(r[0], r[1]);
    ctx.stroke();
  }
  const f1 = P(gx - a * 0.72, gy + a * 0.72, base + (H - base) * 0.28);
  const f2 = P(gx + a * 0.45, gy + a * 0.45, base + (H - base) * 0.55);
  const f3 = P(gx + a * 0.72, gy + a * 0.72, base + (H - base) * 0.28);
  ctx.beginPath();
  ctx.moveTo(f1[0], f1[1]);
  ctx.lineTo(f2[0], f2[1]);
  ctx.lineTo(f3[0], f3[1]);
  ctx.stroke();
  sheave(ctx, apex[0], apex[1] - 2, 10 * scale, spin, v.tier >= 6);
  return { apex, H };
}

function drawShaft(ctx: CanvasRenderingContext2D, fx: FX, v: MineVisual, cx: number, cy: number) {
  const { tier, working } = v;
  plot(ctx, cx, cy, tier);
  groundShadow(ctx, cx, cy, 38, 14, 0.26);
  box(ctx, cx, cy, 0.38, 0.38, 5, 0, boxColors("#9a9388"));
  if (tier >= 1) fence(ctx, cx, cy, tier >= 6);

  // hoist house (right) with a stack
  const hx = cx + 0.3;
  const hy = cy + 0.26;
  box(ctx, hx, hy, 0.15, 0.15, 17, 5, boxColors("#b98a5a"));
  gableRoof(ctx, hx, hy, 0.15, 0.15, 22, 10, 0.05, tier >= 6 ? "#e1b13a" : "#6d4a8f");
  const stack = P(hx + 0.06, hy - 0.07, 30);
  ctx.fillStyle = "#5c5f66";
  ctx.fillRect(stack[0] - 3, stack[1] - 22, 6, 24);
  ctx.fillStyle = "#43464c";
  ctx.fillRect(stack[0] - 4, stack[1] - 24, 8, 3);
  if (working) {
    fx.every(`stack:${v.id}`, 0.4, () =>
      fx.particles.add({
        kind: "smoke",
        x: stack[0] + (Math.random() - 0.5) * 2,
        y: stack[1] - 26,
        vx: 2,
        vy: -16 - Math.random() * 6,
        life: 0,
        max: 3.8,
        size: 3,
        color: "#5b5f66",
      }),
    );
  }

  if (tier >= 5) {
    // ore silo
    const [sx, sy] = P(cx - 0.32, cy - 0.28);
    ctx.fillStyle = "#c2c7cf";
    ctx.fillRect(sx - 8, sy - 34, 16, 34);
    ctx.fillStyle = "#9da4ae";
    ctx.fillRect(sx + 2, sy - 34, 6, 34);
    poly(ctx, [[sx - 10, sy - 34], [sx, sy - 48], [sx + 10, sy - 34]], "#7a5aa8");
  }
  if (tier >= 4) headframe(ctx, fx, v, cx - 0.28, cy - 0.2, 0.55, working ? -fx.t * 1.6 : 0);
  const spin = working ? fx.t * 2.4 : 0;
  const { apex } = headframe(ctx, fx, v, cx, cy - 0.02, 1, spin);

  // cable to the hoist house + cage in the shaft
  const hoist = P(hx, hy, 24);
  ctx.strokeStyle = "#2b2d33";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(apex[0] + 9, apex[1] - 1);
  ctx.lineTo(hoist[0], hoist[1]);
  ctx.stroke();
  const cageK = working ? Math.sin(fx.t * 0.8 + v.seed) * 0.5 + 0.5 : 0.1;
  const base = P(cx, cy + 0.12, 8);
  const top = apex[1] + 4;
  const cy2 = top + (base[1] - 22 - top) * (1 - cageK);
  ctx.strokeStyle = "#2b2d33";
  ctx.beginPath();
  ctx.moveTo(apex[0] - 1, apex[1] + 6);
  ctx.lineTo(apex[0] - 1, cy2);
  ctx.stroke();
  ctx.fillStyle = "#6e757f";
  ctx.fillRect(apex[0] - 7, cy2, 12, 14);
  ctx.strokeStyle = "#3a3f47";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(apex[0] - 7, cy2, 12, 14);
  poly(ctx, [[apex[0] - 5, cy2 + 3], [apex[0] - 1, cy2 - 3], [apex[0] + 3, cy2 + 3]], working ? "#6fe3ff" : "#9aa7b0");

  // boiler with steam
  if (tier >= 1) {
    const [bx, by] = P(cx - 0.32, cy + 0.26);
    const g = ctx.createLinearGradient(bx - 11, 0, bx + 11, 0);
    g.addColorStop(0, "#8c3b36");
    g.addColorStop(0.45, "#c25a4f");
    g.addColorStop(1, "#6a2b27");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(bx - 11, by - 16, 22, 17, 5);
    ctx.fill();
    ctx.fillStyle = "#3a3d44";
    ctx.fillRect(bx - 2, by - 22, 4, 7);
    if (working) {
      fx.every(`steam:${v.id}`, 0.3, () =>
        fx.particles.add({ kind: "steam", x: bx, y: by - 24, vx: 3, vy: -18, life: 0, max: 1.8, size: 2.4, color: "#fff" }),
      );
    }
  }
  if (tier >= 2) lamp(ctx, fx, cx - 0.42, cy + 0.4, working);
  if (tier >= 3) crates(ctx, cx + 0.38, cy - 0.3, working);
  if (tier >= 6) banner(ctx, fx, cx + 0.4, cy - 0.4, "#ff6a6a", 96);
  if (working) {
    fx.light(apex[0], apex[1] + 30, 70, [255, 190, 100], 0.55);
    workers(ctx, fx, v, cx, cy);
  }
}

/* --------------------------------- entry point ----------------------------- */

export function drawMine(ctx: CanvasRenderingContext2D, fx: FX, v: MineVisual) {
  const cx = v.gx + 0.5;
  const cy = v.gy + 0.5;
  if (v.ghost) ctx.globalAlpha = 0.7;
  if (v.kind === "vein") drawVein(ctx, fx, v, cx, cy);
  else if (v.kind === "ore") drawOre(ctx, fx, v, cx, cy);
  else drawShaft(ctx, fx, v, cx, cy);
  ctx.globalAlpha = 1;
}
