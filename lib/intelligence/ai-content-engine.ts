'use client'

/**
 * Client for the shared content engine — `/api/ai/orchestration/content/*`.
 *
 * Two calls and no more. `fetchCompetenciesWithoutCourse` only reads. `draftCourses` is the one that spends AI credit
 * and writes, so it sends `confirm: true` only when the caller says so; without it the server answers with a list and
 * creates nothing. A drafted course is hidden from learners until someone publishes it.
 *
 * The organisation is never a parameter: the server takes it from the signed-in token (see `client.ts`).
 */

import { aiRequest } from './client'

/** One competency that no course develops yet, with where the course would belong. */
export interface PendingCompetency {
  competency_id: number
  competency_name: string
  competency_code: string | null
  competency_description: string | null
  criticality: string | null
  department_id: number
  department_name: string
  jobrole_ids: number[]
  jobrole_names: string[]
  required_proficiency: number
  kasba: Array<{ type: string; label: string }>
}

export interface PendingCompetencies {
  /** How many competencies still have no course (not just the ones listed). */
  pending_total: number
  items: PendingCompetency[]
}

/** What one competency became when courses were drafted. */
export interface DraftOutcome {
  status: 'completed' | 'failed' | string
  action: 'generated_content' | 'verified_existing' | 'none' | string
  message: string
  course_id: number | null
  competency_id?: number
  course_title?: string
  slides?: number
}

export interface DraftResult {
  status: 'dry_run' | 'completed' | string
  would_generate_count?: number
  processed_count?: number
  generated_count?: number
  failed_count?: number
  remaining_pending_estimate?: number
  items: Array<Partial<DraftOutcome> & Record<string, unknown>>
}

export function fetchCompetenciesWithoutCourse(limit = 20): Promise<PendingCompetencies> {
  return aiRequest(`/orchestration/content/pending?limit=${encodeURIComponent(String(limit))}`)
}

/** Draft hidden courses for up to `limit` (max 5) pending competencies. Only does anything with `confirm`. */
export function draftCourses(limit: number, confirm: boolean): Promise<DraftResult> {
  return aiRequest('/orchestration/content/run', 'POST', { limit, confirm })
}
