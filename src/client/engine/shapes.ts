import { isoX, isoY, shade } from "./iso";

export type Pt = readonly [number, number];

/** Tile-space point (with height z in pixels) -> world pixels. */
export const P = (gx: number, gy: number, z = 0): Pt => [isoX(gx, gy), isoY(gx, gy) - z];

export function poly(
  ctx: CanvasRenderingContext2D,
  pts: readonly Pt[],
  fill?: string | CanvasGradient,
  stroke?: string,
  lw = 1,
) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = "round";
    ctx.stroke();
  }
}

export type BoxColors = { top: string; left: string; right: string };

export function boxColors(base: string): BoxColors {
  return { top: shade(base, 0.22), left: base, right: shade(base, -0.28) };
}

/** An isometric box centred on tile-space (gx0, gy0) with half-sizes a (gx) and b (gy). */
export function box(
  ctx: CanvasRenderingContext2D,
  gx0: number,
  gy0: number,
  a: number,
  b: number,
  h: number,
  z0: number,
  c: BoxColors,
  edge = "rgba(0,0,0,.18)",
) {
  const z1 = z0 + h;
  // left face (faces +gy), right face (faces +gx), top
  poly(ctx, [P(gx0 - a, gy0 + b, z0), P(gx0 + a, gy0 + b, z0), P(gx0 + a, gy0 + b, z1), P(gx0 - a, gy0 + b, z1)], c.left, edge);
  poly(ctx, [P(gx0 + a, gy0 + b, z0), P(gx0 + a, gy0 - b, z0), P(gx0 + a, gy0 - b, z1), P(gx0 + a, gy0 + b, z1)], c.right, edge);
  poly(ctx, [P(gx0 - a, gy0 - b, z1), P(gx0 + a, gy0 - b, z1), P(gx0 + a, gy0 + b, z1), P(gx0 - a, gy0 + b, z1)], c.top, edge);
}

/** A rectangle drawn on one wall of a box (u along the wall 0..1, z in pixels). */
export function wallRect(
  ctx: CanvasRenderingContext2D,
  gx0: number,
  gy0: number,
  a: number,
  b: number,
  face: "left" | "right",
  u0: number,
  u1: number,
  z0: number,
  z1: number,
  fill: string,
  stroke?: string,
) {
  const at = (u: number, z: number): Pt =>
    face === "left" ? P(gx0 - a + 2 * a * u, gy0 + b, z) : P(gx0 + a, gy0 + b - 2 * b * u, z);
  poly(ctx, [at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)], fill, stroke);
}

/** Gable roof with the ridge along the gx axis. */
export function gableRoof(
  ctx: CanvasRenderingContext2D,
  gx0: number,
  gy0: number,
  a: number,
  b: number,
  z0: number,
  rise: number,
  o: number,
  base: string,
) {
  poly(
    ctx,
    [P(gx0 - a - o, gy0 + b + o, z0), P(gx0 + a + o, gy0 + b + o, z0), P(gx0 + a + o, gy0, z0 + rise), P(gx0 - a - o, gy0, z0 + rise)],
    shade(base, 0.05),
    "rgba(0,0,0,.25)",
  );
  poly(ctx, [P(gx0 + a + o, gy0 + b + o, z0), P(gx0 + a + o, gy0 - b - o, z0), P(gx0 + a + o, gy0, z0 + rise)], shade(base, -0.3), "rgba(0,0,0,.25)");
}

export function pyramidRoof(
  ctx: CanvasRenderingContext2D,
  gx0: number,
  gy0: number,
  a: number,
  b: number,
  z0: number,
  rise: number,
  base: string,
) {
  const apex = P(gx0, gy0, z0 + rise);
  poly(ctx, [P(gx0 - a, gy0 + b, z0), P(gx0 + a, gy0 + b, z0), apex], shade(base, 0.08), "rgba(0,0,0,.25)");
  poly(ctx, [P(gx0 + a, gy0 + b, z0), P(gx0 + a, gy0 - b, z0), apex], shade(base, -0.28), "rgba(0,0,0,.25)");
}

export function groundShadow(ctx: CanvasRenderingContext2D, gx: number, gy: number, rx: number, ry: number, alpha = 0.28) {
  const [x, y] = P(gx, gy);
  ctx.fillStyle = `rgba(20,30,10,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x + rx * 0.15, y + 1, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}
