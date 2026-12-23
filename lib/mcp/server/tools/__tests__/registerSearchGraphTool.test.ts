import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { graphIntelligenceApi } from "../../../../graph-intelligence/graphIntelligenceApi.ts";
import { registerSearchGraphTool } from "../registerSearchGraphTool.ts";

/**
 * searchGraph implements the universal `graph.search` capability. It must never reach
 * hp_erp without the MCP caller's own bearer token (tenant isolation), and it must
 * hand back whatever hp_erp answered - confidence/provenance/relevance included -
 * without stripping or renaming anything.
 */

afterEach(() => mock.restoreAll());

type ToolHandler = (args: unknown, extra: unknown) => Promise<{
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: unknown;
  isError?: boolean;
}>;

function captureHandler(): ToolHandler {
  let handler: ToolHandler | null = null;
  const fakeServer = {
    registerTool(_name: string, _config: unknown, cb: ToolHandler) {
      handler = cb;
      return undefined as never;
    },
  };
  // The SDK's real `registerTool` is generic over `InputArgs`, so a concrete,
  // non-generic test double can't satisfy every instantiation TS checks it
  // against (e.g. the no-`inputSchema` case, where the callback it expects
  // collapses to a single `extra` argument). The production call inside
  // registerSearchGraphTool.ts always passes a concrete `inputSchema`, so it
  // is fully type-checked there; this cast only loosens the double.
  registerSearchGraphTool(fakeServer as unknown as Parameters<typeof registerSearchGraphTool>[0]);
  assert.ok(handler, "searchGraph was not registered");
  return handler as ToolHandler;
}

function extraWithAuthorization(authorization?: string) {
  return {
    requestInfo: {
      headers: authorization ? { authorization } : {},
    },
  };
}

describe("registerSearchGraphTool", () => {
  it("rejects a call with no forwarded bearer token before any network call is attempted", async () => {
    const handler = captureHandler();
    const searchGraphMock = mock.method(graphIntelligenceApi, "searchGraph", async () => {
      throw new Error("graphIntelligenceApi.searchGraph must not be called without a token");
    });

    const result = await handler({ q: "audit skills" }, extraWithAuthorization(undefined));

    assert.equal(searchGraphMock.mock.calls.length, 0);
    assert.equal(result.isError, true);
  });

  it("passes through confidence, provenance and relevance fields unchanged", async () => {
    const handler = captureHandler();
    const backendResponse = {
      results: [{ id: "skill-101", name: "Audit standards" }],
      confidence: 0.82,
      provenance: [{ source: "neo4j", nodeId: "skill-101" }],
      relevance: 0.91,
    };
    const searchGraphMock = mock.method(graphIntelligenceApi, "searchGraph", async () => backendResponse);

    const result = await handler({ q: "audit skills" }, extraWithAuthorization("Bearer caller-token-1"));

    assert.equal(searchGraphMock.mock.calls.length, 1);
    assert.equal(searchGraphMock.mock.calls[0].arguments[0], "caller-token-1");
    assert.deepEqual(searchGraphMock.mock.calls[0].arguments[1], { q: "audit skills" });
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.structuredContent, backendResponse);
    assert.deepEqual(JSON.parse(result.content[0].text), backendResponse);
  });
});
