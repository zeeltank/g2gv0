import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { graphIntelligenceApi } from "../../../../graph-intelligence/graphIntelligenceApi.ts";
import { registerRetrieveEvidenceTool } from "../registerRetrieveEvidenceTool.ts";

/**
 * retrieveEvidence implements the universal `evidence.retrieve` capability. Same two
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
  // against. The production call inside registerRetrieveEvidenceTool.ts always
  // passes a concrete `inputSchema`, so it is fully type-checked there; this
  // cast only loosens the double.
  registerRetrieveEvidenceTool(fakeServer as unknown as Parameters<typeof registerRetrieveEvidenceTool>[0]);
  assert.ok(handler, "retrieveEvidence was not registered");
  return handler as ToolHandler;
}

function extraWithAuthorization(authorization?: string) {
  return {
    requestInfo: {
      headers: authorization ? { authorization } : {},
    },
  };
}

describe("registerRetrieveEvidenceTool", () => {
  it("rejects a call with no forwarded bearer token before any network call is attempted", async () => {
    const handler = captureHandler();
    const retrieveEvidenceMock = mock.method(graphIntelligenceApi, "retrieveEvidence", async () => {
      throw new Error("graphIntelligenceApi.retrieveEvidence must not be called without a token");
    });

    const result = await handler({ competency_id: 9 }, extraWithAuthorization(undefined));

    assert.equal(retrieveEvidenceMock.mock.calls.length, 0);
    assert.equal(result.isError, true);
  });

  it("passes through confidence, provenance and relevance fields unchanged", async () => {
    const handler = captureHandler();
    const backendResponse = {
      evidence: [{ sourceId: "doc-5", excerpt: "Role requires audit certification." }],
      confidence: 0.7,
      provenance: [{ source: "document_store", documentId: "doc-5" }],
      relevance: 0.73,
    };
    const retrieveEvidenceMock = mock.method(graphIntelligenceApi, "retrieveEvidence", async () => backendResponse);

    const result = await handler(
      { competency_id: 9, limit: 10 },
      extraWithAuthorization("Bearer caller-token-4")
    );

    assert.equal(retrieveEvidenceMock.mock.calls.length, 1);
    assert.equal(retrieveEvidenceMock.mock.calls[0].arguments[0], "caller-token-4");
    assert.deepEqual(retrieveEvidenceMock.mock.calls[0].arguments[1], { competency_id: 9, limit: 10 });
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.structuredContent, backendResponse);
    assert.deepEqual(JSON.parse(result.content[0].text), backendResponse);
  });
});
