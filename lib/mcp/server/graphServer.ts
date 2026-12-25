// lib/mcp/server/graphServer.ts
//
// A SECOND, dedicated MCP server for the 5 universal graph-intelligence tools
// (searchGraph, traverseGraph, resolveEntity, retrieveEvidence,
// recommendGraphInsights). Deliberately separate from `createBiMcpServer()` in
// `./server.ts`, which backs the existing unauthenticated port-3400 surface
// (`./http-server.ts`) used by `queryBusinessData`, `skillGapAnalysis`,
// `recommendCourses`, `generateJobRoleCompetency` and `getContextualSuggestions`.
//
// Those 5 existing tools reach hp_erp with a static shared `HP_API_TOKEN` plus
// caller-supplied `userId`/`subInstituteId` - an honor system - and
// `startMCPServer()` in `./http-server.ts` does no authentication check at all on
// the inbound HTTP request before connecting the transport. Adding tenant-scoped
// graph tools to that surface would fail this feature's own auth/tenant-isolation
// requirement, so this server is instead mounted behind a route
// (`app/api/mcp/graph/route.ts`) that rejects any request with no `Authorization`
// header before the transport is even connected, and each tool forwards the
// caller's own bearer token on to hp_erp (see `graphToolAuth.ts` and
// `lib/graph-intelligence/graphIntelligenceApi.ts`). The existing port-3400
// surface is untouched.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerReasonGraphTool } from "./tools/registerReasonGraphTool.ts";
import { registerRecommendGraphInsightsTool } from "./tools/registerRecommendGraphInsightsTool.ts";
import { registerResolveEntityTool } from "./tools/registerResolveEntityTool.ts";
import { registerRetrieveEvidenceTool } from "./tools/registerRetrieveEvidenceTool.ts";
import { registerSearchGraphTool } from "./tools/registerSearchGraphTool.ts";
import { registerTraverseGraphTool } from "./tools/registerTraverseGraphTool.ts";

export function createGraphIntelligenceMcpServer() {
  const server = new McpServer({
    name: "graph-intelligence-mcp-server",
    version: "1.0.0",
  });

  registerSearchGraphTool(server);
  registerTraverseGraphTool(server);
  registerResolveEntityTool(server);
  registerRetrieveEvidenceTool(server);
  registerRecommendGraphInsightsTool(server);
  registerReasonGraphTool(server);

  return server;
}
