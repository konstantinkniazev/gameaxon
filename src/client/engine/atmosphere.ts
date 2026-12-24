import { CENTER, allCells, hash2, isWater } from "@/game/world";
import { HEX_HALF_H, HEX_W, SOIL, WORLD, cellX, cellY, clamp, mix, rgb } from "./iso";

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
  const dayTop: [number, number, number] = [46, 150, 255];
  const dayHor: [number, number, number] = [176, 228, 255];
  const duskTop: [number, number, number] = [112, 84, 200];
  const duskHor: [number, number, number] = [255, 150, 90];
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
    ctx.fillStyle = `rgba(255,110,40,${sky.dusk * 0.24})`;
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
  v: 1.2 + hash2(i, 6, 213) * 1.8,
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
    const x = ((c.x + t * c.v - camX * 0.05) % span + span) % span - 350;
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

/** Big soft shadows of clouds sliding over the meadow (world space, very slow). */
export function drawCloudShadows(ctx: CanvasRenderingContext2D, t: number, night: number) {
  const a = 0.09 * (1 - night);
  if (a < 0.01) return;
  const span = WORLD.maxX - WORLD.minX + 500;
  for (let i = 0; i < 3; i++) {
    const x = WORLD.minX - 250 + ((hash2(i, 3, 220) * span + t * (2.2 + i * 0.6)) % span);
    const y = WORLD.minY + 80 + hash2(i, 4, 221) * (WORLD.maxY - WORLD.minY - SOIL - 160);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.5);
    const r = 170 + i * 30;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `rgba(10,30,30,${a})`);
    g.addColorStop(1, "rgba(10,30,30,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** Glinting ripples on the pond cells. */
export function drawWater(ctx: CanvasRenderingContext2D, t: number) {
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  for (const [gx, gy] of allCells()) {
    if (!isWater(gx, gy)) continue;
    const x = cellX(gx, gy);
    const y = cellY(gx, gy);
    for (let i = 0; i < 3; i++) {
      const ph = hash2(gx * 3 + i, gy, 230) * 6.28;
      const k = Math.sin(t * 0.7 + ph);
      const ox = (hash2(gx, gy * 3 + i, 231) - 0.5) * HEX_W * 0.5 + k * 5;
      const oy = (hash2(gx + i, gy, 232) - 0.5) * HEX_HALF_H * 1.1;
      ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.3 * Math.max(0, Math.sin(t * 1.2 + ph))})`;
      ctx.beginPath();
      ctx.moveTo(x + ox - 8, y + oy);
      ctx.quadraticCurveTo(x + ox, y + oy - 2.5, x + ox + 8, y + oy);
      ctx.stroke();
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
    gx: CENTER - 3 + hash2(i, 1, 240) * 6,
    gy: CENTER - 2 + hash2(i, 2, 241) * 5,
    ph: hash2(i, 3, 242) * 6.28,
    color: ["#ffd84d", "#ff8fb8", "#8fd0ff", "#ffffff"][i % 4],
  }));

  draw(ctx: CanvasRenderingContext2D, t: number, night: number) {
    if (night > 0.5) return;
    for (const b of this.list) {
      const gx = b.gx + Math.sin(t * 0.21 + b.ph) * 1.6 + Math.sin(t * 0.7 + b.ph * 2) * 0.3;
      const gy = b.gy + Math.cos(t * 0.17 + b.ph) * 1.6;
      const x = cellX(gx, gy);
      const y = cellY(gx, gy) - 26 - Math.sin(t * 1.3 + b.ph) * 6;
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
    const ang = hash2(i, 1, 250) * 6.283 + Math.sin(t * 0.2 + i) * 0.15;
    const rad = Math.sqrt(hash2(i, 2, 251)) * 290 + Math.sin(t * 0.3 + i) * 10;
    const x = Math.cos(ang) * rad;
    const y = Math.sin(ang) * rad * 0.56 - 12 - Math.sin(t * 0.8 + i) * 8;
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

/* ------------------------------ cloud sea & mist ------------------------------ */

const SEA = { x0: -1500, y0: -900, x1: 1500, y1: 1150, k: 0.4 };

/**
 * The island floats in a sea of clouds. The sea is painted once into a canvas
 * and only drifts by a few pixels, so it never jerks, and the far edge simply
 * dissolves into the sky instead of ending in an empty void.
 */
export class CloudSea {
  private canvas: HTMLCanvasElement | null = null;

  private paint() {
    const w = Math.ceil((SEA.x1 - SEA.x0) * SEA.k);
    const h = Math.ceil((SEA.y1 - SEA.y0) * SEA.k);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(SEA.k, SEA.k);
    ctx.translate(-SEA.x0, -SEA.y0);

    const cy0 = 160;
    // base haze: dense near the island, thinning out with distance
    ctx.save();
    ctx.translate(0, cy0);
    ctx.scale(1, 0.62);
    const base = ctx.createRadialGradient(0, 0, 250, 0, 0, 1300);
    base.addColorStop(0, "rgba(240,248,255,0.8)");
    base.addColorStop(0.5, "rgba(232,243,255,0.4)");
    base.addColorStop(1, "rgba(225,238,252,0)");
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.arc(0, 0, 1300, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // fluffy puffs
    const puff = (x: number, y: number, r: number, tone: number, a: number) => {
      const shade = tone; // 0 bright .. 1 bluish underside
      const g = ctx.createRadialGradient(x - r * 0.2, y - r * 0.3, r * 0.1, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(${(246 - shade * 28) | 0},${(250 - shade * 18) | 0},255,${a * 0.85})`);
      g.addColorStop(1, `rgba(${(226 - shade * 30) | 0},${(238 - shade * 20) | 0},252,0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (let i = 0; i < 170; i++) {
      const ang = hash2(i, 1, 300) * Math.PI * 2;
      const dist = 330 + Math.pow(hash2(i, 2, 301), 0.8) * 1050;
      const cx = Math.cos(ang) * dist * 1.05;
      let cy = cy0 + Math.sin(ang) * dist * 0.62;
      // more clouds below the island than behind it
      if (Math.sin(ang) < 0) cy += 70;
      const size = 55 + hash2(i, 3, 302) * 85;
      const fade = clamp(1.15 - dist / 1500, 0.25, 1);
      const n = 4 + Math.floor(hash2(i, 4, 303) * 3);
      for (let j = 0; j < n; j++) {
        const dx = (j - (n - 1) / 2) * size * 0.62 + (hash2(i, j, 304) - 0.5) * 30;
        const dy = (hash2(i, j, 305) - 0.5) * size * 0.35 - Math.abs(j - (n - 1) / 2) * 8;
        puff(cx + dx, cy + dy, size * (0.75 + hash2(i, j, 306) * 0.45), clamp((dy + 40) / 90, 0, 1), 0.78 * fade);
      }
    }
    // dissolve towards the borders so no rectangle ever shows
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    ctx.translate(0, 120);
    ctx.scale(1, 0.68);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1450);
    fade.addColorStop(0, "rgba(0,0,0,1)");
    fade.addColorStop(0.55, "rgba(0,0,0,1)");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(-1600, -1600, 3200, 3200);
    ctx.restore();
    return canvas;
  }

  draw(ctx: CanvasRenderingContext2D, t: number, quality: 0 | 1) {
    if (!this.canvas) this.canvas = this.paint();
    const w = SEA.x1 - SEA.x0;
    const h = SEA.y1 - SEA.y0;
    // two layers drifting by a few pixels in slow, opposite swings
    if (quality === 1) {
      ctx.globalAlpha = 0.55;
      ctx.drawImage(this.canvas, SEA.x0 * 1.18 - Math.sin(t * 0.045) * 26, SEA.y0 * 1.1 + 60 + Math.cos(t * 0.037) * 6, w * 1.18, h * 1.1);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(this.canvas, SEA.x0 + Math.sin(t * 0.05) * 22, SEA.y0 + Math.cos(t * 0.041) * 5, w, h);
  }
}

/** Wisps of mist that hang around the rim of the island and soften its edge. */
export function drawMist(ctx: CanvasRenderingContext2D, t: number, quality: 0 | 1) {
  // corners of the big hexagon in cell space (axial offsets of the outer ring corners)
  const dirs: [number, number][] = [
    [1, 0],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, -1],
    [1, -1],
  ];
  const out = 5.9; // a little beyond the outermost cell centres
  const corners = dirs.map(([q, r]) => [cellX(CENTER + q * out, CENTER + r * out), cellY(CENTER + q * out, CENTER + r * out)] as const);
  const per = quality === 1 ? 4 : 2;
  for (let i = 0; i < 6 * per; i++) {
    const e = Math.floor(i / per);
    const u = (i % per) / per + 0.5 / per;
    const [x1, y1] = corners[e];
    const [x2, y2] = corners[(e + 1) % 6];
    const bx = x1 + (x2 - x1) * u;
    let by = y1 + (y2 - y1) * u;
    // along the front rim the mist hangs lower and hides the foot of the cliff
    if (by > 0) by += SOIL * 0.9 * clamp(by / 190, 0, 1);
    const ph = hash2(i, 5, 320) * 6.28;
    const x = bx + Math.sin(t * 0.08 + ph) * 14;
    const y = by + Math.cos(t * 0.06 + ph * 1.3) * 6;
    const r = 70 + hash2(i, 6, 321) * 45;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(246,251,255,0.5)");
    g.addColorStop(0.55, "rgba(238,247,255,0.22)");
    g.addColorStop(1, "rgba(232,243,255,0)");
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.5, 0.6);
    ctx.translate(-x, -y);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}


/**
 * Final screen-space punch: warm sun bloom, slow god rays, a cyan under-glow and a vignette.
 * Everything is additive or a soft gradient, so it costs a handful of fills per frame.
 */
export function drawPostFX(ctx: CanvasRenderingContext2D, w: number, h: number, sky: Sky, t: number, quality: 0 | 1) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const dpr = ctx.canvas.width / w;
  ctx.scale(dpr, dpr);
  const day = 1 - sky.night;

  if (quality === 1 && day > 0.05) {
    // god rays fanning out from the upper left
    ctx.globalCompositeOperation = "lighter";
    const ox = w * 0.1;
    const oy = -h * 0.08;
    for (let i = 0; i < 6; i++) {
      const a = 0.62 + i * 0.13 + Math.sin(t * 0.08 + i * 1.7) * 0.025;
      const len = Math.hypot(w, h) * 1.2;
      const spread = 0.035 + (i % 3) * 0.012;
      const al = (0.05 + 0.03 * Math.sin(t * 0.25 + i * 2.1)) * day;
      const g = ctx.createLinearGradient(ox, oy, ox + Math.cos(a) * len, oy + Math.sin(a) * len);
      g.addColorStop(0, `rgba(255,240,190,${al * 1.6})`);
      g.addColorStop(1, "rgba(255,240,190,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + Math.cos(a - spread) * len, oy + Math.sin(a - spread) * len);
      ctx.lineTo(ox + Math.cos(a + spread) * len, oy + Math.sin(a + spread) * len);
      ctx.closePath();
      ctx.fill();
    }
    // warm bloom in the corner
    const bl = ctx.createRadialGradient(ox, oy, 0, ox, oy, w * 0.7);
    bl.addColorStop(0, `rgba(255,214,120,${0.26 * day})`);
    bl.addColorStop(1, "rgba(255,214,120,0)");
    ctx.fillStyle = bl;
    ctx.fillRect(0, 0, w, h);
  }

  // cyan crystal haze rising from below
  ctx.globalCompositeOperation = "lighter";
  const hz = ctx.createLinearGradient(0, h, 0, h * 0.55);
  hz.addColorStop(0, `rgba(60,200,255,${0.12 + 0.1 * sky.night})`);
  hz.addColorStop(1, "rgba(60,200,255,0)");
  ctx.fillStyle = hz;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);

  // vignette
  ctx.globalCompositeOperation = "source-over";
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62);
  vg.addColorStop(0, "rgba(6,12,40,0)");
  vg.addColorStop(1, `rgba(24,40,150,${0.3 + 0.3 * sky.night})`);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
