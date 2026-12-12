"use client";

import { useMemo, useState } from "react";
import { MINE_KINDS, formatDuration, levelYieldMultiplier, maxDeposit, rateCorridor, type MineKindId } from "@/game/rules";
import { Gem, fmt, fmtGain } from "./Gem";

type Props = {
  kind: MineKindId;
  level: number;
  /** Crystals the player has right now. */
  available: number;
  /** Extra one-off cost charged together with the deposit (construction fee). */
  fee?: number;
  submitLabel: string;
  busy: boolean;
  onSubmit: (amount: number, minutes: number) => void;
};

const toInt = (v: string) => (v.trim() === "" ? NaN : Math.trunc(Number(v)));
const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function RunForm({ kind, level, available, fee = 0, submitLabel, busy, onSubmit }: Props) {
  const k = MINE_KINDS[kind];
  const maxA = maxDeposit(kind, level);
  const [amountText, setAmountText] = useState(String(clampTo(Math.round((k.minAmount * 2) / 10) * 10, k.minAmount, maxA)));
  const [minutesText, setMinutesText] = useState(String(Math.round(k.minMinutes + (k.maxMinutes - k.minMinutes) * 0.25)));

  const amount = toInt(amountText);
  const minutes = toInt(minutesText);
  const valid = Number.isInteger(amount) && Number.isInteger(minutes) && amount >= k.minAmount && amount <= maxA && minutes >= k.minMinutes && minutes <= k.maxMinutes;
  const total = (valid ? amount : 0) + fee;
  const afford = total <= available;

  const preview = useMemo(() => {
    if (!valid) return null;
    const c = rateCorridor(kind, amount, minutes);
    const mult = levelYieldMultiplier(level);
    const hours = minutes / 60;
    return {
      low: (amount * mult * c.lowRate * hours) / 100,
      high: (amount * mult * c.highRate * hours) / 100,
      rateLow: c.lowRate * mult,
      rateHigh: c.highRate * mult,
    };
  }, [valid, kind, amount, minutes, level]);

  const aStep = Math.max(1, Math.round((maxA - k.minAmount) / 120));

  return (
    <form
      className="runform"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && afford && !busy) onSubmit(amount, minutes);
      }}
    >
      <div className="field">
        <div className="field-head">
          <label htmlFor="rf-amount">Вклад</label>
          <span className="hint">
            {fmt(k.minAmount)}–{fmt(maxA)}
          </span>
        </div>
        <div className="field-row">
          <input
            type="range"
            aria-label="Вклад, ползунок"
            min={k.minAmount}
            max={maxA}
            step={aStep}
            value={valid ? amount : k.minAmount}
            onChange={(e) => setAmountText(e.target.value)}
          />
          <div className="numbox">
            <input id="rf-amount" inputMode="numeric" value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^\d]/g, ""))} />
            <Gem size={14} />
          </div>
        </div>
      </div>

      <div className="field">
        <div className="field-head">
          <label htmlFor="rf-minutes">Срок добычи</label>
          <span className="hint">
            {formatDuration(k.minMinutes)}–{formatDuration(k.maxMinutes)}
          </span>
        </div>
        <div className="field-row">
          <input
            type="range"
            aria-label="Срок, ползунок"
            min={k.minMinutes}
            max={k.maxMinutes}
            step={1}
            value={valid ? minutes : k.minMinutes}
            onChange={(e) => setMinutesText(e.target.value)}
          />
          <div className="numbox">
            <input id="rf-minutes" inputMode="numeric" value={minutesText} onChange={(e) => setMinutesText(e.target.value.replace(/[^\d]/g, ""))} />
            <span className="unit">мин</span>
          </div>
        </div>
        {valid && <div className="subhint">≈ {formatDuration(minutes)}</div>}
      </div>

      <div className="preview">
        {preview ? (
          <>
            <div className="row">
              <span>Ожидаемый прирост</span>
              <b>
                +{fmtGain(preview.low)}–{fmtGain(preview.high)} <Gem size={13} />
              </b>
            </div>
            {(preview.low + preview.high) / 2 < 0.5 && (
              <div className="small bad">Прирост округлится до 0 — увеличьте вклад или срок.</div>
            )}
            <div className="row dim">
              <span>Доходность</span>
              <span>
                {preview.rateLow.toFixed(1)}–{preview.rateHigh.toFixed(1)}% в час
              </span>
            </div>
          </>
        ) : (
          <div className="row dim">
            <span>Проверьте значения: вклад и срок должны быть в допустимых пределах.</span>
          </div>
        )}
      </div>

      <div className="cost">
        {fee > 0 && (
          <div className="row dim">
            <span>Постройка</span>
            <span>
              {fmt(fee)} <Gem size={12} />
            </span>
          </div>
        )}
        <div className="row">
          <span>Спишется</span>
          <b className={afford ? "" : "bad"}>
            {fmt(total)} <Gem size={13} />
          </b>
        </div>
        {!afford && valid && <div className="bad small">Не хватает {fmt(total - available)} кристаллов</div>}
      </div>

      <button className="btn primary big" disabled={!valid || !afford || busy}>
        {busy ? "Подождите…" : submitLabel}
      </button>
    </form>
  );
}
