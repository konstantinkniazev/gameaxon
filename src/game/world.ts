/**
 * Deterministic world layout shared by client and server.
 * The server uses `isBuildable` to validate placement; the client uses the
 * same functions to draw trees, water and the town hall.
 */

export const MAP_W = 28;
export const MAP_H = 28;

/** Tiles of the town hall's footprint (kept free). */
export const TOWN = { gx: 3, gy: 3, size: 3 };

export function hash2(gx: number, gy: number, salt = 0): number {
  let h = (Math.imul(gx + 101, 374761393) ^ Math.imul(gy + 977, 668265263) ^ Math.imul(salt + 13, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function inMap(gx: number, gy: number): boolean {
  return Number.isInteger(gx) && Number.isInteger(gy) && gx >= 0 && gy >= 0 && gx < MAP_W && gy < MAP_H;
}

/** Shoreline: a river strip along the north-west edge. */
export function isWater(gx: number, gy: number): boolean {
  return gx <= 0 || gy <= 0;
}

export function isTown(gx: number, gy: number): boolean {
  return gx >= TOWN.gx && gx < TOWN.gx + TOWN.size && gy >= TOWN.gy && gy < TOWN.gy + TOWN.size;
}

/** Forest tiles are decorative and cannot be built on. */
export function hasTree(gx: number, gy: number): boolean {
  if (!inMap(gx, gy) || isWater(gx, gy) || isTown(gx, gy)) return false;
  // keep a clear meadow around the town hall
  if (gx < TOWN.gx + TOWN.size + 2 && gy < TOWN.gy + TOWN.size + 2) return false;
  // dense forest ring on the far edges, scattered groves elsewhere
  const edge = gx >= MAP_W - 2 || gy >= MAP_H - 2;
  return hash2(gx, gy, 1) < (edge ? 0.8 : 0.13);
}

/** Walkable tiles connected to the meadow in front of the town hall (computed once). */
let reachableCache: Set<number> | null = null;

function reachable(): Set<number> {
  if (reachableCache) return reachableCache;
  const seen = new Set<number>();
  const start: [number, number] = [TOWN.gx + TOWN.size + 1, TOWN.gy + TOWN.size + 1];
  const stack: [number, number][] = [start];
  while (stack.length) {
    const [x, y] = stack.pop() as [number, number];
    const key = y * MAP_W + x;
    if (seen.has(key) || !isWalkable(x, y)) continue;
    seen.add(key);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  reachableCache = seen;
  return seen;
}

export function isBuildable(gx: number, gy: number): boolean {
  if (!inMap(gx, gy)) return false;
  if (isWater(gx, gy) || isTown(gx, gy)) return false;
  if (gx < TOWN.gx + TOWN.size + 1 && gy < TOWN.gy + TOWN.size + 1) return false;
  if (hasTree(gx, gy)) return false;
  // Never build on a pocket the villagers cannot walk to.
  return reachable().has(gy * MAP_W + gx);
}

export function isWalkable(gx: number, gy: number): boolean {
  return inMap(gx, gy) && !isWater(gx, gy) && !isTown(gx, gy) && !hasTree(gx, gy);
}

/** Flower / rock decoration choice for a free tile (null = bare grass). */
export function decorationAt(gx: number, gy: number): "flowers" | "rock" | "grass" | null {
  if (!isWalkable(gx, gy)) return null;
  const v = hash2(gx, gy, 7);
  if (v < 0.05) return "flowers";
  if (v < 0.08) return "rock";
  if (v < 0.2) return "grass";
  return null;
}
