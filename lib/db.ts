import postgres from "postgres";
import { after, connection } from "next/server";

// The app only ever talks to the database from the server: the connection
// string (with its password) never reaches the browser, and Supabase's public
// API stays locked by RLS.
//
// One short-lived client per request, closed once the response is sent.
// A client kept between requests breaks on Vercel: the function is frozen
// between invocations, its sockets die, and the next query hangs until the
// 300-second timeout. Opening a fresh connection through Supabase's pooler
// costs a few milliseconds and cannot go stale.
function newClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Locally: put it in .env.local. On Vercel: Settings → Environment Variables, then redeploy."
    );
  }
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  // Supabase's transaction pooler (port 6543) hangs when several queries run
  // at once on one connection; its session pooler (5432, same host, IPv4)
  // behaves like a normal Postgres connection. Each request opens and closes
  // its own client, so session mode does not run out of connections.
  const target = url.replace(/(pooler\.supabase\.com):6543\//, "$1:5432/");
  const sql = postgres(target, {
    prepare: false, // required by Supabase's transaction pooler
    max: 3,
    ssl: local ? false : "require",
    connect_timeout: 10, // fail fast instead of hanging
    idle_timeout: 5,
  });
  after(() => sql.end({ timeout: 2 }));
  return sql;
}

/** For pages: runs at request time (never during the build). */
export async function db() {
  await connection();
  const sql = newClient();
  // Health check: answer within 8 s or say why, instead of hanging silently.
  const t0 = Date.now();
  try {
    await Promise.race([
      sql`select 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error("select 1 took longer than 8 s")), 8000)),
    ]);
    console.log(`[db] connected in ${Date.now() - t0} ms`);
  } catch (e) {
    console.error(`[db] connection check failed after ${Date.now() - t0} ms:`, e);
    throw e;
  }
  return sql;
}

/** For server actions and route handlers, which always run per request. */
export function dbAction() {
  return newClient();
}
