import { getDb } from "@/db";
import { buildMine } from "@/game/service";
import { fail, guardRequest, handleError, json, readJson, requireUserId } from "@/lib/http";
import { firstIssue, buildSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = guardRequest(request);
  if (blocked) return blocked;
  const userId = await requireUserId();
  if (typeof userId !== "string") return userId;
  try {
    const parsed = buildSchema.safeParse(await readJson(request));
    if (!parsed.success) return fail(firstIssue(parsed.error));
    return json(await buildMine(await getDb(), userId, parsed.data));
  } catch (error) {
    return handleError(error);
  }
}
