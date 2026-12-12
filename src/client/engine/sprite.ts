import type { Particles } from "./particles";
import type { FX } from "./fx";
import { SPRITE_SCALE, cellX, cellY, isoX, isoY } from "./iso";

/**
 * Buildings, trees and props are drawn in "sprite space" (classic isometric
 * squares around the tile centre). `placeSprite` moves that drawing onto the
 * centre of a honeycomb cell and scales it. Particles and lights that a sprite
 * emits are mapped the same way, so smoke still rises from the chimney.
 */
export function placeSprite(
  ctx: CanvasRenderingContext2D,
  fx: FX,
  gx: number,
  gy: number,
  draw: (fx: FX) => void,
  scale = SPRITE_SCALE,
  /** Sprite-space anchor: the point of the sprite that sits on the cell centre. */
  anchor: [number, number] = [isoX(gx + 0.5, gy + 0.5), isoY(gx + 0.5, gy + 0.5)],
) {
  const cx = cellX(gx, gy);
  const cy = cellY(gx, gy);
  const [ax, ay] = anchor;
  const tx = (x: number) => cx + (x - ax) * scale;
  const ty = (y: number) => cy + (y - ay) * scale;

  const particles = Object.create(fx.particles) as Particles;
  particles.add = (p) => fx.particles.add({ ...p, x: tx(p.x), y: ty(p.y), vx: p.vx * scale, vy: p.vy * scale, size: p.size * scale });
  const mapped: FX = {
    ...fx,
    particles,
    light: (x, y, r, color, a) => fx.light(tx(x), ty(y), r * scale, color, a),
  };

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-ax, -ay);
  draw(mapped);
  ctx.restore();
}
