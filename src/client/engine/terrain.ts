import { ROOT, allCells, cellKey, decorationAt, hash2, inMap, isTown, isWalkable, isWater, neighbors, MAP_W } from "@/game/world";
import { HEX_HALF_H, HEX_W, SOIL, WORLD, cellX, cellY, hexCorners, hexPath, shade } from "./iso";

export const GROUND_SCALE = 2;
const PAD = 120;

export type Ground = { canvas: HTMLCanvasElement; ox: number; oy: number };

export { ROOT, decorationAt };

function grassColor(gx: number, gy: number): string {
  const v = hash2(gx, gy, 3);
  const base = [98 + v * 16, 170 + v * 20, 76 + v * 12];
  // gentle large-scale colour drift so the meadow doesn't look tiled
  const drift = Math.sin(gx * 0.9) * Math.cos(gy * 0.8) * 8;
  return `rgb(${(base[0] + drift) | 0},${(base[1] + drift) | 0},${(base[2] + drift * 0.5) | 0})`;
}

/** Directions to the neighbour across each edge i of a cell (edge i joins corner i and i+1). */
const EDGE_DIR: [number, number][] = [
  [1, -1], // upper right
  [1, 0], // right
  [0, 1], // lower right
  [-1, 1], // lower left
  [-1, 0], // left
  [0, -1], // upper left
];

export function paintGround(): Ground {
  const s = GROUND_SCALE;
  const width = Math.ceil((WORLD.maxX - WORLD.minX + PAD * 2) * s);
  const height = Math.ceil((WORLD.maxY - WORLD.minY + PAD * 2 + 60) * s);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { canvas, ox: 0, oy: 0 };
  const ox = -WORLD.minX + PAD;
  const oy = -WORLD.minY + PAD;
  ctx.scale(s, s);
  ctx.translate(ox, oy);

  const cells = allCells();

  /* ---- soil: a jagged honeycomb cliff under every exposed front edge ---- */
  const walls: { x1: number; y1: number; x2: number; y2: number; side: 2 | 3; gx: number; gy: number }[] = [];
  for (const [gx, gy] of cells) {
    const c = hexCorners(cellX(gx, gy), cellY(gx, gy));
    for (const side of [2, 3] as const) {
      const [dx, dy] = EDGE_DIR[side];
      if (inMap(gx + dx, gy + dy)) continue;
      walls.push({ x1: c[side][0], y1: c[side][1], x2: c[side + 1][0], y2: c[side + 1][1], side, gx, gy });
    }
  }
  for (const w of walls) {
    const g = ctx.createLinearGradient(0, Math.min(w.y1, w.y2), 0, Math.max(w.y1, w.y2) + SOIL);
    const dark = w.side === 2 ? -0.28 : -0.1;
    g.addColorStop(0, shade("#93683c", dark));
    g.addColorStop(0.55, shade("#6e4a28", dark));
    g.addColorStop(1, shade("#3b2816", dark));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.lineTo(w.x2, w.y2 + SOIL);
    ctx.lineTo(w.x1, w.y1 + SOIL);
    ctx.closePath();
    ctx.fill();
    // strata and pebbles
    ctx.strokeStyle = "rgba(0,0,0,.14)";
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const d = (SOIL * i) / 3 + (hash2(w.gx, w.gy, 60 + i) - 0.5) * 4;
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1 + d);
      ctx.lineTo(w.x2, w.y2 + d);
      ctx.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const u = hash2(w.gx + i, w.gy, 70 + w.side);
      ctx.fillStyle = w.side === 2 ? "rgba(0,0,0,.18)" : "rgba(255,230,190,.16)";
      ctx.beginPath();
      ctx.ellipse(w.x1 + (w.x2 - w.x1) * u, w.y1 + (w.y2 - w.y1) * u + 8 + hash2(w.gx, w.gy + i, 71) * (SOIL - 16), 2.6 + u * 2, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // rocky spikes hanging below, so the island floats instead of ending flat
  for (const w of walls) {
    const mx = (w.x1 + w.x2) / 2;
    const by = (w.y1 + w.y2) / 2 + SOIL;
    const len = 16 + hash2(w.gx, w.gy, 80 + w.side) * 52;
    const g = ctx.createLinearGradient(0, by - 4, 0, by + len);
    g.addColorStop(0, shade("#4a3220", w.side === 2 ? -0.3 : -0.12));
    g.addColorStop(1, shade("#2a1c10", w.side === 2 ? -0.3 : -0.12));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1 + SOIL - 1);
    ctx.lineTo(w.x2, w.y2 + SOIL - 1);
    ctx.lineTo(mx + (hash2(w.gx, w.gy, 82) - 0.5) * 10, by + len);
    ctx.closePath();
    ctx.fill();
  }

  /* ---- cells ---- */
  // a dark seam colour under the tiles gives the honeycomb its visible grid
  for (const [gx, gy] of cells) {
    hexPath(ctx, cellX(gx, gy), cellY(gx, gy), 1.004);
    ctx.fillStyle = isWater(gx, gy) ? "#d9c58c" : isTown(gx, gy) ? "#8d8268" : "#4d8a3c";
    ctx.fill();
  }

  for (const [gx, gy] of cells) {
    const x = cellX(gx, gy);
    const y = cellY(gx, gy);
    if (isWater(gx, gy)) {
      hexPath(ctx, x, y, 0.9);
      const g = ctx.createLinearGradient(x, y - HEX_HALF_H, x, y + HEX_HALF_H);
      g.addColorStop(0, "#58b8de");
      g.addColorStop(1, "#2f86b8");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.5)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      continue;
    }
    const town = isTown(gx, gy);
    const plaza = gx === ROOT.gx && gy === ROOT.gy;
    hexPath(ctx, x, y, 0.955);
    if (town || plaza) ctx.fillStyle = (gx + gy) % 2 ? "#d5c9ab" : "#cbbe9e";
    else ctx.fillStyle = grassColor(gx, gy);
    ctx.fill();

    // bevel: light on the upper edges, shade on the lower ones
    const c = hexCorners(x, y, 0.955);
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.strokeStyle = town || plaza ? "rgba(255,255,255,.35)" : "rgba(255,255,230,.22)";
    ctx.beginPath();
    ctx.moveTo(c[4][0], c[4][1]);
    ctx.lineTo(c[5][0], c[5][1]);
    ctx.lineTo(c[0][0], c[0][1]);
    ctx.lineTo(c[1][0], c[1][1]);
    ctx.stroke();
    ctx.strokeStyle = town || plaza ? "rgba(70,50,20,.28)" : "rgba(10,50,10,.22)";
    ctx.beginPath();
    ctx.moveTo(c[1][0], c[1][1]);
    ctx.lineTo(c[2][0], c[2][1]);
    ctx.lineTo(c[3][0], c[3][1]);
    ctx.lineTo(c[4][0], c[4][1]);
    ctx.stroke();

    if (town || plaza) {
      // cobbles
      ctx.strokeStyle = "rgba(90,70,40,.22)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const a = hash2(gx * 3 + i, gy, 14) - 0.5;
        const b = hash2(gx, gy * 3 + i, 15) - 0.5;
        ctx.strokeRect(x + a * HEX_W * 0.6 - 4, y + b * HEX_HALF_H * 1.1 - 2, 8, 4);
      }
      continue;
    }
    // texture: short blades and specks
    for (let i = 0; i < 6; i++) {
      const a = hash2(gx * 7 + i, gy * 3 + i, 11);
      const b = hash2(gx * 5 + i, gy * 9 + i, 12);
      const px = x + (a - 0.5) * HEX_W * 0.62;
      const py = y + (b - 0.5) * HEX_HALF_H * 1.2;
      ctx.strokeStyle = i % 2 ? "rgba(255,255,255,.13)" : "rgba(20,70,20,.2)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + 1, py - 3);
      ctx.stroke();
    }
  }

  // Grassy lip and outline along the outer edge of the island.
  ctx.lineCap = "round";
  for (const [gx, gy] of cells) {
    const c = hexCorners(cellX(gx, gy), cellY(gx, gy));
    for (let side = 0; side < 6; side++) {
      const [dx, dy] = EDGE_DIR[side];
      if (inMap(gx + dx, gy + dy)) continue;
      ctx.strokeStyle = side >= 2 && side <= 3 ? "rgba(30,60,20,.55)" : "rgba(210,255,170,.5)";
      ctx.lineWidth = side >= 2 && side <= 3 ? 2.4 : 2;
      ctx.beginPath();
      ctx.moveTo(c[side][0], c[side][1]);
      ctx.lineTo(c[(side + 1) % 6][0], c[(side + 1) % 6][1]);
      ctx.stroke();
    }
  }

  return { canvas, ox, oy };
}

/* ------------------------------ road network ----------------------------- */

export type RoadNet = {
  /** parent[key] = key of the cell one step closer to the town, or -1 for the root. */
  parent: Map<number, number>;
  depth: Map<number, number>;
};

export const tileKey = cellKey;
export const keyX = (key: number) => key % MAP_W;
export const keyY = (key: number) => Math.floor(key / MAP_W);

/** One breadth-first search from the town plaza gives every cell a path home. */
export function buildRoadNet(): RoadNet {
  const parent = new Map<number, number>();
  const depth = new Map<number, number>();
  const root = tileKey(ROOT.gx, ROOT.gy);
  parent.set(root, -1);
  depth.set(root, 0);
  const queue = [root];
  for (let head = 0; head < queue.length; head++) {
    const k = queue[head];
    for (const [nx, ny] of neighbors(keyX(k), keyY(k))) {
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

/** Cells from the town plaza to `target`, inclusive. Empty if unreachable. */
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
    if (gx === ROOT.gx && gy === ROOT.gy) continue;
    const x = cellX(gx, gy);
    const y = cellY(gx, gy);
    const v = hash2(gx, gy, 21);
    hexPath(ctx, x, y, 0.8);
    ctx.fillStyle = v > 0.5 ? "#c9a96f" : "#c1a068";
    ctx.fill();
    ctx.strokeStyle = "rgba(120,86,40,.45)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,240,200,.4)";
    ctx.fillRect(x - 12 + v * 20, y - 2, 3, 1.5);
    ctx.fillStyle = "rgba(90,60,30,.3)";
    ctx.fillRect(x + 8 - v * 22, y + 5, 3, 1.5);
  }
}
