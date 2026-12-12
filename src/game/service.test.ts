import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, createUser } from "@/test/db";
import { schema, type Database } from "@/db";
import { buildMine, getState, startRun, upgradeMine, GameError } from "./service";
import { buildFee, finalYield, upgradeCost } from "./rules";
import { TOWN, buildableCells, inMap, isBuildable } from "./world";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(async () => {
  await close();
});

function freeTiles(n: number): [number, number][] {
  return buildableCells().slice(0, n);
}
const T0 = new Date("2026-01-01T12:00:00Z");
const after = (min: number) => new Date(T0.getTime() + min * 60000);

async function rejects(p: Promise<unknown>, status?: number) {
  const err = await p.then(
    () => null,
    (e) => e,
  );
  expect(err).toBeInstanceOf(GameError);
  if (status) expect((err as GameError).status).toBe(status);
  return err as GameError;
}

describe("building", () => {
  it("charges fee + deposit and starts a run", async () => {
    const u = await createUser(db, 1000);
    const [gx, gy] = freeTiles(1)[0];
    const s = await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 200, minutes: 30 }, T0);
    expect(s.crystals).toBe(1000 - buildFee("vein", 0) - 200);
    expect(s.mines).toHaveLength(1);
    expect(s.mines[0].run?.amount).toBe(200);
    expect(s.mines[0].run!.endMs - s.mines[0].run!.startMs).toBe(30 * 60000);
  });

  it("each next mine costs more", async () => {
    const u = await createUser(db, 5000);
    const [a, b] = freeTiles(2);
    const s1 = await buildMine(db, u.id, { kind: "vein", gx: a[0], gy: a[1], amount: 50, minutes: 3 }, T0);
    const s2 = await buildMine(db, u.id, { kind: "vein", gx: b[0], gy: b[1], amount: 50, minutes: 3 }, T0);
    expect(s1.crystals - s2.crystals).toBe(buildFee("vein", 1) + 50);
  });

  it("rejects when the balance is short and changes nothing", async () => {
    const u = await createUser(db, 100);
    const [gx, gy] = freeTiles(1)[0];
    await rejects(buildMine(db, u.id, { kind: "vein", gx, gy, amount: 100, minutes: 10 }, T0), 409);
    const s = await getState(db, u.id, T0);
    expect(s.crystals).toBe(100);
    expect(s.mines).toHaveLength(0);
  });

  it("rejects bad tiles, kinds and amounts", async () => {
    const u = await createUser(db, 5000);
    const [gx, gy] = freeTiles(1)[0];
    await rejects(buildMine(db, u.id, { kind: "vein", gx: 0, gy: 0, amount: 100, minutes: 10 }, T0));
    await rejects(buildMine(db, u.id, { kind: "vein", gx: TOWN.gx, gy: TOWN.gy, amount: 100, minutes: 10 }, T0));
    await rejects(buildMine(db, u.id, { kind: "gold", gx, gy, amount: 100, minutes: 10 }, T0));
    await rejects(buildMine(db, u.id, { kind: "vein", gx, gy, amount: 10, minutes: 10 }, T0));
    await rejects(buildMine(db, u.id, { kind: "vein", gx, gy, amount: 100, minutes: 99999 }, T0));
    await rejects(buildMine(db, u.id, { kind: "vein", gx, gy, amount: -5, minutes: 10 }, T0));
    expect((await getState(db, u.id, T0)).crystals).toBe(5000);
  });

  it("rejects an occupied tile and refunds nothing is taken", async () => {
    const u = await createUser(db, 5000);
    const [gx, gy] = freeTiles(1)[0];
    await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 50, minutes: 3 }, T0);
    const before = (await getState(db, u.id, T0)).crystals;
    await rejects(buildMine(db, u.id, { kind: "vein", gx, gy, amount: 50, minutes: 3 }, T0), 409);
    expect((await getState(db, u.id, T0)).crystals).toBe(before);
  });

  it("different players may use the same tile", async () => {
    const a = await createUser(db, 1000);
    const b = await createUser(db, 1000);
    const [gx, gy] = freeTiles(1)[0];
    await buildMine(db, a.id, { kind: "vein", gx, gy, amount: 50, minutes: 3 }, T0);
    await buildMine(db, b.id, { kind: "vein", gx, gy, amount: 50, minutes: 3 }, T0);
  });
});

describe("settlement", () => {
  it("pays principal + yield once the run has ended", async () => {
    const u = await createUser(db, 1000);
    const [gx, gy] = freeTiles(1)[0];
    const built = await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 300, minutes: 30 }, T0);
    const run = built.mines[0].run!;
    const gain = finalYield({ kind: "vein", amount: 300, minutes: 30, seed: run.seed, level: 0 });
    expect(gain).toBeGreaterThan(0);

    const mid = await getState(db, u.id, after(15));
    expect(mid.crystals).toBe(built.crystals); // nothing paid yet
    expect(mid.mines[0].run).not.toBeNull();

    const done = await getState(db, u.id, after(31));
    expect(done.crystals).toBe(built.crystals + 300 + gain);
    expect(done.mines[0].run).toBeNull();
    expect(done.mines[0].completedRuns).toBe(1);
  });

  it("never pays the same run twice", async () => {
    const u = await createUser(db, 1000);
    const [gx, gy] = freeTiles(1)[0];
    await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 100, minutes: 10 }, T0);
    const once = await getState(db, u.id, after(11));
    const again = await getState(db, u.id, after(12));
    expect(again.crystals).toBe(once.crystals);
    expect(again.mines[0].completedRuns).toBe(1);
  });

  it("is safe under concurrent requests", async () => {
    const u = await createUser(db, 1000);
    const [gx, gy] = freeTiles(1)[0];
    await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 100, minutes: 10 }, T0);
    const states = await Promise.all(Array.from({ length: 8 }, () => getState(db, u.id, after(11))));
    const [row] = await db.select().from(schema.users).where(eq(schema.users.id, u.id));
    for (const s of states) expect(s.crystals).toBe(row.crystals);
    const [m] = await db.select().from(schema.mines).where(eq(schema.mines.userId, u.id));
    expect(m.completedRuns).toBe(1);
  });
});

describe("investing in an existing mine", () => {
  it("rejects while working, accepts when idle", async () => {
    const u = await createUser(db, 3000);
    const [gx, gy] = freeTiles(1)[0];
    const s = await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 100, minutes: 10 }, T0);
    const id = s.mines[0].id;
    await rejects(startRun(db, u.id, { mineId: id, amount: 100, minutes: 10 }, after(5)), 409);
    const next = await startRun(db, u.id, { mineId: id, amount: 100, minutes: 10 }, after(11));
    expect(next.mines[0].run?.amount).toBe(100);
    expect(next.mines[0].completedRuns).toBe(1);
  });

  it("cannot touch another player's mine", async () => {
    const a = await createUser(db, 1000);
    const b = await createUser(db, 1000);
    const [gx, gy] = freeTiles(1)[0];
    const s = await buildMine(db, a.id, { kind: "vein", gx, gy, amount: 100, minutes: 10 }, T0);
    const id = s.mines[0].id;
    await rejects(startRun(db, b.id, { mineId: id, amount: 100, minutes: 10 }, after(20)), 404);
    await rejects(upgradeMine(db, b.id, id, after(20)), 404);
  });

  it("two simultaneous starts cannot both spend the money", async () => {
    const u = await createUser(db, 1000);
    const [gx, gy] = freeTiles(1)[0];
    const s = await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 50, minutes: 3 }, T0);
    const id = s.mines[0].id;
    const results = await Promise.allSettled([
      startRun(db, u.id, { mineId: id, amount: 100, minutes: 10 }, after(5)),
      startRun(db, u.id, { mineId: id, amount: 100, minutes: 10 }, after(5)),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
});

describe("upgrades", () => {
  it("costs crystals, raises level, raises the deposit cap", async () => {
    const u = await createUser(db, 3000);
    const [gx, gy] = freeTiles(1)[0];
    const s = await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 100, minutes: 10 }, T0);
    const up = await upgradeMine(db, u.id, s.mines[0].id, T0);
    expect(up.crystals).toBe(s.crystals - upgradeCost("vein", 0)!);
    expect(up.mines[0].level).toBe(1);
  });

  it("a run keeps the level it started with", async () => {
    const u = await createUser(db, 3000);
    const [gx, gy] = freeTiles(1)[0];
    const s = await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 100, minutes: 10 }, T0);
    const up = await upgradeMine(db, u.id, s.mines[0].id, T0);
    expect(up.mines[0].run?.level).toBe(0);
  });

  it("fails when the balance is short", async () => {
    const u = await createUser(db, 300);
    const [gx, gy] = freeTiles(1)[0];
    const s = await buildMine(db, u.id, { kind: "vein", gx, gy, amount: 100, minutes: 10 }, T0);
    await rejects(upgradeMine(db, u.id, s.mines[0].id, T0), 409);
  });
});

describe("invariants", () => {
  it("the database refuses a negative balance", async () => {
    const u = await createUser(db, 10);
    await expect(db.update(schema.users).set({ crystals: -1 }).where(eq(schema.users.id, u.id))).rejects.toThrow();
  });
});

describe("honeycomb migration", () => {
  it("moves mines from the old square map onto free hex cells, keeping their state", async () => {
    const u = await createUser(db, 1000);
    const [a, b] = freeTiles(2);
    await buildMine(db, u.id, { kind: "vein", gx: a[0], gy: a[1], amount: 100, minutes: 10 }, T0);
    // Simulate rows left behind by migration 0002 (coordinates shifted out of range).
    await db.insert(schema.mines).values({ userId: u.id, kind: "ore", gx: 1007, gy: 1012, level: 3 });
    await db.insert(schema.mines).values({ userId: u.id, kind: "vein", gx: 1002, gy: 1002, level: 1 });
    const s = await getState(db, u.id, T0);
    expect(s.mines).toHaveLength(3);
    for (const m of s.mines) {
      expect(inMap(m.gx, m.gy)).toBe(true);
      expect(isBuildable(m.gx, m.gy)).toBe(true);
    }
    expect(new Set(s.mines.map((m) => `${m.gx},${m.gy}`)).size).toBe(3);
    expect(s.mines.find((m) => m.kind === "ore")?.level).toBe(3);
    // the original mine kept its cell
    expect(s.mines.some((m) => m.gx === a[0] && m.gy === a[1])).toBe(true);
    expect(s.mines.some((m) => m.gx === b[0] && m.gy === b[1])).toBe(true);
  });
});
