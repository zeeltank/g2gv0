import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { graphIntelligenceApi } from "../../../graph-intelligence/graphIntelligenceApi.ts";
import { extractBearerToken, missingBearerTokenResult } from "./graphToolAuth.ts";
import { createStructuredToolResult } from "./toolResult.ts";

export const resolveEntitySchema = z
  .object({
    label: z
      .string()
      .min(1)
      .max(100)
      .describe("The graph label/entity type to resolve against (e.g. Person, Organization)."),
    candidate: z
      .object({
        name: z.string().min(1).max(300).describe("The name or free-text reference to resolve."),
        external_id: z.string().min(1).max(191).optional(),
        domain_context: z.string().min(1).max(64).optional(),
        attributes: z.record(z.string(), z.unknown()).optional(),
      })
      .describe("The candidate entity to resolve. `name` is required."),
  })
  .passthrough();

export type ResolveEntityToolInput = z.infer<typeof resolveEntitySchema>;

export function registerResolveEntityTool(server: Pick<McpServer, "registerTool">) {
  server.registerTool(
    "resolveEntity",
    {
      description:
        "Implements the universal `entity.resolve` capability - resolves a named candidate to a canonical cross-product entity via Enterprise Brain's identity resolver, with a real match confidence, scoped to the caller's own tenant by their bearer token.",
      inputSchema: resolveEntitySchema.shape,
    },
    async (args, extra) => {
      const token = extractBearerToken(extra);
      if (!token) {
        return missingBearerTokenResult("resolveEntity");
      }

      const input = resolveEntitySchema.parse(args);
      const result = await graphIntelligenceApi.resolveEntity(token, input);
      return createStructuredToolResult(result);
    }
  );
}
