/**
 * Which competencies a course develops — `course_competency_map`.
 *
 * WHY THIS EXISTS
 *
 * Two shipped features read this table and nothing could fill it:
 *
 *   LearningAssigner        turns a competency gap into a course to assign
 *   RemediationRecommender  turns a lapse into a list of courses that fix it
 *
 * Both have been reading 56 seeded rows since they landed. Course creation writes
 * `sub_std_map` and stops, so no customer could ever add a 57th.
 *
 * SYNC, NOT APPEND — READ THIS BEFORE CALLING `save`.
 *
 * `POST /competency/course-map` DELETES rows absent from `items`. That is
 * deliberate and specific to this table: a competency dropped from a course must
 * STOP BEING RECOMMENDED FOR IT. An append-only writer would leave the
 * recommender citing a link somebody removed — a recommendation nobody could
 * explain and no user could correct.
 *
 *   ALWAYS SEND THE COURSE'S COMPLETE LIST. Sending one changed item wipes the
 *   rest.
 *
 * The server refuses an empty `items` array (`min:1`), so clearing a course
 * entirely is `remove()` per row, never `save([])`.
 *
 * IDS, NOT TEXT. `competency_id` must be a row in the `competency` table; the
 * server validates against it and rejects the rest with a 422 naming the unknown
 * ids.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

/** One competency a course develops. */
export interface CourseCompetency {
  id: number
  competency_id: number
  competency_name: string
  competency_code: string | null
  /** 1–5, or null when the course does not claim a level. */
  /** The TARGET: what HR says this course is meant to develop somebody to. */
  proficiency_level: number | null
  is_primary: boolean
  /**
   * MEASURED, from learners' quiz results — null until somebody has sat it.
   *
   * Deliberately a different field from proficiency_level, and a different
   * table on the server: a declared intention and an observation answer
   * different questions, and the gap between them is the whole point. Writing
   * the measurement into the target would also be erased by the next save,
   * because the mapping is synced destructively.
   */
  achieved_level: number | null
  mean_percent: number | null
  quiz_attempts: number
  quiz_learners: number
}

export interface CourseCompetencyInput {
  competency_id: number
  proficiency_level?: number | null
  is_primary?: boolean
}

export interface CourseCompetencyListResponse {
  status: number
  data: CourseCompetency[]
  /**
   * TRUE when the list is empty AND that is the expected state.
   *
   * The server states this rather than leaving the screen to infer it from an
   * empty array. A course nobody has mapped yet is normal; an empty list is not
   * evidence of a failure, and the panel must not imply one.
   */
  empty_is_expected: boolean
}

export interface CourseCompetencySaveResult {
  status: number
  message: string
  data: {
    course_id: number
    /** Rows written or updated. */
    written: number
    /**
     * Rows REMOVED because they were absent from the payload. Shown to the user:
     * a silent deletion is worse than no deletion, and this endpoint syncs.
     */
    removed: number
  }
}

export interface CourseCompetencyAppendInput {
  course_id: number
  competency_id: number
  proficiency_level?: number | null
  is_primary?: boolean
}

export interface CourseCompetencyAppendResult {
  status: number
  message: string
  /** true = the course already had this competency (HTTP 200, nothing was written); false = a new link was made (HTTP 201). */
  already_linked: boolean
  /** The link as it now stands. */
  data: {
    id: number
    course_id: number
    competency_id: number
    competency_name: string
    competency_code: string | null
    proficiency_level: number | null
    is_primary: boolean
  }
}

export const courseCompetenciesService = {
  /** GET /competency/course-map — what one course already develops. */
  list: (context: LaravelContext, courseId: number) =>
    apiClient.get<CourseCompetencyListResponse>(
      '/competency/course-map',
      withLaravelParams(context, { course_id: String(courseId) }),
    ),

  /**
   * POST /competency/course-map — SYNC a course's complete competency list.
   *
   * HR/Admin only; the route carries `profile:admin,hr` matched on exact
   * role_key. The UI hides the action for everyone else, but the server is what
   * enforces it.
   */
  save: (context: LaravelContext, courseId: number, items: CourseCompetencyInput[]) =>
    apiClient.post<CourseCompetencySaveResult>('/competency/course-map', {
      ...withLaravelParams(context),
      course_id: courseId,
      items,
    }),

  /**
   * POST /competency/course-map/append — ADD ONE competency to a course, nothing else.
   *
   * This is the call for "this course should also build competency X". It inserts one row and deletes none, so it never needs the course's list first (`save` above is the sync that
   * would wipe the rest). Pressing it twice, or two people pressing it at once, gives one link: the second answer is `already_linked: true`. The course and the competency must be the
   * caller's own and not deleted (404 otherwise). HR/Admin only, like `save`.
   */
  append: (context: LaravelContext, input: CourseCompetencyAppendInput) =>
    apiClient.post<CourseCompetencyAppendResult>('/competency/course-map/append', {
      ...withLaravelParams(context),
      ...input,
    }),

  /** DELETE /competency/course-map/{id} — drop one mapping row. */
  remove: (context: LaravelContext, id: number) =>
    apiClient.delete<{ status: number; message: string }>(
      `/competency/course-map/${id}`,
      withLaravelParams(context),
    ),
}
