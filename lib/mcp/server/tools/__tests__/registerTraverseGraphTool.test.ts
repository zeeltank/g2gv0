import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { graphIntelligenceApi } from "../../../../graph-intelligence/graphIntelligenceApi.ts";
import { registerTraverseGraphTool } from "../registerTraverseGraphTool.ts";

/**
 * traverseGraph implements the universal `graph.traverse` capability. Same two
 * guarantees as the other 4 graph tools: no token means no network call, and a
 * well-formed backend answer passes through confidence/provenance/relevance
 * unchanged.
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
  // against. The production call inside registerTraverseGraphTool.ts always
  // passes a concrete `inputSchema`, so it is fully type-checked there; this
  // cast only loosens the double.
  registerTraverseGraphTool(fakeServer as unknown as Parameters<typeof registerTraverseGraphTool>[0]);
  assert.ok(handler, "traverseGraph was not registered");
  return handler as ToolHandler;
}

function extraWithAuthorization(authorization?: string) {
  return {
    requestInfo: {
      headers: authorization ? { authorization } : {},
    },
  };
}

describe("registerTraverseGraphTool", () => {
  it("rejects a call with no forwarded bearer token before any network call is attempted", async () => {
    const handler = captureHandler();
    const traverseGraphMock = mock.method(graphIntelligenceApi, "traverseGraph", async () => {
      throw new Error("graphIntelligenceApi.traverseGraph must not be called without a token");
    });

    const result = await handler(
      { from_label: "Skill", from_uid: "skill-101", to_label: "JobRole", to_uid: "role-9", max_depth: 3 },
      extraWithAuthorization(undefined)
    );

    assert.equal(traverseGraphMock.mock.calls.length, 0);
    assert.equal(result.isError, true);
  });

  it("passes through confidence, provenance and relevance fields unchanged", async () => {
    const handler = captureHandler();
    const backendResponse = {
      nodes: [{ id: "skill-101" }, { id: "role-9" }],
      edges: [{ from: "skill-101", to: "role-9", type: "REQUIRED_BY" }],
      confidence: 0.76,
      provenance: [{ source: "neo4j", edgeId: "e-1" }],
      relevance: 0.6,
    };
    const traverseGraphMock = mock.method(graphIntelligenceApi, "traverseGraph", async () => backendResponse);

    const result = await handler(
      { from_label: "Skill", from_uid: "skill-101", to_label: "JobRole", to_uid: "role-9", max_depth: 3 },
      extraWithAuthorization("Bearer caller-token-2")
    );

    assert.equal(traverseGraphMock.mock.calls.length, 1);
    assert.equal(traverseGraphMock.mock.calls[0].arguments[0], "caller-token-2");
    assert.deepEqual(traverseGraphMock.mock.calls[0].arguments[1], {
      from_label: "Skill",
      from_uid: "skill-101",
      to_label: "JobRole",
      to_uid: "role-9",
      max_depth: 3,
    });
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.structuredContent, backendResponse);
    assert.deepEqual(JSON.parse(result.content[0].text), backendResponse);
  });
});
