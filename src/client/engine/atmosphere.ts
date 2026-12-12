import { MAP_H, MAP_W, hash2, isWater } from "@/game/world";
import { TH, TW, clamp, isoX, isoY, mix, rgb, wind } from "./iso";

export const DAY_LENGTH = 420; // seconds for one full day/night cycle

export type Sky = {
  /** 0 daylight .. 1 deep night */
  night: number;
  dusk: number;
  /** position in the day: 0 sunrise, .25 noon, .5 sunset, .75 midnight */
  phase: number;
  top: [number, number, number];
  horizon: [number, number, number];
};

export function skyAt(t: number, cycle: boolean): Sky {
  const phase = cycle ? (0.17 + t / DAY_LENGTH) % 1 : 0.2;
  const h = Math.sin(phase * Math.PI * 2);
  const night = clamp((0.08 - h) / 0.42, 0, 1);
  const dusk = clamp(1 - Math.abs(h) / 0.3, 0, 1) * (1 - night * 0.6);
  const dayTop: [number, number, number] = [96, 182, 240];
  const dayHor: [number, number, number] = [220, 240, 252];
  const duskTop: [number, number, number] = [96, 108, 178];
  const duskHor: [number, number, number] = [255, 178, 122];
  const nightTop: [number, number, number] = [9, 16, 42];
  const nightHor: [number, number, number] = [34, 48, 92];
  let top = mix(dayTop, duskTop, dusk);
  let horizon = mix(dayHor, duskHor, dusk);
  top = mix(top, nightTop, night);
  horizon = mix(horizon, nightHor, night);
  return { night, dusk, phase, top, horizon };
}

/** A soft wash over the world: cool at night, warm at dusk. Drawn with source-atop. */
export function drawTint(ctx: CanvasRenderingContext2D, w: number, h: number, sky: Sky) {
  if (sky.night > 0.02) {
    ctx.fillStyle = `rgba(14,26,78,${sky.night * 0.58})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (sky.dusk > 0.02) {
    ctx.fillStyle = `rgba(255,130,50,${sky.dusk * 0.16})`;
    ctx.fillRect(0, 0, w, h);
  }
}

const STARS = Array.from({ length: 90 }, (_, i) => ({
  x: hash2(i, 1, 200),
  y: hash2(i, 2, 201) * 0.7,
  s: 0.6 + hash2(i, 3, 202) * 1.4,
  p: hash2(i, 4, 203) * 6.28,
}));

const CLOUDS = Array.from({ length: 8 }, (_, i) => ({
  x: hash2(i, 9, 210) * 1600,
  y: 0.05 + hash2(i, 8, 211) * 0.34,
  s: 0.7 + hash2(i, 7, 212) * 0.9,
  v: 6 + hash2(i, 6, 213) * 8,
  a: 0.7 + hash2(i, 5, 214) * 0.25,
}));

/**
 * Sky is drawn *behind* what is already on the canvas ("destination-over"),
 * so the island's own pixels are never tinted twice. Order is back-to-front
 * in reverse: clouds, sun/moon, stars, gradient.
 */
export function drawSkyBehind(ctx: CanvasRenderingContext2D, w: number, h: number, sky: Sky, t: number, camX: number, quality: 0 | 1) {
  ctx.save();
  ctx.globalCompositeOperation = "destination-over";

  // clouds (front-most of the sky)
  const span = w + 700;
  const nightShade = 1 - sky.night * 0.82;
  for (const c of CLOUDS) {
    const x = ((c.x + t * c.v * (1 + wind(t) * 0.15) - camX * 0.05) % span + span) % span - 350;
    const y = c.y * h;
    const k = c.s * clamp(w / 900, 0.7, 1.3);
    ctx.fillStyle = `rgba(${(255 * nightShade) | 0},${(255 * nightShade) | 0},${(255 * (0.3 + 0.7 * nightShade)) | 0},${c.a * (1 - sky.night * 0.45)})`;
    for (const [dx, dy, r] of [
      [0, 0, 34],
      [38, -12, 42],
      [82, -2, 36],
      [58, 10, 30],
      [14, 12, 28],
    ] as const) {
      ctx.beginPath();
      ctx.arc(x + dx * k, y + dy * k, r * k, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // sun / moon
  const half = sky.phase < 0.5;
  const u = (sky.phase % 0.5) / 0.5;
  const bx = w * (0.08 + 0.84 * u);
  const by = h * 0.34 - Math.sin(Math.PI * u) * h * 0.24;
  if (half) {
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, 120);
    g.addColorStop(0, `rgba(255,244,200,${0.9 * (1 - sky.night)})`);
    g.addColorStop(1, "rgba(255,244,200,0)");
    ctx.fillStyle = g;
    ctx.fillRect(bx - 130, by - 130, 260, 260);
    ctx.fillStyle = `rgba(255,252,230,${1 - sky.night})`;
    ctx.beginPath();
    ctx.arc(bx, by, 22, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "rgba(220,230,255,.9)";
    ctx.beginPath();
    ctx.arc(bx, by, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(40,55,110,.55)";
    ctx.beginPath();
    ctx.arc(bx + 6, by - 3, 15, 0, Math.PI * 2);
    ctx.fill();
  }

  // stars
  if (sky.night > 0.15 && quality === 1) {
    for (const s of STARS) {
      ctx.fillStyle = `rgba(255,255,240,${sky.night * (0.45 + 0.45 * Math.sin(t * 2 + s.p))})`;
      ctx.fillRect(s.x * w, s.y * h, s.s, s.s);
    }
  }

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgb(sky.top));
  g.addColorStop(0.75, rgb(sky.horizon));
  g.addColorStop(1, rgb(sky.horizon));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/** Big soft shadows of clouds sliding over the meadow (world space). */
export function drawCloudShadows(ctx: CanvasRenderingContext2D, t: number, night: number) {
  const a = 0.1 * (1 - night);
  if (a < 0.01) return;
  for (let i = 0; i < 4; i++) {
    const span = MAP_W + 24;
    const gx = ((hash2(i, 3, 220) * span + t * (0.35 + i * 0.07)) % span) - 12;
    const gy = hash2(i, 4, 221) * MAP_H;
    const x = isoX(gx, gy);
    const y = isoY(gx, gy);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.5);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 150 + i * 20);
    g.addColorStop(0, `rgba(10,30,30,${a})`);
    g.addColorStop(1, "rgba(10,30,30,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 150 + i * 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** Glinting ripples on the river tiles. */
export function drawWater(ctx: CanvasRenderingContext2D, t: number, view: { x0: number; x1: number; y0: number; y1: number }) {
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  for (let gy = 0; gy < MAP_H; gy++) {
    for (let gx = 0; gx < MAP_W; gx++) {
      if (!isWater(gx, gy)) continue;
      const x = isoX(gx, gy);
      const y = isoY(gx, gy) + TH / 2;
      if (x < view.x0 - TW || x > view.x1 + TW || y < view.y0 - TH || y > view.y1 + TH) continue;
      for (let i = 0; i < 2; i++) {
        const ph = hash2(gx * 3 + i, gy, 230) * 6.28;
        const k = Math.sin(t * 0.9 + ph);
        const ox = (hash2(gx, gy * 3 + i, 231) - 0.5) * TW * 0.5 + k * 5;
        const oy = (hash2(gx + i, gy, 232) - 0.5) * TH * 0.4;
        ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.25 * Math.max(0, Math.sin(t * 1.4 + ph))})`;
        ctx.beginPath();
        ctx.moveTo(x + ox - 6, y + oy);
        ctx.quadraticCurveTo(x + ox, y + oy - 2, x + ox + 6, y + oy);
        ctx.stroke();
      }
    }
  }
}

/* -------------------------------- critters -------------------------------- */

type Flock = { x: number; y: number; vx: number; birds: { dx: number; dy: number; ph: number }[]; wob: number };

export class Birds {
  private flocks: Flock[] = [];
  private cooldown = 6;

  update(dt: number, w: number, h: number) {
    this.cooldown -= dt;
    if (this.cooldown <= 0 && this.flocks.length < 2) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      const n = 3 + Math.floor(Math.random() * 3);
      this.flocks.push({
        x: dir > 0 ? -60 : w + 60,
        y: h * (0.1 + Math.random() * 0.22),
        vx: dir * (50 + Math.random() * 25),
        wob: Math.random() * 6,
        birds: Array.from({ length: n }, (_, i) => ({ dx: -dir * i * 22, dy: (i % 2 ? 1 : -1) * i * 7, ph: Math.random() * 6 })),
      });
      this.cooldown = 22 + Math.random() * 25;
    }
    for (const f of this.flocks) f.x += f.vx * dt;
    this.flocks = this.flocks.filter((f) => f.x > -200 && f.x < w + 200);
  }

  draw(ctx: CanvasRenderingContext2D, t: number, night: number) {
    if (night > 0.7) return;
    ctx.strokeStyle = `rgba(40,50,60,${0.8 * (1 - night)})`;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    for (const f of this.flocks) {
      for (const b of f.birds) {
        const x = f.x + b.dx;
        const y = f.y + b.dy + Math.sin(t * 1.5 + f.wob) * 6;
        const flap = Math.sin(t * 9 + b.ph) * 4;
        ctx.beginPath();
        ctx.moveTo(x - 7, y - flap);
        ctx.quadraticCurveTo(x - 3, y - 3, x, y);
        ctx.quadraticCurveTo(x + 3, y - 3, x + 7, y - flap);
        ctx.stroke();
      }
    }
  }
}

export class Butterflies {
  private list = Array.from({ length: 7 }, (_, i) => ({
    gx: 8 + hash2(i, 1, 240) * 14,
    gy: 8 + hash2(i, 2, 241) * 14,
    ph: hash2(i, 3, 242) * 6.28,
    color: ["#ffd84d", "#ff8fb8", "#8fd0ff", "#ffffff"][i % 4],
  }));

  draw(ctx: CanvasRenderingContext2D, t: number, night: number) {
    if (night > 0.5) return;
    for (const b of this.list) {
      const gx = b.gx + Math.sin(t * 0.21 + b.ph) * 2.2 + Math.sin(t * 0.7 + b.ph * 2) * 0.4;
      const gy = b.gy + Math.cos(t * 0.17 + b.ph) * 2.2;
      const x = isoX(gx, gy);
      const y = isoY(gx, gy) - 22 - Math.sin(t * 1.3 + b.ph) * 6;
      const flap = Math.abs(Math.sin(t * 14 + b.ph));
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.ellipse(x - 2.5, y, 2.6 * flap + 0.4, 3, -0.4, 0, Math.PI * 2);
      ctx.ellipse(x + 2.5, y, 2.6 * flap + 0.4, 3, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3a2a1c";
      ctx.fillRect(x - 0.5, y - 2, 1, 4);
    }
  }
}

export function drawFireflies(ctx: CanvasRenderingContext2D, t: number, night: number) {
  if (night < 0.25) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 26; i++) {
    const gx = 4 + hash2(i, 1, 250) * (MAP_W - 8) + Math.sin(t * 0.3 + i) * 1.2;
    const gy = 4 + hash2(i, 2, 251) * (MAP_H - 8) + Math.cos(t * 0.25 + i * 2) * 1.2;
    const x = isoX(gx, gy);
    const y = isoY(gx, gy) - 10 - Math.sin(t * 0.8 + i) * 8;
    const a = night * (0.35 + 0.65 * Math.max(0, Math.sin(t * 1.6 + i * 1.7)));
    const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
    g.addColorStop(0, `rgba(210,255,120,${a})`);
    g.addColorStop(1, "rgba(210,255,120,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
