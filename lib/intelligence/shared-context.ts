'use client'

/**
 * Shared Context Graph — `/api/ai/shared-context/{entityType}/{entityId}`.
 * Mirrors `App\Domain\SharedContext\ContextObject::toArray()` field-for-field
 * (see `hp_erp/docs/context-graph/SHARED_CONTEXT_CONTRACT_V1.md`).
 *
 * DISPLAY ONLY — NEVER AN AUTHORIZATION INPUT. This fetch exists to drive UI
 * state (a role badge, a "this used N/M verified graph references"
 * indicator). It is never sent back to any backend endpoint as a trusted
 * value — the real `/ai/recommendations/*` approve/reject/defer and chat
 * requests resolve their OWN context, server-side, from that request's own
 * verified identity. See the trust-boundary section of the production
 * integration plan.
 */

import { aiRequest } from './client'

export type KnowledgeRefSource = 'neo4j_live' | 'not_synced' | 'graph_unavailable'

export interface KnowledgeRef {
  entity_key: string
  entity_id: number
  tenant_id: number
  source: KnowledgeRefSource
  verified: boolean
}

export interface SharedContextObject {
  context_schema_version: number
  tenant_id: number
  user_id: number
  session_id: string | null
  task_id: string | null
  intent_hint: string | null
  role: string | null
  role_category: string | null
  module: string | null
  authorization_scope: Record<string, unknown>
  entity_type: string | null
  entity_id: number | null
  knowledge_refs: KnowledgeRef[]
  /** Advisory only — 'mixed' must never be read as "verified". See each knowledge_refs[i] for that. */
  knowledge_graph_source: KnowledgeRefSource | 'mixed' | null
  situation: string | null
  decision_id: string | null
  decision_type: string | null
  evidence_refs: unknown[]
  confidence: number | null
  explanation: string | null
  trace_id: string
  assembly_timestamp: string
  access_control_result: string
}

/**
 * `aiRequest()` throws `AiApiError` on any non-2xx response — a `Rejected`
 * result (`unauthorized`/`ambiguous_scope`/`not_found`) comes back as a
 * 403/422/404 from `SharedContextController::rejection()`, never as a
 * resolved value with a `reason` field. Callers catch the rejection the
 * same way every other `aiRequest()` caller in this codebase already does.
 */
export function fetchSharedContext(entityType: string, entityId: number | string): Promise<SharedContextObject> {
  return aiRequest(`/shared-context/${encodeURIComponent(entityType)}/${encodeURIComponent(String(entityId))}`)
}
