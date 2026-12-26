"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAX_LEVEL,
  MINE_KINDS,
  MINE_KIND_LIST,
  accruedYield,
  buildFee,
  cityRank,
  finalYield,
  formatDuration,
  levelYieldMultiplier,
  lookTier,
  maxDeposit,
  upgradeCost,
  type MineKindId,
} from "@/game/rules";
import type { GameState, MineDTO } from "@/game/service";
import { Gem, fmt } from "./Gem";
import { RunForm } from "./RunForm";

export const KIND_ICON: Record<MineKindId, string> = { vein: "💎", ore: "⛏️", shaft: "🏗️" };

/** Smoothly counts towards `target` so balance changes feel earned. */
export function useCountUp(target: number, ms = 700) {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  const raf = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    cancelAnimationFrame(raf.current);
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const v = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = v;
      setValue(v);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [target, ms]);
  return value;
}

export function Hud({
  game,
  held,
  bump,
  onMenu,
  onZoom,
  onHome,
}: {
  game: GameState;
  /** Crystals paid out but still flying to the chip as diamonds. */
  held: number;
  /** Increments every time a diamond lands, to replay the little bounce. */
  bump: number;
  onMenu: () => void;
  onZoom: (f: number) => void;
  onHome: () => void;
}) {
  const shown = useCountUp(Math.max(0, game.crystals - held), 380);
  const working = game.mines.reduce((s, m) => s + (m.run?.amount ?? 0), 0);
  const rank = cityRank(game.mines);
  return (
    <>
      <div className="hud-top">
        <div className="chip glass player">
          <div className="avatar" aria-hidden="true">
            {game.nickname.slice(0, 1).toUpperCase()}
          </div>
          <div className="who">
            <b>{game.nickname}</b>
            <span>Город · ранг {rank}</span>
          </div>
        </div>
        <div className="chip glass balance" aria-live="polite">
          <span key={`g${bump}`} className={bump ? "balance-gem pop" : "balance-gem"} data-balance-gem>
            <Gem size={24} />
          </span>
          <div>
            <b key={`b${bump}`} className={bump ? "pop-text" : undefined}>
              {fmt(shown)}
            </b>
            {working > 0 && <span>в работе {fmt(working)}</span>}
          </div>
        </div>
        <button className="icon-btn glass" onClick={onMenu} aria-label="Меню">
          ☰
        </button>
      </div>
      <div className="hud-side">
        <button className="icon-btn glass" onClick={() => onZoom(1.25)} aria-label="Приблизить">
          +
        </button>
        <button className="icon-btn glass" onClick={() => onZoom(0.8)} aria-label="Отдалить">
          −
        </button>
        <button className="icon-btn glass" onClick={onHome} aria-label="К ратуше" title="К ратуше">
          ⌂
        </button>
      </div>
    </>
  );
}

export function Toolbar({ onBuild, building }: { onBuild: () => void; building: boolean }) {
  return (
    <div className="toolbar">
      <button className={`btn big ${building ? "ghost" : "primary"}`} onClick={onBuild}>
        {building ? "Отмена" : "🔨 Построить"}
      </button>
    </div>
  );
}

export function BuildPalette({
  game,
  onPick,
  onClose,
}: {
  game: GameState;
  onPick: (kind: MineKindId) => void;
  onClose: () => void;
}) {
  const owned = game.mines.length;
  return (
    <section className="panel glass" aria-label="Выбор постройки">
      <header>
        <h2>Что построим?</h2>
        <button className="x" onClick={onClose} aria-label="Закрыть">
          ✕
        </button>
      </header>
      <p className="muted">Каждое следующее месторождение дороже предыдущего. Выберите тип и затем клетку на карте.</p>
      <div className="cards">
        {MINE_KIND_LIST.map((k) => {
          const fee = buildFee(k.id, owned);
          const can = game.crystals >= fee + k.minAmount;
          return (
            <button key={k.id} className={`kind ${can ? "" : "locked"}`} onClick={() => onPick(k.id)}>
              <span className="kind-icon" aria-hidden="true">
                {KIND_ICON[k.id]}
              </span>
              <span className="kind-body">
                <b>{k.name}</b>
                <small>{k.tagline}</small>
                <small>
                  Вклад от {fmt(k.minAmount)} · {k.minRate}–{k.maxRate}% в час
                </small>
              </span>
              <span className={`kind-price ${can ? "" : "bad"}`}>
                {fmt(fee)} <Gem size={13} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function BuildPanel({
  game,
  kind,
  gx,
  gy,
  busy,
  onSubmit,
  onCancel,
}: {
  game: GameState;
  kind: MineKindId;
  gx: number;
  gy: number;
  busy: boolean;
  onSubmit: (amount: number, minutes: number) => void;
  onCancel: () => void;
}) {
  const k = MINE_KINDS[kind];
  return (
    <section className="panel glass" aria-label="Новое месторождение">
      <header>
        <h2>
          {KIND_ICON[kind]} {k.name}
        </h2>
        <button className="x" onClick={onCancel} aria-label="Отмена">
          ✕
        </button>
      </header>
      <p className="muted">
        Выбрана клетка острова. Постройка начинается вместе с первой добычей — если отказаться, ничего не спишется.
      </p>
      <RunForm kind={kind} level={0} available={game.crystals} fee={buildFee(kind, game.mines.length)} submitLabel="Построить и запустить" busy={busy} onSubmit={onSubmit} />
    </section>
  );
}

function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

export function MinePanel({
  game,
  mine,
  now,
  busy,
  onInvest,
  onUpgrade,
  onClose,
}: {
  game: GameState;
  mine: MineDTO;
  now: number;
  busy: boolean;
  onInvest: (amount: number, minutes: number) => void;
  onUpgrade: () => void;
  onClose: () => void;
}) {
  const k = MINE_KINDS[mine.kind];
  const run = mine.run;
  const working = run !== null && now < run.endMs;
  const cost = upgradeCost(mine.kind, mine.level);
  const tier = lookTier(mine.level, mine.completedRuns);

  let progress = 0;
  let earned = 0;
  let payout = 0;
  if (run) {
    const minutes = Math.round((run.endMs - run.startMs) / 60000);
    progress = Math.min(1, Math.max(0, (now - run.startMs) / (run.endMs - run.startMs)));
    const spec = { kind: mine.kind, amount: run.amount, minutes, seed: run.seed, level: run.level };
    earned = accruedYield(spec, Math.min(minutes, (now - run.startMs) / 60000));
    payout = run.amount + finalYield(spec);
  }

  return (
    <section className="panel glass" aria-label={k.name}>
      <header>
        <h2>
          {KIND_ICON[mine.kind]} {k.name}
        </h2>
        <button className="x" onClick={onClose} aria-label="Закрыть">
          ✕
        </button>
      </header>

      <div className="badges">
        <span className="badge">Уровень {mine.level}</span>
        <span className="badge dim">Завершено циклов: {mine.completedRuns}</span>
        <span className="badge dim">Облик {tier}/6</span>
      </div>

      {working && run ? (
        <div className="status working">
          <div className="row">
            <span>Идёт добыча</span>
            <b>{mmss(run.endMs - now)}</b>
          </div>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <i style={{ width: `${progress * 100}%` }} />
          </div>
          <div className="row">
            <span>Вложено</span>
            <b>
              {fmt(run.amount)} <Gem size={13} />
            </b>
          </div>
          <div className="row">
            <span>Добыто сейчас</span>
            <b className="good">
              +{earned.toFixed(1)} <Gem size={13} />
            </b>
          </div>
          <div className="row dim">
            <span>К выплате в конце</span>
            <span>
              {fmt(payout)} <Gem size={12} />
            </span>
          </div>
        </div>
      ) : (
        <div className="status idle">
          <p className="muted">Месторождение простаивает. Вложите кристаллы, чтобы запустить новый цикл добычи.</p>
          <RunForm key={`${mine.id}:${mine.level}:${mine.completedRuns}`} kind={mine.kind} level={mine.level} available={game.crystals} submitLabel="Запустить добычу" busy={busy} onSubmit={onInvest} />
        </div>
      )}

      <div className="upgrade">
        <div className="upgrade-head">
          <b>Улучшение</b>
          <span className="muted">
            Ур. {mine.level} → {Math.min(MAX_LEVEL, mine.level + 1)}
          </span>
        </div>
        {cost === null ? (
          <p className="muted">Достигнут максимальный уровень. Это лучшее, на что способно это месторождение.</p>
        ) : (
          <>
            <ul className="effects">
              <li>
                Доходность <b>×{levelYieldMultiplier(mine.level).toFixed(2)}</b> → <b className="good">×{levelYieldMultiplier(mine.level + 1).toFixed(2)}</b>
              </li>
              <li>
                Лимит вклада <b>{fmt(maxDeposit(mine.kind, mine.level))}</b> → <b className="good">{fmt(maxDeposit(mine.kind, mine.level + 1))}</b>
              </li>
              {working && <li className="dim">Текущий цикл идёт по прежнему уровню, новое применится со следующего.</li>}
            </ul>
            <button className="btn gold big" disabled={busy || game.crystals < cost} onClick={onUpgrade}>
              Улучшить за {fmt(cost)} <Gem size={14} />
            </button>
            {game.crystals < cost && <div className="bad small">Не хватает {fmt(cost - game.crystals)} кристаллов</div>}
          </>
        )}
      </div>
    </section>
  );
}

export function InfoModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div className="modal glass" role="dialog" aria-modal="true" aria-label="Как играть" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Как играть</h2>
          <button className="x" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </header>
        <div className="info-grid">
          <div>
            <h3>🔨 Строительство</h3>
            <p>Выберите тип месторождения и свободную клетку. Постройка стоит кристаллов, и каждое следующее месторождение дороже.</p>
          </div>
          <div>
            <h3>⏳ Добыча</h3>
            <p>Вложенные кристаллы работают выбранный срок. По окончании вклад возвращается вместе с приростом. Прирост идёт, даже когда вы не в игре.</p>
          </div>
          <div>
            <h3>⬆️ Улучшения</h3>
            <p>Каждый уровень даёт +5% к доходности и повышает лимит вклада. Улучшенные месторождения выглядят богаче.</p>
          </div>
          <div>
            <h3>📈 Доходность</h3>
            <p>Чем крупнее вклад и дольше срок, тем выше ставка внутри диапазона типа. Точная доходность каждого часа слегка колеблется.</p>
          </div>
        </div>
        <p className="legal">
          Кристаллы — внутриигровая валюта. Выдаются при регистрации, не покупаются за деньги, не продаются и не выводятся. Проект носит
          развлекательный характер.
        </p>
      </div>
    </div>
  );
}

export function PauseMenu({
  dayNight,
  onDayNight,
  onResume,
  onInfo,
  onLogout,
}: {
  dayNight: boolean;
  onDayNight: (v: boolean) => void;
  onResume: () => void;
  onInfo: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="modal-back" onClick={onResume} role="presentation">
      <div className="modal glass narrow" role="dialog" aria-modal="true" aria-label="Меню" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Меню</h2>
          <button className="x" onClick={onResume} aria-label="Закрыть">
            ✕
          </button>
        </header>
        <div className="menu-list">
          <button className="btn primary big" onClick={onResume}>
            Продолжить
          </button>
          <button className="btn big" onClick={onInfo}>
            Как играть
          </button>
          <label className="toggle">
            <input type="checkbox" checked={dayNight} onChange={(e) => onDayNight(e.target.checked)} />
            <span>Смена дня и ночи</span>
          </label>
          <button className="btn big ghost" onClick={onLogout}>
            Выйти / сменить аккаунт
          </button>
        </div>
      </div>
    </div>
  );
}

export type Toast = { id: number; text: string; kind: "good" | "bad" | "info" };

export function Toasts({ list }: { list: Toast[] }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast glass ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
