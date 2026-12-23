import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { graphIntelligenceApi } from "../../../graph-intelligence/graphIntelligenceApi.ts";
import { extractBearerToken, missingBearerTokenResult } from "./graphToolAuth.ts";
import { createStructuredToolResult } from "./toolResult.ts";

export const recommendGraphInsightsSchema = z
  .object({
    status: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe("Filter recommendations by status (e.g. pending, approved). Omit for the pending queue."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("Maximum number of recommendations to return (1-200)."),
  })
  .passthrough();

export type RecommendGraphInsightsToolInput = z.infer<typeof recommendGraphInsightsSchema>;

/**
 * Tool name is `recommendGraphInsights`, NOT the bare `recommend` the universal
 * capability is named after - this server already registers `recommendCourses`
 * (see registerRecommendCoursesTool.ts), and a bare `recommend` would read as a
 * collision with it to any MCP client listing both tools.
 */
export function registerRecommendGraphInsightsTool(server: Pick<McpServer, "registerTool">) {
  server.registerTool(
    "recommendGraphInsights",
    {
      description:
        "Implements the universal `recommend` capability - returns the organisation's existing graph-grounded recommendations (with their real, already-computed confidence) for the caller's tenant, scoped by their bearer token.",
      inputSchema: recommendGraphInsightsSchema.shape,
    },
    async (args, extra) => {
      const token = extractBearerToken(extra);
      if (!token) {
        return missingBearerTokenResult("recommendGraphInsights");
      }

      const input = recommendGraphInsightsSchema.parse(args);
      const result = await graphIntelligenceApi.recommendGraphInsights(token, input);
      return createStructuredToolResult(result);
    }
  );
}
