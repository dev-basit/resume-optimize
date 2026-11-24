import { connection } from "next/server";
import { getDb } from "@/lib/database/db";
import { ConfigError, getProviderConfig } from "@/lib/env";

/**
 * Liveness/readiness check. Runs at request time (never prerendered), so a
 * response means the server process is up and handling requests.
 * Reports only whether AI is configured, never keys or model details.
 */
export async function GET() {
  await connection();

  let ai: "configured" | "not_configured" = "configured";
  try {
    getProviderConfig();
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    ai = "not_configured";
  }

  let database: "ok" | "error" = "ok";
  try {
    getDb().prepare("SELECT 1").get();
  } catch (error) {
    database = "error";
    console.error("[health] database check failed:", error instanceof Error ? error.message : error);
  }

  return Response.json(
    {
      status: "ok",
      ai,
      database,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
