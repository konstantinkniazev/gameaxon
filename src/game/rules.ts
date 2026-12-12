/**
 * Pure game rules shared by the server (authoritative) and the client (preview).
 *
 * Crystals are an in-game currency only: they are granted once at
 * registration and can never be bought, sold or withdrawn.
 *
 * A player builds mines on map tiles. Putting crystals into a mine starts a
 * timed "run"; while it works it accrues a yield, and when it ends the
 * principal plus the yield returns to the balance. Building costs a fee and
 * upgrades cost crystals, which are the sinks that keep the economy bounded.
 */

export const DEFAULT_SIGNUP_BONUS = 10000;
export const MAX_LEVEL = 10;
/** Looks change up to this many completed runs / levels. */
export const MAX_LOOK = 6;

export type MineKindId = "vein" | "ore" | "shaft";

export type MineKind = {
  id: MineKindId;
  name: string;
  tagline: string;
  /** Fee paid once to build the first mine of this kind (before the growth multiplier). */
  buildCost: number;
  /** Deposit bounds at level 0; capacity grows with the level. */
  minAmount: number;
  maxAmount: number;
  minMinutes: number;
  maxMinutes: number;
  /**
   * Yield, percent of the deposit per hour, at the low and high end of the corridor.
   * Income per mine is bounded by (deposit cap x rate), so growth comes from building
   * more mines and upgrading them, whose prices rise faster than the income they add.
   */
  minRate: number;
  maxRate: number;
};

export const MINE_KINDS: Record<MineKindId, MineKind> = {
  vein: {
    id: "vein",
    name: "Кристальная жила",
    tagline: "Быстрые циклы: от минут до часа, лучшая отдача на вклад",
    buildCost: 120,
    minAmount: 50,
    maxAmount: 500,
    minMinutes: 3,
    maxMinutes: 60,
    minRate: 12,
    maxRate: 20,
  },
  ore: {
    id: "ore",
    name: "Рудник",
    tagline: "Средние циклы: до четырёх часов",
    buildCost: 450,
    minAmount: 200,
    maxAmount: 2000,
    minMinutes: 30,
    maxMinutes: 240,
    minRate: 4,
    maxRate: 8,
  },
  shaft: {
    id: "shaft",
    name: "Глубокая шахта",
    tagline: "Долгие циклы: до суток, огромный лимит вклада",
    buildCost: 1400,
    minAmount: 600,
    maxAmount: 6000,
    minMinutes: 120,
    maxMinutes: 1440,
    minRate: 1.5,
    maxRate: 3,
  },
};

export const MINE_KIND_LIST: MineKind[] = [MINE_KINDS.vein, MINE_KINDS.ore, MINE_KINDS.shaft];

export function isMineKind(value: unknown): value is MineKindId {
  return value === "vein" || value === "ore" || value === "shaft";
}

/* ----------------------------- costs & limits ---------------------------- */

/** Every extra mine makes the next one 22% more expensive. */
export function buildFee(kind: MineKindId, minesOwned: number): number {
  const base = MINE_KINDS[kind].buildCost;
  return Math.round(base * Math.pow(1.22, Math.max(0, minesOwned)));
}

/** Largest deposit a mine accepts: capacity doubles every two levels, linearly in between. */
export function maxDeposit(kind: MineKindId, level: number): number {
  const k = MINE_KINDS[kind];
  const lv = clampInt(level, 0, MAX_LEVEL);
  return Math.round(k.maxAmount * (1 + lv * 0.5));
}

export function minDeposit(kind: MineKindId): number {
  return MINE_KINDS[kind].minAmount;
}

/** Price of going from `level` to `level + 1`; null at the cap. */
export function upgradeCost(kind: MineKindId, level: number): number | null {
  if (level >= MAX_LEVEL) return null;
  const base = MINE_KINDS[kind].buildCost;
  return Math.round(base * 0.8 * Math.pow(1.7, level));
}

/** Each level adds 5% to the yield. */
export function levelYieldMultiplier(level: number): number {
  return 1 + 0.05 * clampInt(level, 0, MAX_LEVEL);
}

/* --------------------------------- yield --------------------------------- */

function unitPosition(value: number, min: number, max: number): number | null {
  const span = max - min;
  if (span <= 0) return null;
  return Math.min(1, Math.max(0, (value - min) / span));
}

export type Corridor = { baseRate: number; lowRate: number; highRate: number };

/**
 * Hourly rate corridor. Larger deposits and longer runs move the rate up
 * inside the kind's [minRate, maxRate]; the corridor then spreads a quarter
 * of that span to each side.
 */
export function rateCorridor(kind: MineKindId, amount: number, minutes: number): Corridor {
  const k = MINE_KINDS[kind];
  const positions = [
    unitPosition(amount, k.minAmount, k.maxAmount * 3),
    unitPosition(minutes, k.minMinutes, k.maxMinutes),
  ].filter((v): v is number => v !== null);
  const factor = positions.length ? positions.reduce((a, b) => a + b, 0) / positions.length : 0;
  const span = k.maxRate - k.minRate;
  const baseRate = round2(k.minRate + span * factor);
  const half = span * 0.25;
  return {
    baseRate,
    lowRate: round2(Math.max(k.minRate, baseRate - half)),
    highRate: round2(baseRate + half),
  };
}

/** Small, fast, deterministic PRNG so client and server agree on every tick. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tickRate(seed: number, tick: number, c: Corridor): number {
  const rnd = mulberry32((seed ^ Math.imul(tick + 1, 0x9e3779b1)) >>> 0)();
  return c.lowRate + (c.highRate - c.lowRate) * rnd;
}

export type RunSpec = {
  kind: MineKindId;
  amount: number;
  minutes: number;
  seed: number;
  level: number;
};

/**
 * Yield accrued after `elapsedMinutes` of the run, as a real number.
 * One tick = one minute; each tick draws its own rate inside the corridor.
 */
export function accruedYield(run: RunSpec, elapsedMinutes: number): number {
  const total = Math.min(Math.max(0, elapsedMinutes), run.minutes);
  const whole = Math.floor(total);
  const corridor = rateCorridor(run.kind, run.amount, run.minutes);
  const mult = levelYieldMultiplier(run.level);
  let sum = 0;
  for (let i = 0; i < whole; i++) sum += tickRate(run.seed, i, corridor);
  const frac = total - whole;
  if (frac > 0 && whole < run.minutes) sum += tickRate(run.seed, whole, corridor) * frac;
  return (run.amount * mult * sum) / 100 / 60;
}

/** Crystals actually paid out when the run completes (whole crystals, rounded to nearest). */
export function finalYield(run: RunSpec): number {
  return Math.round(accruedYield(run, run.minutes));
}

/* ------------------------------- validation ------------------------------ */

export type RunCheck = { ok: true } | { ok: false; error: string };

export function checkRunInput(kind: MineKindId, level: number, amount: number, minutes: number): RunCheck {
  const k = MINE_KINDS[kind];
  if (!Number.isInteger(amount) || !Number.isInteger(minutes)) {
    return { ok: false, error: "Укажите сумму и срок целыми числами." };
  }
  const max = maxDeposit(kind, level);
  if (amount < k.minAmount || amount > max) {
    return { ok: false, error: `Вклад должен быть от ${k.minAmount} до ${max} кристаллов.` };
  }
  if (minutes < k.minMinutes || minutes > k.maxMinutes) {
    return { ok: false, error: `Срок должен быть от ${k.minMinutes} до ${k.maxMinutes} минут.` };
  }
  return { ok: true };
}

/* ---------------------------------- look --------------------------------- */

/** Visual tier (0 = bare site, up to MAX_LOOK) from how developed a mine is. */
export function lookTier(level: number, completedRuns: number): number {
  return Math.min(MAX_LOOK, Math.max(level, Math.floor(completedRuns / 2)));
}

/** A city's rank grows with every upgrade and finished run. */
export function cityRank(mines: { level: number; completedRuns: number }[]): number {
  const points = mines.reduce((s, m) => s + 3 + m.level * 4 + m.completedRuns, 0);
  return 1 + Math.floor(Math.sqrt(points / 4));
}

/* --------------------------------- helpers ------------------------------- */

export function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatDuration(totalMinutes: number): string {
  const m = Math.round(totalMinutes);
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h < 24) return rest ? `${h} ч ${rest} мин` : `${h} ч`;
  const d = Math.floor(h / 24);
  const hr = h % 24;
  return hr ? `${d} д ${hr} ч` : `${d} д`;
}
