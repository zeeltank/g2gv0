'use client'

/**
 * Client for KG Health Monitoring (Epic 6, "Shared Graph Intelligence") — new routes hp_erp
 * is adding under the SAME `/ai/knowledge-graph` prefix `knowledge-graph.ts`'s
 * `fetchGraphHealth()` already calls (that one stays — `GET /knowledge-graph/health` is the
 * existing sync-pipeline pill; these are siblings under `/health/dashboard` and
 * `/health/proposals`, a different, newer health concept: scored quality per product plus a
 * proposal workflow to fix what scoring found).
 *
 * Kept in its own file rather than appended to `knowledge-graph.ts` because this backend
 * contract is still being built in parallel (hp_erp, blocked right now by an unrelated DB
 * incident) — every shape below is deliberately defensive about a response that is missing
 * fields, and `neo4j_available: false` is an expected, honest state, not an error.
 */

import { aiRequest } from './client'

export type GraphHealthScanStatus = 'idle' | 'running' | 'completed' | 'failed' | string

export interface GraphHealthProductScore {
  product: string
  quality_score: number | null
  grade: string | null
}

export interface GraphHealthProposal {
  id: string | number
  title?: string | null
  description?: string | null
  product?: string | null
  status?: 'pending' | 'approved' | 'rejected' | 'applied' | 'rolled_back' | string | null
  created_at?: string | null
  [key: string]: unknown
}

export interface GraphHealthDashboard {
  /**
   * False while Neo4j itself cannot be reached. An honest "unavailable" state the page must
   * show as such — never left blank, and never treated as "zero issues found".
   */
  neo4j_available: boolean
  scan_status: GraphHealthScanStatus
  last_scanned_at: string | null
  overall_score: number | null
  overall_grade: string | null
  products: GraphHealthProductScore[]
  proposals: GraphHealthProposal[]
}

const EMPTY_DASHBOARD: GraphHealthDashboard = {
  neo4j_available: false,
  scan_status: 'idle',
  last_scanned_at: null,
  overall_score: null,
  overall_grade: null,
  products: [],
  proposals: [],
}

/** Fills in anything the backend omits, so an early-stage or partial payload renders instead of crashing the page. */
function normalizeDashboard(data: Partial<GraphHealthDashboard> | null | undefined): GraphHealthDashboard {
  return {
    ...EMPTY_DASHBOARD,
    ...data,
    products: Array.isArray(data?.products) ? data.products : [],
    proposals: Array.isArray(data?.proposals) ? data.proposals : [],
  }
}

export async function fetchGraphHealthDashboard(): Promise<GraphHealthDashboard> {
  const data = await aiRequest<Partial<GraphHealthDashboard>>('/knowledge-graph/health/dashboard')
  return normalizeDashboard(data)
}

/** Runs a fresh scan and returns the proposals it raised. A POST per the backend's own contract — this triggers a scan, it does not just list what is already there. */
export function submitGraphHealthProposals(): Promise<{ proposals: GraphHealthProposal[] }> {
  return aiRequest('/knowledge-graph/health/proposals', 'POST')
}

export function approveGraphHealthProposal(proposalId: string | number): Promise<GraphHealthProposal> {
  return aiRequest(`/knowledge-graph/health/proposals/${encodeURIComponent(String(proposalId))}/approve`, 'POST')
}

export function rejectGraphHealthProposal(proposalId: string | number): Promise<GraphHealthProposal> {
  return aiRequest(`/knowledge-graph/health/proposals/${encodeURIComponent(String(proposalId))}/reject`, 'POST')
}

export function applyGraphHealthProposal(proposalId: string | number): Promise<GraphHealthProposal> {
  return aiRequest(`/knowledge-graph/health/proposals/${encodeURIComponent(String(proposalId))}/apply`, 'POST')
}

export function rollbackGraphHealthProposal(proposalId: string | number): Promise<GraphHealthProposal> {
  return aiRequest(`/knowledge-graph/health/proposals/${encodeURIComponent(String(proposalId))}/rollback`, 'POST')
}
