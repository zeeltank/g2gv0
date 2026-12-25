import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { graphIntelligenceApi } from "../../../../graph-intelligence/graphIntelligenceApi.ts";
import { registerReasonGraphTool } from "../registerReasonGraphTool.ts";

/**
 * reasonGraph implements the universal `graph.reason` capability (the 6th
 * Universal Graph Intelligence API capability, K-12's own naming). Same two
 * guarantees as the other graph tools: no token means no network call, and a
 * well-formed backend answer (the shared Finding contract) passes through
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
  registerReasonGraphTool(
    fakeServer as unknown as Parameters<typeof registerReasonGraphTool>[0]
  );
  assert.ok(handler, "reasonGraph was not registered");
  return handler as ToolHandler;
}

function extraWithAuthorization(authorization?: string) {
  return {
    requestInfo: {
      headers: authorization ? { authorization } : {},
    },
  };
}

describe("registerReasonGraphTool", () => {
  it("rejects a call with no forwarded bearer token before any network call is attempted", async () => {
    const handler = captureHandler();
    const reasonMock = mock.method(graphIntelligenceApi, "reasonGraph", async () => {
      throw new Error("graphIntelligenceApi.reasonGraph must not be called without a token");
    });

    const result = await handler({ domain: "hr" }, extraWithAuthorization(undefined));

    assert.equal(reasonMock.mock.calls.length, 0);
    assert.equal(result.isError, true);
  });

  it("passes through the shared Finding contract shape unchanged", async () => {
    const handler = captureHandler();
    const backendResponse = {
      findings: [
        {
          signal_key: "hr.certification_expiry",
          domain: "hr",
          score: null,
          severity: "attention",
          confidence: { model: "measured", value: "measured", band: null, basis: null },
          headline: "14 certifications lapse in 30 days",
          narrative: "14 certifications lapse in 30 days. Compliance exposure rises as expiry nears.",
          graph_path: null,
          evidence: [{ kind: "count", label: "certifications_lapsing" }],
          governed: false,
          persisted: false,
        },
      ],
      restricted: false,
      reason: null,
    };
    const reasonMock = mock.method(graphIntelligenceApi, "reasonGraph", async () => backendResponse);

    const result = await handler({ domain: "hr" }, extraWithAuthorization("Bearer caller-token-5"));

    assert.equal(reasonMock.mock.calls.length, 1);
    assert.equal(reasonMock.mock.calls[0].arguments[0], "caller-token-5");
    assert.deepEqual(reasonMock.mock.calls[0].arguments[1], { domain: "hr" });
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.structuredContent, backendResponse);
    assert.deepEqual(JSON.parse(result.content[0].text), backendResponse);
  });
});
