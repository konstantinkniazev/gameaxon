import { randomInt } from "node:crypto";
import { and, eq, gte, isNotNull, lt, lte, sql } from "drizzle-orm";
import { mines, users } from "@/db/schema";
import type { Database } from "@/db";
import {
  MAX_LEVEL,
  buildFee,
  checkRunInput,
  finalYield,
  isMineKind,
  upgradeCost,
  type MineKindId,
} from "./rules";
import { buildableCells, cellKey, inMap, isBuildable } from "./world";

export class GameError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export type RunDTO = { amount: number; startMs: number; endMs: number; seed: number; level: number };

export type MineDTO = {
  id: string;
  kind: MineKindId;
  gx: number;
  gy: number;
  level: number;
  completedRuns: number;
  run: RunDTO | null;
};

export type GameState = {
  /** Server clock at the moment of the response (ms since epoch). */
  now: number;
  nickname: string;
  crystals: number;
  mines: MineDTO[];
};

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Postgres error code, whether raw or wrapped by Drizzle. */
function pgCode(error: unknown): string | undefined {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
}

/**
 * Mines built on the old square map were shifted out of range by migration
 * 0002 (gx/gy + LEGACY_OFFSET). The first time their owner plays, each one is
 * moved onto a free cell of the honeycomb island, nearest to the town first,
 * oldest mine first, keeping its level, run and history.
 */
const LEGACY_OFFSET = 1000;

async function relocateLegacy(tx: Tx, userId: string): Promise<void> {
  const old = await tx
    .select({ id: mines.id })
    .from(mines)
    .where(and(eq(mines.userId, userId), gte(mines.gx, LEGACY_OFFSET)))
    .orderBy(mines.createdAt)
    .for("update");
  if (old.length === 0) return;
  const current = await tx.select({ gx: mines.gx, gy: mines.gy }).from(mines).where(and(eq(mines.userId, userId), lt(mines.gx, LEGACY_OFFSET)));
  const taken = new Set(current.map((m) => cellKey(m.gx, m.gy)));
  const free = buildableCells().filter(([x, y]) => !taken.has(cellKey(x, y)));
  for (const m of old) {
    const cell = free.shift();
    if (!cell) break; // island full: the rest wait until a cell frees up
    await tx.update(mines).set({ gx: cell[0], gy: cell[1] }).where(eq(mines.id, m.id));
  }
}

/**
 * Pays out every run that has ended. A row lock makes this safe against two
 * requests settling the same run at once: the second one waits, then finds
 * the run already cleared and skips it.
 */
async function settleDue(tx: Tx, userId: string, now: Date): Promise<void> {
  await relocateLegacy(tx, userId);
  const due = await tx
    .select()
    .from(mines)
    .where(and(eq(mines.userId, userId), isNotNull(mines.runAmount), lte(mines.runEnd, now)))
    .for("update");

  for (const m of due) {
    if (m.runAmount == null || m.runStart == null || m.runEnd == null || m.runSeed == null || m.runLevel == null) continue;
    if (!isMineKind(m.kind)) continue;
    const minutes = Math.round((m.runEnd.getTime() - m.runStart.getTime()) / 60000);
    const gain = finalYield({ kind: m.kind, amount: m.runAmount, minutes, seed: m.runSeed, level: m.runLevel });
    await tx
      .update(users)
      .set({ crystals: sql`${users.crystals} + ${m.runAmount + gain}` })
      .where(eq(users.id, userId));
    await tx
      .update(mines)
      .set({
        completedRuns: sql`${mines.completedRuns} + 1`,
        runAmount: null,
        runStart: null,
        runEnd: null,
        runSeed: null,
        runLevel: null,
      })
      .where(eq(mines.id, m.id));
  }
}

async function readState(tx: Tx, userId: string, now: Date): Promise<GameState> {
  const [user] = await tx.select().from(users).where(eq(users.id, userId));
  if (!user) throw new GameError("Игрок не найден.", 401);
  const rows = await tx.select().from(mines).where(eq(mines.userId, userId)).orderBy(mines.createdAt);
  return {
    now: now.getTime(),
    nickname: user.nickname,
    crystals: user.crystals,
    mines: rows.flatMap((m): MineDTO[] => {
      if (!isMineKind(m.kind) || !inMap(m.gx, m.gy)) return [];
      const hasRun = m.runAmount != null && m.runStart && m.runEnd && m.runSeed != null && m.runLevel != null;
      return [
        {
          id: m.id,
          kind: m.kind,
          gx: m.gx,
          gy: m.gy,
          level: m.level,
          completedRuns: m.completedRuns,
          run: hasRun
            ? {
                amount: m.runAmount as number,
                startMs: (m.runStart as Date).getTime(),
                endMs: (m.runEnd as Date).getTime(),
                seed: m.runSeed as number,
                level: m.runLevel as number,
              }
            : null,
        },
      ];
    }),
  };
}

/** Atomically takes `cost` crystals; fails without changing anything if the balance is short. */
async function debit(tx: Tx, userId: string, cost: number): Promise<void> {
  const taken = await tx
    .update(users)
    .set({ crystals: sql`${users.crystals} - ${cost}` })
    .where(and(eq(users.id, userId), sql`${users.crystals} >= ${cost}`))
    .returning({ id: users.id });
  if (taken.length === 0) throw new GameError("Недостаточно кристаллов.", 409);
}

export async function getState(db: Database, userId: string, now = new Date()): Promise<GameState> {
  return db.transaction(async (tx) => {
    await settleDue(tx, userId, now);
    return readState(tx, userId, now);
  });
}

export type BuildInput = { kind: string; gx: number; gy: number; amount: number; minutes: number };

export async function buildMine(db: Database, userId: string, input: BuildInput, now = new Date()): Promise<GameState> {
  if (!isMineKind(input.kind)) throw new GameError("Неизвестный тип месторождения.");
  const kind = input.kind;
  if (!isBuildable(input.gx, input.gy)) throw new GameError("Здесь нельзя строить.");
  const check = checkRunInput(kind, 0, input.amount, input.minutes);
  if (!check.ok) throw new GameError(check.error);

  try {
    return await db.transaction(async (tx) => {
      await settleDue(tx, userId, now);
      const owned = await tx.select({ id: mines.id }).from(mines).where(eq(mines.userId, userId));
      const fee = buildFee(kind, owned.length);
      await debit(tx, userId, fee + input.amount);
      await tx.insert(mines).values({
        userId,
        kind,
        gx: input.gx,
        gy: input.gy,
        level: 0,
        runAmount: input.amount,
        runStart: now,
        runEnd: new Date(now.getTime() + input.minutes * 60000),
        runSeed: randomInt(1, 2 ** 31 - 1),
        runLevel: 0,
      });
      return readState(tx, userId, now);
    });
  } catch (error) {
    if (pgCode(error) === "23505") throw new GameError("Эта клетка уже занята.", 409);
    throw error;
  }
}

export type InvestInput = { mineId: string; amount: number; minutes: number };

export async function startRun(db: Database, userId: string, input: InvestInput, now = new Date()): Promise<GameState> {
  return db.transaction(async (tx) => {
    await settleDue(tx, userId, now);
    const [mine] = await tx
      .select()
      .from(mines)
      .where(and(eq(mines.id, input.mineId), eq(mines.userId, userId)))
      .for("update");
    if (!mine || !isMineKind(mine.kind)) throw new GameError("Месторождение не найдено.", 404);
    if (mine.runAmount != null) throw new GameError("Месторождение ещё работает.", 409);
    const check = checkRunInput(mine.kind, mine.level, input.amount, input.minutes);
    if (!check.ok) throw new GameError(check.error);

    await debit(tx, userId, input.amount);
    await tx
      .update(mines)
      .set({
        runAmount: input.amount,
        runStart: now,
        runEnd: new Date(now.getTime() + input.minutes * 60000),
        runSeed: randomInt(1, 2 ** 31 - 1),
        runLevel: mine.level,
      })
      .where(eq(mines.id, mine.id));
    return readState(tx, userId, now);
  });
}

export async function upgradeMine(db: Database, userId: string, mineId: string, now = new Date()): Promise<GameState> {
  return db.transaction(async (tx) => {
    await settleDue(tx, userId, now);
    const [mine] = await tx
      .select()
      .from(mines)
      .where(and(eq(mines.id, mineId), eq(mines.userId, userId)))
      .for("update");
    if (!mine || !isMineKind(mine.kind)) throw new GameError("Месторождение не найдено.", 404);
    if (mine.level >= MAX_LEVEL) throw new GameError("Достигнут максимальный уровень.", 409);
    const cost = upgradeCost(mine.kind, mine.level);
    if (cost == null) throw new GameError("Достигнут максимальный уровень.", 409);

    await debit(tx, userId, cost);
    await tx
      .update(mines)
      .set({ level: sql`${mines.level} + 1` })
      .where(eq(mines.id, mine.id));
    return readState(tx, userId, now);
  });
}
