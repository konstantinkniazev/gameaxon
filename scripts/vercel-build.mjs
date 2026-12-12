// Build step used by Vercel (it runs the "vercel-build" npm script when present):
// apply database migrations first, then build the app.
// Without DATABASE_URL (e.g. a first preview before a database is attached) the
// migration is skipped with a warning so the build itself still succeeds.
import { spawnSync } from "node:child_process";

function run(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

if (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith("pglite://")) {
  console.log("[vercel-build] applying migrations");
  run("node", ["scripts/migrate.mjs"]);
} else {
  console.warn("[vercel-build] DATABASE_URL is not set to a Postgres URL: skipping migrations");
}
run("npx", ["next", "build"]);
