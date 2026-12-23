'use client'

/**
 * Client for the Self-Evolving KG phase 2 competency-relationship review queue
 * (hp_erp `CompetencyRelationshipGovernanceController`). Candidates are written by
 * `g2g:discover-competency-relationships` and reviewed here — approve/reject/rollback —
 * distinct from the live, nothing-persisted `/analytics/competency-relationships` discovery
 * read in `knowledge-graph.ts`.
 *
 * Reads ride the existing `knowledge-graph,view` right; approve/reject/rollback ride the
 * newer, dedicated `/ai/knowledge-graph-competency-relationships,edit` right (menu row id=527,
 * granted on dev — see `routes/ai.php`). A non-admin's write calls 403 server-side regardless
 * of what this page shows, same as every other write in this console.
 */

import { aiRequest } from './client'

export type CompetencyRelationshipStatus =
  | 'DISCOVERED'
  | 'QUARANTINED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | string

export interface CompetencyRelationshipCandidate {
  id: number
  sub_institute_id: number
  source_label: string
  source_uid: string
  target_label: string
  target_uid: string
  relationship_type: string
  status: CompetencyRelationshipStatus
  confidence: number | string | null
  evidence: string | Record<string, unknown> | null
  discovery_method: string | null
  reviewed_by: number | null
  reviewed_at: string | null
  created_at: string | null
  updated_at: string | null
  [key: string]: unknown
}

/** `evidence` comes back from the DB as a JSON string — parsed defensively, never thrown on. */
export function parseEvidence(evidence: CompetencyRelationshipCandidate['evidence']): Record<string, unknown> {
  if (!evidence) return {}
  if (typeof evidence === 'object') return evidence
  try {
    const parsed = JSON.parse(evidence)
    return typeof parsed === 'object' && parsed !== null ? parsed : {}
  } catch {
    return {}
  }
}

/** A short, human-readable line derived from discovery_method + evidence — there is no stored explanation column. */
export function describeCandidate(candidate: CompetencyRelationshipCandidate): string {
  const evidence = parseEvidence(candidate.evidence)
  const bridge = typeof evidence.bridge === 'string' ? evidence.bridge : null

  switch (candidate.discovery_method) {
    case 'jobrole_task_bridge':
      return 'Found via shared tasks between this job role and this competency.'
    case 'course_development_bridge':
      return bridge === 'course_enrollment'
        ? `People in this job role are enrolled in a course that develops this competency${
            typeof evidence.enrolled_person_count === 'number' ? ` (${evidence.enrolled_person_count} people)` : ''
          }.`
        : 'Found via a course that develops this competency.'
    default:
      return candidate.discovery_method
        ? `Discovered by ${candidate.discovery_method.replace(/_/g, ' ')}.`
        : 'No discovery detail available.'
  }
}

export function fetchCompetencyRelationshipCandidates(
  status?: CompetencyRelationshipStatus,
): Promise<{ candidates: CompetencyRelationshipCandidate[] }> {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  return aiRequest(`/knowledge-graph/competency-relationships/candidates${query}`)
}

export function approveCompetencyRelationshipCandidate(
  id: number,
  reason?: string,
): Promise<{ status: string; projection?: Record<string, unknown> }> {
  return aiRequest(`/knowledge-graph/competency-relationships/candidates/${id}/approve`, 'POST', reason ? { reason } : undefined)
}

export function rejectCompetencyRelationshipCandidate(
  id: number,
  reason?: string,
): Promise<{ status: string }> {
  return aiRequest(`/knowledge-graph/competency-relationships/candidates/${id}/reject`, 'POST', reason ? { reason } : undefined)
}

export function rollbackCompetencyRelationshipCandidate(
  id: number,
  reason?: string,
): Promise<{ status: string; retraction?: Record<string, unknown> }> {
  return aiRequest(`/knowledge-graph/competency-relationships/candidates/${id}/rollback`, 'POST', reason ? { reason } : undefined)
}
