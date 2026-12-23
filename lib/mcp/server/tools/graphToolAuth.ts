// lib/mcp/server/tools/graphToolAuth.ts
//
// Shared helper for the 5 graph-intelligence tools (registerSearchGraphTool.ts and
// its siblings). Each of those tools must forward the MCP CALLER's own bearer token
// to hp_erp - never a static token - so this reads it straight off the inbound HTTP
// request that `app/api/mcp/graph/route.ts` is handling.
//
// WHERE THE TOKEN ACTUALLY SHOWS UP (confirmed against the installed SDK's own type
// defs, not assumed): a tool handler's second argument is typed
// `RequestHandlerExtra<ServerRequest, ServerNotification>`
// (node_modules/@modelcontextprotocol/sdk/dist/esm/shared/protocol.d.ts). It has BOTH
// an `authInfo?: AuthInfo` field and a `requestInfo?: RequestInfo` field, and the two
// are populated differently:
//
//   - `authInfo` is only set if the transport's `handleRequest(req, { authInfo })` is
//     called with one, which in turn only happens if the SDK's own OAuth
//     token-verifier flow ran and validated the token against an auth provider. This
//     server deliberately does NOT wire that up - hp_erp's `AiAuth` middleware is the
//     thing that actually validates the token, so a second, separate validation here
//     would be redundant at best and a second source of truth at worst.
//
//   - `requestInfo.headers` is populated unconditionally by
//     `WebStandardStreamableHTTPServerTransport.handlePostRequest`, straight from
//     `Object.fromEntries(req.headers.entries())` - i.e. the raw `Authorization`
//     header the MCP caller sent, with no verification step. That's the field this
//     file reads. (`types.d.ts`'s `IsomorphicHeaders` type means a value can be a
//     string, a string array for a repeated header, or missing.)
//
// So "the caller's bearer token" here means: whatever the MCP client sent on its own
// HTTP request to `/api/mcp/graph` - exactly the same honor-system shape the existing
// `userId`/`subInstituteId` query params already have for the other 5 tools, except
// as a header hp_erp's `AiAuth` middleware can actually check.

export interface GraphToolRequestContext {
  requestInfo?: {
    headers?: Record<string, string | string[] | undefined>;
  };
}

const BEARER_PREFIX_PATTERN = /^Bearer\s+(.+)$/i;

/** Returns the raw bearer token (without the `Bearer ` prefix), or null if the
 *  inbound MCP request carried no usable `Authorization` header. */
export function extractBearerToken(extra: GraphToolRequestContext): string | null {
  const headers = extra.requestInfo?.headers ?? {};
  const rawHeader =
    headers.authorization ?? headers.Authorization ?? (headers as Record<string, unknown>)["AUTHORIZATION"];
  const value = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  const match = BEARER_PREFIX_PATTERN.exec(value.trim());
  return match ? match[1].trim() : null;
}

/** An MCP error result for a tool call with no caller bearer token - returned
 *  instead of attempting the call, per this feature's tenant-isolation requirement. */
export function missingBearerTokenResult(toolName: string) {
  return {
    content: [
      {
        type: "text" as const,
        text: `${toolName} requires the caller's bearer token to resolve tenant and role in hp_erp. No Authorization header was found on this MCP request.`,
      },
    ],
    isError: true as const,
  };
}
