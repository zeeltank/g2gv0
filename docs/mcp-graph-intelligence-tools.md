# Graph Intelligence MCP tools (G2G)

G2G-specific setup notes only. The authoritative, cross-product usage guide (tool names on both K-12
and G2G, example calls, the `entity.resolve` cross-product flow, the known gaps on `evidence.retrieve`
and `recommend`) is `next_lms_erp/docs/graph-intelligence-mcp-tools.md` — read that first.

## Endpoint

`POST /api/mcp/graph` (`app/api/mcp/graph/route.ts`) — a **separate** MCP endpoint from the existing
`port 3400` server (`lib/mcp/server/http-server.ts`, which has no authentication and backs the 5
production tools `queryBusinessData`/`skillGapAnalysis`/`recommendCourses`/`generateJobRoleCompetency`/
`getContextualSuggestions`). This endpoint requires a real `Authorization: Bearer <token>` header before
the transport is even connected — there is no static-token fallback for these 5 tools, unlike the
existing ones.

Built on `WebStandardStreamableHTTPServerTransport` from the installed `@modelcontextprotocol/sdk@1.29.0`
(`server/webStandardStreamableHttp.ts`), which binds directly to the Next.js route handler's Fetch
`Request`/`Response` — no Node `IncomingMessage` adapter needed for this one.

## Tools

`searchGraph`, `traverseGraph`, `resolveEntity`, `retrieveEvidence`, `recommendGraphInsights`
(`lib/mcp/server/tools/register*.ts`, registered in `lib/mcp/server/graphServer.ts`'s
`createGraphIntelligenceMcpServer()`). Each forwards the caller's bearer token unchanged to `hp_erp`'s
`/api/ai/v1/*` endpoints via `lib/graph-intelligence/graphIntelligenceApi.ts` — see
`hp_erp/docs/graph-intelligence-api.md` for the exact request field names each tool sends (they match the
backend exactly; both sides were reconciled against each other's real implementation, not just the
original shared spec).

## Auth field

A tool handler's `extra.requestInfo.headers.authorization` carries the caller's raw bearer token (populated
unconditionally by the transport from the inbound request). `extra.authInfo` is NOT used — it's only
populated by the SDK's own OAuth verifier flow, which this route doesn't run; `hp_erp`'s existing `AiAuth`
middleware is the real validator, so a second one here would be a second source of truth.
