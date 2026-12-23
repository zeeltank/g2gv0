import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { graphIntelligenceApi } from "../../../../graph-intelligence/graphIntelligenceApi.ts";
import { registerRecommendGraphInsightsTool } from "../registerRecommendGraphInsightsTool.ts";

/**
 * recommendGraphInsights implements the universal `recommend` capability (named
 * `recommendGraphInsights`, not the bare `recommend`, to avoid colliding with this
 * server's existing `recommendCourses` tool). Same two guarantees as the other 4
 * graph tools: no token means no network call, and a well-formed backend answer
 * passes through confidence/provenance/relevance unchanged.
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
  // against. The production call inside registerRecommendGraphInsightsTool.ts
  // always passes a concrete `inputSchema`, so it is fully type-checked there;
  // this cast only loosens the double.
  registerRecommendGraphInsightsTool(
    fakeServer as unknown as Parameters<typeof registerRecommendGraphInsightsTool>[0]
  );
  assert.ok(handler, "recommendGraphInsights was not registered");
  return handler as ToolHandler;
}

function extraWithAuthorization(authorization?: string) {
  return {
    requestInfo: {
      headers: authorization ? { authorization } : {},
    },
  };
}

describe("registerRecommendGraphInsightsTool", () => {
  it("rejects a call with no forwarded bearer token before any network call is attempted", async () => {
    const handler = captureHandler();
    const recommendMock = mock.method(graphIntelligenceApi, "recommendGraphInsights", async () => {
      throw new Error("graphIntelligenceApi.recommendGraphInsights must not be called without a token");
    });

    const result = await handler({ status: "pending" }, extraWithAuthorization(undefined));

    assert.equal(recommendMock.mock.calls.length, 0);
    assert.equal(result.isError, true);
  });

  it("passes through confidence, provenance and relevance fields unchanged", async () => {
    const handler = captureHandler();
    const backendResponse = {
      recommendations: [{ id: "course-7", name: "Lead Auditor Certification" }],
      confidence: 0.65,
      provenance: [{ source: "neo4j", path: ["user-42", "role-9", "course-7"] }],
      relevance: 0.8,
    };
    const recommendMock = mock.method(
      graphIntelligenceApi,
      "recommendGraphInsights",
      async () => backendResponse
    );

    const result = await handler(
      { status: "pending", limit: 5 },
      extraWithAuthorization("Bearer caller-token-5")
    );

    assert.equal(recommendMock.mock.calls.length, 1);
    assert.equal(recommendMock.mock.calls[0].arguments[0], "caller-token-5");
    assert.deepEqual(recommendMock.mock.calls[0].arguments[1], { status: "pending", limit: 5 });
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.structuredContent, backendResponse);
    assert.deepEqual(JSON.parse(result.content[0].text), backendResponse);
  });
});
