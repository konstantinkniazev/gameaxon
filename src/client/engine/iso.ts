import { CENTER, RADIUS } from "@/game/world";

/**
 * Two coordinate systems live side by side:
 *  - "sprite space": the classic 2:1 isometric square grid (TW × TH) that the
 *    building sprites are drawn in (boxes, roofs, fences ...);
 *  - "cell space": the honeycomb board. Every cell has a centre in world pixels
 *    (`cellX/cellY`); a sprite is placed on a cell with `placeSprite` (scene.ts),
 *    which maps sprite space onto that centre.
 */
export const TW = 64;
export const TH = 32;
/** Thickness of the soil wall under the island, in world pixels. */
export const SOIL = 46;

export const isoX = (gx: number, gy: number) => (gx - gy) * (TW / 2);
export const isoY = (gx: number, gy: number) => (gx + gy) * (TH / 2);

/* ------------------------------ honeycomb board ----------------------------- */

/** Width of a pointy-top hexagon cell in world pixels. */
export const HEX_W = 76;
/** Circumradius of the (un-squashed) hexagon. */
export const HEX_R = HEX_W / Math.sqrt(3);
/** Vertical squash that gives the flat board its tilted, isometric look. */
export const HEX_K = 0.6;
/** Distance between rows of cells. */
export const HEX_ROW = HEX_R * 1.5 * HEX_K;
/** Half of the squashed cell height (top vertex to centre). */
export const HEX_HALF_H = HEX_R * HEX_K;
/** Scale applied to building sprites so they read well on the bigger cells. */
export const SPRITE_SCALE = 1.4;

/** Centre of a cell in world pixels. Accepts fractional coordinates (people walking between cells). */
export const cellX = (gx: number, gy: number) => HEX_W * (gx - CENTER + (gy - CENTER) / 2);
export const cellY = (gx: number, gy: number) => HEX_ROW * (gy - CENTER);

/** World pixel -> the cell it falls in (cube rounding on the un-squashed layout). */
export function worldToCell(wx: number, wy: number): { gx: number; gy: number } {
  const r = wy / HEX_ROW;
  const q = wx / HEX_W - r / 2;
  // cube rounding
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(-q - r);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - (-q - r));
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { gx: rq + CENTER, gy: rr + CENTER };
}

/** The six corners of a cell, starting at the top and going clockwise. */
export function hexCorners(x: number, y: number, scale = 1): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    out.push([x + Math.cos(a) * HEX_R * scale, y + Math.sin(a) * HEX_R * HEX_K * scale]);
  }
  return out;
}

export function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1) {
  const c = hexCorners(x, y, scale);
  ctx.beginPath();
  ctx.moveTo(c[0][0], c[0][1]);
  for (let i = 1; i < 6; i++) ctx.lineTo(c[i][0], c[i][1]);
  ctx.closePath();
}

const EXTENT_X = HEX_W * (RADIUS + 0.5);
export const WORLD = {
  minX: -EXTENT_X,
  maxX: EXTENT_X,
  minY: -(HEX_ROW * RADIUS + HEX_HALF_H),
  maxY: HEX_ROW * RADIUS + HEX_HALF_H + SOIL,
};

export function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function mix(c1: [number, number, number], c2: [number, number, number], t: number): [number, number, number] {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

export function rgb(c: [number, number, number], a = 1): string {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}

/** Shade a "#rrggbb" colour: amount in [-1, 1]. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => clamp(Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount), 0, 255);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function diamondPath(ctx: CanvasRenderingContext2D, x: number, y: number, w = TW, h = TH) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w / 2, y + h / 2);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x - w / 2, y + h / 2);
  ctx.closePath();
}

/** Wind gust strength in [-1, 1], shared by trees, smoke, flags and clouds. */
export function wind(t: number): number {
  return Math.sin(t * 0.37) * 0.5 + Math.sin(t * 0.91 + 1.3) * 0.3 + Math.sin(t * 2.3) * 0.2;
}
