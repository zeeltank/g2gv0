import { NextResponse } from "next/server";
import { resolveAuthenticatedTenant } from "@/lib/crm/request-auth";
import { checkMariaDbHealth } from "@/lib/mcp/server/datasource/mariadb.ts";

export const runtime = "nodejs";

// Signed-in people only, and only "is it up, and how fast" (S1, 30 Dec 2026). The full answer of the check holds the database host, port, name and user, and a failure carries the driver's own
// words: that detail stays in the server log, not in an answer to the browser.
export async function GET(request: Request) {
  const session = await resolveAuthenticatedTenant(request);
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to check the data server." },
      { status: 401 }
    );
  }

  try {
    const health = await checkMariaDbHealth();
    if (!health.ok) {
      console.error("[api/mcp/health] the database check failed", health);
    }
    return NextResponse.json(
      { ok: Boolean(health.ok), durationMs: health.durationMs ?? null },
      { status: health.ok ? 200 : 503 }
    );
  } catch (error) {
    console.error("[api/mcp/health] request failed", error);

    return NextResponse.json(
      { ok: false, error: "The database health check could not run." },
      { status: 500 }
    );
  }
}
