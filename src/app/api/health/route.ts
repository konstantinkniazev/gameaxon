import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Deployment self-check: open /api/health to see what is missing.
 * It reports only yes/no flags and a database error *code*, never secrets or connection strings.
 */
export async function GET() {
  const report = {
    databaseUrlSet: Boolean(process.env.DATABASE_URL),
    sessionSecretSet: (process.env.SESSION_SECRET?.length ?? 0) >= 16,
    databaseReachable: false,
    usersTableExists: false,
    minesTableExists: false,
    errorCode: null as string | null,
  };

  if (report.databaseUrlSet) {
    try {
      const db = await getDb();
      await db.execute(sql`select 1`);
      report.databaseReachable = true;
      const res = (await db.execute(
        sql`select to_regclass('public.users') as users, to_regclass('public.mines') as mines`,
      )) as unknown as { rows: { users: string | null; mines: string | null }[] };
      report.usersTableExists = res.rows[0]?.users != null;
      report.minesTableExists = res.rows[0]?.mines != null;
    } catch (error) {
      const e = error as { code?: string; cause?: { code?: string }; name?: string };
      report.errorCode = e.code ?? e.cause?.code ?? e.name ?? "unknown";
    }
  }

  const ok = report.databaseUrlSet && report.sessionSecretSet && report.databaseReachable && report.usersTableExists && report.minesTableExists;
  const hint = !report.databaseUrlSet
    ? "DATABASE_URL не задан: подключите базу к проекту и сделайте Redeploy."
    : !report.sessionSecretSet
      ? "SESSION_SECRET не задан или короче 16 символов: добавьте его в Environment Variables и сделайте Redeploy."
      : !report.databaseReachable
        ? "База недоступна: проверьте DATABASE_URL (errorCode ниже подскажет причину)."
        : !report.usersTableExists || !report.minesTableExists
          ? "Таблиц нет: миграции не применились. Сделайте Redeploy и найдите в логе сборки «applying migrations»."
          : "Всё в порядке.";
  return json({ ok, hint, ...report }, ok ? 200 : 503);
}
