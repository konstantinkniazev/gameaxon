import { guardRequest, json } from "@/lib/http";
import { destroySession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = guardRequest(request);
  if (blocked) return blocked;
  await destroySession();
  return json({ ok: true });
}
