import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { graphIntelligenceApi } from "../../../graph-intelligence/graphIntelligenceApi.ts";
import { extractBearerToken, missingBearerTokenResult } from "./graphToolAuth.ts";
import { createStructuredToolResult } from "./toolResult.ts";

export const reasonGraphSchema = z
  .object({
    domain: z.string().min(1).max(100).optional().describe("Restrict to one Taxonomy domain (hr, commercial, platform, cross)."),
    severity: z.string().min(1).max(100).optional().describe("Minimum severity (info, attention, high, critical)."),
    category: z.string().min(1).max(100).optional(),
    surface: z.string().min(1).max(100).optional().describe("Restrict to insights relevant to one Taxonomy surface."),
    detector: z.string().min(1).max(100).optional().describe("Restrict to one detector id, e.g. hr.certification_expiry."),
  })
  .passthrough();

export type ReasonGraphToolInput = z.infer<typeof reasonGraphSchema>;

/**
 * Implements the universal `graph.reason` capability — the 6th Universal Graph
 * Intelligence API capability, K-12's own `graph.reason` naming. G2G's
 * InsightService is tenant/caller-wide rather than single-subject, so there is
 * no `subject` argument here — every filter is optional.
 */
export function registerReasonGraphTool(server: Pick<McpServer, "registerTool">) {
  server.registerTool(
    "reasonGraph",
    {
      description:
        "Implements the universal `graph.reason` capability — runs the organisation's deterministic HR/Commercial/Platform/Cross insight detectors live for the caller's own tenant and role, scoped by their bearer token. Every finding carries its own confidence (a measured/rule_based/ai_estimate KIND, never a probability) and cited evidence.",
      inputSchema: reasonGraphSchema.shape,
    },
    async (args, extra) => {
      const token = extractBearerToken(extra);
      if (!token) {
        return missingBearerTokenResult("reasonGraph");
      }

      const input = reasonGraphSchema.parse(args);
      const result = await graphIntelligenceApi.reasonGraph(token, input);
      return createStructuredToolResult(result);
    }
  );
}
