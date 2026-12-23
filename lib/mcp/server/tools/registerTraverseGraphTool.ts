import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { graphIntelligenceApi } from "../../../graph-intelligence/graphIntelligenceApi.ts";
import { extractBearerToken, missingBearerTokenResult } from "./graphToolAuth.ts";
import { createStructuredToolResult } from "./toolResult.ts";

export const traverseGraphSchema = z
  .object({
    from_label: z.string().min(1).max(100).describe("Node label to start the path from (e.g. Skill, JobRole)."),
    from_uid: z.string().min(1).max(200).describe("Id of the starting node."),
    to_label: z.string().min(1).max(100).describe("Node label to end the path at."),
    to_uid: z.string().min(1).max(200).describe("Id of the ending node."),
    max_depth: z
      .number()
      .int()
      .min(1)
      .max(6)
      .optional()
      .describe("Maximum traversal depth between the two nodes (1-6). A request above the server's cap is rejected, not clamped."),
    relationship_types: z
      .array(z.string().min(1).max(100))
      .max(20)
      .optional()
      .describe("Optional relationship types to follow (e.g. PREREQUISITE_OF, ASSESSES)."),
    templated: z
      .boolean()
      .optional()
      .describe("When true, validates the path against a known legal relationship template instead of an unconstrained walk."),
  })
  .passthrough();

export type TraverseGraphToolInput = z.infer<typeof traverseGraphSchema>;

export function registerTraverseGraphTool(server: Pick<McpServer, "registerTool">) {
  server.registerTool(
    "traverseGraph",
    {
      description:
        "Implements the universal `graph.traverse` capability - walks the knowledge graph between two named nodes, up to a bounded depth, following relationship edges, scoped to the caller's own tenant by their bearer token. `confidence` is always null (a deterministic walk is not a probabilistic claim).",
      inputSchema: traverseGraphSchema.shape,
    },
    async (args, extra) => {
      const token = extractBearerToken(extra);
      if (!token) {
        return missingBearerTokenResult("traverseGraph");
      }

      const input = traverseGraphSchema.parse(args);
      const result = await graphIntelligenceApi.traverseGraph(token, input);
      return createStructuredToolResult(result);
    }
  );
}
