import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { graphIntelligenceApi } from "../../../../graph-intelligence/graphIntelligenceApi.ts";
import { registerResolveEntityTool } from "../registerResolveEntityTool.ts";

/**
 * resolveEntity implements the universal `entity.resolve` capability. Same two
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
  // against. The production call inside registerResolveEntityTool.ts always
  // passes a concrete `inputSchema`, so it is fully type-checked there; this
  // cast only loosens the double.
  registerResolveEntityTool(fakeServer as unknown as Parameters<typeof registerResolveEntityTool>[0]);
  assert.ok(handler, "resolveEntity was not registered");
  return handler as ToolHandler;
}

function extraWithAuthorization(authorization?: string) {
  return {
    requestInfo: {
      headers: authorization ? { authorization } : {},
    },
  };
}

describe("registerResolveEntityTool", () => {
  it("rejects a call with no forwarded bearer token before any network call is attempted", async () => {
    const handler = captureHandler();
    const resolveEntityMock = mock.method(graphIntelligenceApi, "resolveEntity", async () => {
      throw new Error("graphIntelligenceApi.resolveEntity must not be called without a token");
    });

    const result = await handler(
      { label: "JobRole", candidate: { name: "quality lead" } },
      extraWithAuthorization(undefined)
    );

    assert.equal(resolveEntityMock.mock.calls.length, 0);
    assert.equal(result.isError, true);
  });

  it("passes through confidence, provenance and relevance fields unchanged", async () => {
    const handler = captureHandler();
    const backendResponse = {
      matches: [{ id: "role-9", name: "Quality & Audit Lead" }],
      confidence: 0.95,
      provenance: [{ source: "neo4j", nodeId: "role-9" }],
      relevance: 0.88,
    };
    const resolveEntityMock = mock.method(graphIntelligenceApi, "resolveEntity", async () => backendResponse);

    const result = await handler(
      { label: "JobRole", candidate: { name: "quality lead" } },
      extraWithAuthorization("Bearer caller-token-3")
    );

    assert.equal(resolveEntityMock.mock.calls.length, 1);
    assert.equal(resolveEntityMock.mock.calls[0].arguments[0], "caller-token-3");
    assert.deepEqual(resolveEntityMock.mock.calls[0].arguments[1], {
      label: "JobRole",
      candidate: { name: "quality lead" },
    });
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.structuredContent, backendResponse);
    assert.deepEqual(JSON.parse(result.content[0].text), backendResponse);
  });
});
