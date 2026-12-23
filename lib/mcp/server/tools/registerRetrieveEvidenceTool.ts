import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { graphIntelligenceApi } from "../../../graph-intelligence/graphIntelligenceApi.ts";
import { extractBearerToken, missingBearerTokenResult } from "./graphToolAuth.ts";
import { createStructuredToolResult } from "./toolResult.ts";

export const retrieveEvidenceSchema = z
  .object({
    user_id: z.number().int().positive().optional().describe("Filter evidence to this person."),
    competency_id: z.number().int().positive().optional().describe("Filter evidence to this competency."),
    kind: z.string().min(1).max(100).optional().describe("Filter by evidence kind (kasba_type)."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("Maximum number of evidence items to return (1-200)."),
  })
  .passthrough();

export type RetrieveEvidenceToolInput = z.infer<typeof retrieveEvidenceSchema>;

export function registerRetrieveEvidenceTool(server: Pick<McpServer, "registerTool">) {
  server.registerTool(
    "retrieveEvidence",
    {
      description:
        "Implements the universal `evidence.retrieve` capability - retrieves subject-scoped competency evidence, scoped to the caller's own tenant by their bearer token. `confidence` is always null today (the backing table has no native confidence column); the real verification status is surfaced in each item's `explanation` instead.",
      inputSchema: retrieveEvidenceSchema.shape,
    },
    async (args, extra) => {
      const token = extractBearerToken(extra);
      if (!token) {
        return missingBearerTokenResult("retrieveEvidence");
      }

      const input = retrieveEvidenceSchema.parse(args);
      const result = await graphIntelligenceApi.retrieveEvidence(token, input);
      return createStructuredToolResult(result);
    }
  );
}
