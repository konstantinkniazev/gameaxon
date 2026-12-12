import { describe, expect, it } from "vitest";
import { MAP_H, MAP_W, TOWN, hasTree, isBuildable, isTown, isWalkable, isWater } from "./world";

describe("world", () => {
  it("is deterministic", () => {
    for (let x = 0; x < MAP_W; x++) for (let y = 0; y < MAP_H; y++) expect(hasTree(x, y)).toBe(hasTree(x, y));
  });
  it("keeps the town, water and trees unbuildable", () => {
    expect(isBuildable(TOWN.gx, TOWN.gy)).toBe(false);
    expect(isBuildable(0, 5)).toBe(false);
    expect(isBuildable(-1, 3)).toBe(false);
    expect(isBuildable(MAP_W, 3)).toBe(false);
    expect(isBuildable(1.5, 3)).toBe(false);
    for (let x = 0; x < MAP_W; x++) {
      for (let y = 0; y < MAP_H; y++) {
        if (hasTree(x, y) || isTown(x, y) || isWater(x, y)) expect(isBuildable(x, y)).toBe(false);
        if (isBuildable(x, y)) expect(isWalkable(x, y)).toBe(true);
      }
    }
  });
  it("leaves plenty of room to grow", () => {
    let count = 0;
    for (let x = 0; x < MAP_W; x++) for (let y = 0; y < MAP_H; y++) if (isBuildable(x, y)) count++;
    expect(count).toBeGreaterThan(300);
  });
  it("buildable land is connected to the town (villagers can reach it)", () => {
    const seen = new Set<string>();
    const queue: [number, number][] = [[TOWN.gx + TOWN.size + 1, TOWN.gy + TOWN.size + 1]];
    while (queue.length) {
      const [x, y] = queue.pop()!;
      const key = `${x},${y}`;
      if (seen.has(key) || !isWalkable(x, y)) continue;
      seen.add(key);
      queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    let unreachable = 0;
    for (let x = 0; x < MAP_W; x++) for (let y = 0; y < MAP_H; y++) if (isBuildable(x, y) && !seen.has(`${x},${y}`)) unreachable++;
    expect(unreachable).toBe(0);
  });
});
