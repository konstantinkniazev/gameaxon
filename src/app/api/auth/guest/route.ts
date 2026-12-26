import { randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { DEFAULT_SIGNUP_BONUS } from "@/game/rules";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fail, guardRequest, handleError, json } from "@/lib/http";
import { assertSessionConfigured, createSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function signupBonus(): number {
  const n = Number(process.env.SIGNUP_BONUS);
  return Number.isInteger(n) && n >= 0 && n <= 100000 ? n : DEFAULT_SIGNUP_BONUS;
}

/**
 * Opening the site starts playing right away: a guest account is created and the session cookie is set.
 * The account has a random password nobody knows, so it lives as long as the cookie does.
 */
export async function POST(request: Request) {
  const blocked = guardRequest(request);
  if (blocked) return blocked;
  try {
    assertSessionConfigured();
    if (!rateLimit(`guest:${clientIp(request.headers)}`, 30, 60 * 60 * 1000)) {
      return fail("Слишком много новых игроков с вашего адреса. Попробуйте позже.", 429);
    }
    const passwordHash = await bcrypt.hash(randomBytes(24).toString("base64url"), 10);
    const [row] = await (await getDb())
      .insert(schema.users)
      .values({
        email: `guest-${randomBytes(9).toString("hex")}@guest.invalid`,
        nickname: `Гость ${randomInt(1000, 10000)}`,
        passwordHash,
        crystals: signupBonus(),
      })
      .returning({ id: schema.users.id });
    await createSession(row.id);
    return json({ ok: true }, 201);
  } catch (error) {
    return handleError(error);
  }
}
