import { MAP_H, MAP_W, TOWN, decorationAt, hash2, isTown, isWalkable, isWater } from "@/game/world";
import { SOIL, TH, TW, WORLD, diamondPath, isoX, isoY, shade } from "./iso";

export const GROUND_SCALE = 2;
const PAD = 60;

export type Ground = { canvas: HTMLCanvasElement; ox: number; oy: number };

/** Where every road starts: the square in front of the town hall. */
export const ROOT = { gx: TOWN.gx + TOWN.size, gy: TOWN.gy + TOWN.size };

function grassColor(gx: number, gy: number): string {
  const v = hash2(gx, gy, 3);
  const base = [96 + v * 18, 168 + v * 22, 74 + v * 14];
  // gentle large-scale colour drift so the meadow doesn't look tiled
  const drift = Math.sin(gx * 0.45) * Math.cos(gy * 0.4) * 9;
  return `rgb(${(base[0] + drift) | 0},${(base[1] + drift) | 0},${(base[2] + drift * 0.5) | 0})`;
}

export function paintGround(): Ground {
  const s = GROUND_SCALE;
  const width = Math.ceil((WORLD.maxX - WORLD.minX + PAD * 2) * s);
  const height = Math.ceil((WORLD.maxY - WORLD.minY + PAD * 2) * s);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { canvas, ox: 0, oy: 0 };
  const ox = -WORLD.minX + PAD;
  const oy = -WORLD.minY + PAD;
  ctx.scale(s, s);

  // Soil walls first (they sit below the tiles' south edges).
  const wall = (x1: number, y1: number, x2: number, y2: number, dark: number) => {
    const g = ctx.createLinearGradient(0, y1 + oy, 0, y1 + oy + SOIL);
    g.addColorStop(0, shade("#8a6238", dark));
    g.addColorStop(1, shade("#3e2a18", dark));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x1 + ox, y1 + oy);
    ctx.lineTo(x2 + ox, y2 + oy);
    ctx.lineTo(x2 + ox, y2 + oy + SOIL);
    ctx.lineTo(x1 + ox, y1 + oy + SOIL);
    ctx.closePath();
    ctx.fill();
  };
  for (let gx = 0; gx < MAP_W; gx++) {
    wall(isoX(gx, MAP_H), isoY(gx, MAP_H), isoX(gx + 1, MAP_H), isoY(gx + 1, MAP_H), -0.05 + (gx % 2) * 0.03);
  }
  for (let gy = 0; gy < MAP_H; gy++) {
    wall(isoX(MAP_W, gy), isoY(MAP_W, gy), isoX(MAP_W, gy + 1), isoY(MAP_W, gy + 1), -0.22 + (gy % 2) * 0.03);
  }
  // stones in the soil
  for (let i = 0; i < 160; i++) {
    const t = hash2(i, 5, 90);
    const side = i % 2;
    const along = hash2(i, 6, 91);
    const gx = side === 0 ? along * MAP_W : MAP_W;
    const gy = side === 0 ? MAP_H : along * MAP_H;
    const x = isoX(gx, gy) + ox;
    const y = isoY(gx, gy) + oy + 4 + t * (SOIL - 10);
    ctx.fillStyle = side === 0 ? "rgba(255,230,190,.16)" : "rgba(0,0,0,.16)";
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + hash2(i, 7, 92) * 4, 2 + hash2(i, 8, 93) * 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let gy = 0; gy < MAP_H; gy++) {
    for (let gx = 0; gx < MAP_W; gx++) {
      const x = isoX(gx, gy) + ox;
      const y = isoY(gx, gy) + oy;
      if (isWater(gx, gy)) {
        const g = ctx.createLinearGradient(x, y, x, y + TH);
        g.addColorStop(0, "#4fb0d8");
        g.addColorStop(1, "#2f86b8");
        ctx.fillStyle = g;
        diamondPath(ctx, x, y);
        ctx.fill();
        continue;
      }
      const beach = gx === 1 || gy === 1;
      ctx.fillStyle = beach ? (hash2(gx, gy, 4) > 0.5 ? "#e6d49a" : "#decb8e") : grassColor(gx, gy);
      diamondPath(ctx, x, y);
      ctx.fill();

      // texture: short blades and specks
      if (!beach && !isTown(gx, gy)) {
        for (let i = 0; i < 5; i++) {
          const a = hash2(gx * 7 + i, gy * 3 + i, 11);
          const b = hash2(gx * 5 + i, gy * 9 + i, 12);
          const px = x + (a - 0.5) * TW * 0.55;
          const py = y + TH / 2 + (b - 0.5) * TH * 0.55;
          ctx.strokeStyle = i % 2 ? "rgba(255,255,255,.12)" : "rgba(20,70,20,.18)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + 1, py - 3);
          ctx.stroke();
        }
      }
    }
  }

  // Plaza in front of the town hall.
  for (let gy = TOWN.gy - 1; gy <= ROOT.gy + 1; gy++) {
    for (let gx = TOWN.gx - 1; gx <= ROOT.gx + 1; gx++) {
      if (isTown(gx, gy) || isWater(gx, gy)) continue;
      const near = gx > ROOT.gx - 1 && gy > ROOT.gy - 1;
      if (!near && !(gx === ROOT.gx && gy <= ROOT.gy) && !(gy === ROOT.gy && gx <= ROOT.gx)) continue;
      const x = isoX(gx, gy) + ox;
      const y = isoY(gx, gy) + oy;
      ctx.fillStyle = (gx + gy) % 2 ? "#cdbb98" : "#c4b18c";
      diamondPath(ctx, x, y);
      ctx.fill();
      ctx.strokeStyle = "rgba(90,70,40,.25)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Soft darkening towards the edges and a bright rim along the front.
  for (let gy = 0; gy < MAP_H; gy++) {
    for (let gx = 0; gx < MAP_W; gx++) {
      if (isWater(gx, gy)) continue;
      const edge = Math.min(gx, gy, MAP_W - 1 - gx, MAP_H - 1 - gy);
      if (edge > 1) continue;
      const x = isoX(gx, gy) + ox;
      const y = isoY(gx, gy) + oy;
      ctx.fillStyle = `rgba(20,60,20,${0.1 - edge * 0.04})`;
      diamondPath(ctx, x, y);
      ctx.fill();
    }
  }

  // Foam where the beach meets the water.
  ctx.strokeStyle = "rgba(255,255,255,.55)";
  ctx.lineWidth = 2;
  for (let i = 0; i < MAP_W; i++) {
    ctx.beginPath();
    ctx.moveTo(isoX(i, 1) + ox, isoY(i, 1) + oy);
    ctx.lineTo(isoX(i + 1, 1) + ox, isoY(i + 1, 1) + oy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(isoX(1, i) + ox, isoY(1, i) + oy);
    ctx.lineTo(isoX(1, i + 1) + ox, isoY(1, i + 1) + oy);
    ctx.stroke();
  }

  return { canvas, ox, oy };
}

/* ------------------------------ road network ----------------------------- */

export type RoadNet = {
  /** parent[key] = key of the tile one step closer to the town, or -1 for the root. */
  parent: Map<number, number>;
  depth: Map<number, number>;
};

export const tileKey = (gx: number, gy: number) => gy * MAP_W + gx;
export const keyX = (key: number) => key % MAP_W;
export const keyY = (key: number) => Math.floor(key / MAP_W);

/** One breadth-first search from the town square gives every tile a path home. */
export function buildRoadNet(): RoadNet {
  const parent = new Map<number, number>();
  const depth = new Map<number, number>();
  const root = tileKey(ROOT.gx, ROOT.gy);
  parent.set(root, -1);
  depth.set(root, 0);
  const queue = [root];
  for (let head = 0; head < queue.length; head++) {
    const k = queue[head];
    const x = keyX(k);
    const y = keyY(k);
    // Prefer to keep going straight along the diagonal so roads look deliberate.
    const next: [number, number][] = [
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
      [x, y - 1],
    ];
    for (const [nx, ny] of next) {
      if (!isWalkable(nx, ny)) continue;
      const nk = tileKey(nx, ny);
      if (parent.has(nk)) continue;
      parent.set(nk, k);
      depth.set(nk, (depth.get(k) ?? 0) + 1);
      queue.push(nk);
    }
  }
  return { parent, depth };
}

/** Tiles from the town square to `target`, inclusive. Empty if unreachable. */
export function pathTo(net: RoadNet, gx: number, gy: number): number[] {
  let k = tileKey(gx, gy);
  if (!net.parent.has(k)) return [];
  const out: number[] = [];
  while (k !== -1) {
    out.push(k);
    k = net.parent.get(k) ?? -1;
  }
  return out.reverse();
}

export function drawRoads(ctx: CanvasRenderingContext2D, tiles: Set<number>) {
  for (const k of tiles) {
    const gx = keyX(k);
    const gy = keyY(k);
    const x = isoX(gx, gy);
    const y = isoY(gx, gy);
    const v = hash2(gx, gy, 21);
    ctx.fillStyle = v > 0.5 ? "#c7a56b" : "#bf9d63";
    diamondPath(ctx, x, y, TW * 0.94, TH * 0.94);
    ctx.translate(0, TH * 0.03);
    ctx.fill();
    ctx.translate(0, -TH * 0.03);
    ctx.fillStyle = "rgba(255,240,200,.35)";
    ctx.fillRect(x - 6 + v * 10, y + TH / 2 - 2, 2, 1);
    ctx.fillStyle = "rgba(90,60,30,.25)";
    ctx.fillRect(x + 4 - v * 12, y + TH / 2 + 3, 2, 1);
  }
}

export { decorationAt };
