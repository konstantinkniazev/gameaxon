import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

/**
 * A player. `crystals` is the in-game currency: granted once at registration,
 * never bought, sold or paid out. The CHECK keeps the balance from ever going
 * negative, even if application code has a bug.
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    nickname: text("nickname").notNull(),
    passwordHash: text("password_hash").notNull(),
    crystals: integer("crystals").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("users_crystals_non_negative", sql`${t.crystals} >= 0`)],
);

/**
 * A mining site on one map tile. While a run is active the `run_*` columns
 * are set; they are all NULL when the site is idle.
 */
export const mines = pgTable(
  "mines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    gx: integer("gx").notNull(),
    gy: integer("gy").notNull(),
    level: integer("level").notNull().default(0),
    completedRuns: integer("completed_runs").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),

    runAmount: integer("run_amount"),
    runStart: timestamp("run_start", { withTimezone: true }),
    runEnd: timestamp("run_end", { withTimezone: true }),
    runSeed: integer("run_seed"),
    runLevel: integer("run_level"),
  },
  (t) => [
    unique("mines_user_tile_unique").on(t.userId, t.gx, t.gy),
    index("mines_user_idx").on(t.userId),
    check("mines_level_range", sql`${t.level} >= 0 AND ${t.level} <= 10`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type MineRow = typeof mines.$inferSelect;
