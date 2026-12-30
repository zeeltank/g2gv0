import { NextResponse } from "next/server";
import { resolveAuthenticatedTenant } from "@/lib/crm/request-auth";
import { discoverMcpCapabilities } from "@/lib/mcp/client";

export const runtime = "nodejs";

// The list of tools, prompts and resources of the data server is for signed-in people only (S1, 30 Dec 2026): it names internal tools and tables.
export async function GET(request: Request) {
  const session = await resolveAuthenticatedTenant(request);
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to see what the data server offers." },
      { status: 401 }
    );
  }

  try {
    const capabilities = await discoverMcpCapabilities();
    return NextResponse.json(capabilities);
  } catch (error) {
    console.error("[api/mcp/capabilities] request failed", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to discover MCP capabilities.",
      },
      { status: 500 }
    );
  }
}
