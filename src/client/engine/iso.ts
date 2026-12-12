import { MAP_H, MAP_W } from "@/game/world";

export const TW = 64;
export const TH = 32;
/** Thickness of the soil wall under the island, in world pixels. */
export const SOIL = 40;

export const isoX = (gx: number, gy: number) => (gx - gy) * (TW / 2);
export const isoY = (gx: number, gy: number) => (gx + gy) * (TH / 2);

/** World pixel -> fractional tile coordinates. */
export function worldToTile(wx: number, wy: number) {
  return { gx: (wx / (TW / 2) + wy / (TH / 2)) / 2, gy: (wy / (TH / 2) - wx / (TW / 2)) / 2 };
}

export const WORLD = {
  minX: isoX(0, MAP_H),
  maxX: isoX(MAP_W, 0),
  minY: 0,
  maxY: isoY(MAP_W, MAP_H) + SOIL,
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
