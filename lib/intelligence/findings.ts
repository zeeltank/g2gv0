'use client'

/**
 * Client for the Finding contract's browser-reachable read: `GET /api/ai/v1/findings/retrieve`
 * (hp_erp `App\Http\Controllers\AI\V1\FindingsRetrieveController`), and its
 * graph.patterns/graph.root-cause/graph.risk-indicators presets — the same
 * `GraphIntelligenceService::retrieveFindings()` call the MCP-less REST contract and
 * `CompetencyGapRootCauseEngine`/`CompetencyGapPatternEngine`/`CompetencyGapFutureRiskEngine`
 * feed. Deliberately separate from `knowledge-graph.ts`'s live, unclassified
 * `/analytics/competency-relationships` read — every row here carries a real
 * VALIDATED_FACT/HYPOTHESIS/PREDICTION classification, evidence and disclosed limitations.
 */

import { aiRequest } from './client'

export const FINDING_CLASSIFICATIONS = ['VALIDATED_FACT', 'HYPOTHESIS', 'PREDICTION'] as const
export type FindingClassification = (typeof FINDING_CLASSIFICATIONS)[number]

export interface FindingEvidenceItem {
  ref_type: string
  id: number | string | null
  kind: string
  role: string
  summary: string
  verified: boolean
  is_generated: boolean
  [key: string]: unknown
}

export interface Finding {
  id: string
  persisted: boolean
  tenant_scope: Record<string, unknown>
  finding_type: string
  claim_kind: 'observation' | 'structural_inference' | 'explanatory_inference' | 'forecast'
  classification: FindingClassification
  classification_basis: unknown
  statement: string
  confidence: number | null
  confidence_basis: { kind: string; method: string | null; explanation: string }
  evidence: FindingEvidenceItem[]
  graph_paths: Array<Record<string, unknown>>
  source_ref: { table: string | null; id: number | string | null }
  detected_at: string
  review: { status: string; reviewed_by: string | null; reviewed_at: string | null }
  limitations: string[]
  asserts_causation: boolean
  explanation: string
}

export interface FindingSourceReport {
  key: string
  state: string
  reason?: string | null
}

export interface FindingsResult {
  findings: Finding[]
  undetermined: Array<Record<string, unknown>>
  sources: FindingSourceReport[]
  truncated: boolean
  confidence: number | null
  unavailable: boolean
  explanation: string
}

export function fetchFindings(params?: { status?: string; limit?: number }): Promise<FindingsResult> {
  const query = new URLSearchParams()
  if (params?.status) query.set('status', params.status)
  if (params?.limit) query.set('limit', String(params.limit))
  const qs = query.toString()
  return aiRequest(`/v1/findings/retrieve${qs ? `?${qs}` : ''}`)
}

export function fetchGraphPatterns(): Promise<FindingsResult> {
  return aiRequest('/v1/graph/patterns')
}

export function fetchGraphRootCause(): Promise<FindingsResult> {
  return aiRequest('/v1/graph/root-cause')
}

export function fetchGraphRiskIndicators(): Promise<FindingsResult> {
  return aiRequest('/v1/graph/risk-indicators')
}
