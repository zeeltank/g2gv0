import { NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createGraphIntelligenceMcpServer } from "@/lib/mcp/server/graphServer.ts";

/**
 * Authenticated MCP Streamable HTTP endpoint for the 5 universal graph-intelligence
 * tools (searchGraph, traverseGraph, resolveEntity, retrieveEvidence,
 * recommendGraphInsights). This is a SECOND, dedicated surface - see
 * `lib/mcp/server/graphServer.ts` for why these tools are not registered on the
 * existing unauthenticated port-3400 server (`lib/mcp/server/http-server.ts`).
 *
 * The auth check below is modeled exactly on `app/api/mcp/tools/call/route.ts`'s
 * `Authorization` header check (an unrelated "data source" proxy tool, but the same
 * header-presence gate): reject before doing anything else if the header is
 * missing. Unlike that route, this one doesn't itself validate or decode the
 * token - hp_erp's `AiAuth` middleware is what actually validates it once each
 * tool forwards it on (see `lib/mcp/server/tools/graphToolAuth.ts` and
 * `lib/graph-intelligence/graphIntelligenceApi.ts`). This route's own 401 only
 * guards against a caller who sent no token at all.
 *
 * TRANSPORT BINDING: the installed `@modelcontextprotocol/sdk` (1.29.0) ships
 * `WebStandardStreamableHTTPServerTransport`
 * (`server/webStandardStreamableHttp.ts`), which binds directly to a Web Standard
 * `Request` and returns a Web Standard `Response` - exactly what a Next.js App
 * Router Route Handler receives and must return. That meant the Node
 * `IncomingMessage`/`ServerResponse` adapter `http-server.ts` uses for the
 * existing `StreamableHTTPServerTransport` (and a hand-rolled Fetch<->Node shim)
 * was unnecessary here: the SDK already ships the Next-compatible transport, so
 * this route is a thin pass-through (`transport.handleRequest(request)`), not an
 * adapter.
 *
 * Every request builds a fresh server + stateless transport
 * (`sessionIdGenerator: undefined`), the same per-request pattern
 * `startMCPServer()` in `http-server.ts` uses, so one caller's tenant context can
 * never leak into another's connection.
 */

export const runtime = "nodejs";

async function handleGraphMcpRequest(request: Request): Promise<Response> {
  const authorization = request.headers.get("authorization");

  if (!authorization) {
    return NextResponse.json(
      { error: "An Authorization bearer token is required to use the graph intelligence tools." },
      { status: 401 }
    );
  }

  const server = createGraphIntelligenceMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } catch (error) {
    console.error("[api/mcp/graph] request failed", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to handle the graph intelligence MCP request.",
      },
      { status: 500 }
    );
  } finally {
    await server.close().catch(() => undefined);
  }
}

export async function POST(request: Request) {
  return handleGraphMcpRequest(request);
}

export async function GET(request: Request) {
  return handleGraphMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleGraphMcpRequest(request);
}
