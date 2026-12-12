"use client";

import { useMemo, useState } from "react";
import { api, ApiError } from "@/client/api";
import type { MineVisual } from "@/client/engine/mines";
import type { Scene } from "@/client/engine/scene";
import { SceneView } from "./SceneView";
import { Gem } from "./Gem";

const OPTIONS = { dayNight: true, decorative: true } as const;

/** A fixed little town shown behind the menu. */
function demoMines(): MineVisual[] {
  const far = Date.now() + 1000 * 3600 * 24 * 30;
  const m = (id: string, kind: MineVisual["kind"], gx: number, gy: number, tier: number): MineVisual => ({
    id,
    kind,
    gx,
    gy,
    tier,
    working: true,
    endMs: far,
    startMs: Date.now() - 1000 * 60 * 10,
    seed: id.length * 977,
  });
  return [
    m("d1", "vein", 9, 8, 4),
    m("d2", "ore", 12, 11, 3),
    m("d3", "shaft", 8, 12, 5),
    m("d4", "vein", 14, 7, 2),
    m("d5", "ore", 11, 15, 1),
    m("d6", "shaft", 16, 12, 2),
  ];
}

type Props = { onAuthed: () => void };

export function MenuScreen({ onAuthed }: Props) {
  const [tab, setTab] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const mines = useMemo(demoMines, []);

  function onReady(scene: Scene) {
    // Look at the town from the left so it sits to the right of the card on wide screens.
    scene.focus(window.innerWidth > 900 ? 6.5 : 11, window.innerWidth > 900 ? 14.5 : 10, window.innerWidth > 900 ? 0.95 : 0.8);
    scene.setMines(mines);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (tab === "register") await api.register({ email, nickname, password });
      else await api.login({ email, password });
      onAuthed();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось выполнить запрос.");
      setBusy(false);
    }
  }

  return (
    <div className="menu-root">
      <SceneView options={OPTIONS} onReady={onReady} />
      <div className="menu-vignette" />
      <main className="menu-card glass" aria-labelledby="game-title">
        <div className="menu-logo" aria-hidden="true">
          <Gem size={44} />
        </div>
        <h1 id="game-title">Axon Valley</h1>
        <p className="menu-sub">Построй город кристаллов: открывай месторождения, запускай добычу и расти дальше.</p>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "register"} className={tab === "register" ? "on" : ""} onClick={() => setTab("register")}>
            Новая игра
          </button>
          <button role="tab" aria-selected={tab === "login"} className={tab === "login" ? "on" : ""} onClick={() => setTab("login")}>
            Продолжить
          </button>
        </div>

        <form onSubmit={submit} className="form" noValidate>
          <label>
            <span>Email</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" />
          </label>
          {tab === "register" && (
            <label>
              <span>Имя правителя</span>
              <input value={nickname} onChange={(e) => setNickname(e.target.value)} required maxLength={20} placeholder="Как вас называть?" autoComplete="nickname" />
            </label>
          )}
          <label>
            <span>Пароль</span>
            <input
              type="password"
              autoComplete={tab === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={tab === "register" ? 8 : 1}
              placeholder={tab === "register" ? "Минимум 8 символов" : "Ваш пароль"}
            />
          </label>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <button className="btn primary big" disabled={busy}>
            {busy ? "Подождите…" : tab === "register" ? "Начать игру" : "Войти в город"}
          </button>
          {tab === "register" && (
            <p className="gift">
              <Gem size={16} /> При регистрации вы получаете стартовый запас кристаллов
            </p>
          )}
        </form>

        <button className="link" onClick={() => setHowOpen((v) => !v)} aria-expanded={howOpen}>
          {howOpen ? "Скрыть" : "Как играть?"}
        </button>
        {howOpen && (
          <ol className="how">
            <li>
              <b>Постройте</b> месторождение на свободной клетке карты.
            </li>
            <li>
              <b>Вложите</b> кристаллы и выберите срок: чем дольше и крупнее, тем выгоднее.
            </li>
            <li>
              <b>Дождитесь</b> окончания добычи, заберите вклад с приростом и стройте дальше.
            </li>
            <li>
              <b>Улучшайте</b> месторождения: растёт доходность и лимит вклада.
            </li>
          </ol>
        )}
        <p className="legal">Кристаллы — внутриигровая валюта. Их нельзя купить, продать или вывести. Игра носит развлекательный характер.</p>
      </main>
    </div>
  );
}
