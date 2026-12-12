/**
 * Deterministic world layout shared by client and server.
 *
 * The island is a honeycomb: every cell is a regular hexagon, and the cells
 * together form one large hexagon whose every side is `SIDE` cells long
 * (91 cells for SIDE = 6). A cell is addressed by axial coordinates stored as
 * non-negative integers: `(gx, gy)` with the island centre at `(CENTER, CENTER)`.
 * In cube terms q = gx - CENTER, r = gy - CENTER, s = -q - r, and a cell exists
 * when max(|q|, |r|, |s|) <= RADIUS.
 *
 * The server uses `isBuildable` to validate placement; the client uses the
 * same functions to draw trees, the pond and the town hall.
 */

/** Cells along each side of the big hexagon. */
export const SIDE = 6;
export const RADIUS = SIDE - 1;
export const CENTER = RADIUS;
/** Bounding box of the axial coordinates (11 × 11, only 91 of the 121 slots are real cells). */
export const MAP_W = 2 * RADIUS + 1;
export const MAP_H = MAP_W;
export const CELL_COUNT = 3 * SIDE * (SIDE - 1) + 1;

/** The town hall covers the centre cell and the ring around it. */
export const TOWN = { gx: CENTER, gy: CENTER, radius: 1 };

/** Where villagers start: the plaza cell directly in front of the town hall. */
export const ROOT = { gx: CENTER, gy: CENTER + 2 };

/** The six neighbours of a cell, in axial steps (gx, gy). */
export const HEX_DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

export function cellKey(gx: number, gy: number): number {
  return gy * MAP_W + gx;
}

/** A small pond: decorative, not walkable, not buildable. */
const POND = new Set<number>([cellKey(CENTER - 3, CENTER + 2), cellKey(CENTER - 3, CENTER + 3), cellKey(CENTER - 2, CENTER + 3)]);

export function hash2(gx: number, gy: number, salt = 0): number {
  let h = (Math.imul(gx + 101, 374761393) ^ Math.imul(gy + 977, 668265263) ^ Math.imul(salt + 13, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Hex distance from the island centre (0 = centre cell, RADIUS = outer ring). */
export function ringOf(gx: number, gy: number): number {
  const q = gx - CENTER;
  const r = gy - CENTER;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}

export function inMap(gx: number, gy: number): boolean {
  return Number.isInteger(gx) && Number.isInteger(gy) && gx >= 0 && gy >= 0 && gx < MAP_W && gy < MAP_H && ringOf(gx, gy) <= RADIUS;
}

/** Hex distance between two cells. */
export function hexDistance(ax: number, ay: number, bx: number, by: number): number {
  const dq = ax - bx;
  const dr = ay - by;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

/** Neighbouring cells that exist on the island. */
export function neighbors(gx: number, gy: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [dx, dy] of HEX_DIRS) {
    const nx = gx + dx;
    const ny = gy + dy;
    if (inMap(nx, ny)) out.push([nx, ny]);
  }
  return out;
}

/** Every cell of the island, in row-major order. */
export function allCells(): [number, number][] {
  const out: [number, number][] = [];
  for (let gy = 0; gy < MAP_H; gy++) for (let gx = 0; gx < MAP_W; gx++) if (inMap(gx, gy)) out.push([gx, gy]);
  return out;
}

export function isWater(gx: number, gy: number): boolean {
  return inMap(gx, gy) && POND.has(cellKey(gx, gy));
}

export function isTown(gx: number, gy: number): boolean {
  return inMap(gx, gy) && ringOf(gx, gy) <= TOWN.radius;
}

/** Forest cells are decorative and cannot be built on. */
export function hasTree(gx: number, gy: number): boolean {
  if (!inMap(gx, gy) || isWater(gx, gy) || isTown(gx, gy)) return false;
  const ring = ringOf(gx, gy);
  // keep a clear meadow around the town hall; dense forest on the rim
  if (ring <= 2) return false;
  const p = ring === RADIUS ? 0.5 : ring === RADIUS - 1 ? 0.16 : 0.07;
  return hash2(gx, gy, 1) < p;
}

/** Walkable cells connected to the plaza in front of the town hall (computed once). */
let reachableCache: Set<number> | null = null;

function reachable(): Set<number> {
  if (reachableCache) return reachableCache;
  const seen = new Set<number>();
  const stack: [number, number][] = [[ROOT.gx, ROOT.gy]];
  while (stack.length) {
    const [x, y] = stack.pop() as [number, number];
    const k = cellKey(x, y);
    if (seen.has(k) || !isWalkable(x, y)) continue;
    seen.add(k);
    for (const n of neighbors(x, y)) stack.push(n);
  }
  reachableCache = seen;
  return seen;
}

export function isBuildable(gx: number, gy: number): boolean {
  if (!inMap(gx, gy)) return false;
  if (isWater(gx, gy) || isTown(gx, gy) || hasTree(gx, gy)) return false;
  // The plaza itself stays free so villagers always have a way out.
  if (gx === ROOT.gx && gy === ROOT.gy) return false;
  // Never build on a pocket the villagers cannot walk to.
  return reachable().has(cellKey(gx, gy));
}

export function isWalkable(gx: number, gy: number): boolean {
  return inMap(gx, gy) && !isWater(gx, gy) && !isTown(gx, gy) && !hasTree(gx, gy);
}

/** Cells a mine can be built on, nearest to the town first. */
export function buildableCells(): [number, number][] {
  return allCells()
    .filter(([x, y]) => isBuildable(x, y))
    .sort((a, b) => hexDistance(a[0], a[1], CENTER, CENTER) - hexDistance(b[0], b[1], CENTER, CENTER) || a[1] - b[1] || a[0] - b[0]);
}

/** Flower / rock decoration choice for a free cell (null = bare grass). */
export function decorationAt(gx: number, gy: number): "flowers" | "rock" | "grass" | null {
  if (!isWalkable(gx, gy)) return null;
  if (gx === ROOT.gx && gy === ROOT.gy) return null;
  const v = hash2(gx, gy, 7);
  if (v < 0.07) return "flowers";
  if (v < 0.11) return "rock";
  if (v < 0.24) return "grass";
  return null;
}
