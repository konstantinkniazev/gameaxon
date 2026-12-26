"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { finalYield, lookTier, type MineKindId } from "@/game/rules";
import type { GameState } from "@/game/service";
import { ROOT, TOWN, isBuildable } from "@/game/world";
import { api, ApiError } from "./api";
import { Scene } from "./engine/scene";
import type { MineVisual } from "./engine/mines";
import { hashString } from "./engine/mines";
import { MenuScreen } from "./components/MenuScreen";
import { SceneView, type SceneHandle } from "./components/SceneView";
import { BuildPalette, BuildPanel, Hud, InfoModal, MinePanel, PauseMenu, Toasts, Toolbar, type Toast } from "./components/Panels";
import { fmt } from "./components/Gem";

type Mode = { t: "none" } | { t: "palette" } | { t: "pick"; kind: MineKindId } | { t: "config"; kind: MineKindId; gx: number; gy: number };

function readPref(key: string, fallback: boolean): boolean {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}
function writePref(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? "1" : "0");
  } catch {
    /* storage can be unavailable (private mode) – the setting just won't persist */
  }
}

export function App({ loggedIn }: { loggedIn: boolean }) {
  const [authed, setAuthed] = useState(loggedIn);
  // no sign-in screen on entry: a guest account is created, unless the player asked to sign in (after logging out)
  const [wantsLogin, setWantsLogin] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (authed || wantsLogin) return;
    let live = true;
    api
      .guest()
      .then(() => live && setAuthed(true))
      .catch((e) => live && setGuestError(e instanceof Error ? e.message : "Не удалось начать игру."));
    return () => {
      live = false;
    };
  }, [authed, wantsLogin, attempt]);
  if (!authed && wantsLogin) return <MenuScreen onAuthed={() => setAuthed(true)} />;
  if (!authed)
    return (
      <div className="boot">
        <div className="glass boot-card">
          {guestError ? (
            <>
              <p>{guestError}</p>
              <button className="btn primary" onClick={() => { setGuestError(null); setAttempt((n) => n + 1); }}>
                Повторить
              </button>
              <button className="link" onClick={() => setWantsLogin(true)}>
                Войти в аккаунт
              </button>
            </>
          ) : (
            <div className="boot-gem" />
          )}
        </div>
      </div>
    );
  return <Game onLogout={() => { setWantsLogin(true); setAuthed(false); }} onExpired={() => setAuthed(false)} />;
}

function Game({ onLogout, onExpired }: { onLogout: () => void; onExpired: () => void }) {
  const [game, setGame] = useState<GameState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ t: "none" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [dayNight, setDayNight] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [now, setNow] = useState(() => Date.now());
  /** Crystals already paid out but still "in flight" as diamonds: the balance chip waits for them to land. */
  const [held, setHeld] = useState(0);
  const [bump, setBump] = useState(0);

  const sceneRef = useRef<SceneHandle>(null);
  const gameRef = useRef<GameState | null>(null);
  const offsetRef = useRef(0);
  const inflight = useRef(false);
  const toastId = useRef(1);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => setDayNight(readPref("ga_daynight", true)), []);

  const scene = () => sceneRef.current?.scene() ?? null;

  const toast = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = toastId.current++;
    setToasts((l) => [...l.slice(-3), { id, text, kind }]);
    window.setTimeout(() => setToasts((l) => l.filter((t) => t.id !== id)), 4200);
  }, []);

  /** Applies a fresh server state and celebrates any finished runs since the last one. */
  const applyState = useCallback(
    (next: GameState) => {
      const prev = gameRef.current;
      offsetRef.current = next.now - Date.now();
      if (prev) {
        for (const m of next.mines) {
          const before = prev.mines.find((p) => p.id === m.id);
          if (before?.run && m.completedRuns > before.completedRuns) {
            const minutes = Math.round((before.run.endMs - before.run.startMs) / 60000);
            const gain = finalYield({ kind: m.kind, amount: before.run.amount, minutes, seed: before.run.seed, level: before.run.level });
            scene()?.celebrate(m.id, gain > 0 ? `+${fmt(gain)}` : "Вклад вернулся");
            if (gain > 0) {
              // The balance chip lags behind until the diamonds land on it.
              let remaining = gain;
              const settle = (share: number) => {
                const take = Math.min(share, remaining);
                if (take <= 0) return;
                remaining -= take;
                setHeld((h) => Math.max(0, h - take));
                setBump((b) => b + 1);
              };
              setHeld((h) => h + gain);
              const flying = scene()?.flyGems(m.id, gain, settle) ?? false;
              // No scene, no anchor, or a hidden tab (animation paused): never leave the balance behind.
              window.setTimeout(() => settle(remaining), flying ? 6000 : 0);
            }
            toast(
              gain > 0
                ? `Добыча завершена: +${fmt(gain)} кристаллов`
                : `Вклад ${fmt(before.run.amount)} вернулся: прирост был меньше 1 кристалла`,
              "good",
            );
          }
        }
      }
      gameRef.current = next;
      setGame(next);
    },
    [toast],
  );

  const refresh = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      applyState(await api.state());
      setLoadError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onExpired();
      else if (!gameRef.current) setLoadError(err instanceof Error ? err.message : "Ошибка загрузки.");
    } finally {
      inflight.current = false;
    }
  }, [applyState, onExpired]);

  useEffect(() => {
    void refresh();
    const poll = window.setInterval(() => void refresh(), 20000);
    const tick = window.setInterval(() => setNow(Date.now() + offsetRef.current), 250);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // Wake up right when the soonest run ends so the payout appears without waiting for the poll.
  useEffect(() => {
    if (!game) return;
    const ends = game.mines.map((m) => m.run?.endMs).filter((v): v is number => v != null);
    const future = ends.filter((e) => e > Date.now() + offsetRef.current);
    if (future.length === 0) return;
    const delay = Math.min(...future) - (Date.now() + offsetRef.current) + 700;
    const id = window.setTimeout(() => void refresh(), Math.min(delay, 2 ** 31 - 1));
    return () => window.clearTimeout(id);
  }, [game, refresh]);

  const visuals = useMemo<MineVisual[]>(
    () =>
      (game?.mines ?? []).map((m) => ({
        id: m.id,
        kind: m.kind,
        gx: m.gx,
        gy: m.gy,
        tier: lookTier(m.level, m.completedRuns),
        working: false,
        endMs: m.run?.endMs ?? null,
        startMs: m.run?.startMs ?? null,
        level: m.level,
        seed: hashString(m.id),
        run: m.run
          ? { amount: m.run.amount, minutes: Math.max(1, Math.round((m.run.endMs - m.run.startMs) / 60000)), seed: m.run.seed, level: m.run.level }
          : null,
      })),
    [game],
  );

  useEffect(() => {
    const s = scene();
    if (!s || !game) return;
    s.setClock(game.now);
    s.setMines(visuals);
  }, [visuals, game]);

  useEffect(() => {
    scene()?.setSelected(selectedId);
  }, [selectedId]);

  useEffect(() => {
    const s = scene();
    if (!s) return;
    if (mode.t === "pick") s.setPlaceMode(true);
    else if (mode.t === "config") {
      s.setPlaceMode(false);
      s.setGhost({ kind: mode.kind, gx: mode.gx, gy: mode.gy });
    } else s.setPlaceMode(false);
  }, [mode]);

  const onReady = useCallback(
    (s: Scene) => {
      // two taps of "+" (1.25 each) from the old default: 1 -> 1.56 on wide screens, 0.62 -> 0.97 on phones
      s.focus(ROOT.gx, ROOT.gy - 1, window.innerWidth < 700 ? 0.97 : 1.56);
      s.setBalanceAnchor(() => {
        const gem = document.querySelector("[data-balance-gem]");
        const canvas = document.querySelector(".scene-canvas");
        if (!gem || !canvas) return null;
        const a = gem.getBoundingClientRect();
        const c = canvas.getBoundingClientRect();
        return { x: a.left + a.width / 2 - c.left, y: a.top + a.height / 2 - c.top };
      });
      if (gameRef.current) {
        s.setClock(gameRef.current.now);
        s.setMines(visuals);
      }
    },
    [visuals],
  );

  const events = useMemo(
    () => ({
      onMineClick: (id: string | null) => {
        if (modeRef.current.t === "config" || modeRef.current.t === "pick") return;
        setSelectedId(id);
        setMode({ t: "none" });
        if (id) {
          const m = gameRef.current?.mines.find((x) => x.id === id);
          if (m) scene()?.focus(m.gx, m.gy, undefined, true);
        }
      },
      onTileClick: (gx: number, gy: number) => {
        const m = modeRef.current;
        if (m.t !== "pick") return;
        const taken = gameRef.current?.mines.some((x) => x.gx === gx && x.gy === gy);
        if (!isBuildable(gx, gy) || taken) {
          toast(taken ? "Эта клетка уже занята." : "Здесь строить нельзя: пруд, деревья, ратуша или площадь перед ней.", "bad");
          return;
        }
        setSelectedId(null);
        setMode({ t: "config", kind: m.kind, gx, gy });
        scene()?.focus(gx, gy, undefined, true);
      },
      onHover: (h: { gx: number; gy: number } | null) => {
        if (modeRef.current.t === "pick" && h) scene()?.setGhost({ kind: (modeRef.current as { kind: MineKindId }).kind, gx: h.gx, gy: h.gy });
      },
    }),
    [toast],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (infoOpen) setInfoOpen(false);
      else if (menuOpen) setMenuOpen(false);
      else if (mode.t !== "none") setMode({ t: "none" });
      else setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [infoOpen, menuOpen, mode]);

  /** Runs a mutating call with a shared busy flag and friendly errors. */
  async function act(fn: () => Promise<GameState>, after?: (s: GameState) => void) {
    if (busy) return;
    setBusy(true);
    try {
      const next = await fn();
      applyState(next);
      after?.(next);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onExpired();
      else toast(err instanceof Error ? err.message : "Не удалось выполнить действие.", "bad");
      void refresh();
    } finally {
      setBusy(false);
    }
  }

  const selected = game?.mines.find((m) => m.id === selectedId) ?? null;

  // Keep the focused mine out from under the side panel (desktop) or bottom sheet (phones).
  const panelCoversMap = mode.t === "config" || (mode.t === "none" && selected !== null);
  useEffect(() => {
    const phone = window.innerWidth <= 720;
    scene()?.setInset(panelCoversMap && !phone ? 400 : 0, panelCoversMap && phone ? Math.round(window.innerHeight * 0.6) : 0);
  }, [panelCoversMap]);

  if (loadError && !game) {
    return (
      <div className="boot">
        <div className="glass boot-card">
          <h2>Не удалось загрузить город</h2>
          <p className="muted">{loadError}</p>
          <button className="btn primary" onClick={() => void refresh()}>
            Повторить
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="game-root">
      <SceneView ref={sceneRef} options={{ dayNight, decorative: false }} events={events} onReady={onReady} />

      {!game && (
        <div className="boot">
          <div className="boot-gem" />
          <p>Загружаем ваш город…</p>
        </div>
      )}

      {game && (
        <>
          <Hud
            game={game}
            held={held}
            bump={bump}
            onMenu={() => setMenuOpen(true)}
            onZoom={(f) => scene()?.zoomBy(f)}
            onHome={() => scene()?.focus(TOWN.gx, TOWN.gy + 1, undefined, true)}
          />

          {mode.t === "pick" && (
            <div className="hint-banner glass" role="status">
              Выберите свободную клетку на карте
              <button className="x" onClick={() => setMode({ t: "none" })} aria-label="Отмена">
                ✕
              </button>
            </div>
          )}

          {mode.t === "palette" && (
            <BuildPalette game={game} onPick={(kind) => setMode({ t: "pick", kind })} onClose={() => setMode({ t: "none" })} />
          )}

          {mode.t === "config" && (
            <BuildPanel
              game={game}
              kind={mode.kind}
              gx={mode.gx}
              gy={mode.gy}
              busy={busy}
              onCancel={() => setMode({ t: "pick", kind: mode.kind })}
              onSubmit={(amount, minutes) =>
                act(
                  () => api.build({ kind: mode.kind, gx: mode.gx, gy: mode.gy, amount, minutes }),
                  (next) => {
                    const built = next.mines.find((m) => m.gx === mode.gx && m.gy === mode.gy);
                    scene()?.puff(mode.gx, mode.gy);
                    setMode({ t: "none" });
                    if (built) setSelectedId(built.id);
                    toast("Месторождение построено — добыча началась!", "good");
                  },
                )
              }
            />
          )}

          {mode.t === "none" && selected && (
            <MinePanel
              game={game}
              mine={selected}
              now={now}
              busy={busy}
              onClose={() => setSelectedId(null)}
              onInvest={(amount, minutes) =>
                act(
                  () => api.invest({ mineId: selected.id, amount, minutes }),
                  () => toast("Добыча запущена.", "good"),
                )
              }
              onUpgrade={() =>
                act(
                  () => api.upgrade(selected.id),
                  (next) => {
                    scene()?.puff(selected.gx, selected.gy);
                    const lv = next.mines.find((m) => m.id === selected.id)?.level;
                    toast(`Месторождение улучшено до уровня ${lv}!`, "good");
                  },
                )
              }
            />
          )}

          <Toolbar
            building={mode.t === "palette" || mode.t === "pick" || mode.t === "config"}
            onBuild={() => {
              if (mode.t === "none") {
                setSelectedId(null);
                setMode({ t: "palette" });
              } else setMode({ t: "none" });
            }}
          />
        </>
      )}

      <Toasts list={toasts} />

      {menuOpen && (
        <PauseMenu
          dayNight={dayNight}
          onDayNight={(v) => {
            setDayNight(v);
            writePref("ga_daynight", v);
          }}
          onResume={() => setMenuOpen(false)}
          onInfo={() => {
            setMenuOpen(false);
            setInfoOpen(true);
          }}
          onLogout={async () => {
            if (game?.nickname.startsWith("Гость ") && !window.confirm("Это гостевой аккаунт: после выхода вернуться в него будет нельзя, а кристаллы и город пропадут. Выйти?")) return;
            try {
              await api.logout();
            } finally {
              onLogout();
            }
          }}
        />
      )}
      {infoOpen && <InfoModal onClose={() => setInfoOpen(false)} />}
    </div>
  );
}
