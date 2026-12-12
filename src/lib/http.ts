import { NextResponse } from "next/server";
import { GameError } from "@/game/service";
import { getSessionUserId } from "./session";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(message: string, status = 400) {
  return json({ error: message }, status);
}

/**
 * Cheap CSRF defence for cookie-authenticated JSON endpoints: the body must be
 * JSON (a cross-site <form> cannot send that) and, when the browser sends an
 * Origin header, it must match this host.
 */
export function guardRequest(request: Request): Response | null {
  const type = request.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) return fail("Ожидается JSON.", 415);
  const origin = request.headers.get("origin");
  if (origin) {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    try {
      if (new URL(origin).host !== host) return fail("Запрос отклонён.", 403);
    } catch {
      return fail("Запрос отклонён.", 403);
    }
  }
  return null;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function requireUserId(): Promise<string | Response> {
  const id = await getSessionUserId();
  return id ?? fail("Нужно войти в аккаунт.", 401);
}

/** Maps domain errors to HTTP responses; anything unexpected becomes a generic 500. */
export function handleError(error: unknown): Response {
  if (error instanceof GameError) return fail(error.message, error.status);
  console.error("[api]", error);
  return fail("Внутренняя ошибка сервера.", 500);
}
