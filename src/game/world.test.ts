import { describe, expect, it } from "vitest";
import {
  CELL_COUNT,
  HEX_DIRS,
  RADIUS,
  ROOT,
  SIDE,
  TOWN,
  allCells,
  buildableCells,
  hasTree,
  hexDistance,
  inMap,
  isBuildable,
  isTown,
  isWalkable,
  isWater,
  neighbors,
  ringOf,
} from "./world";

describe("honeycomb world", () => {
  it("is one big hexagon with six cells on every side", () => {
    const cells = allCells();
    expect(cells).toHaveLength(CELL_COUNT);
    expect(CELL_COUNT).toBe(91);
    // the outer ring has 6 * RADIUS cells, and each of its six sides is SIDE cells long
    const outer = cells.filter(([x, y]) => ringOf(x, y) === RADIUS);
    expect(outer).toHaveLength(6 * RADIUS);
    const sideCells = outer.filter(([x, y]) => x - TOWN.gx === RADIUS || y - TOWN.gy === RADIUS || x - TOWN.gx + (y - TOWN.gy) === -RADIUS);
    expect(sideCells.length).toBeGreaterThan(0);
    const bottomRow = cells.filter(([, y]) => y - TOWN.gy === RADIUS);
    expect(bottomRow).toHaveLength(SIDE);
  });
  it("rejects coordinates outside the honeycomb", () => {
    expect(inMap(0, 0)).toBe(false);
    expect(inMap(10, 10)).toBe(false);
    expect(inMap(-1, 5)).toBe(false);
    expect(inMap(1.5, 5)).toBe(false);
    expect(inMap(5, 5)).toBe(true);
    expect(isBuildable(0, 0)).toBe(false);
  });
  it("gives inner cells six neighbours and edge cells fewer", () => {
    expect(neighbors(TOWN.gx, TOWN.gy)).toHaveLength(6);
    expect(neighbors(TOWN.gx + RADIUS, TOWN.gy)).toHaveLength(3); // a corner
    for (const [dx, dy] of HEX_DIRS) expect(hexDistance(5, 5, 5 + dx, 5 + dy)).toBe(1);
  });
  it("keeps the town, pond, trees and plaza unbuildable", () => {
    for (const [x, y] of allCells()) {
      if (hasTree(x, y) || isTown(x, y) || isWater(x, y)) expect(isBuildable(x, y)).toBe(false);
      if (isBuildable(x, y)) expect(isWalkable(x, y)).toBe(true);
    }
    expect(isBuildable(TOWN.gx, TOWN.gy)).toBe(false);
    expect(isBuildable(ROOT.gx, ROOT.gy)).toBe(false);
  });
  it("leaves room to grow", () => {
    expect(buildableCells().length).toBeGreaterThanOrEqual(55);
  });
  it("buildable land is connected to the plaza (villagers can reach it)", () => {
    const seen = new Set<string>();
    const stack: [number, number][] = [[ROOT.gx, ROOT.gy]];
    while (stack.length) {
      const [x, y] = stack.pop()!;
      const key = `${x},${y}`;
      if (seen.has(key) || !isWalkable(x, y)) continue;
      seen.add(key);
      for (const n of neighbors(x, y)) stack.push(n);
    }
    for (const [x, y] of buildableCells()) expect(seen.has(`${x},${y}`)).toBe(true);
  });
});
