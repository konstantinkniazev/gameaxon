import { getDb } from "@/db";
import { getState } from "@/game/service";
import { handleError, json, requireUserId } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await requireUserId();
  if (typeof userId !== "string") return userId;
  try {
    return json(await getState(await getDb(), userId));
  } catch (error) {
    return handleError(error);
  }
}
