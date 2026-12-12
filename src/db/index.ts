import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import path from "node:path";
import { Pool } from "pg";
import * as schema from "./schema";

/** Any Drizzle Postgres database: node-postgres in production, PGlite in dev and tests. */
export type Database = PgDatabase<any, typeof schema>; // eslint-disable-line @typescript-eslint/no-explicit-any

const globalForDb = globalThis as unknown as { __gameaxonDb?: Promise<Database> };

async function connect(): Promise<Database> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  // Local development without installing Postgres:
  //   DATABASE_URL=pglite://memory        (lost on restart)
  //   DATABASE_URL=pglite://./.data/dev   (kept on disk)
  if (url.startsWith("pglite://")) {
    if (process.env.NODE_ENV === "production") throw new Error("pglite:// is for development only");
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const target = url.slice("pglite://".length);
    const client = new PGlite(target === "memory" || target === "" ? undefined : target);
    const db = drizzlePglite(client, { schema });
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
    return db as unknown as Database;
  }

  const ssl = /sslmode=require|neon\.tech|supabase\.co/.test(url) ? { rejectUnauthorized: false } : undefined;
  // Serverless platforms start many short-lived instances; a small pool per instance keeps the
  // database's connection limit from being exhausted.
  const pool = new Pool({ connectionString: url, max: process.env.VERCEL ? 3 : 10, ssl });
  return drizzle(pool, { schema }) as NodePgDatabase<typeof schema> as unknown as Database;
}

export function getDb(): Promise<Database> {
  if (!globalForDb.__gameaxonDb) {
    globalForDb.__gameaxonDb = connect().catch((error) => {
      globalForDb.__gameaxonDb = undefined;
      throw error;
    });
  }
  return globalForDb.__gameaxonDb;
}

export { schema };
