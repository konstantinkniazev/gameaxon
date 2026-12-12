import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import * as schema from "@/db/schema";
import type { Database } from "@/db";

/** A real Postgres (WASM) with the project's migrations applied. */
export async function createTestDb(): Promise<{ db: Database; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, "../../drizzle") });
  return { db: db as unknown as Database, close: () => client.close() };
}

export async function createUser(db: Database, crystals = 1000, email = `p${Math.random()}@t.dev`) {
  const [u] = await db
    .insert(schema.users)
    .values({ email, nickname: "Tester", passwordHash: "x", crystals })
    .returning();
  return u;
}
