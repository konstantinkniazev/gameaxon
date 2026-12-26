import type { GameState } from "@/game/service";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("Нет связи с сервером. Проверьте интернет.", 0);
  }
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new ApiError(data?.error ?? "Что-то пошло не так.", res.status);
  return data as T;
}

export const api = {
  state: () => call<GameState>("/api/game/state"),
  build: (b: { kind: string; gx: number; gy: number; amount: number; minutes: number }) => call<GameState>("/api/game/build", b),
  invest: (b: { mineId: string; amount: number; minutes: number }) => call<GameState>("/api/game/invest", b),
  upgrade: (mineId: string) => call<GameState>("/api/game/upgrade", { mineId }),
  guest: () => call<{ ok: true }>("/api/auth/guest", {}),
  register: (b: { email: string; nickname: string; password: string }) => call<{ ok: true }>("/api/auth/register", b),
  login: (b: { email: string; password: string }) => call<{ ok: true }>("/api/auth/login", b),
  logout: () => call<{ ok: true }>("/api/auth/logout", {}),
};
