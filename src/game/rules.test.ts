import { describe, expect, it } from "vitest";
import {
  MAX_LEVEL,
  MINE_KIND_LIST,
  accruedYield,
  buildFee,
  checkRunInput,
  finalYield,
  levelYieldMultiplier,
  lookTier,
  maxDeposit,
  rateCorridor,
  upgradeCost,
  cityRank,
  type RunSpec,
} from "./rules";

const spec = (over: Partial<RunSpec> = {}): RunSpec => ({ kind: "vein", amount: 200, minutes: 30, seed: 12345, level: 0, ...over });

describe("yield", () => {
  it("is deterministic for the same seed", () => {
    expect(accruedYield(spec(), 17.5)).toBe(accruedYield(spec(), 17.5));
    expect(finalYield(spec())).toBe(finalYield(spec()));
  });

  it("differs between seeds", () => {
    expect(accruedYield(spec({ seed: 1 }), 30)).not.toBe(accruedYield(spec({ seed: 2 }), 30));
  });

  it("never decreases over time and is zero at the start", () => {
    const s = spec({ minutes: 60, amount: 400 });
    expect(accruedYield(s, 0)).toBe(0);
    let prev = 0;
    for (let m = 0; m <= 70; m += 0.5) {
      const v = accruedYield(s, m);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = v;
    }
  });

  it("stops accruing after the run ends", () => {
    const s = spec();
    expect(accruedYield(s, 9999)).toBe(accruedYield(s, s.minutes));
  });

  it("stays inside the rate corridor for every kind", () => {
    for (const k of MINE_KIND_LIST) {
      for (const amount of [k.minAmount, Math.round((k.minAmount + k.maxAmount) / 2), k.maxAmount]) {
        for (const minutes of [k.minMinutes, k.maxMinutes]) {
          for (let seed = 1; seed <= 20; seed++) {
            const c = rateCorridor(k.id, amount, minutes);
            const y = accruedYield({ kind: k.id, amount, minutes, seed, level: 0 }, minutes);
            const hours = minutes / 60;
            const lo = (amount * c.lowRate * hours) / 100;
            const hi = (amount * c.highRate * hours) / 100;
            expect(y).toBeGreaterThanOrEqual(lo - 1e-6);
            expect(y).toBeLessThanOrEqual(hi + 1e-6);
          }
        }
      }
    }
  });

  it("is always a profit: a payout never returns less than the deposit", () => {
    for (const k of MINE_KIND_LIST) {
      expect(finalYield({ kind: k.id, amount: k.minAmount, minutes: k.maxMinutes, seed: 7, level: 0 })).toBeGreaterThanOrEqual(0);
    }
  });

  it("higher levels pay more", () => {
    const a = finalYield(spec({ level: 0, amount: 500, minutes: 60 }));
    const b = finalYield(spec({ level: MAX_LEVEL, amount: 500, minutes: 60 }));
    expect(b).toBeGreaterThan(a);
  });

  it("corridor widens upward with bigger deposits and longer runs", () => {
    const small = rateCorridor("ore", 200, 30);
    const big = rateCorridor("ore", 6000, 240);
    expect(big.baseRate).toBeGreaterThan(small.baseRate);
  });
});

describe("costs", () => {
  it("each extra mine is more expensive", () => {
    expect(buildFee("vein", 1)).toBeGreaterThan(buildFee("vein", 0));
    expect(buildFee("vein", 10)).toBeGreaterThan(buildFee("vein", 5));
  });

  it("upgrade cost grows and ends at the cap", () => {
    expect(upgradeCost("ore", 1)!).toBeGreaterThan(upgradeCost("ore", 0)!);
    expect(upgradeCost("ore", MAX_LEVEL)).toBeNull();
  });

  it("capacity grows with level", () => {
    expect(maxDeposit("vein", 4)).toBeGreaterThan(maxDeposit("vein", 0));
  });

  it("every upgrade takes longer to pay back than the one before (growth stays bounded)", () => {
    for (const k of MINE_KIND_LIST) {
      // hours of best-case income from the extra capacity (+5% yield also helps) needed to repay one level
      const payback = (lv: number) => {
        const extra = maxDeposit(k.id, lv + 1) * levelYieldMultiplier(lv + 1) - maxDeposit(k.id, lv) * levelYieldMultiplier(lv);
        return upgradeCost(k.id, lv)! / ((extra * k.maxRate) / 100);
      };
      for (let lv = 0; lv < MAX_LEVEL - 1; lv++) expect(payback(lv + 1)).toBeGreaterThan(payback(lv));
      expect(payback(0)).toBeGreaterThan(0.5);
    }
  });

  it("a new mine repays its build fee within a few hours of steady play, not minutes and not weeks", () => {
    for (const k of MINE_KIND_LIST) {
      const hourly = (k.maxAmount * ((k.minRate + k.maxRate) / 2)) / 100;
      const hours = k.buildCost / hourly;
      expect(hours).toBeGreaterThan(0.5);
      expect(hours).toBeLessThan(24);
    }
  });

  it("no kind can out-earn another by more than a sane factor per day at full capacity", () => {
    const perDay = MINE_KIND_LIST.map((k) => (k.maxAmount * ((k.minRate + k.maxRate) / 2)) / 100 * 24);
    expect(Math.max(...perDay) / Math.min(...perDay)).toBeLessThan(25);
  });
});

describe("validation", () => {
  it("accepts a legal input", () => {
    expect(checkRunInput("vein", 0, 100, 10).ok).toBe(true);
  });
  it("rejects out-of-range and non-integer values", () => {
    expect(checkRunInput("vein", 0, 10, 10).ok).toBe(false);
    expect(checkRunInput("vein", 0, 100000, 10).ok).toBe(false);
    expect(checkRunInput("vein", 0, 100, 1).ok).toBe(false);
    expect(checkRunInput("vein", 0, 100.5, 10).ok).toBe(false);
    expect(checkRunInput("vein", 0, NaN, 10).ok).toBe(false);
  });
  it("level raises the deposit ceiling", () => {
    expect(checkRunInput("vein", 0, 600, 10).ok).toBe(false);
    expect(checkRunInput("vein", 4, 600, 10).ok).toBe(true);
  });
});

describe("progression", () => {
  it("look tier is capped", () => {
    expect(lookTier(0, 0)).toBe(0);
    expect(lookTier(10, 100)).toBe(6);
  });
  it("city rank grows with development", () => {
    expect(cityRank([{ level: 3, completedRuns: 10 }])).toBeGreaterThan(cityRank([{ level: 0, completedRuns: 0 }]));
  });
});
