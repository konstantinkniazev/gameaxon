import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fail, guardRequest, handleError, json, readJson } from "@/lib/http";
import { createSession } from "@/lib/session";
import { loginSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Compared against when the email is unknown, so timing does not reveal which emails exist.
const DUMMY_HASH = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8.JW2fRtHYz6mQ1dBqLq7a1r1sW4ei";

export async function POST(request: Request) {
  const blocked = guardRequest(request);
  if (blocked) return blocked;
  try {
    const parsed = loginSchema.safeParse(await readJson(request));
    if (!parsed.success) return fail("Неверный email или пароль.", 401);
    const { email, password } = parsed.data;

    const ip = clientIp(request.headers);
    if (!rateLimit(`login-ip:${ip}`, 30, 15 * 60 * 1000) || !rateLimit(`login:${email}`, 8, 15 * 60 * 1000)) {
      return fail("Слишком много попыток входа. Попробуйте через 15 минут.", 429);
    }

    const [user] = await (await getDb()).select().from(schema.users).where(eq(schema.users.email, email));
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) return fail("Неверный email или пароль.", 401);

    await createSession(user.id);
    return json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
