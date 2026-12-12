-- One-time top-up: the signup bonus was raised from 1000 to 10000 crystals,
-- so everyone who registered under the old amount receives the 9000 difference.
-- Drizzle records this migration, so it runs exactly once per database.
UPDATE "users" SET "crystals" = "crystals" + 9000;
