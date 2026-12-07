'use client'

/**
 * Client for the Context Graph — `/api/ai/context-graph/{recommendation}`.
 *
 * For G2G, "Context Graph" means decision/recommendation evidence provenance
 * — the same recommendation/reasoning/evidence chain `/ai/recommendations`
 * already shows, plus the real decision history already written by
 * `decideRecommendation()`, plus (when resolvable) a genuine Neo4j anchor
 * from the same canonical graph the Knowledge Graph screen reads. A `null`
 * `kg_context` with a stated `kg_context_reason` is a normal, honest answer,
 * not a failure.
 */

import { aiRequest } from './client'
import type { Recommendation, ReasoningStep, EvidenceRecord } from './ai-recommendations'
import type { GraphNode, GraphEdge } from './knowledge-graph'

export interface DecisionHistoryEntry {
  decision: string
  by: number | null
  at: string
  message: string | null
  from: string | null
  to: string | null
  note: string | null
}

export interface KgContext {
  anchor_label: string
  node: GraphNode
  relationships: GraphEdge[]
  nodes: GraphNode[]
}

export interface ContextGraph {
  recommendation: Recommendation | null
  reasoning: ReasoningStep | null
  evidence: EvidenceRecord[]
  decisions: DecisionHistoryEntry[]
  kg_context: KgContext | null
  kg_context_reason: string | null
}

export function fetchContextGraph(recommendationId: string): Promise<ContextGraph> {
  return aiRequest(`/context-graph/${encodeURIComponent(recommendationId)}`)
}
