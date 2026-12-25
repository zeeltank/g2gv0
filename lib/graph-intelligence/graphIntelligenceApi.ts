// lib/graph-intelligence/graphIntelligenceApi.ts
//
// Thin client for hp_erp's real `/api/ai/v1/*` graph-intelligence endpoints.
// Field names/paths/HTTP verbs below were reconciled directly against the
// actual backend implementation (`routes/ai_graph_intelligence_v1.php` +
// `app/Http/Controllers/AI/V1/*` + `App\Services\GraphIntelligence\GraphIntelligenceService`)
// after both sides were built in parallel from the same spec — the backend
// ended up GET for the 4 read-only capabilities (query-string params) and
// POST only for `entities/resolve` (it takes a nested `candidate` object that
// doesn't fit a query string), with its own field names. This file matches
// that reality, not the original spec's guessed path/verb/field names.
//
// Modeled on `lib/ai/services/hp-api.ts`'s `fetchJson`-style helper, with one
// deliberate difference: every function here REQUIRES the caller's own bearer
// token as a parameter and never falls back to a static token (unlike
// `HP_API_TOKEN`, which the existing `queryBusinessData`/`recommendCourses`
// tools use). These 5 tools are tenant-scoped by that token, so a static
// shared token would defeat tenant isolation - see the MCP graph server's
// auth notes in `lib/mcp/server/graphServer.ts` and `app/api/mcp/graph/route.ts`.
//
// The base URL is resolved via `toAbsoluteUrl()` from `hp-api.ts`, i.e. the
// same `NEXT_PUBLIC_API_BASE_URL_PROD` / `NEXT_PUBLIC_API_BASE_URL_DEV` /
// `NEXT_PUBLIC_API_URL` env vars the existing hp_erp calls already use.

import { toAbsoluteUrl } from "../ai/services/hp-api.ts";

/** Whatever hp_erp's `/api/ai/v1/*` endpoints answer. Never reshaped here - the whole
 *  point is that fields like `confidence`/`provenance`/`relevance` reach the MCP tool
 *  layer unchanged. */
export type GraphIntelligenceResponse = Record<string, unknown>;

function buildQueryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") {
      continue;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        search.append(`${key}[]`, String(item));
      }
      continue;
    }

    search.append(key, String(value));
  }

  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

async function requestGraphIntelligenceApi(
  method: "GET" | "POST",
  path: string,
  token: string,
  params: Record<string, unknown>
): Promise<GraphIntelligenceResponse> {
  if (!token) {
    throw new Error(
      `A caller bearer token is required to call hp_erp's ${path}; this client never falls back to a static token.`
    );
  }

  const url = method === "GET" ? `${path}${buildQueryString(params)}` : path;

  const response = await fetch(toAbsoluteUrl(url), {
    method,
    headers: {
      Accept: "application/json",
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
    },
    ...(method === "POST" ? { body: JSON.stringify(params ?? {}) } : {}),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Graph intelligence API request failed (${response.status}) for ${path}`);
  }

  return (await response.json()) as GraphIntelligenceResponse;
}

/** GET /api/ai/v1/graph/search — q, labels[]?, limit? */
export interface SearchGraphParams {
  q: string;
  labels?: string[];
  limit?: number;
  [key: string]: unknown;
}

/** GET /api/ai/v1/graph/traverse — from_label/from_uid/to_label/to_uid (all required), max_depth?, relationship_types[]?, templated? */
export interface TraverseGraphParams {
  from_label: string;
  from_uid: string;
  to_label: string;
  to_uid: string;
  max_depth?: number;
  relationship_types?: string[];
  templated?: boolean;
  [key: string]: unknown;
}

/** POST /api/ai/v1/entities/resolve — label + candidate.name (both required) */
export interface ResolveEntityParams {
  label: string;
  candidate: {
    name: string;
    external_id?: string;
    domain_context?: string;
    attributes?: Record<string, unknown>;
  };
  [key: string]: unknown;
}

/** GET /api/ai/v1/evidence — user_id?, competency_id?, kind?, limit? */
export interface RetrieveEvidenceParams {
  user_id?: number;
  competency_id?: number;
  kind?: string;
  limit?: number;
  [key: string]: unknown;
}

/** GET /api/ai/v1/recommendations — status?, limit? */
export interface RecommendGraphInsightsParams {
  status?: string;
  limit?: number;
  [key: string]: unknown;
}

/** GET /api/ai/v1/graph/reason — domain?, severity?, category?, surface?, detector? (all optional; no subject, G2G's InsightService is caller/tenant-wide) */
export interface ReasonGraphParams {
  domain?: string;
  severity?: string;
  category?: string;
  surface?: string;
  detector?: string;
  [key: string]: unknown;
}

async function searchGraph(token: string, params: SearchGraphParams) {
  return requestGraphIntelligenceApi("GET", "/api/ai/v1/graph/search", token, params);
}

async function traverseGraph(token: string, params: TraverseGraphParams) {
  return requestGraphIntelligenceApi("GET", "/api/ai/v1/graph/traverse", token, params);
}

async function resolveEntity(token: string, params: ResolveEntityParams) {
  return requestGraphIntelligenceApi("POST", "/api/ai/v1/entities/resolve", token, params);
}

async function retrieveEvidence(token: string, params: RetrieveEvidenceParams) {
  return requestGraphIntelligenceApi("GET", "/api/ai/v1/evidence", token, params);
}

async function recommendGraphInsights(token: string, params: RecommendGraphInsightsParams) {
  return requestGraphIntelligenceApi("GET", "/api/ai/v1/recommendations", token, params);
}

async function reasonGraph(token: string, params: ReasonGraphParams) {
  return requestGraphIntelligenceApi("GET", "/api/ai/v1/graph/reason", token, params);
}

/**
 * A plain object (not individually-destructured named exports) so tests can
 * `mock.method(graphIntelligenceApi, "searchGraph", ...)` the same way
 * `lib/auth-login.test.ts` mocks `webClient.post` - the 5 MCP tool handlers call
 * `graphIntelligenceApi.<fn>(...)` by property access, not via a destructured import,
 * so the mock is observed.
 */
export const graphIntelligenceApi = {
  searchGraph,
  traverseGraph,
  resolveEntity,
  retrieveEvidence,
  recommendGraphInsights,
  reasonGraph,
};
