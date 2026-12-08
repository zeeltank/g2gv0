import { apiClient } from '@/services/core'
import { withLaravelParams, getLaravelContext } from '@/lib/laravel-context'
import type { LaravelContext } from '@/lib/laravel-context'

/**
 * THE EMPLOYEE'S OWN CAPABILITY, AND THEIR OWN RATING OF IT.
 *
 * ── WHY THIS IS NOT kasba-rating.ts ─────────────────────────────────────────
 *
 * `kasbaRatingService` takes a `user_id`, because HR rating somebody else must
 * name them — and every route behind it is `profile:admin,hr`, so an employee
 * calling it gets a 403. It is reachable only from the Employee Directory,
 * which employees do not have.
 *
 * These endpoints accept NO SUBJECT AT ALL. The server resolves the caller from
 * the token, so there is no id in this file that could ask about, or write to,
 * anybody else's record. That is the same structural guarantee
 * `/competency/my-capability` already makes for reading.
 */

export interface MyCapabilityItem {
  kasba_item_id: number
  kasba_type: string
  item_label: string
  weight: number | string | null
  competency_id: number | null
  competency_name: string | null
  required_proficiency: number | string | null
  is_mandatory: boolean
  /** null = nobody has rated this yet. NOT a score of zero. */
  rating: number | null
  rated_at: string | null
  /** Present when the row was written by an assessor rather than the employee. */
  source?: string | null
}

export interface MyCapabilityCompetency {
  competency_id: number | null
  competency_name: string | null
  competency_description: string | null
  required_proficiency: number | string | null
  is_mandatory: boolean
  items_total: number
  items_rated: number
  /** Types present in THIS competency, not the full vocabulary. */
  by_type: Record<string, MyCapabilityItem[]>
}

/**
 * What is really known about a course for the requirement named by the next step (DA3).
 *
 *   assigned  the person already holds a course for it - the only state that may put a button on the page
 *   linked    the organisation linked a course to the competency but it is not assigned to this person - said in words, no button
 *
 * `course: null` on the step means NO course is linked. Both lookups join a live course in this organisation, so a link that names a course which no longer exists is null.
 */
export interface MyNextStepCourse {
  state: 'assigned' | 'linked'
  course_id: number
  course_name: string
  due_date: string | null
  progress: number | null
}

/**
 * THE ONE REQUIREMENT TO WORK ON NEXT (DA3). Chosen by the server from the same rows the gap endpoint returns; the client only prints it.
 *
 *   gap   a requirement below its level: `gap` is by how much, `items_below` how many mandatory items inside it sit below the level, `course` what is known about a course
 *   rate  nothing is below a level but this requirement has no rating at all: the next step is to record one (`measured_level` and `gap` are null, `course` is null)
 */
export interface MyNextStep {
  kind: 'gap' | 'rate'
  competency_id: number
  competency_name: string
  is_mandatory: boolean
  required_proficiency: number
  measured_level: number | null
  gap: number | null
  items_below: number
  course: MyNextStepCourse | null
}

export interface MyCapabilityResponse {
  status: number
  data: {
    user_id: number
    jobrole_id: number | null
    jobrole: string | null
    department: string | null
    competencies: MyCapabilityCompetency[]
    items_total: number
    items_rated: number
    /** Counted, never presented as a score. */
    items_unrated: number
    /**
     * DA3. Only present when asked for with `capability({ nextStep: true })`, and only on a server that has it - read its ABSENCE as "no card", never as an error.
     * null = nothing to point at (gate closed, no requirements, or everything met).
     */
    next_step?: MyNextStep | null
  }
  empty_is_expected: boolean
  empty_reason: string | null
  scope: string
}

export const myRatingService = {
  /**
   * GET /competency/my-capability — my role, my competencies, my ratings.
   *
   * `{ nextStep: true }` (DA3) also asks for `data.next_step`. Off by default so the self-rating panel's call stays exactly what it was.
   */
  capability: (context?: LaravelContext, options?: { nextStep?: boolean }) =>
    apiClient.get<MyCapabilityResponse>(
      '/competency/my-capability',
      withLaravelParams(context ?? getLaravelContext(), options?.nextStep ? { include: 'next_step' } : undefined),
    ),

  /**
   * POST /competency/my-rating — rate one of MY OWN items.
   *
   * No user_id is sent and none may be added. The server ignores one if it
   * arrives, so a stale value in localStorage cannot misdirect a save.
   */
  rate: (kasbaItemId: number, rating: number, note?: string, context?: LaravelContext) =>
    apiClient.post<{ status: number; message: string }>(
      '/competency/my-rating',
      withLaravelParams(context ?? getLaravelContext(), {
        kasba_item_id: String(kasbaItemId),
        rating: String(rating),
        ...(note ? { note } : {}),
      }),
    ),

  /** DELETE /competency/my-rating — withdraw my own rating, returning it to unrated. */
  clear: (kasbaItemId: number, context?: LaravelContext) =>
    apiClient.delete<{ status: number; message: string }>(
      '/competency/my-rating',
      withLaravelParams(context ?? getLaravelContext(), {
        kasba_item_id: String(kasbaItemId),
      }),
    ),
}
