import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { graphIntelligenceApi } from "../../../graph-intelligence/graphIntelligenceApi.ts";
import { extractBearerToken, missingBearerTokenResult } from "./graphToolAuth.ts";
import { createStructuredToolResult } from "./toolResult.ts";

export const searchGraphSchema = z
  .object({
    q: z
      .string()
      .min(1)
      .max(500)
      .describe("Free-text search term against the knowledge graph."),
    labels: z
      .array(z.string().min(1).max(100))
      .max(20)
      .optional()
      .describe("Optional node-label filters (e.g. Skill, JobRole, Course)."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe("Maximum number of matches to return (1-100)."),
  })
  .passthrough();

export type SearchGraphToolInput = z.infer<typeof searchGraphSchema>;

export function registerSearchGraphTool(server: Pick<McpServer, "registerTool">) {
  server.registerTool(
    "searchGraph",
    {
      description:
        "Implements the universal `graph.search` capability - substring search over the organisation's knowledge graph (skills, job roles, courses, competencies and their relationships), scoped to the caller's own tenant by their bearer token. `confidence` is always null (search is not a probabilistic claim); `relevance` is also null today (this backend does substring matching, not ranked scoring).",
      inputSchema: searchGraphSchema.shape,
    },
    async (args, extra) => {
      const token = extractBearerToken(extra);
      if (!token) {
        return missingBearerTokenResult("searchGraph");
      }

      const input = searchGraphSchema.parse(args);
      const result = await graphIntelligenceApi.searchGraph(token, input);
      return createStructuredToolResult(result);
    }
  );
}
