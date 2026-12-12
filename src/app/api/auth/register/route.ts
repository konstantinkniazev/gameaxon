import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { DEFAULT_SIGNUP_BONUS } from "@/game/rules";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fail, guardRequest, handleError, json, readJson } from "@/lib/http";
import { assertSessionConfigured, createSession } from "@/lib/session";
import { firstIssue, registerSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function signupBonus(): number {
  const n = Number(process.env.SIGNUP_BONUS);
  return Number.isInteger(n) && n >= 0 && n <= 100000 ? n : DEFAULT_SIGNUP_BONUS;
}

export async function POST(request: Request) {
  const blocked = guardRequest(request);
  if (blocked) return blocked;
  try {
    assertSessionConfigured();
    if (!rateLimit(`register:${clientIp(request.headers)}`, 10, 60 * 60 * 1000)) {
      return fail("Слишком много регистраций с вашего адреса. Попробуйте позже.", 429);
    }
    const parsed = registerSchema.safeParse(await readJson(request));
    if (!parsed.success) return fail(firstIssue(parsed.error));
    const { email, nickname, password } = parsed.data;

    const passwordHash = await bcrypt.hash(password, 10);
    let userId: string;
    try {
      const [row] = await (await getDb())
        .insert(schema.users)
        .values({ email, nickname, passwordHash, crystals: signupBonus() })
        .returning({ id: schema.users.id });
      userId = row.id;
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string } };
      if ((e.code ?? e.cause?.code) === "23505") return fail("Этот email уже зарегистрирован.", 409);
      throw error;
    }
    await createSession(userId);
    return json({ ok: true }, 201);
  } catch (error) {
    return handleError(error);
  }
}
