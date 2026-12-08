import postgres from "postgres";
import { connection } from "next/server";

// One connection pool per server instance. The app only ever talks to the
// database from the server: the connection string (with its password) never
// reaches the browser, and Supabase's public API stays locked by RLS.
let client: ReturnType<typeof postgres> | undefined;

function getClient() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        "DATABASE_URL is not set. Locally: put it in .env.local. On Vercel: Settings → Environment Variables, then redeploy."
      );
    }
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    client = postgres(url, {
      prepare: false, // required by Supabase's transaction pooler
      max: 3,
      ssl: local ? false : "require",
      idle_timeout: 20,
    });
  }
  return client;
}

/** Run a parameterised query at request time (never during the build). */
export async function db() {
  await connection();
  return getClient();
}

/** For server actions and route handlers, which always run per request. */
export function dbAction() {
  return getClient();
}
